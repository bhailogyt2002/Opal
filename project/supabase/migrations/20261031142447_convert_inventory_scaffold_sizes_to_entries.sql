/*
# Convert scaffolding size breakdown to size and piece entries

Plain-English summary
Each scaffolding type (Standard, Ledger, Dosa, Base Jack, Connector) can now hold several sizes, and each size has its own piece count. This migration converts any breakdown saved in the earlier single-number format into the new list format, so no quantities are lost.

1. Modified table
- `inventory.scaffold_sizes` (jsonb). Values change from a single number per type (e.g. "standard": 4) to a list of entries (e.g. "standard": [{"size": 0, "pieces": 4}]). A size of 0 means no size was recorded.

2. Security
- No change to grants or row level security policies.

3. Important notes
- Only rows that already have a breakdown are changed. Rows with an empty breakdown are left alone.
- Piece counts are preserved exactly.
*/

UPDATE inventory
SET scaffold_sizes = (
  SELECT COALESCE(
    jsonb_object_agg(
      e.key,
      CASE
        WHEN jsonb_typeof(e.value) = 'number'
          THEN jsonb_build_array(jsonb_build_object('size', 0, 'pieces', e.value))
        ELSE e.value
      END
    ),
    '{}'::jsonb
  )
  FROM jsonb_each(inventory.scaffold_sizes) AS e
)
WHERE scaffold_sizes <> '{}'::jsonb;
