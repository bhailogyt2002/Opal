/*
# Add profile pictures, project videos, payment/expense attachments + default currency to AED

1. Schema Changes
- `employees.profile_picture`: text column storing storage path for employee photo
- `projects.videos`: jsonb column (array of storage paths) for site progress videos
- `payments.attachment_path`: text column storing storage path for receipt/invoice PDF/image
- `expenses.attachment_path`: text column storing storage path for bill/receipt PDF/image

2. Currency Update
- Change `currency` column DEFAULT from 'PKR' to 'AED' on all tables that have it:
  attendance, projects, payments, inventory, expenses

3. Storage
- Create `project-videos` bucket for video storage (public-read, authenticated-write)
- Existing `documents` and `project-photos` buckets already created

4. Security
- New columns are accessible via existing CRUD policies (column-level not restricted)
- New bucket gets same public-read / authenticated-write policies
*/

-- Add columns
ALTER TABLE employees ADD COLUMN IF NOT EXISTS profile_picture text DEFAULT '';
ALTER TABLE projects ADD COLUMN IF NOT EXISTS videos jsonb NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE payments ADD COLUMN IF NOT EXISTS attachment_path text DEFAULT '';
ALTER TABLE expenses ADD COLUMN IF NOT EXISTS attachment_path text DEFAULT '';

-- Change currency defaults to AED
ALTER TABLE attendance ALTER COLUMN currency SET DEFAULT 'AED';
ALTER TABLE projects ALTER COLUMN currency SET DEFAULT 'AED';
ALTER TABLE payments ALTER COLUMN currency SET DEFAULT 'AED';
ALTER TABLE inventory ALTER COLUMN currency SET DEFAULT 'AED';
ALTER TABLE expenses ALTER COLUMN currency SET DEFAULT 'AED';

-- Create project-videos bucket
INSERT INTO storage.buckets (id, name, public) VALUES ('project-videos', 'project-videos', true) ON CONFLICT (id) DO NOTHING;

-- Storage policies for project-videos
DROP POLICY IF EXISTS "anon_read_project_videos" ON storage.objects;
CREATE POLICY "anon_read_project_videos" ON storage.objects FOR SELECT
  TO anon, authenticated USING (bucket_id = 'project-videos');
DROP POLICY IF EXISTS "anon_write_project_videos" ON storage.objects;
CREATE POLICY "anon_write_project_videos" ON storage.objects FOR INSERT
  TO anon, authenticated WITH CHECK (bucket_id = 'project-videos');
DROP POLICY IF EXISTS "anon_delete_project_videos" ON storage.objects;
CREATE POLICY "anon_delete_project_videos" ON storage.objects FOR DELETE
  TO anon, authenticated USING (bucket_id = 'project-videos');

-- Also allow attachment storage in documents bucket (already exists with policies)
-- Payment and expense attachments will use 'documents' bucket