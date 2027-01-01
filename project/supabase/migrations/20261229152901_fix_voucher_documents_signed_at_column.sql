/*
# Fix typo in signed_at column addition for voucher_documents

1. Plain-English summary
   - The previous migration had a typo in one condition (checked a misspelled table
     name), so the `signed_at` column was not added. This adds it.

2. Modified tables
   - `voucher_documents`: adds `signed_at` (timestamptz, nullable) when missing —
     when the client signed the document.

3. Security changes
   - None.

4. Important notes
   - Idempotent, no destructive operations.
*/

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'voucher_documents' AND column_name = 'signed_at'
  ) THEN
    ALTER TABLE public.voucher_documents ADD COLUMN signed_at timestamptz;
  END IF;
END $$;
