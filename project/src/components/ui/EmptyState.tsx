import type { LucideIcon } from 'lucide-react';

type EmptyStateProps = {
  icon: LucideIcon;
  title: string;
  message: string;
};

export default function EmptyState({ icon: Icon, title, message }: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center justify-center py-16 text-center animate-fadeUp">
      <div className="icon-tile relative mb-4 h-16 w-16 rounded-3xl">
        <span className="absolute inset-0 rounded-3xl bg-amber-500/20 blur-xl animate-pulse-glow" aria-hidden="true" />
        <Icon size={28} className="relative text-amber-300" />
      </div>
      <h3 className="text-base font-bold text-white">{title}</h3>
      <p className="text-sm text-slate-400 mt-1 max-w-sm">{message}</p>
    </div>
  );
}
