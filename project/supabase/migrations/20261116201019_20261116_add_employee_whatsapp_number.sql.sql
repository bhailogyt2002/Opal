/*
# Add WhatsApp number to employees

1. New Columns
- employees.whatsapp_number (text, nullable)
- Stores an employee's WhatsApp number in international format for automatic absence notifications.

2. Notes
- Nullable so existing rows are unaffected and no backfill is required.
- No RLS/policy or GRANT changes needed: existing table-level GRANTs already cover the new column.
*/

ALTER TABLE employees ADD COLUMN IF NOT EXISTS whatsapp_number text;
