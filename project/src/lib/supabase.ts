import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL_FALLBACK = 'https://hnfeuiyvkvbidjqkgmvj.supabase.co';
const SUPABASE_ANON_KEY_FALLBACK =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImhuZmV1aXl2a3ZiaWRqcWtnbXZqIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTI3NzIwNDEsImV4cCI6MjEwODM0ODA0MX0.4SKWsEnJtPXrhL2cBvndQeeM6H2IJAjt0Y5FK3lqJIA';

export const supabaseUrl = import.meta.env.VITE_SUPABASE_URL || SUPABASE_URL_FALLBACK;
export const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY || SUPABASE_ANON_KEY_FALLBACK;

export const supabaseConfigStatus = {
  url: supabaseUrl,
  hasValidUrl: supabaseUrl.startsWith('https://') && !supabaseUrl.includes('placeholder'),
  hasValidKey: !!supabaseAnonKey && supabaseAnonKey.length > 20 && !supabaseAnonKey.includes('placeholder'),
};

export const supabase = createClient(supabaseUrl, supabaseAnonKey);

export type Employee = {
  id: string;
  name: string;
  role: string;
  pay_type: 'daily' | 'monthly';
  rate: number;
  phone: string;
  whatsapp_number: string | null;
  email: string;
  joining_date: string;
  inactive_date: string | null;
  leave_start_date: string | null;
  rejoin_date: string | null;
  overtime_rate: number;
  notes: string;
  profile_picture: string;
  created_at: string;
  status: 'active' | 'on_leave' | 'inactive';
};

export type Attendance = {
  id: string;
  employee_id: string;
  date: string;
  status: 'present' | 'absent' | 'half_day' | 'leave' | 'public_holiday' | 'late';
  overtime_hours: number;
  advance_payment: number;
  advance_reason: string | null;
  currency: string;
  notes: string;
  late_minutes: number;
  created_at: string;
};

export type Project = {
  id: string;
  name: string;
  location: string;
  client_name: string;
  status: 'active' | 'completed';
  start_date: string | null;
  end_date: string | null;
  description: string;
  photos: string[];
  videos: string[];
  budget: number;
  currency: string;
  thumbnail: string;
  created_at: string;
};

export type Payment = {
  id: string;
  voucher_no: string;
  payment_date: string;
  client_name: string;
  project_id: string | null;
  amount: number;
  currency: string;
  payment_method: string;
  reference_no: string;
  amount_in_words: string;
  notes: string;
  attachment_path: string;
  created_at: string;
};

export type ScaffoldType = 'standard' | 'ledger' | 'dosa' | 'base_jack' | 'connector';

export type ScaffoldEntry = { size: number; pieces: number };

export type ScaffoldSizes = Partial<Record<ScaffoldType, ScaffoldEntry[]>>;

export type InventoryItem = {
  id: string;
  name: string;
  category: 'scaffolding' | 'cement' | 'steel' | 'bricks' | 'tools' | 'other';
  total_qty: number;
  dispatched_qty: number;
  returned_qty: number;
  damaged_qty: number;
  unit: string;
  unit_cost: number;
  currency: string;
  notes: string;
  attachment_path: string;
  scaffold_sizes: ScaffoldSizes;
  created_at: string;
};

export type ExpenseLine = { item: string; size: number; unit: 'mm' | 'cm' | 'm' | 'inch'; boxes: number; pcs_per_box: number };

export type Expense = {
  id: string;
  expense_date: string;
  category: 'fuel' | 'material_purchase' | 'site_expenses' | 'tea_food' | 'miscellaneous';
  amount: number;
  currency: string;
  description: string;
  payee: string;
  attachment_path: string;
  created_at: string;
  items?: ExpenseLine[] | null;
};

export type EmployeeDocumentType =
  | 'visa'
  | 'emirates_id'
  | 'passport'
  | 'labour_card'
  | 'contract'
  | 'other'
  | 'id';

export type EmployeeDocument = {
  id: string;
  employee_id: string;
  doc_type: EmployeeDocumentType;
  file_name: string;
  file_path: string;
  uploaded_at: string;
  expiry_date: string | null;
};

export type ProjectExpense = {
  id: string;
  project_id: string;
  expense_date: string;
  category: 'fuel' | 'material_purchase' | 'site_expenses' | 'tea_food' | 'miscellaneous';
  amount: number;
  currency: string;
  notes: string;
  payee: string;
  attachment_path: string;
  created_at: string;
  items?: ExpenseLine[] | null;
  shared_expense_id?: string | null;
};

export type ProjectPayment = {
  id: string;
  project_id: string;
  payment_date: string;
  amount: number;
  currency: string;
  payment_method: 'cash' | 'bank_transfer' | 'cheque' | 'online' | 'other';
  reference_no: string;
  notes: string;
  attachment_path: string;
  created_at: string;
};

export type DocumentKind = 'contract' | 'invoice';
export type DocumentPaymentStatus = 'unpaid' | 'partial' | 'paid';

export type ProjectDocument = {
  id: string;
  project_id: string;
  kind: DocumentKind;
  title: string;
  document_date: string;
  amount: number;
  payment_status: DocumentPaymentStatus;
  attachment_path: string;
  created_at: string;
};

export type SupervisorBill = {
  id: string;
  project_id: string | null;
  submitted_by: string;
  bill_date: string;
  category: 'fuel' | 'material_purchase' | 'site_expenses' | 'tea_food' | 'miscellaneous';
  amount: number;
  currency: string;
  payee: string;
  description: string;
  attachment_path: string;
  status: 'pending' | 'approved' | 'edited_approved' | 'rejected';
  review_note: string;
  expense_id: string | null;
  created_at: string;
  reviewed_at: string | null;
  edited_at: string | null;
  edited_by: string;
  original_values: Record<string, unknown> | null;
  project?: { name: string } | null;
  general_expense_id: string | null;
  main_expense_id: string | null;
  is_shared: boolean;
};

export type SupervisorBillAuditChange = { field: string; from: string | null; to: string | null };

export type SupervisorBillAudit = {
  id: string;
  bill_id: string;
  action: 'edit' | 'approve' | 'reject';
  actor_id: string | null;
  actor_name: string;
  changes: SupervisorBillAuditChange[];
  created_at: string;
};

export type ExpenseMonthClosure = {
  id: string;
  month: string;
  status: 'open' | 'closed';
  snapshot: Record<string, unknown>;
  closed_by: string;
  closed_at: string | null;
  reopened_by: string;
  reopened_at: string | null;
  created_at: string;
  updated_at: string;
};

export type Vehicle = {
  id: string;
  name: string;
  registration_no: string;
  make: string;
  model: string;
  year: number | null;
  vehicle_type: string;
  fuel_type: string;
  status: 'active' | 'in_service' | 'retired';
  notes: string;
  created_at: string;
};

export type VehicleDocument = {
  id: string;
  vehicle_id: string;
  doc_type: 'registration' | 'insurance' | 'driver_id' | 'other';
  title: string;
  expiry_date: string | null;
  file_path: string;
  admin_only: boolean;
  created_at: string;
};

export type PetrolBill = {
  id: string;
  vehicle_id: string;
  bill_month: string;
  bill_date: string;
  liters: number;
  amount: number;
  currency: string;
  station: string;
  notes: string;
  file_path: string;
  driver_id: string | null;
  driver_name: string;
  created_at: string;
};

export type VehicleAssignment = {
  id: string;
  vehicle_id: string;
  driver_id: string;
  driver_name: string;
  taken_at: string;
  taken_odometer: number | null;
  taken_photos: string[];
  taken_notes: string;
  ack_previous: boolean;
  returned_at: string | null;
  returned_odometer: number | null;
  returned_photos: string[];
  returned_notes: string;
  closed_by_admin: boolean;
  admin_note: string;
  verification_status: 'pending' | 'confirmed' | 'disputed';
  confirmed_by_id: string | null;
  confirmed_by_name: string;
  confirmed_at: string | null;
  dispute_reason: string;
  dispute_at: string | null;
  dispute_resolved: boolean;
  resolution_note: string;
  resolved_by_name: string;
  resolved_at: string | null;
  created_at: string;
};

export type PortalUserRecord = {
  id: string;
  username: string;
  display_name: string;
  role: 'admin' | 'supervisor';
  permissions: string[];
  avatar_path: string;
  is_active: boolean;
  employee_id: string | null;
  has_password: boolean;
  created_at: string;
  updated_at: string | null;
};

export type DelayDirection = 'sent' | 'received';

export type VoiceProofSubject = 'supplier' | 'employee';

export type ProjectDelayLog = {
  id: string;
  project_id: string | null;
  direction: DelayDirection;
  subject: VoiceProofSubject;
  employee_id: string | null;
  supplier_name: string;
  message_at: string | null;
  promised_at: string | null;
  note: string;
  audio_path: string;
  audio_name: string;
  audio_mime: string;
  image_paths: string[];
  logged_at: string;
  created_by_id: string | null;
  created_by_name: string;
  updated_at: string;
};

/** Minimal project shape the voice proof log needs for its pickers and labels. */
export type VoiceProofProjectOption = { id: string; name: string };

/** Minimal employee shape the voice proof log needs for its pickers and labels. */
export type VoiceProofEmployeeOption = { id: string; name: string };

export type MaintenanceLog = {
  id: string;
  vehicle_id: string;
  service_date: string;
  service_type: string;
  odometer_km: number | null;
  cost: number;
  vendor: string;
  next_due_date: string | null;
  notes: string;
  file_path: string;
  created_at: string;
};

export type VaultCategory = { id: string; name: string };

export type VaultDocument = {
  id: string;
  category_id: string;
  title: string;
  file_path: string;
  mime_type: string;
  file_size: number;
  created_at: string;
};
