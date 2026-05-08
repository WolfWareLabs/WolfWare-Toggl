-- Fix circular dependency in inactive user RLS policies
-- The previous migration created policies that check is_active by querying profiles,
-- but that query itself is blocked by RLS, creating a circular dependency.
-- Solution: Use a SECURITY DEFINER function that bypasses RLS to check is_active

-- Create a security definer function to check if user is active
-- This function bypasses RLS to check is_active status
CREATE OR REPLACE FUNCTION public.is_user_active(user_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = user_id AND is_active = true
  );
END;
$$;

-- Drop existing policies that have the circular dependency
DROP POLICY IF EXISTS "Users can view own profile" ON public.profiles;
DROP POLICY IF EXISTS "Users can update own profile" ON public.profiles;
DROP POLICY IF EXISTS "Users can manage own time entries" ON public.time_entries;
DROP POLICY IF EXISTS "Users can view own password reset codes" ON public.password_reset_codes;

-- Recreate profiles policies using the security definer function
-- Users can only view their own profile if they are active
CREATE POLICY "Users can view own profile"
    ON public.profiles FOR SELECT
    USING (
        auth.uid() = id AND 
        public.is_user_active(auth.uid())
    );

-- Users can only update their own profile if they are active
CREATE POLICY "Users can update own profile"
    ON public.profiles FOR UPDATE
    USING (
        auth.uid() = id AND 
        public.is_user_active(auth.uid())
    )
    WITH CHECK (
        auth.uid() = id AND 
        public.is_user_active(auth.uid())
    );

-- Recreate time_entries policy using the security definer function
-- Users can only manage their own time entries if they are active
CREATE POLICY "Users can manage own time entries"
    ON public.time_entries FOR ALL
    USING (
        auth.uid() = user_id AND 
        public.is_user_active(auth.uid())
    )
    WITH CHECK (
        auth.uid() = user_id AND 
        public.is_user_active(auth.uid())
    );

-- Recreate password_reset_codes policy using the security definer function
-- Users can only view their own password reset codes if they are active
CREATE POLICY "Users can view own password reset codes"
    ON public.password_reset_codes FOR SELECT
    USING (
        auth.uid() = user_id AND 
        public.is_user_active(auth.uid())
    );
