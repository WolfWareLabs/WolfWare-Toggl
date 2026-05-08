-- Create time_entries table
CREATE TABLE IF NOT EXISTS public.time_entries (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    department_id UUID REFERENCES public.departments(id) ON DELETE SET NULL,
    fallback_work_label TEXT,
    description TEXT NOT NULL CHECK (char_length(description) <= 500),
    start_at TIMESTAMPTZ NOT NULL,
    end_at TIMESTAMPTZ,
    allow_overlap BOOLEAN NOT NULL DEFAULT false,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT time_entries_end_after_start CHECK (end_at IS NULL OR end_at > start_at),
    CONSTRAINT time_entries_department_or_label CHECK (department_id IS NOT NULL OR fallback_work_label IS NOT NULL)
);

-- Create indexes
CREATE INDEX IF NOT EXISTS time_entries_user_start_idx ON public.time_entries(user_id, start_at);
CREATE INDEX IF NOT EXISTS time_entries_department_start_idx ON public.time_entries(department_id, start_at) WHERE department_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS time_entries_one_running_timer_per_user ON public.time_entries(user_id) WHERE end_at IS NULL;

-- Create updated_at trigger
CREATE TRIGGER update_time_entries_updated_at BEFORE UPDATE ON public.time_entries
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
