/*
# Rename sticky notes table and add pin support

1. Modified Tables
- Renames `sticky_notes` to `dashboard_notes`, preserving any existing note rows.
- Adds `is_pinned` (boolean, not null, defaults to false) so notes can be pinned to the top of the board.

2. Security
- Ensures row level security is enabled on `dashboard_notes`.
- Grants SELECT, INSERT, UPDATE, DELETE to `authenticated` (the portal requires sign-in).
- Recreates four per-verb policies (select/insert/update/delete) for `authenticated`. The board is intentionally shared across all signed-in staff, so the predicates use `true` (a common company pinboard, not user-owned data).

3. Notes
- Idempotent: the rename only runs if `sticky_notes` still exists, the column add uses IF NOT EXISTS, and policies are dropped before being recreated.
*/

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'sticky_notes')
     AND NOT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'dashboard_notes') THEN
    ALTER TABLE public.sticky_notes RENAME TO dashboard_notes;
  END IF;
END
$$;

ALTER TABLE public.dashboard_notes ADD COLUMN IF NOT EXISTS is_pinned boolean NOT NULL DEFAULT false;

ALTER TABLE public.dashboard_notes ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.dashboard_notes TO authenticated;

DROP POLICY IF EXISTS "authenticated_select_sticky_notes" ON public.dashboard_notes;
DROP POLICY IF EXISTS "authenticated_insert_sticky_notes" ON public.dashboard_notes;
DROP POLICY IF EXISTS "authenticated_update_sticky_notes" ON public.dashboard_notes;
DROP POLICY IF EXISTS "authenticated_delete_sticky_notes" ON public.dashboard_notes;

DROP POLICY IF EXISTS "authenticated_select_dashboard_notes" ON public.dashboard_notes;
DROP POLICY IF EXISTS "authenticated_insert_dashboard_notes" ON public.dashboard_notes;
DROP POLICY IF EXISTS "authenticated_update_dashboard_notes" ON public.dashboard_notes;
DROP POLICY IF EXISTS "authenticated_delete_dashboard_notes" ON public.dashboard_notes;

CREATE POLICY "authenticated_select_dashboard_notes" ON public.dashboard_notes FOR SELECT TO authenticated USING (true);
CREATE POLICY "authenticated_insert_dashboard_notes" ON public.dashboard_notes FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "authenticated_update_dashboard_notes" ON public.dashboard_notes FOR UPDATE TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "authenticated_delete_dashboard_notes" ON public.dashboard_notes FOR DELETE TO authenticated USING (true);
