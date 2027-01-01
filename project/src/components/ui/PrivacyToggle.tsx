import { Eye, EyeOff } from 'lucide-react';

export const HIDDEN_AMOUNT = '••••••';

type Props = {
  visible: boolean;
  onToggle: () => void;
};

export default function PrivacyToggle({ visible, onToggle }: Props) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-label={visible ? 'Hide amounts' : 'Show amounts'}
      title={visible ? 'Hide amounts' : 'Show amounts'}
      className="icon-tile p-2.5 text-slate-300 hover:text-white active:scale-[0.94] transition-all"
    >
      {visible ? <EyeOff size={16} /> : <Eye size={16} />}
    </button>
  );
}
