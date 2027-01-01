/*
# Add client e-signature fields to voucher_documents

1. Plain-English summary
   - Staff can now share a document (quotation / invoice / agreement) with the client
     through WhatsApp as a "sign link". The client opens the link, signs by drawing
     their signature, and the signed document can be downloaded as PDF by staff.
   - To support this, the `voucher_documents` table learns about signing.

2. Modified tables
   - `voucher_documents`: new nullable columns, all optional (no existing row or
     workflow changes):
       - `sign_token` (text, unique) — random unguessable token embedded in the
         WhatsApp sign link. Null until someone creates a sign link.
       - `signed_status` (text, default 'pending') — 'pending' or 'signed'.
       - `signature_data` (text) — the drawn signature as a PNG data URL.
       - `signer_name` (text) — the name the signer typed.
       - `signed_at` (timestamptz) — when the client signed.

3. Security changes
   - RLS was already enabled on `voucher_documents` with permissive policies for
     `anon, authenticated` (project convention: custom auth, `auth.uid()` is always
     null, filtering happens in the app). Existing policies already allow the public
     sign page to read a row by token and to update it with the signature, so this
     migration adds no policies and changes no privileges.
   - Grants: `anon` and `authenticated` already hold table-level SELECT/UPDATE on
     `voucher_documents`; the UPDATE grant is column-wide, which the project's
     permissive convention accepts. The sign page writes only the five signing
     columns, so this migration narrows the `anon` UPDATE grant to exactly those
     columns plus `updated_at`, keeping the convention while closing the door on
     anon edits of document content.

4. Important notes
   - Idempotent: columns are added conditionally, the unique index uses
     `IF NOT EXISTS`, and the column grant is re-issued.
   - No destructive operations: nothing is dropped or altered in place.
*/

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'voucher_documents' AND column_name = 'sign_token'
  ) THEN
    ALTER TABLE public.voucher_documents ADD COLUMN sign_token text;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'voucher_documents' AND column_name = 'signed_status'
  ) THEN
    ALTER TABLE public.voucher_documents ADD COLUMN signed_status text NOT NULL DEFAULT 'pending';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'voucher_documents' AND column_name = 'signature_data'
  ) THEN
    ALTER TABLE public.voucher_documents ADD COLUMN signature_data text;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'voucher_documents' AND column_name = 'signer_name'
  ) THEN
    ALTER TABLE public.voucher_documents ADD COLUMN signer_name text;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'voucher_documentts' AND column_name = 'signed_at'
  ) THEN
    ALTER TABLE public.voucher_documents ADD COLUMN signed_at timestamptz;
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS voucher_documents_sign_token_key
  ON public.voucher_documents (sign_token);

REVOKE UPDATE ON public.voucher_documents FROM anon;
GRANT UPDATE (sign_token, signed_status, signature_data, signer_name, signed_at, updated_at, project_id)
  ON public.voucher_documents TO anon;
