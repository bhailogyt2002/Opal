/*
# Allow anon + authenticated access to dashboard_notes

1. Security Changes
- Recreates the four policies (select/insert/update/delete) on `dashboard_notes` to target both `anon` and `authenticated`.
- Predicates use `true` for the USING / WITH CHECK clauses because this is a shared company pinboard with no per-user row ownership.
- The portal authenticates through a custom flow that still talks to the Data API as `anon`, so the previous `authenticated`-only policies silently blocked all writes.

2. Notes
- No schema changes. The table already has `id` (uuid, default gen_random_uuid), `content` (text, not null, default ''), `color` (text, not null, default 'yellow'), `is_pinned` (boolean, not null, default false), `created_at` (default now) and `updated_at`. The frontend inserts only `content` and `color`; all other required columns are populated by defaults.
*/

ALTER TABLE public.dashboard_notes ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.dashboard_notes TO anon, authenticated;

DROP POLICY IF EXISTS "authenticated_select_dashboard_notes" ON public.dashboard_notes;
DROP POLICY IF EXISTS "authenticated_insert_dashboard_notes" ON public.dashboard_notes;
DROP POLICY IF EXISTS "authenticated_update_dashboard_notes" ON public.dashboard_notes;
DROP POLICY IF EXISTS "authenticated_delete_dashboard_notes" ON public.dashboard_notes;

DROP POLICY IF EXISTS "anon_select_dashboard_notes" ON public.dashboard_notes;
DROP POLICY IF EXISTS "anon_insert_dashboard_notes" ON public.dashboard_notes;
DROP POLICY IF EXISTS "anon_update_dashboard_notes" ON public.dashboard_notes;
DROP POLICY IF EXISTS "anon_delete_dashboard_notes" ON public.dashboard_notes;

CREATE POLICY "anon_select_dashboard_notes" ON public.dashboard_notes FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "anon_insert_dashboard_notes" ON public.dashboard_notes FOR INSERT TO anon, authenticated WITH CHECK (true);
CREATE POLICY "anon_update_dashboard_notes" ON public.dashboard_notes FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);
CREATE POLICY "anon_delete_dashboard_notes" ON public.dashboard_notes FOR DELETE TO anon, authenticated USING (true);
