/*
# Add advance payment reason to attendance

1. Modified Tables
- `attendance`
- New column `advance_reason` (text, nullable): the reason or reference the employee gave for taking an advance on that day.

2. Security
- No policy or grant changes. The column inherits the existing table access.

3. Notes
- Existing rows are left as-is (the new column is empty for them).
- The column is nullable so records without an advance need no value.
*/

ALTER TABLE attendance ADD COLUMN IF NOT EXISTS advance_reason text;
