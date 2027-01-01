import { Languages } from 'lucide-react';
import type { TypingMode } from '@/lib/urduPhonetic';

type Props = { mode: TypingMode; onCycle: () => void; className?: string };

const LABELS: Record<TypingMode, string> = { ur: 'اردو', ar: 'عربي', en: 'EN' };

const TITLES: Record<TypingMode, string> = {
  ur: 'Urdu phonetic typing: type in English letters (aap ka kaam) and they become اردو script. A native keyboard still works. Click for Arabic.',
  ar: 'Arabic phonetic typing: type in English letters (company, muhammad) and they become عربي script. Click for direct English typing.',
  en: 'Direct English typing: this box takes plain English letters, kept right-aligned. Click to go back to Urdu phonetic.',
};

/*
 * The typing-mode pill that sits inside an RTL field. One click cycles
 * اردو -> عربي -> EN -> اردو. The field stays right-to-left and right-aligned
 * in all three modes; only the script the letters become changes.
 */
export default function PhoneticToggle({ mode, onCycle, className = '' }: Props) {
  return (
    <button
      type="button"
      onMouseDown={(e) => e.preventDefault()}
      onClick={onCycle}
      aria-pressed={mode !== 'en'}
      aria-label="Typing mode"
      title={TITLES[mode]}
      className={`urdu-phonetic-toggle inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-1 text-[11px] font-medium leading-none transition-colors is-${mode} ${className}`}
    >
      <Languages size={12} />
      {LABELS[mode]}
    </button>
  );
}
