/*
# Add scaffolding size breakdown to inventory

Plain-English summary
Scaffolding stock is now tracked by five specific types (Standard, Ledger, Dosa, Base Jack, Connector) instead of a single quantity. Each type can hold decimal values such as 1, 1.1 or 1.2. The item total is the sum of these five values.

1. Modified table
- `inventory`
  - New column `scaffold_sizes` (jsonb, not null, default '{}'). Stores the five type quantities, e.g. {"standard": 1.1, "ledger": 2, "dosa": 0, "base_jack": 4, "connector": 0.5}.

2. Security
- No change. Existing grants and row level security policies on `inventory` already cover the new column.

3. Important notes
- Existing rows receive an empty object and keep their current total quantity.
- The change is additive: no data is removed, renamed or retyped.
*/

ALTER TABLE inventory ADD COLUMN IF NOT EXISTS scaffold_sizes jsonb NOT NULL DEFAULT '{}'::jsonb;
