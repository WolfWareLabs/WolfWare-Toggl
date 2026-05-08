-- Create outbound_emails table (optional but helpful for tracking)
CREATE TABLE IF NOT EXISTS public.outbound_emails (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    to_email TEXT NOT NULL,
    template TEXT NOT NULL,
    payload JSONB NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'sent', 'failed')),
    error_message TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    sent_at TIMESTAMPTZ
);

-- Create indexes
CREATE INDEX IF NOT EXISTS outbound_emails_status_idx ON public.outbound_emails(status);
CREATE INDEX IF NOT EXISTS outbound_emails_to_email_idx ON public.outbound_emails(to_email);
