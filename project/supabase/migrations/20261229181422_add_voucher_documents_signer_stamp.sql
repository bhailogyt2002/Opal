/*
# Add signer stamp column to voucher_documents

1. Plain-English summary
   - When a client signs a document through the public sign page, they may also
     upload their company stamp. This migration stores that uploaded stamp image
     alongside the signature so it appears on the signed PDF.

2. Modified tables
   - `voucher_documents`: adds `signer_stamp` (text, nullable) — the client's
     uploaded stamp as a PNG/JPEG data URL. Null when no stamp was provided.

3. Security changes
   - The existing anon UPDATE grant is widened to include the new `signer_stamp`
     column so the public sign page can save it. No other privilege changes.

4. Important notes
   - Idempotent: the column is added conditionally. No destructive operations.
*/

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'voucher_documents' AND column_name = 'signer_stamp'
  ) THEN
    ALTER TABLE public.voucher_documents ADD COLUMN signer_stamp text;
  END IF;
END $$;

GRANT UPDATE (signer_stamp) ON public.voucher_documents TO anon;
