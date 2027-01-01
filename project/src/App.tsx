import { useState, useEffect, useCallback } from 'react';
import { ShieldAlert } from 'lucide-react';
import { AuthProvider, useAuth } from '@/lib/auth';
import { canAccessPage, firstAllowedPage } from '@/lib/permissions';
import { I18nProvider } from '@/i18n';
import Layout, { type Page } from '@/components/Layout';
import LoginPage from '@/components/auth/LoginPage';
import Dashboard from '@/pages/Dashboard';
import NonAdminDashboard from '@/pages/NonAdminDashboard';
import Employees from '@/pages/Employees';
import Attendance from '@/pages/Attendance';
import Projects from '@/pages/Projects';
import Payments from '@/pages/Payments';
import Inventory from '@/pages/Inventory';
import Expenses from '@/pages/Expenses';
import QuoteRequests from '@/pages/QuoteRequests';
import WebsiteSettings from '@/pages/WebsiteSettings';
import SocialMediaSettings from '@/pages/SocialMediaSettings';
import Settings from '@/pages/Settings';
import Showcase from '@/pages/Showcase';
import SupervisorBills from '@/pages/SupervisorBills';
import SharedBills from '@/pages/SharedBills';
import BillInbox from '@/pages/BillInbox';
import PortalUsers from '@/pages/PortalUsers';
import ActivityLog from '@/pages/ActivityLog';
import Transport from '@/pages/Transport';
import VehicleLog from '@/pages/VehicleLog';
import VoiceProofs from '@/pages/VoiceProofs';
import PettyCash from '@/components/PettyCash';
import Documents from '@/pages/Documents';
import VoucherVault from '@/pages/VoucherVault';
import SignPage from '@/pages/SignPage';

type Route = 'showcase' | 'portal' | 'sign';

function getSignToken(): string | null {
  const match = /^#\/sign\/(.+)$/.exec(window.location.hash);
  return match ? match[1] : null;
}

const NAV_ORDER: Page[] = [
  'dashboard', 'attendance', 'supervisor-bills', 'shared-bills', 'employees', 'projects', 'payments', 'inventory',
  'transport', 'vehicle-log', 'voice-proofs', 'petty-cash', 'documents', 'voucher-vault', 'expenses', 'bill-inbox', 'quotes', 'website',
  'social-media', 'portal-users', 'activity-log', 'settings',
];

function getRouteFromHash(): Route {
  if (getSignToken()) return 'sign';
  return window.location.hash === '#/login' ? 'portal' : 'showcase';
}function Portal({ onExit }: { onExit: () => void }) {
  const { user, loading } = useAuth();
  const [page, setPage] = useState<Page>('dashboard');

  // Everyone lands on the dashboard.
  useEffect(() => {
    if (!user) return;
    setPage('dashboard');
  }, [user?.id, user?.role]);

  if (loading) {
    return (
      <div className="portal-canvas min-h-screen flex items-center justify-center">
        <div className="w-10 h-10 border-2 border-amber-400 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (!user) {
    return (
      <LoginPage
        onBack={onExit}
        onSuccess={() => {
          setPage('dashboard');
        }}
      />
    );
  }

  if (page === 'activity-log' && user.role !== 'admin') {
    return (
      <Layout current={page} onNavigate={setPage} onExitPortal={onExit}>
        <div className="glass bg-white/[0.055] rounded-2xl border border-white/10 p-8 text-center">
          <ShieldAlert size={28} className="mx-auto text-amber-300" />
          <h2 className="mt-3 text-lg font-bold text-slate-100">Admin Only</h2>
          <p className="mt-1 text-sm text-slate-400">Activity Log sirf admin ke liye available hai.</p>
        </div>
      </Layout>
    );
  }

  const permitted = page === 'activity-log' ? user.role === 'admin' : canAccessPage(user, page);
  if (!permitted) {
    const next = firstAllowedPage(user, NAV_ORDER);
    if (next !== page) { setPage(next); return null; }
    return (
      <Layout current={page} onNavigate={setPage} onExitPortal={onExit}>
        <div className="glass bg-white/[0.055] rounded-2xl border border-white/10 p-8 text-center">
          <ShieldAlert size={28} className="mx-auto text-amber-300" />
          <h2 className="mt-3 text-lg font-bold text-slate-100">No pages assigned</h2>
          <p className="mt-1 text-sm text-slate-400">Your administrator has not given this account access to any page yet. Please contact them.</p>
        </div>
      </Layout>
    );
  }

  const render = () => {
    switch (page) {
      case 'dashboard': return user.role === 'admin'
        ? <Dashboard onNavigate={(p) => setPage(p as Page)} />
        : <NonAdminDashboard onNavigate={(p) => setPage(p as Page)} />;
      case 'employees': return <Employees />;
      case 'attendance': return <Attendance userRole={user.role} />;
      case 'projects': return <Projects />;
      case 'payments': return <Payments />;
      case 'inventory': return <Inventory userRole={user.role} />;
      case 'expenses': return <Expenses />;
      case 'quotes': return <QuoteRequests />;
      case 'website': return <WebsiteSettings />;
      case 'social-media': return <SocialMediaSettings />;
      case 'settings': return <Settings user={user} onNavigate={(p) => setPage(p as Page)} />;
      case 'portal-users': return <PortalUsers />;
      case 'activity-log': return <ActivityLog />;
      case 'supervisor-bills': return <SupervisorBills />;
      case 'shared-bills': return <SharedBills />;
      case 'bill-inbox': return <BillInbox />;
      case 'transport': return <Transport />;
      case 'vehicle-log': return <VehicleLog />;
      case 'voice-proofs': return <VoiceProofs />;
      case 'petty-cash': return <PettyCash />;
      case 'documents': return <Documents />;
      case 'voucher-vault': return <VoucherVault />;
    }
  };

  return (
    <Layout current={page} onNavigate={setPage} onExitPortal={onExit}>
      {render()}
    </Layout>
  );
}export default function App() {
  const [route, setRoute] = useState<Route>(getRouteFromHash);
  const [signToken, setSignToken] = useState<string | null>(getSignToken);

  useEffect(() => {
    const onHashChange = () => {
      setRoute(getRouteFromHash());
      setSignToken(getSignToken());
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const enterPortal = useCallback(() => {
    window.location.hash = '#/login';
  }, []);

  const exitToShowcase = useCallback(() => {
    window.location.hash = '';
  }, []);

  return (
    <I18nProvider>
      <AuthProvider>
        {route === 'sign' && signToken ? (
          <SignPage token={signToken} />
        ) : route === 'showcase' ? (
          <Showcase onPortalLogin={enterPortal} />
        ) : (
          <Portal onExit={exitToShowcase} />
        )}
      </AuthProvider>
    </I18nProvider>
  );
}