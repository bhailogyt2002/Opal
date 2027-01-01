/*
# Store signature, stamp and custom headers with saved Voucher documents

1. Modified Tables
- `voucher_documents`: new column `media` (jsonb, nullable). Holds the signature and stamp images with their placement settings, plus the optional page 1 and page 2+ header images chosen in the builder.

2. Why
- Documents assigned to a project are viewed and downloaded from the project page. Without this column, those exports would lose the signature, stamp and custom headers.

3. Security
- No new table. Existing row level security policies and table grants already cover the new column.

4. Notes
- Existing rows keep `media` as null and continue to render with the company letterhead only.
- The column is not selected in list queries; it is loaded only when a document is opened or exported, because the images can be large.
*/

ALTER TABLE voucher_documents ADD COLUMN IF NOT EXISTS media jsonb;
