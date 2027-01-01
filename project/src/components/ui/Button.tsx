import { Loader2 } from 'lucide-react';

type ButtonProps = {
  children?: React.ReactNode;
  onClick?: () => void;
  type?: 'button' | 'submit' | 'reset';
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost' | 'success';
  size?: 'sm' | 'md';
  icon?: React.ReactNode;
  loading?: boolean;
  disabled?: boolean;
  className?: string;
};

const variants = {
  primary:
    'bg-gradient-to-b from-amber-400 to-amber-600 text-white border border-amber-300/50 shadow-glow-amber hover:brightness-110',
  secondary: 'glass-soft text-slate-200 border border-white/10 hover:bg-white/[0.07]',
  danger:
    'bg-gradient-to-b from-rose-500 to-rose-700 text-white border border-rose-400/40 shadow-glow-sm hover:brightness-110',
  ghost: 'text-slate-300 border border-transparent hover:text-white hover:bg-white/10',
  success:
    'bg-gradient-to-b from-emerald-500 to-emerald-700 text-white border border-emerald-400/40 shadow-glow-sm hover:brightness-110',
};

const sizes = { sm: 'px-3 py-1.5 text-xs', md: 'px-4 py-2 text-sm' };

export default function Button({
  children,
  onClick,
  type = 'button',
  variant = 'primary',
  size = 'md',
  icon,
  loading,
  disabled,
  className = '',
}: ButtonProps) {
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled || loading}
      className={`group relative inline-flex items-center justify-center gap-2 overflow-hidden rounded-xl font-semibold transition-all duration-200 hover:-translate-y-0.5 active:translate-y-0 active:scale-[0.97] focus-visible:ring-2 focus-visible:ring-amber-400/50 focus-visible:ring-offset-0 disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:translate-y-0 ${variants[variant]} ${sizes[size]} ${className}`}
    >
      {loading ? <Loader2 size={16} className="animate-spin" /> : icon}
      {children}
    </button>
  );
}
