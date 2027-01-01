import { Languages, Globe } from 'lucide-react';
import { useI18n, type Language } from '@/i18n';

const OPTIONS: { code: Language; label: string }[] = [
  { code: 'en', label: 'English' },
  { code: 'ur', label: 'اردو' },
  { code: 'ar', label: 'العربية' },
];

export default function LanguageSwitcher({
  variant = 'dark',
  className = '',
}: {
  variant?: 'dark' | 'light';
  className?: string;
}) {
  const { language, setLanguage } = useI18n();
  void variant;

  return (
    <div className={`inline-flex items-center gap-1 rounded-2xl p-1 clay-sunken ${className}`}>
      {OPTIONS.map((opt) => {
        const active = language === opt.code;
        return (
          <button
            key={opt.code}
            type="button"
            onClick={() => setLanguage(opt.code)}
            className={`px-2.5 py-1.5 rounded-xl text-xs font-semibold transition-all whitespace-nowrap active:scale-[0.96] ${
              active
                ? 'bg-gradient-to-b from-amber-400 to-amber-600 text-white border border-amber-300/50 shadow-glow-sm'
                : 'text-slate-400 hover:text-white hover:bg-white/10 border border-transparent'
            }`}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

export function CompactLanguageSwitcher() {
  const { language, setLanguage } = useI18n();
  const next: Language = language === 'en' ? 'ur' : language === 'ur' ? 'ar' : 'en';
  const label = language === 'en' ? 'EN' : language === 'ur' ? 'اردو' : 'العربية';

  return (
    <button
      type="button"
      onClick={() => setLanguage(next)}
      className="flex items-center gap-1.5 px-2 py-1.5 rounded-xl text-slate-300 hover:text-white hover:bg-white/10 active:scale-[0.96] transition-all"
      aria-label="Switch language"
    >
      <Languages size={17} />
      <span className="text-xs font-semibold">{label}</span>
    </button>
  );
}

export function LanguageIconOnly({ className = 'text-slate-300' }: { className?: string }) {
  const { language, setLanguage } = useI18n();
  const next: Language = language === 'en' ? 'ur' : language === 'ur' ? 'ar' : 'en';
  return (
    <button
      type="button"
      onClick={() => setLanguage(next)}
      className={`p-1.5 rounded-xl hover:bg-white/10 active:scale-[0.94] transition-all ${className}`}
      aria-label="Switch language"
    >
      <Globe size={18} />
    </button>
  );
}
