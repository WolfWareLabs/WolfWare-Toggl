-- Add allow_future to time_entries (manual override for future-dated entries)
-- Default false preserves existing behavior: future dates blocked unless user opts in
ALTER TABLE public.time_entries
ADD COLUMN IF NOT EXISTS allow_future BOOLEAN NOT NULL DEFAULT false;

COMMENT ON COLUMN public.time_entries.allow_future IS 'When true, entry was explicitly allowed to have start_at/end_at in the future (client override).';
