type Props = {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
};

export default function SectionToggle({ label, checked, onChange }: Props) {
  return (
    <label className="flex cursor-pointer select-none items-center gap-2 text-xs font-medium text-slate-300 hover:text-slate-100">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="h-4 w-4 accent-amber-400"
      />
      <span>{label}</span>
    </label>
  );
}
