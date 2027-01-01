/*
# Expense month closing, snapshots and locking

1. Purpose
- Lets an admin close an accounting month. Closing stores a snapshot of that
  month's totals (income, expense, net, project-wise and category-wise breakdown)
  and locks the month's expense entries so they cannot change until an admin
  reopens it.

2. New table: expense_month_closures
- `month` (text, unique, 'YYYY-MM')  the month this row is about.
- `status` (text, 'open' | 'closed') whether the month is currently closed.
- `snapshot` (jsonb)                 the totals captured when the month was closed.
- `closed_by` / `closed_at`          who closed it and when.
- `reopened_by` / `reopened_at`      who last reopened it and when.
- `created_at` / `updated_at`        bookkeeping.

3. New helper: fn_month_closed(p_month text) -> boolean
- Returns true when that month is closed. Used by the triggers below.

4. Locking triggers on `expenses` and `project_expenses`
- A BEFORE INSERT/UPDATE/DELETE trigger refuses any change whose date falls in a
  closed month. Reopening the month first is the only way to edit it, which is the
  requested behaviour. The check is bypassed when there is no closure row.

5. New functions (admin-checked, SECURITY DEFINER)
- `fn_close_expense_month(p_admin_id, p_month, p_snapshot)`  close a month and store its snapshot.
- `fn_reopen_expense_month(p_admin_id, p_month)`             reopen a month (admin only).

6. Security
- Row level security is enabled. The browser (anon role) may read the closure rows
  so the Expenses screen can show open/closed state and snapshots; it cannot write
  them directly. Closing and reopening go only through the admin-checked functions.

7. Notes
- No existing rows are touched and no column is dropped or retyped.
- Safe to re-run: table creation is guarded and every function/trigger is replaced.
*/

CREATE TABLE IF NOT EXISTS expense_month_closures (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  month text NOT NULL UNIQUE,
  status text NOT NULL DEFAULT 'closed' CHECK (status IN ('open', 'closed')),
  snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  closed_by text NOT NULL DEFAULT '',
  closed_at timestamptz,
  reopened_by text NOT NULL DEFAULT '',
  reopened_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE expense_month_closures ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON expense_month_closures FROM anon, authenticated;
GRANT SELECT ON expense_month_closures TO anon, authenticated;

DROP POLICY IF EXISTS "anon_select_expense_month_closures" ON expense_month_closures;
CREATE POLICY "anon_select_expense_month_closures" ON expense_month_closures FOR SELECT
  TO anon, authenticated USING (true);

CREATE OR REPLACE FUNCTION fn_month_closed(p_month text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM expense_month_closures
    WHERE month = p_month AND status = 'closed'
  );
$$;

REVOKE EXECUTE ON FUNCTION fn_month_closed(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION fn_month_closed(text) TO anon, authenticated;

CREATE OR REPLACE FUNCTION fn_guard_closed_expense_month()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_date date;
  v_month text;
BEGIN
  v_date := CASE TG_OP WHEN 'DELETE' THEN OLD.expense_date ELSE NEW.expense_date END;
  v_month := to_char(v_date, 'YYYY-MM');
  IF fn_month_closed(v_month) THEN
    RAISE EXCEPTION 'month % is closed', v_month;
  END IF;
  RETURN CASE TG_OP WHEN 'DELETE' THEN OLD ELSE NEW END;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_expenses_closed_month ON expenses;
CREATE TRIGGER trg_guard_expenses_closed_month
  BEFORE INSERT OR UPDATE OR DELETE ON expenses
  FOR EACH ROW EXECUTE FUNCTION fn_guard_closed_expense_month();

DROP TRIGGER IF EXISTS trg_guard_project_expenses_closed_month ON project_expenses;
CREATE TRIGGER trg_guard_project_expenses_closed_month
  BEFORE INSERT OR UPDATE OR DELETE ON project_expenses
  FOR EACH ROW EXECUTE FUNCTION fn_guard_closed_expense_month();

CREATE OR REPLACE FUNCTION fn_close_expense_month(
  p_admin_id uuid,
  p_month text,
  p_snapshot jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_actor portal_users%ROWTYPE;
BEGIN
  SELECT * INTO v_actor FROM portal_users WHERE id = p_admin_id AND role = 'admin';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'not authorized';
  END IF;
  IF p_month !~ '^\d{4}-\d{2}$' THEN
    RAISE EXCEPTION 'invalid month';
  END IF;

  INSERT INTO expense_month_closures (month, status, snapshot, closed_by, closed_at, updated_at)
  VALUES (
    p_month, 'closed', COALESCE(p_snapshot, '{}'::jsonb),
    COALESCE(NULLIF(v_actor.display_name, ''), v_actor.username), now(), now()
  )
  ON CONFLICT (month) DO UPDATE SET
    status = 'closed',
    snapshot = COALESCE(p_snapshot, '{}'::jsonb),
    closed_by = COALESCE(NULLIF(v_actor.display_name, ''), v_actor.username),
    closed_at = now(),
    updated_at = now();

  RETURN jsonb_build_object('success', true);
END;
$$;

REVOKE EXECUTE ON FUNCTION fn_close_expense_month(uuid, text, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION fn_close_expense_month(uuid, text, jsonb) TO anon, authenticated;

CREATE OR REPLACE FUNCTION fn_reopen_expense_month(
  p_admin_id uuid,
  p_month text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_actor portal_users%ROWTYPE;
BEGIN
  SELECT * INTO v_actor FROM portal_users WHERE id = p_admin_id AND role = 'admin';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'not authorized';
  END IF;

  UPDATE expense_month_closures SET
    status = 'open',
    reopened_by = COALESCE(NULLIF(v_actor.display_name, ''), v_actor.username),
    reopened_at = now(),
    updated_at = now()
  WHERE month = p_month;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'month not found';
  END IF;

  RETURN jsonb_build_object('success', true);
END;
$$;

REVOKE EXECUTE ON FUNCTION fn_reopen_expense_month(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION fn_reopen_expense_month(uuid, text) TO anon, authenticated;
