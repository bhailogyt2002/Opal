/*
# Add received voucher details to payments

1. New Columns
- `payments.amount_in_words` stores the written amount shown on a received voucher.
- `payments.reference_no` stores a cheque number or bank transaction number.

2. Modified Tables
- Extends the existing `payments` table without removing or changing any existing data.
- Both fields use empty-string defaults so existing payment records remain valid.

3. Security
- Existing payments RLS, grants, and policies remain unchanged.
- The new fields are available through the same existing payment CRUD access.

4. Important Notes
- These fields support the received voucher form and printable voucher layout.
- Existing records can be edited and completed later.
*/

ALTER TABLE payments
  ADD COLUMN IF NOT EXISTS amount_in_words text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS reference_no text NOT NULL DEFAULT '';
