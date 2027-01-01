import { useEffect, useRef, useState } from 'react';
import {
  Instagram, Youtube, Twitter, MessageCircle,
  Lock, Mail, Eye, EyeOff, ArrowLeft, ArrowRight,
  CheckCircle2, Loader2, RefreshCw,
} from 'lucide-react';
import { useAuth } from '@/lib/auth';

type Mode = 'login' | 'signup';

const BURST_PARTICLES = Array.from({ length: 26 }, (_, i) => {
  const angle = (i / 26) * Math.PI * 2 + (i % 2) * 0.12;
  const dist = 85 + (i % 4) * 34;
  return {
    id: i,
    tx: `${Math.round(Math.cos(angle) * dist)}px`,
    ty: `${Math.round(Math.sin(angle) * dist)}px`,
    size: i % 3 === 0 ? 9 : i % 2 === 0 ? 6 : 4,
    delay: `${(i % 5) * 35}ms`,
    color: i % 3 === 0 ? '#34D399' : i % 2 === 0 ? '#FBBF24' : '#FEF3C7',
  };
});

const loginErrors: Record<string, string> = {
  invalid: 'Invalid username or password. Please try again.',
  connection: 'Unable to reach the server. Please try again in a moment.',
  config: 'Server configuration is missing on this deployment.',
  disabled: 'This account has been disabled. Contact your administrator.',
};

const signupErrors: Record<string, string> = {
  invalid: 'Enter a valid email address and a password of at least 6 characters.',
  taken: 'An account with this email already exists. Try signing in instead.',
  connection: 'Unable to reach the server. Please try again in a moment.',
  config: 'Server configuration is missing on this deployment.',
};

export default function LoginPage({
  logoUrl = '/assets/Mono_White_BG.jpeg',
  onBack,
  onSuccess,
}: {
  logoUrl?: string;
  onBack?: () => void;
  onSuccess?: () => void;
}) {
  const { login, signup } = useAuth();
  const [mode, setMode] = useState<Mode>('login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [showConfirmPass, setShowConfirmPass] = useState(false);
  const [remember, setRemember] = useState(false);
  const [notifyAdmin, setNotifyAdmin] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [unlocked, setUnlocked] = useState(false);
  const [burstKey, setBurstKey] = useState(0);
  const [phase, setPhase] = useState<'idle' | 'out' | 'in'>('idle');
  const pendingMode = useRef<Mode>('login');
  const flipping = phase !== 'idle';

  const startFlip = (next: Mode) => {
    if (flipping || busy || unlocked) return;
    setError(''); setNotice('');
    pendingMode.current = next;
    setPhase('out');
  };

  useEffect(() => {
    if (phase !== 'out') return;
    const t = setTimeout(() => { setMode(pendingMode.current); setPhase('in'); }, 260);
    return () => clearTimeout(t);
  }, [phase]);

  useEffect(() => {
    if (phase !== 'in') return;
    const t = setTimeout(() => setPhase('idle'), 340);
    return () => clearTimeout(t);
  }, [phase]);

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy || unlocked) return;
    setBusy(true); setError(''); setNotice('');
    const result = await login(username.trim(), password);
    setBusy(false);
    if (!result.ok) { setError(loginErrors[result.reason] || loginErrors.invalid); return; }
    setUnlocked(true);
    setBurstKey((k) => k + 1);
    setTimeout(() => onSuccess?.(), 1150);
  };

  const handleSignUp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy || unlocked) return;
    setError(''); setNotice('');
    if (password !== confirmPassword) { setError('Passwords do not match.'); return; }
    setBusy(true);
    const result = await signup(username.trim(), password);
    setBusy(false);
    if (!result.ok) { setError(signupErrors[result.reason] || signupErrors.invalid); return; }
    setUsername(''); setPassword(''); setConfirmPassword('');
    setNotice('Account created. Sign in with your new credentials.');
    startFlip('login');
  };

  const cardMotion = phase === 'out' ? 'opacity-0 -translate-y-3 scale-[0.97]' : 'opacity-100 translate-y-0 scale-100';
return (
    <div className="relative min-h-screen overflow-hidden bg-[#0B171D] text-slate-100 flex flex-col justify-between px-4 py-8">
      <div className="pointer-events-none absolute -top-28 -right-24 h-80 w-80 rounded-full bg-amber-400/15 blur-3xl animate-pulse" />
      <div className="pointer-events-none absolute -bottom-32 -left-24 h-96 w-96 rounded-full bg-amber-500/10 blur-3xl" />
      <style>{`
        @keyframes lpEnter { from { opacity: 0; transform: translateY(18px) scale(0.985); } to { opacity: 1; transform: translateY(0) scale(1); } }
        @keyframes lpSweep { 0% { transform: translateX(-120%); } 100% { transform: translateX(220%); } }
        @keyframes lpBurst {
          0% { opacity: 1; transform: translate(-50%, -50%) scale(0.4); }
          70% { opacity: 1; }
          100% { opacity: 0; transform: translate(calc(-50% + var(--tx)), calc(-50% + var(--ty))) scale(0.15); }
        }
        @keyframes lpShockwave {
          0% { opacity: 0.9; transform: scale(0.55); }
          100% { opacity: 0; transform: scale(1.65); }
        }
        @keyframes lpFlash {
          0% { opacity: 0.7; }
          100% { opacity: 0; }
        }
        .lp-enter { animation: lpEnter 0.5s cubic-bezier(0.22, 1, 0.36, 1) both; }
        .lp-sweep::after { content: ''; position: absolute; inset: 0; width: 45%; background: linear-gradient(90deg, transparent, rgba(255,255,255,0.42), transparent); animation: lpSweep 1.05s ease-in-out infinite; }
        .lp-particle { position: absolute; left: 50%; top: 50%; border-radius: 9999px; animation: lpBurst 920ms cubic-bezier(0.16, 1, 0.3, 1) forwards; }
        .lp-shockwave { position: absolute; inset: -18px; border-radius: 36px; border: 2px solid rgba(52, 211, 153, 0.85); animation: lpShockwave 900ms cubic-bezier(0.16, 1, 0.3, 1) forwards; }
        .lp-flash { position: absolute; inset: 0; background: radial-gradient(circle at center, rgba(251, 191, 36, 0.35), rgba(52, 211, 153, 0.18) 55%, transparent 75%); animation: lpFlash 750ms ease-out forwards; }
      `}</style>
      <div className="relative z-10 max-w-md w-full mx-auto">
        <div className="flex items-center justify-between mb-6">
          <div className="flex items-center gap-3">
            <img src={logoUrl} alt="Aura Stone" className="w-10 h-10 rounded-xl object-cover ring-1 ring-amber-300/35 shadow-lg" />
            <div>
              <p className="font-semibold tracking-[0.16em] text-sm text-white">AURA STONE</p>
              <p className="text-[10px] uppercase tracking-[0.22em] text-amber-300/85">Dubai · Contracting</p>
            </div>
          </div>
          {onBack && (
            <button type="button" onClick={onBack} className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-300 hover:text-amber-300 transition-colors">
              <ArrowLeft size={14} /> Website
            </button>
          )}
        </div>
        <div className="text-center mb-5">
          <p className="text-xs font-semibold uppercase tracking-[0.24em] text-amber-300">Staff Portal</p>
          <p className="text-xs text-slate-400 mt-1">Authorized Personnel Only</p>
        </div>
        <div className="relative">
          {unlocked && (
            <div key={burstKey} className="pointer-events-none absolute inset-0 z-30 overflow-visible">
              <div className="lp-shockwave" />
              {BURST_PARTICLES.map((p) => (
                <span
                  key={p.id}
                  className="lp-particle"
                  style={{
                    width: p.size,
                    height: p.size,
                    backgroundColor: p.color,
                    boxShadow: `0 0 12px ${p.color}`,
                    animationDelay: p.delay,
                    ['--tx' as string]: p.tx,
                    ['--ty' as string]: p.ty,
                  }}
                />
              ))}
            </div>
          )}
          <div className={`lp-enter relative overflow-hidden rounded-3xl bg-white/[0.06] backdrop-blur-xl border p-6 sm:p-8 shadow-[0_20px_70px_rgba(0,0,0,0.55)] transition-all duration-300 ${cardMotion} ${unlocked ? 'border-emerald-400/75 shadow-[0_0_65px_rgba(52,211,153,0.35)] scale-[1.02]' : 'border-amber-300/35'}`}>
            {unlocked && <div key={`flash-${burstKey}`} className="pointer-events-none lp-flash z-20" />}
            <div className="relative z-10 flex flex-col items-center text-center mb-5">
              <div className={`h-12 w-12 rounded-2xl border flex items-center justify-center transition-all duration-300 ${unlocked ? 'bg-emerald-400/20 border-emerald-300/60 text-emerald-300 scale-110' : 'bg-amber-400/15 border-amber-300/35 text-amber-300'}`}>
                {unlocked ? <CheckCircle2 size={24} /> : <Lock size={22} />}
              </div>
              <h1 className="text-2xl font-semibold text-white mt-3">{unlocked ? 'Access Granted' : mode === 'login' ? 'Staff Login' : 'Create Account'}</h1>
              <p className="text-xs sm:text-sm text-slate-300/80 mt-1">{unlocked ? 'Opening your dashboard...' : mode === 'login' ? 'Sign in to access your dashboard' : 'Register with your staff email'}</p>
            </div>
            {error && <div className="relative z-10 mb-4 rounded-xl border border-rose-400/40 bg-rose-500/15 px-3.5 py-2.5 text-xs text-rose-200">{error}</div>}
            {notice && !flipping && <div className="relative z-10 mb-4 rounded-xl border border-emerald-400/40 bg-emerald-500/15 px-3.5 py-2.5 text-xs text-emerald-200">{notice}</div>}
            {mode === 'login' ? (
              <form className="relative z-10 space-y-3.5" onSubmit={handleSignIn}>
                <div className="flex items-center gap-2.5 rounded-xl bg-white/[0.07] border border-amber-200/30 px-3.5 py-3 focus-within:border-amber-300 focus-within:ring-2 focus-within:ring-amber-400/20 transition-all">
                  <Mail size={16} className="text-amber-300/90 shrink-0" />
                  <input type="text" placeholder="Username or Email" value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" disabled={busy || unlocked} required className="w-full bg-transparent text-sm text-white placeholder:text-slate-400 focus:outline-none" />
                </div>
                <div className="flex items-center gap-2.5 rounded-xl bg-white/[0.07] border border-white/15 px-3.5 py-3 focus-within:border-amber-300 focus-within:ring-2 focus-within:ring-amber-400/20 transition-all">
                  <Lock size={16} className="text-amber-300/80 shrink-0" />
                  <input type={showPass ? 'text' : 'password'} placeholder="Password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" disabled={busy || unlocked} required className="w-full bg-transparent text-sm text-white placeholder:text-slate-400 focus:outline-none" />
                  <button type="button" onClick={() => setShowPass((v) => !v)} className="text-slate-400 hover:text-white transition-colors" aria-label="Toggle password visibility">{showPass ? <EyeOff size={16} /> : <Eye size={16} />}</button>
                </div>
                <div className="flex items-center justify-between text-xs text-slate-300 pt-0.5">
                  <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                    <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} className="rounded border-white/25 bg-white/10 text-amber-400 focus:ring-amber-400/40" />
                    <span>Remember me</span>
                  </label>
                  <button type="button" role="switch" aria-checked={notifyAdmin} aria-label="Notify admin" onClick={() => setNotifyAdmin((v) => !v)} className={`relative h-5 w-10 rounded-full transition-colors ${notifyAdmin ? 'bg-amber-400' : 'bg-white/20'}`}>
                    <span className={`block h-4 w-4 rounded-full bg-[#0B171D] transition-transform ${notifyAdmin ? 'translate-x-5' : 'translate-x-0.5'}`} />
                  </button>
                </div>
                <button type="submit" disabled={busy || unlocked} className={`relative overflow-hidden w-full py-3.5 rounded-xl font-semibold text-sm tracking-wide flex items-center justify-center gap-2 transition-all active:scale-[0.98] ${unlocked ? 'bg-emerald-400 text-[#0B171D]' : 'bg-gradient-to-r from-amber-400 to-amber-500 hover:brightness-110 text-[#0B171D] shadow-lg shadow-amber-500/20'} ${busy ? 'lp-sweep' : ''}`}>
                  {unlocked ? <><CheckCircle2 size={17} /> Verified</> : busy ? <><Loader2 size={17} className="animate-spin" /> Signing In...</> : <>Sign In to Portal <ArrowRight size={17} /></>}
                </button>
                <button type="button" onClick={() => startFlip('signup')} className="w-full pt-1 text-xs font-medium text-amber-300 hover:underline inline-flex items-center justify-center gap-1.5"><RefreshCw size={13} /> Create an account</button>
              </form>
            ) : (
              <form className="relative z-10 space-y-3.5" onSubmit={handleSignUp}>
                <div className="flex items-center gap-2.5 rounded-xl bg-white/[0.07] border border-amber-200/30 px-3.5 py-3 focus-within:border-amber-300 focus-within:ring-2 focus-within:ring-amber-400/20 transition-all">
                  <Mail size={16} className="text-amber-300/90 shrink-0" />
                  <input type="email" placeholder="Email" value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="email" disabled={busy || unlocked} required className="w-full bg-transparent text-sm text-white placeholder:text-slate-400 focus:outline-none" />
                </div>
                <div className="flex items-center gap-2.5 rounded-xl bg-white/[0.07] border border-white/15 px-3.5 py-3 focus-within:border-amber-300 focus-within:ring-2 focus-within:ring-amber-400/20 transition-all">
                  <Lock size={16} className="text-amber-300/80 shrink-0" />
                  <input type={showPass ? 'text' : 'password'} placeholder="Password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" disabled={busy || unlocked} required className="w-full bg-transparent text-sm text-white placeholder:text-slate-400 focus:outline-none" />
                  <button type="button" onClick={() => setShowPass((v) => !v)} className="text-slate-400 hover:text-white transition-colors" aria-label="Toggle password visibility">{showPass ? <EyeOff size={16} /> : <Eye size={16} />}</button>
                </div>
                <div className="flex items-center gap-2.5 rounded-xl bg-white/[0.07] border border-white/15 px-3.5 py-3 focus-within:border-amber-300 focus-within:ring-2 focus-within:ring-amber-400/20 transition-all">
                  <Lock size={16} className="text-amber-300/80 shrink-0" />
                  <input type={showConfirmPass ? 'text' : 'password'} placeholder="Confirm Password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} autoComplete="new-password" disabled={busy || unlocked} required className="w-full bg-transparent text-sm text-white placeholder:text-slate-400 focus:outline-none" />
                  <button type="button" onClick={() => setShowConfirmPass((v) => !v)} className="text-slate-400 hover:text-white transition-colors" aria-label="Toggle confirm password visibility">{showConfirmPass ? <EyeOff size={16} /> : <Eye size={16} />}</button>
                </div>
                <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer select-none">
                  <input type="checkbox" checked={notifyAdmin} onChange={(e) => setNotifyAdmin(e.target.checked)} className="rounded border-white/25 bg-white/10 text-amber-400 focus:ring-amber-400/40" />
                  <span>Notify admin</span>
                </label>
                <button type="submit" disabled={busy || unlocked} className={`relative overflow-hidden w-full py-3.5 rounded-xl font-semibold text-sm tracking-wide flex items-center justify-center gap-2 transition-all active:scale-[0.98] bg-gradient-to-r from-amber-400 to-amber-500 hover:brightness-110 text-[#0B171D] shadow-lg shadow-amber-500/20 ${busy ? 'lp-sweep' : ''}`}>
                  {busy ? <><Loader2 size={17} className="animate-spin" /> Creating Account...</> : <>Create Account <ArrowRight size={17} /></>}
                </button>
                <button type="button" onClick={() => startFlip('login')} className="w-full pt-1 text-xs font-medium text-amber-300 hover:underline inline-flex items-center justify-center gap-1.5"><RefreshCw size={13} /> Already have an account?</button>
              </form>
            )}
          </div>
        </div>
        <div className="mt-6 flex items-center justify-center gap-4 text-amber-300/85">
          <a className="p-2 rounded-full bg-white/[0.04] border border-white/10 hover:border-amber-300/50 hover:text-amber-300 transition-colors" href="https://instagram.com" target="_blank" rel="noreferrer" aria-label="Instagram"><Instagram size={16} /></a>
          <a className="p-2 rounded-full bg-white/[0.04] border border-white/10 hover:border-amber-300/50 hover:text-amber-300 transition-colors" href="https://youtube.com" target="_blank" rel="noreferrer" aria-label="YouTube"><Youtube size={16} /></a>
          <a className="p-2 rounded-full bg-white/[0.04] border border-white/10 hover:border-amber-300/50 hover:text-amber-300 transition-colors" href="https://twitter.com" target="_blank" rel="noreferrer" aria-label="Twitter"><Twitter size={16} /></a>
          <a className="p-2 rounded-full bg-white/[0.04] border border-white/10 hover:border-amber-300/50 hover:text-amber-300 transition-colors" href="https://discord.com" target="_blank" rel="noreferrer" aria-label="Discord"><MessageCircle size={16} /></a>
        </div>
      </div>
      <footer className="relative z-10 text-center text-xs text-slate-400 mt-8">&copy; {new Date().getFullYear()} Aura Stone Contracting</footer>
    </div>
  );
}  