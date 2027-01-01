/*
# Create sticky notes table

1. New Tables
- `sticky_notes`
  - `id` (uuid, primary key)
  - `content` (text, the note body)
  - `color` (text, one of yellow/pink/mint/blue/lavender, defaults to 'yellow')
  - `created_at` (timestamptz, defaults to now)
  - `updated_at` (timestamptz, null)
2. Security
- Enable row level security on `sticky_notes`.
- Grant SELECT, INSERT, UPDATE, DELETE to the `authenticated` role so signed-in portal staff can manage notes through the Data API.
- Add per-verb policies for the `authenticated` role. Notes are intentionally shared across all signed-in staff (a common company pinboard), so the predicates use `true`; this is a single-tenant shared board, not user-owned data.

Important: this app is gated behind sign-in, so policies are scoped to `authenticated` only.
*/

CREATE TABLE IF NOT EXISTS sticky_notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  content text NOT NULL DEFAULT '',
  color text NOT NULL DEFAULT 'yellow',
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz
);

ALTER TABLE sticky_notes ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON sticky_notes TO authenticated;

DROP POLICY IF EXISTS "authenticated_select_sticky_notes" ON sticky_notes;
CREATE POLICY "authenticated_select_sticky_notes"
  ON sticky_notes FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS "authenticated_insert_sticky_notes" ON sticky_notes;
CREATE POLICY "authenticated_insert_sticky_notes"
  ON sticky_notes FOR INSERT
  TO authenticated
  WITH CHECK (true);

DROP POLICY IF EXISTS "authenticated_update_sticky_notes" ON sticky_notes;
CREATE POLICY "authenticated_update_sticky_notes"
  ON sticky_notes FOR UPDATE
  TO authenticated
  USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "authenticated_delete_sticky_notes" ON sticky_notes;
CREATE POLICY "authenticated_delete_sticky_notes"
  ON sticky_notes FOR DELETE
  TO authenticated
  USING (true);
