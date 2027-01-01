/*
# Add attachment_path to inventory table

1. Changes
- Adds `attachment_path` column (text, nullable) to the `inventory` table.
  Stores the Supabase Storage path for an attached image or document
  (PNG, JPG, PDF, etc.) associated with a stock item.
- The column is nullable so existing rows are unaffected.

2. Security
- No RLS or policy changes needed. The inventory table already has
  full CRUD policies for both `anon` and `authenticated` roles, and
  the `documents` storage bucket is already public with appropriate
  upload policies in place.
*/

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'inventory' AND column_name = 'attachment_path'
  ) THEN
    ALTER TABLE inventory ADD COLUMN attachment_path text DEFAULT '';
  END IF;
END $$;