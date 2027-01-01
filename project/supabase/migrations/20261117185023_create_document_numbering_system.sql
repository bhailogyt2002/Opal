/*
# Centralised auto-generated document numbering

## 1. Purpose
Gives every financial and legal document a unique, human-readable sequential
number in the form `PREFIX-YYYY-0001`, for example `INV-2026-0001`. Numbers
reset each calendar year and can never repeat, even when two people create a
document at the same instant.

The five prefixes in use:
- `INV` Invoices
- `RV`  Receipt Vouchers
- `PV`  Payment Vouchers
- `QT`  Quotations
- `AGR` Agreements / Contracts

## 2. New table: `document_sequences`
- `prefix` (text) - the short document code, e.g. `INV`
- `year` (integer) - the calendar year the counter belongs to
- `last_value` (integer) - the highest number already handed out for that
  prefix and year. Starts at 0.
- `updated_at` (timestamptz) - when the counter last moved
- Primary key is `(prefix, year)`, so each prefix keeps its own yearly counter.

## 3. New function: `next_document_number(prefix, date, consume)`
- Reserves and returns the next number for a prefix and year.
- Uses a single atomic `INSERT ... ON CONFLICT DO UPDATE`, which takes a row
  lock, so two simultaneous callers always receive different numbers.
- `consume = true` moves the counter forward (used when a document is actually
  saved). `consume = false` only previews the next number without using it, so
  opening a form does not burn numbers.
- Runs as `SECURITY DEFINER` so the app never needs direct access to the
  counter table.

## 4. New trigger: `assign_voucher_document_number` on `voucher_documents`
- Before a quotation, invoice or agreement row is inserted, if the stored
  document has no number yet the trigger fills it in automatically.
- Existing numbers typed by a user are never overwritten.

## 5. Backfill
- Any existing quotation, invoice or agreement row that has no number is given
  one, processed in creation order so the sequence stays chronological.
- Rows that already carry a number (for example `207`, `208`) are left exactly
  as they are.

## 6. New index
- `voucher_documents_number_unique_idx` - a partial unique index on the
  document kind plus the number, so the same number can never exist twice for
  the same kind. Rows without a number are excluded from the index.

## 7. Security
- Row level security is enabled on `document_sequences`.
- No policies are added, so the table is unreachable through the Data API. It
  can only be read or changed through the `SECURITY DEFINER` function.
- Execute permission on the numbering function is granted to `anon` and
  `authenticated` because this app uses the anon key, and revoked from
  `PUBLIC` so it is not world-callable by default.

## 8. Notes
- Counters only ever move forward; nothing here deletes or rewrites existing
  document content.
- Safe to run more than once.
*/

CREATE TABLE IF NOT EXISTS document_sequences (
  prefix text NOT NULL,
  year integer NOT NULL,
  last_value integer NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (prefix, year)
);

ALTER TABLE document_sequences ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.next_document_number(
  p_prefix text,
  p_date date DEFAULT CURRENT_DATE,
  p_consume boolean DEFAULT true
)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_prefix text := upper(btrim(coalesce(p_prefix, '')));
  v_year integer := extract(year from coalesce(p_date, CURRENT_DATE))::integer;
  v_next integer;
BEGIN
  IF v_prefix !~ '^[A-Z]{2,6}$' THEN
    RAISE EXCEPTION 'Invalid document prefix: %', p_prefix;
  END IF;

  IF p_consume THEN
    INSERT INTO document_sequences (prefix, year, last_value, updated_at)
    VALUES (v_prefix, v_year, 1, now())
    ON CONFLICT (prefix, year)
    DO UPDATE SET last_value = document_sequences.last_value + 1, updated_at = now()
    RETURNING last_value INTO v_next;
  ELSE
    SELECT last_value + 1 INTO v_next
    FROM document_sequences
    WHERE prefix = v_prefix AND year = v_year;
    v_next := coalesce(v_next, 1);
  END IF;

  RETURN v_prefix || '-' || v_year::text || '-' || lpad(v_next::text, 4, '0');
END;
$$;

REVOKE ALL ON FUNCTION public.next_document_number(text, date, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.next_document_number(text, date, boolean) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.assign_voucher_document_number()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_prefix text;
BEGIN
  IF coalesce(btrim(NEW.document->>'number'), '') <> '' THEN
    RETURN NEW;
  END IF;

  v_prefix := CASE NEW.kind
    WHEN 'invoice' THEN 'INV'
    WHEN 'quotation' THEN 'QT'
    WHEN 'agreement' THEN 'AGR'
    ELSE NULL
  END;

  IF v_prefix IS NULL THEN
    RETURN NEW;
  END IF;

  NEW.document := jsonb_set(
    NEW.document,
    '{number}',
    to_jsonb(public.next_document_number(v_prefix, coalesce(NEW.created_at, now())::date, true))
  );
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.assign_voucher_document_number() FROM PUBLIC;

DROP TRIGGER IF EXISTS assign_voucher_document_number ON voucher_documents;
CREATE TRIGGER assign_voucher_document_number
  BEFORE INSERT ON voucher_documents
  FOR EACH ROW EXECUTE FUNCTION public.assign_voucher_document_number();

DO $$
DECLARE
  r record;
  v_prefix text;
BEGIN
  FOR r IN
    SELECT id, kind, created_at
    FROM voucher_documents
    WHERE coalesce(btrim(document->>'number'), '') = ''
    ORDER BY created_at ASC, id ASC
  LOOP
    v_prefix := CASE r.kind
      WHEN 'invoice' THEN 'INV'
      WHEN 'quotation' THEN 'QT'
      WHEN 'agreement' THEN 'AGR'
      ELSE NULL
    END;

    IF v_prefix IS NOT NULL THEN
      UPDATE voucher_documents
      SET document = jsonb_set(
        document,
        '{number}',
        to_jsonb(public.next_document_number(v_prefix, r.created_at::date, true))
      )
      WHERE id = r.id;
    END IF;
  END LOOP;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS voucher_documents_number_unique_idx
  ON voucher_documents (kind, (document->>'number'))
  WHERE coalesce(btrim(document->>'number'), '') <> '';
