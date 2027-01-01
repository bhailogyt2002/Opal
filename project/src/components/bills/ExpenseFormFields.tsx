import { Plus, X } from 'lucide-react';
import { expenseCategoryLabels } from '@/lib/expenseCategories';
import type { ExpenseLine } from '@/lib/supabase';
import { Field, Input, Select, Textarea } from '@/components/ui/FormField';
import DateField from '@/components/ui/DateField';
import { useI18n } from '@/i18n';

export type { ExpenseLine };
export type LineRow = { item: string; size: string; unit: string; boxes: string; per_box: string };

export const SIZE_UNITS = ['mm', 'cm', 'm', 'inch'];
export const emptyLine = (): LineRow => ({ item: 'Angle', size: '', unit: 'cm', boxes: '', per_box: '' });

/** Drums are counted per piece, so drum-sized items skip the size/unit row. */
export const DRUM_ITEMS = ['glue', 'hardner', 'hardener'];
export const rowTotal = (r: LineRow) => (Number(r.boxes) || 0) * (Number(r.per_box) || 0);

export type ExpenseFormState = {
  expense_date: string;
  category: string;
  amount: string;
  currency: string;
  payee: string;
  notes: string;
  attachment_path: string;
  items: LineRow[];
};

export const emptyExpenseForm = (): ExpenseFormState => ({
  expense_date: new Date().toISOString().slice(0, 10),
  category: 'miscellaneous',
  amount: '',
  currency: 'AED',
  payee: '',
  notes: '',
  attachment_path: '',
  items: [],
});

type Props = {
  form: ExpenseFormState;
  onChange: (next: ExpenseFormState) => void;
  recentSizes?: ExpenseLine[];
  knownItems?: string[];
  categories?: Record<string, string>;
  idPrefix?: string;
};

/**
 * The shared expense form body. Used by the project expense modal, the Expenses
 * page and the supervisor bill submission so all three stay identical.
 */
export default function ExpenseFormFields({ form, onChange, recentSizes = [], knownItems = [], categories = expenseCategoryLabels, idPrefix = 'exp' }: Props) {
  const { t } = useI18n();
  const patch = (p: Partial<ExpenseFormState>) => onChange({ ...form, ...p });

  const updateLine = (idx: number, p: Partial<LineRow>) =>
    onChange({ ...form, items: form.items.map((r, i) => (i === idx ? { ...r, ...p } : r)) });
  const addLine = () => onChange({ ...form, items: [emptyLine(), ...form.items] });
  const removeLine = (idx: number) => onChange({ ...form, items: form.items.filter((_, i) => i !== idx) });

  const items = knownItems.length ? knownItems : ['Angle', 'Glue', 'Hardner'];
  const listId = `${idPrefix}-item-names`;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3">
        <Field label={t('exp.date')}>
          <DateField value={form.expense_date} onChange={(v) => patch({ expense_date: v })} />
        </Field>
        <Field label={t('exp.category')}>
          <Select value={form.category} onChange={(e) => patch({ category: e.target.value })}>
            {Object.entries(categories).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </Select>
        </Field>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <Field label={t('exp.amount')}>
          <Input type="number" min="0" step="0.01" value={form.amount} onChange={(e) => patch({ amount: e.target.value })} placeholder="0.00" />
        </Field>
        <Field label={t('exp.currency')}>
          <Select value={form.currency} onChange={(e) => patch({ currency: e.target.value })}>
            <option value="AED">AED</option>
          </Select>
        </Field>
      </div>

      <Field label={t('exp.payeeVendor')}>
        <Input value={form.payee} onChange={(e) => patch({ payee: e.target.value })} placeholder={t('exp.payeeVendor')} />
      </Field>

      <Field label={t('exp.description')}>
        <Textarea rows={2} value={form.notes} onChange={(e) => patch({ notes: e.target.value })} placeholder={t('exp.descriptionPlaceholder')} />
      </Field>

      {form.category === 'material_purchase' && (
        <div className="pt-3 border-t border-white/10 space-y-3">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-slate-400 uppercase tracking-wide">{t('exp.itemsSizes')}</p>
            <button type="button" onClick={addLine} className="flex items-center gap-1 text-xs font-medium text-amber-300 hover:text-amber-200">
              <Plus size={14} /> {t('exp.addItem')}
            </button>
          </div>
          <datalist id={listId}>
            {items.map((n) => <option key={n} value={n} />)}
          </datalist>
          {form.items.length === 0 && <p className="text-xs text-slate-400">{t('exp.noItems')}</p>}
          {form.items.map((row, idx) => {
            const isDrum = DRUM_ITEMS.includes(row.item.trim().toLowerCase());
            return (
            <div key={idx} className="rounded-xl border border-white/10 p-3 space-y-3">
              <div className="flex items-center gap-2">
                <div className="flex-1">
                  <Input list={listId} value={row.item} onChange={(e) => updateLine(idx, { item: e.target.value })} placeholder="Item e.g. Angle, Glue, Hardner" />
                </div>
                <button type="button" onClick={() => removeLine(idx)} aria-label="Remove item" className="p-2 rounded-lg text-red-400 hover:bg-red-500/15 transition-colors">
                  <X size={14} />
                </button>
              </div>
              {!isDrum && (
              <div className="grid grid-cols-2 gap-3">
                <Field label={t('exp.size')}><Input type="number" step="any" min="0" value={row.size} onChange={(e) => updateLine(idx, { size: e.target.value })} placeholder="e.g. 3" /></Field>
                <Field label={t('exp.unit')}>
                  <Select value={row.unit} onChange={(e) => updateLine(idx, { unit: e.target.value })}>
                    {SIZE_UNITS.map((u) => <option key={u} value={u}>{u}</option>)}
                  </Select>
                </Field>
              </div>
              )}
              {recentSizes.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {recentSizes.map((l) => {
                    const active = row.size === String(l.size) && row.unit === l.unit;
                    return (
                      <button
                        key={`${l.size}|${l.unit}`}
                        type="button"
                        onClick={() => updateLine(idx, { size: String(l.size), unit: l.unit })}
                        className={`px-2.5 py-1 text-xs rounded-full border transition-colors ${active ? 'bg-amber-500/20 border-amber-400 text-amber-200' : 'border-white/10 text-slate-400 hover:bg-white/[0.06]'}`}
                      >
                        {l.size} {l.unit}
                      </button>
                    );
                  })}
                </div>
              )}
              <div className="grid grid-cols-3 gap-3">
                <Field label={isDrum ? t('exp.drums') : t('exp.boxes')}><Input type="number" min="0" value={row.boxes} onChange={(e) => updateLine(idx, { boxes: e.target.value })} placeholder="0" /></Field>
                <Field label={isDrum ? t('exp.pcsPerDrum') : t('exp.pcsPerBox')}><Input type="number" min="0" value={row.per_box} onChange={(e) => updateLine(idx, { per_box: e.target.value })} placeholder="0" /></Field>
                <Field label={t('exp.totalPcs')}>
                  <div className="px-3 py-2.5 rounded-xl bg-white/[0.03] text-sm font-semibold text-slate-200">{rowTotal(row)}</div>
                </Field>
              </div>
            </div>
            );
          })}
          {form.items.length > 1 && (
            <p className="text-xs text-slate-400 text-right">
              {t('exp.grandTotal')} <span className="font-semibold text-slate-200">{form.items.reduce((a, r) => a + rowTotal(r), 0)} {t('exp.pcs')}</span>
            </p>
          )}
        </div>
      )}
    </div>
  );
}

/** Turns the form's line rows into the stored `items` payload. */
export function linesToItems(form: ExpenseFormState): ExpenseLine[] {
  if (form.category !== 'material_purchase') return [];
  return form.items
    .filter((r) => r.size || r.boxes || r.per_box)
    .map((r) => ({
      item: r.item.trim(),
      size: Number(r.size) || 0,
      unit: r.unit as ExpenseLine['unit'],
      boxes: Number(r.boxes) || 0,
      pcs_per_box: Number(r.per_box) || 0,
    }));
}

export function itemsToLines(items: ExpenseLine[] | null | undefined): LineRow[] {
  return (items ?? []).map((l) => ({
    item: l.item, size: l.size ? String(l.size) : '', unit: l.unit, boxes: String(l.boxes), per_box: String(l.pcs_per_box),
  }));
}
