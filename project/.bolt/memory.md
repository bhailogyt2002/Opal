# Project memory

## Product intent & audience

- Responsive web dashboard for contracting businesses (AuraStone).
- Features: attendance tracking, project portfolios, payment vouchers, material inventory, employee management, monthly expense reporting with PDF export, absenteeism reporting, petty cash, transport module with vehicle documents, supervisor bill submission/approval.
- Internal/staff-facing tool (login explicitly labeled "staff-only access"); roles include Admin and Supervisor.
- Attendance statuses: Present, Absent, Half Day, Leave, Public Holiday (badge "PH", cyan), **Late** (badge orange, with required `late_minutes` input, e.g. 5/10/15).
- Multi-language UI (English, Urdu, Arabic) with i18n dictionaries (some pages, e.g. Transport, use plain English strings only).
- Expenses model distinguishes **project expenses** vs **shared / general stock bills**.
- Mobile navigation includes a "More" sheet for items not in the main nav.
- **Petty cash**: received/spent entries; admin sees all, supervisors see own. Entries store date, optional project, description, bill photo and voice note references, admin note, "seen" flag, `expense_id` link. Photos/voice notes/description/project all optional (never block submit).
- **Vehicle documents**: per-document `admin_only` flag; admins see all with lock/unlock toggle; supervisors only see non-flagged docs, view/download only.

## Brand personality & voice

- Product name: **AuraStone**.
- Professional, refined, production-grade — not cookie-cutter.
- Restrained, trustworthy tone for a business operations tool.

## Visual design & UX direction

- **Glassmorphism** core aesthetic; reusable surface class `glass-strong`.
- **Two theme system**: "Classic" (dark + light) and "3D Clay" (`classic-theme-v2.css` is protected/frozen); sidebar is theme-agnostic.
- Status badges: distinct colors with **hover-only neon glow** (cyan = Public Holiday/shared-stock, orange = Late) — house interaction pattern.
- **Shared bill row marker (canonical)**: cyan left border + tint, cyan "Shared stock" badge with soft glow; allocation rows keep "Allocated from a shared bill" note and "Allocated X of Y" running balance.
- **Project vs Shared selector**: two-way toggle reused across Submit Bill and Main Expenses Add Expense — Shared (cyan, default) vs Project (amber, reveals project picker).
- **Project thumbnail picker (canonical)**: large touch-friendly picker (bill submission, petty cash) listing only **active** projects with thumbnail, name, location, client, plus search; selection optional.
- **Sidebar nav (canonical)**: compact list, per-section colored 3D gradient icon tiles with hover glow; amber ring marks active item.
- **Header layout (canonical)**: compact language switcher next to dark/light toggle and bell — all breakpoints. Phone header: "Classic / 3D Clay" segmented theme pill left of AURASTONE logo; brand text auto-hides below 360px.
- **Login UX**: two-face 3D glass card (welcome face flips 180° to credentials face); username auto-focuses after settle.
- Amber accent; cyan as Public Holiday / shared accent; orange for Late.
- **Tooltips**: small dark tooltip above badges; hover on desktop, tap-toggle on mobile.
- **Lock/privacy badges (vehicle docs)**: red "Admin only" pill with closed lock vs neutral "All staff" pill with open lock; admins tap to flip visibility.
- Prefer compact inline inputs / small quick prompts over new pages or heavy modals; reuse existing modal/toggle patterns. Exception: petty cash entry forms intentionally use **large, readable fonts** (user-requested).
- **Accessibility**: honor reduced-motion (instant non-animated switch).
- **Responsive**: avoid clipping/overflow; watch for accidental nesting of new badges inside existing ones.
- Avoid nonexistent Tailwind color classes; custom breakpoints under `extend` in Tailwind config.
- Icons via lucide-react only.
- **Payslip PDF conventions**: status legend codes per day (P/A/H/L/PH/LT); "Late (min)" row under day grid with per-day minutes + monthly total; calculation summary lists late dates with minutes plus total late time.

## Decisions, constraints & rationale

- **Login-only auth**: no Register/Sign up form or link anywhere; Change Password removed from sidebar (still in mobile More sheet).
- Stack: Vite + React, Tailwind CSS, React hooks, Lucide React; alias `@/` → `src/`; no extra UI/theme/icon packages unless necessary.
- **Auth architecture (critical)**: custom auth (`portal_users`, no Supabase auth sessions) — `auth.uid()` is always null. Canonical DB pattern: RLS enabled with permissive per-verb policies for `anon, authenticated`; role-based row filtering done **in the page**, not via `auth.uid()` policies. DB cannot enforce admin-only row visibility; page-level filtering is the accepted approach.
- **New pages wiring checklist (canonical)**: page type in Layout, route case in App.tsx, permission entry in `src/lib/permissions.ts`, nav label in all i18n dictionaries (en/ur/ar); reachable via sidebar and mobile "More" sheet.
- **Shared expense flow (canonical)**: Shared (default) = counts once in Main Expenses; Project = saved into that project's expenses. Editing keeps its original form.
- **Dual expense counting (canonical)**: main `expenses` table has no project column; project breakdowns come from separate `project_expenses` table. Petty cash "Verify & Add to Expenses" inserts into `expenses` and, when a project is set, also into `project_expenses`.
- **Bill submission & approval (canonical, user-requested)**: project selection in SubmitBillModal is **optional** — no project = general expense (`supervisor_bills.project_id` nullable; no sentinel project). On approval, **every** approved bill pushes into main `expenses`: project bills create a main-expense row stamped with `expenses.project_ref_id` (nullable link column, no FK) **plus** a `project_expenses` row; no-project bills count once as general expense. Link column also enables shared-bill delete-cascade cleanup.
- **Approved-bill marker (cosmetic, accepted)**: project copy of an approved bill reuses the cyan "allocated from a shared bill" note in Main Expenses.
- **Role-driven UI**: role displays dynamically from profile, never hardcoded; labels localized; unlinked-supervisor notices role-gated.
- **Public Holiday payroll rule (sandwich rule)**: holidays paid by default; if the working day immediately after consecutive holidays is Absent, they convert to unpaid deductions; Present/Half Day/Leave keeps them paid. Shared helper used by payroll tab, expenses accrual, and DB settlement RPC.
- **Late status (canonical, user-requested)**: DB CHECK constraint extended with `'late'`; attendance has `late_minutes` column (required when Late). Late counts as a **fully paid day** in wages and settlement RPC — minutes are informational only, never a deduction. Quick-mark Late opens a small inline minutes prompt (like holiday occasion prompt); badge shows "Late · N min". Payslip PDF shows per-late-date minutes and monthly total.
- **Mid-month joining proration**: salary from joining date; "Pre-joining Deduction" row in payslip.
- **Petty cash admin tools (canonical)**: "Give Cash" adds cash (`in`) for a recipient via `fn_list_portal_users` RPC with confirmation; "Verify & Add to Expenses" prevents duplicates via `expense_id`.
- **Petty cash schema**: `petty_cash_entries` has optional `entry_date`, nullable `project_id`, `description`, nullable `expense_id`. Migrations done non-destructively (new columns with defaults) — same pattern used for `admin_only`, `project_ref_id`, and `late_minutes`.
- **Absenteeism Report status filter (UI-only)**: All Employees, Absent Only, Overtime Only, Overtime + Absent.
- **Holiday occasion**: stored in attendance `notes` field (no schema change).
- Attendance page structure: `Attendance.tsx` (~1400 lines) — `statusConfig`/`statusOrder` at top, payslip builder ~lines 511–620; PDF types (`SalaryDayCode`, `SalarySlip`, `STATUS_COLORS`) in `pdf.ts` ~line…