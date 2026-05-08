-- Enable Row Level Security on all tables
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.departments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.time_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.password_reset_codes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_invites ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.outbound_emails ENABLE ROW LEVEL SECURITY;

-- Profiles RLS Policies
-- Users can read and update their own profile
CREATE POLICY "Users can view own profile"
    ON public.profiles FOR SELECT
    USING (auth.uid() = id);

CREATE POLICY "Users can update own profile"
    ON public.profiles FOR UPDATE
    USING (auth.uid() = id)
    WITH CHECK (auth.uid() = id);

-- Admins can read all profiles
CREATE POLICY "Admins can view all profiles"
    ON public.profiles FOR SELECT
    USING (
        EXISTS (
            SELECT 1 FROM public.profiles
            WHERE id = auth.uid() AND role = 'admin' AND is_active = true
        )
    );

-- Admins updating user profiles: see 008_fix_profiles_rls.sql (is_user_admin + WITH CHECK).
-- A prior WITH CHECK here referenced NEW/OLD in subqueries, which Postgres rejects for RLS.

-- Departments RLS Policies
-- All users can read active departments
CREATE POLICY "All users can view active departments"
    ON public.departments FOR SELECT
    USING (is_active = true);

-- Admins can CRUD departments
CREATE POLICY "Admins can manage departments"
    ON public.departments FOR ALL
    USING (
        EXISTS (
            SELECT 1 FROM public.profiles
            WHERE id = auth.uid() AND role = 'admin' AND is_active = true
        )
    )
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM public.profiles
            WHERE id = auth.uid() AND role = 'admin' AND is_active = true
        )
    );

-- Time Entries RLS Policies
-- Users can CRUD their own time entries
CREATE POLICY "Users can manage own time entries"
    ON public.time_entries FOR ALL
    USING (auth.uid() = user_id)
    WITH CHECK (auth.uid() = user_id);

-- Admins can read all time entries (read-only)
CREATE POLICY "Admins can view all time entries"
    ON public.time_entries FOR SELECT
    USING (
        EXISTS (
            SELECT 1 FROM public.profiles
            WHERE id = auth.uid() AND role = 'admin' AND is_active = true
        )
    );

-- Password Reset Codes RLS Policies
-- Users can read their own password reset codes
CREATE POLICY "Users can view own password reset codes"
    ON public.password_reset_codes FOR SELECT
    USING (auth.uid() = user_id);

-- User Invites RLS Policies
-- Admins can manage user invites
CREATE POLICY "Admins can manage user invites"
    ON public.user_invites FOR ALL
    USING (
        EXISTS (
            SELECT 1 FROM public.profiles
            WHERE id = auth.uid() AND role = 'admin' AND is_active = true
        )
    )
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM public.profiles
            WHERE id = auth.uid() AND role = 'admin' AND is_active = true
        )
    );

-- Outbound Emails RLS Policies
-- Admins can view outbound emails
CREATE POLICY "Admins can view outbound emails"
    ON public.outbound_emails FOR SELECT
    USING (
        EXISTS (
            SELECT 1 FROM public.profiles
            WHERE id = auth.uid() AND role = 'admin' AND is_active = true
        )
    );
