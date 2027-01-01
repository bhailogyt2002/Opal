/*
# Employee availability dates (inactive and leave windows)

1. Modified Table
- `employees` gains three optional date columns:
  - `inactive_date`: the last day the employee appears in daily attendance and the absenteeism report. Days after it are hidden.
  - `leave_start_date`: first day of a leave period. Employee is hidden from attendance from this day.
  - `rejoin_date`: expected return day. The employee is hidden on leave days before this date and shows again on this date.
- Existing `joining_date` is reused as the activation date. Days before it are hidden.

2. Security
- No policy or grant changes. The new columns inherit the existing employees table access.

3. Notes
- All three columns are nullable, so existing employees keep their current behaviour until dates are set.
- No data is changed or removed.
*/

ALTER TABLE employees ADD COLUMN IF NOT EXISTS inactive_date date;
ALTER TABLE employees ADD COLUMN IF NOT EXISTS leave_start_date date;
ALTER TABLE employees ADD COLUMN IF NOT EXISTS rejoin_date date;
