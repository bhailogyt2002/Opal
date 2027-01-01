export const expenseCategoryLabels: Record<string, string> = {
  fuel: 'Fuel', material_purchase: 'Material Purchase', site_expenses: 'Site Expenses',
  tea_food: 'Tea / Food', miscellaneous: 'Miscellaneous',
};

export const expenseCategoryColors: Record<string, string> = {
  fuel: 'bg-red-500/10 text-red-300', material_purchase: 'bg-blue-500/10 text-blue-300',
  site_expenses: 'bg-amber-500/10 text-amber-300', tea_food: 'bg-orange-500/10 text-orange-300',
  miscellaneous: 'bg-white/[0.03] text-slate-200',
  salary: 'bg-emerald-500/10 text-emerald-300', maintenance: 'bg-cyan-500/10 text-cyan-300',
  payments_out: 'bg-rose-500/10 text-rose-300',
};

/** Labels for the extra sources that roll up into the all-over expense view. */
export const extraSourceLabels: Record<string, string> = {
  salary: 'Salary',
  fuel: 'Petrol / Fuel',
  maintenance: 'Vehicle Maintenance',
  payments_out: 'Payments (out)',
  expenses: 'Other Expenses',
  project_expenses: 'Project Expenses',
};
