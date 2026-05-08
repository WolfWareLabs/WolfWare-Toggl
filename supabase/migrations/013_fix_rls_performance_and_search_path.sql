-- Fix Supabase advisor warnings:
-- 1. Set search_path on update_updated_at_column (Function Search Path Mutable)
-- 2. Wrap auth.uid() in (select auth.uid()) to prevent per-row re-evaluation (auth_rls_initplan)
-- 3. Standardize admin policies to use is_user_admin() for consistency

-- ============================================================
-- Fix 1: Set search_path on update_updated_at_column function
-- ============================================================
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
    NEW.updated_at = now();
    RETURN NEW;
END;
$$;

-- ============================================================
-- Fix 2 & 3: Recreate all RLS policies with (select auth.uid())
-- ============================================================

-- === PROFILES ===
DROP POLICY IF EXISTS "Users can view own profile" ON public.profiles;
DROP POLICY IF EXISTS "Users can update own profile" ON public.profiles;
DROP POLICY IF EXISTS "Admins can view all profiles" ON public.profiles;
DROP POLICY IF EXISTS "Admins can update user names" ON public.profiles;

CREATE POLICY "Users can view own profile"
    ON public.profiles FOR SELECT
    USING (
        (select auth.uid()) = id AND
        public.is_user_active((select auth.uid()))
    );

CREATE POLICY "Users can update own profile"
    ON public.profiles FOR UPDATE
    USING (
        (select auth.uid()) = id AND
        public.is_user_active((select auth.uid()))
    )
    WITH CHECK (
        (select auth.uid()) = id AND
        public.is_user_active((select auth.uid()))
    );

CREATE POLICY "Admins can view all profiles"
    ON public.profiles FOR SELECT
    USING (public.is_user_admin((select auth.uid())));

CREATE POLICY "Admins can update user names"
    ON public.profiles FOR UPDATE
    USING (public.is_user_admin((select auth.uid())))
    WITH CHECK (public.is_user_admin((select auth.uid())));

-- === DEPARTMENTS ===
-- Note: "All users can view active departments" doesn't use auth.uid(), so no change needed
DROP POLICY IF EXISTS "Admins can manage departments" ON public.departments;

CREATE POLICY "Admins can manage departments"
    ON public.departments FOR ALL
    USING (public.is_user_admin((select auth.uid())))
    WITH CHECK (public.is_user_admin((select auth.uid())));

-- === TIME ENTRIES ===
DROP POLICY IF EXISTS "Users can manage own time entries" ON public.time_entries;
DROP POLICY IF EXISTS "Admins can view all time entries" ON public.time_entries;

CREATE POLICY "Users can manage own time entries"
    ON public.time_entries FOR ALL
    USING (
        (select auth.uid()) = user_id AND
        public.is_user_active((select auth.uid()))
    )
    WITH CHECK (
        (select auth.uid()) = user_id AND
        public.is_user_active((select auth.uid()))
    );

CREATE POLICY "Admins can view all time entries"
    ON public.time_entries FOR SELECT
    USING (public.is_user_admin((select auth.uid())));

-- === PASSWORD RESET CODES ===
DROP POLICY IF EXISTS "Users can view own password reset codes" ON public.password_reset_codes;

CREATE POLICY "Users can view own password reset codes"
    ON public.password_reset_codes FOR SELECT
    USING (
        (select auth.uid()) = user_id AND
        public.is_user_active((select auth.uid()))
    );

-- === USER INVITES ===
DROP POLICY IF EXISTS "Admins can manage user invites" ON public.user_invites;

CREATE POLICY "Admins can manage user invites"
    ON public.user_invites FOR ALL
    USING (public.is_user_admin((select auth.uid())))
    WITH CHECK (public.is_user_admin((select auth.uid())));

-- === OUTBOUND EMAILS ===
DROP POLICY IF EXISTS "Admins can view outbound emails" ON public.outbound_emails;

CREATE POLICY "Admins can view outbound emails"
    ON public.outbound_emails FOR SELECT
    USING (public.is_user_admin((select auth.uid())));
