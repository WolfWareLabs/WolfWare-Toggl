-- Prevent inactive users from accessing their own data
-- This migration updates RLS policies to require is_active = true

-- Drop existing policies that need to be updated
DROP POLICY IF EXISTS "Users can view own profile" ON public.profiles;
DROP POLICY IF EXISTS "Users can update own profile" ON public.profiles;
DROP POLICY IF EXISTS "Users can manage own time entries" ON public.time_entries;
DROP POLICY IF EXISTS "Users can view own password reset codes" ON public.password_reset_codes;

-- Recreate profiles policies with is_active check
-- Users can only view their own profile if they are active
CREATE POLICY "Users can view own profile"
    ON public.profiles FOR SELECT
    USING (
        auth.uid() = id AND 
        EXISTS (
            SELECT 1 FROM public.profiles
            WHERE id = auth.uid() AND is_active = true
        )
    );

-- Users can only update their own profile if they are active
CREATE POLICY "Users can update own profile"
    ON public.profiles FOR UPDATE
    USING (
        auth.uid() = id AND 
        EXISTS (
            SELECT 1 FROM public.profiles
            WHERE id = auth.uid() AND is_active = true
        )
    )
    WITH CHECK (
        auth.uid() = id AND 
        EXISTS (
            SELECT 1 FROM public.profiles
            WHERE id = auth.uid() AND is_active = true
        )
    );

-- Recreate time_entries policy with is_active check
-- Users can only manage their own time entries if they are active
CREATE POLICY "Users can manage own time entries"
    ON public.time_entries FOR ALL
    USING (
        auth.uid() = user_id AND 
        EXISTS (
            SELECT 1 FROM public.profiles
            WHERE id = auth.uid() AND is_active = true
        )
    )
    WITH CHECK (
        auth.uid() = user_id AND 
        EXISTS (
            SELECT 1 FROM public.profiles
            WHERE id = auth.uid() AND is_active = true
        )
    );

-- Recreate password_reset_codes policy with is_active check
-- Users can only view their own password reset codes if they are active
CREATE POLICY "Users can view own password reset codes"
    ON public.password_reset_codes FOR SELECT
    USING (
        auth.uid() = user_id AND 
        EXISTS (
            SELECT 1 FROM public.profiles
            WHERE id = auth.uid() AND is_active = true
        )
    );
