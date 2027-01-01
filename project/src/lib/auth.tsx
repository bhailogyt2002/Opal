import { createContext, useContext, useState, useEffect, type ReactNode } from 'react';
import { supabase, supabaseConfigStatus } from '@/lib/supabase';
import { logActivity } from '@/lib/activityLog';

export type PortalUser = {
  id: string;
  username: string;
  role: 'admin' | 'supervisor';
  display_name: string;
  avatar_path?: string;
  permissions?: string[];
  employee_id?: string | null;
};

export type LoginResult =
  | { ok: true }
  | { ok: false; reason: 'invalid' | 'connection' | 'config' | 'disabled' };

export type SignupResult =
  | { ok: true }
  | { ok: false; reason: 'invalid' | 'taken' | 'connection' | 'config' };

type AuthContextType = {
  user: PortalUser | null;
  loading: boolean;
  login: (username: string, password: string) => Promise<LoginResult>;
  signup: (username: string, password: string) => Promise<SignupResult>;
  logout: () => void;
  changePassword: (oldPw: string, newPw: string) => Promise<boolean>;
  updateProfile: (displayName: string, avatarPath: string | null) => Promise<boolean>;
  adminResetPasswordVerified: (adminCurrentPw: string, targetUsername: string, newPw: string) => Promise<boolean>;
};

const AuthContext = createContext<AuthContextType | null>(null);

const STORAGE_KEY = 'aurastone_user';

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<PortalUser | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) {
      try { setUser(JSON.parse(saved)); } catch { localStorage.removeItem(STORAGE_KEY); }
    }
    setLoading(false);
  }, []);const login = async (username: string, password: string): Promise<LoginResult> => {
    if (!supabaseConfigStatus.hasValidUrl || !supabaseConfigStatus.hasValidKey) {
      return { ok: false, reason: 'config' };
    }
    try {
      const { data, error } = await supabase.rpc('fn_login', { p_username: username, p_password: password });
      if (error) {
        console.error('login RPC error:', error.message);
        return { ok: false, reason: 'connection' };
      }
      if (!data || !data.success) {
        return { ok: false, reason: data?.reason === 'disabled' ? 'disabled' : 'invalid' };
      }
      const u: PortalUser = data.user;
      setUser(u);
      localStorage.setItem(STORAGE_KEY, JSON.stringify(u));
      void logActivity({
        actor: u,
        module: 'auth',
        action: 'login',
        entityId: u.id,
        summary: `${u.display_name || u.username} (${u.role}) portal mein login hua.`,
      });
      return { ok: true };
    } catch (err) {
      console.error('login unexpected failure:', err);
      return { ok: false, reason: 'connection' };
    }
  };

  const signup = async (username: string, password: string): Promise<SignupResult> => {
    if (!supabaseConfigStatus.hasValidUrl || !supabaseConfigStatus.hasValidKey) {
      return { ok: false, reason: 'config' };
    }
    try {
      const { data, error } = await supabase.rpc('fn_signup_portal_user', {
        p_username: username, p_password: password,
      });
      if (error) {
        console.error('signup RPC error:', error.message);
        return { ok: false, reason: 'connection' };
      }
      if (!data || !data.success) {
        return { ok: false, reason: data?.reason === 'taken' ? 'taken' : 'invalid' };
      }
      return { ok: true };
    } catch (err) {
      console.error('signup unexpected failure:', err);
      return { ok: false, reason: 'connection' };
    }
  };

  const logout = () => {
    const prev = user;
    setUser(null);
    localStorage.removeItem(STORAGE_KEY);
    if (prev) {
      void logActivity({
        actor: prev,
        module: 'auth',
        action: 'logout',
        entityId: prev.id,
        summary: `${prev.display_name || prev.username} portal se logout hua.`,
      });
    }
  };const changePassword = async (oldPw: string, newPw: string): Promise<boolean> => {
    if (!user) return false;
    try {
      const { data, error } = await supabase.rpc('fn_change_password', {
        p_user_id: user.id, p_old: oldPw, p_new: newPw,
      });
      if (error) {
        console.error('changePassword RPC error:', error.message);
        return false;
      }
      if (data === true) {
        void logActivity({
          actor: user,
          module: 'auth',
          action: 'password_change',
          entityId: user.id,
          summary: `${user.display_name || user.username} ne apna password change kiya.`,
        });
      }
      return data === true;
    } catch (err) {
      console.error('changePassword unexpected failure:', err);
      return false;
    }
  };

  const updateProfile = async (displayName: string, avatarPath: string | null): Promise<boolean> => {
    if (!user) return false;
    try {
      const { data, error } = await supabase.rpc('fn_update_portal_profile', {
        p_user_id: user.id,
        p_display_name: displayName,
        p_avatar_path: avatarPath,
      });
      if (error) {
        console.error('updateProfile RPC error:', error.message);
        return false;
      }
      const saved = (data as { success?: boolean; user?: PortalUser } | null)?.user;
      if (!saved?.id) return false;
      setUser(saved);
      localStorage.setItem(STORAGE_KEY, JSON.stringify(saved));
      void logActivity({
        actor: saved,
        module: 'profile',
        action: 'profile_update',
        entityId: saved.id,
        summary: `${saved.display_name || saved.username} ne profile update kiya.`,
      });
      return true;
    } catch (err) {
      console.error('updateProfile unexpected failure:', err);
      return false;
    }
  };

  const adminResetPasswordVerified = async (adminCurrentPw: string, targetUsername: string, newPw: string): Promise<boolean> => {
    if (!user || user.role !== 'admin') return false;
    try {
      const { data, error } = await supabase.rpc('fn_admin_reset_password_verified', {
        p_admin_id: user.id,
        p_admin_current_password: adminCurrentPw,
        p_target_username: targetUsername,
        p_new_password: newPw,
      });
      if (error) {
        console.error('adminResetPasswordVerified RPC error:', error.message);
        return false;
      }
      if (data === true) {
        void logActivity({
          actor: user,
          module: 'portal-users',
          action: 'password_change',
          summary: `Admin ne ${targetUsername} ka password reset kiya.`,
        });
      }
      return data === true;
    } catch (err) {
      console.error('adminResetPasswordVerified unexpected failure:', err);
      return false;
    }
  };

  return (
    <AuthContext.Provider value={{ user, loading, login, signup, logout, changePassword, updateProfile, adminResetPasswordVerified }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}

export function isAdmin(user: PortalUser | null) {
  return user?.role === 'admin';
}