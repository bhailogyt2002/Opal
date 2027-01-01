/*
# Create petty cash entries table

1. Purpose
- Backs the Petty Cash page: staff record cash they received from the admin
  ("in") and cash they spent ("out"), each optionally with a bill photo and a
  voice note stored in external media (paths only are kept in the table).
- Admins see everyone's entries and can mark entries as seen, add an admin
  note, or delete an entry. Non-admins see and manage only their own entries
  (the page filters queries by `user_id`).

2. New Tables
- `petty_cash_entries`
  - `id` (uuid, primary key, auto-generated)
  - `user_id` (uuid, not null) — portal user who owns the entry (matches `portal_users.id`)
  - `user_name` (text, not null, default '') — display name snapshot
  - `kind` (text, not null) — 'in' (received) or 'out' (spent)
  - `amount` (numeric, not null) — positive amount in AED
  - `photo_path` (text, not null, default '') — media path of the bill photo
  - `audio_path` (text, not null, default '') — media path of the voice note
  - `audio_name` (text, not null, default '') — original voice file name
  - `audio_mime` (text, not null, default '') — voice file mime type
  - `admin_note` (text, not null, default '') — note written by an admin
  - `reviewed` (boolean, not null, default false) — admin has seen the entry
  - `created_at` (timestamptz, not null, default now())

3. Security
- Row Level Security ENABLED on `petty_cash_entries`.
- This app uses its own custom login (a `portal_users` table), so there is no
  Supabase auth session and `auth.uid()` is always null. A policy keyed on
  `auth.uid()` would block every request, including admins. The same approach
  as the existing `supervisor_bills` and `sticky_notes` tables is used:
  RLS is enabled with per-verb policies for `anon, authenticated`, and the
  application enforces who sees what (non-admins query only their own
  `user_id`; admin-only actions live behind the logged-in admin UI).
- Grants: SELECT, INSERT, UPDATE, DELETE on the table to `anon` and
  `authenticated` (columns are written explicitly by the page; no
  column-restricted writes are needed because the page inserts/updates
  complete, user-owned rows).

4. Important notes
- No existing tables or data are modified; this is a new, standalone table.
- The migration is idempotent (`IF NOT EXISTS`, `DROP POLICY IF EXISTS`).
- Amount is validated positive by a CHECK constraint as a server-side guard.
*/

CREATE TABLE IF NOT EXISTS petty_cash_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  user_name text NOT NULL DEFAULT '',
  kind text NOT NULL CHECK (kind IN ('in', 'out')),
  amount numeric NOT NULL CHECK (amount > 0),
  photo_path text NOT NULL DEFAULT '',
  audio_path text NOT NULL DEFAULT '',
  audio_name text NOT NULL DEFAULT '',
  audio_mime text NOT NULL DEFAULT '',
  admin_note text NOT NULL DEFAULT '',
  reviewed boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS petty_cash_entries_user_created_idx
  ON petty_cash_entries (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS petty_cash_entries_created_idx
  ON petty_cash_entries (created_at DESC);

ALTER TABLE petty_cash_entries ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON petty_cash_entries TO anon, authenticated;

DROP POLICY IF EXISTS "petty_cash_select" ON petty_cash_entries;
CREATE POLICY "petty_cash_select" ON petty_cash_entries
  FOR SELECT
  TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS "petty_cash_insert" ON petty_cash_entries;
CREATE POLICY "petty_cash_insert" ON petty_cash_entries
  FOR INSERT
  TO anon, authenticated
  WITH CHECK (true);

DROP POLICY IF EXISTS "petty_cash_update" ON petty_cash_entries;
CREATE POLICY "petty_cash_update" ON petty_cash_entries
  FOR UPDATE
  TO anon, authenticated
  USING (true)
  WITH CHECK (true);

DROP POLICY IF EXISTS "petty_cash_delete" ON petty_cash_entries;
CREATE POLICY "petty_cash_delete" ON petty_cash_entries
  FOR DELETE
  TO anon, authenticated
  USING (true);
