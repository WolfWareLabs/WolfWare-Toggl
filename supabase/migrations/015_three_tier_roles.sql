-- Migration 015: Three-tier roles (superadmin/admin/user), admin isolation,
-- user_departments junction, must_change_password, and updated RLS policies.
--
-- Roles:
--   superadmin: top-level, manually seeded; invites admins; sees everything.
--   admin: invited by superadmin; isolated to own users (created_by = admin.id)
--          and own companies (departments.created_by = admin.id).
--   user: created directly by an admin (no email invite); only sees companies
--         they are explicitly assigned to via user_departments.

-- ============================================================
-- 1. Extend profiles.role to allow 'superadmin'
-- ============================================================
ALTER TABLE public.profiles
    DROP CONSTRAINT IF EXISTS profiles_role_check;

ALTER TABLE public.profiles
    ADD CONSTRAINT profiles_role_check
    CHECK (role IN ('superadmin', 'admin', 'user'));

-- ============================================================
-- 2. Add ownership + must_change_password to profiles
-- ============================================================
ALTER TABLE public.profiles
    ADD COLUMN IF NOT EXISTS created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL;

ALTER TABLE public.profiles
    ADD COLUMN IF NOT EXISTS must_change_password BOOLEAN NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS profiles_created_by_idx ON public.profiles(created_by);

-- ============================================================
-- 3. Add ownership to departments
-- ============================================================
ALTER TABLE public.departments
    ADD COLUMN IF NOT EXISTS created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS departments_created_by_idx ON public.departments(created_by);

-- ============================================================
-- 4. Add invited_role to user_invites (now used only for admin invites)
-- ============================================================
ALTER TABLE public.user_invites
    ADD COLUMN IF NOT EXISTS invited_role TEXT NOT NULL DEFAULT 'admin'
    CHECK (invited_role IN ('admin', 'user'));

-- Invalidate any pre-existing pending invites left over from the old user-invite flow
UPDATE public.user_invites
SET accepted_at = now()
WHERE accepted_at IS NULL;

-- ============================================================
-- 5. user_departments junction (which companies a user is assigned to)
-- ============================================================
CREATE TABLE IF NOT EXISTS public.user_departments (
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    department_id UUID NOT NULL REFERENCES public.departments(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, department_id)
);

CREATE INDEX IF NOT EXISTS user_departments_user_idx ON public.user_departments(user_id);
CREATE INDEX IF NOT EXISTS user_departments_department_idx ON public.user_departments(department_id);

ALTER TABLE public.user_departments ENABLE ROW LEVEL SECURITY;

-- ============================================================
-- 6. Helper: is_user_superadmin
-- ============================================================
CREATE OR REPLACE FUNCTION public.is_user_superadmin(user_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    RETURN EXISTS (
        SELECT 1 FROM public.profiles
        WHERE id = user_id AND role = 'superadmin' AND is_active = true
    );
END;
$$;

-- ============================================================
-- 7. RLS: profiles
-- Replace the legacy "admin sees all" with isolated admin scope + superadmin override
-- ============================================================
DROP POLICY IF EXISTS "Admins can view all profiles" ON public.profiles;
DROP POLICY IF EXISTS "Admins can update user names" ON public.profiles;

CREATE POLICY "Admins can view their users"
    ON public.profiles FOR SELECT
    USING (
        public.is_user_admin((select auth.uid()))
        AND created_by = (select auth.uid())
    );

CREATE POLICY "Admins can update their users"
    ON public.profiles FOR UPDATE
    USING (
        public.is_user_admin((select auth.uid()))
        AND created_by = (select auth.uid())
    )
    WITH CHECK (
        public.is_user_admin((select auth.uid()))
        AND created_by = (select auth.uid())
    );

CREATE POLICY "Superadmin can view all profiles"
    ON public.profiles FOR SELECT
    USING (public.is_user_superadmin((select auth.uid())));

CREATE POLICY "Superadmin can update profiles"
    ON public.profiles FOR UPDATE
    USING (public.is_user_superadmin((select auth.uid())))
    WITH CHECK (public.is_user_superadmin((select auth.uid())));

-- ============================================================
-- 8. RLS: departments
-- Users now only see departments they are explicitly assigned to.
-- Admins manage only their own departments. Superadmin manages all.
-- ============================================================
DROP POLICY IF EXISTS "All users can view active departments" ON public.departments;
DROP POLICY IF EXISTS "Admins can manage departments" ON public.departments;

CREATE POLICY "Users can view assigned departments"
    ON public.departments FOR SELECT
    USING (
        is_active = true
        AND public.is_user_active((select auth.uid()))
        AND EXISTS (
            SELECT 1 FROM public.user_departments ud
            WHERE ud.department_id = departments.id
              AND ud.user_id = (select auth.uid())
        )
    );

CREATE POLICY "Admins can manage their departments"
    ON public.departments FOR ALL
    USING (
        public.is_user_admin((select auth.uid()))
        AND created_by = (select auth.uid())
    )
    WITH CHECK (
        public.is_user_admin((select auth.uid()))
        AND created_by = (select auth.uid())
    );

CREATE POLICY "Superadmin can manage all departments"
    ON public.departments FOR ALL
    USING (public.is_user_superadmin((select auth.uid())))
    WITH CHECK (public.is_user_superadmin((select auth.uid())));

-- ============================================================
-- 9. RLS: user_departments
-- ============================================================
CREATE POLICY "Users can view own assignments"
    ON public.user_departments FOR SELECT
    USING (
        (select auth.uid()) = user_id
        AND public.is_user_active((select auth.uid()))
    );

CREATE POLICY "Admins can manage their users assignments"
    ON public.user_departments FOR ALL
    USING (
        public.is_user_admin((select auth.uid()))
        AND EXISTS (
            SELECT 1 FROM public.profiles p
            WHERE p.id = user_departments.user_id
              AND p.created_by = (select auth.uid())
        )
    )
    WITH CHECK (
        public.is_user_admin((select auth.uid()))
        AND EXISTS (
            SELECT 1 FROM public.profiles p
            WHERE p.id = user_departments.user_id
              AND p.created_by = (select auth.uid())
        )
    );

CREATE POLICY "Superadmin can view all assignments"
    ON public.user_departments FOR SELECT
    USING (public.is_user_superadmin((select auth.uid())));

-- ============================================================
-- 10. RLS: time_entries
-- Admins can only see entries from their own users.
-- ============================================================
DROP POLICY IF EXISTS "Admins can view all time entries" ON public.time_entries;

CREATE POLICY "Admins can view their users time entries"
    ON public.time_entries FOR SELECT
    USING (
        public.is_user_admin((select auth.uid()))
        AND EXISTS (
            SELECT 1 FROM public.profiles p
            WHERE p.id = time_entries.user_id
              AND p.created_by = (select auth.uid())
        )
    );

CREATE POLICY "Superadmin can view all time entries"
    ON public.time_entries FOR SELECT
    USING (public.is_user_superadmin((select auth.uid())));

-- ============================================================
-- 11. RLS: user_invites (admin invites only, superadmin only)
-- ============================================================
DROP POLICY IF EXISTS "Admins can manage user invites" ON public.user_invites;

CREATE POLICY "Superadmin can manage user invites"
    ON public.user_invites FOR ALL
    USING (public.is_user_superadmin((select auth.uid())))
    WITH CHECK (public.is_user_superadmin((select auth.uid())));

-- ============================================================
-- 12. RLS: outbound_emails (audit log, superadmin only)
-- ============================================================
DROP POLICY IF EXISTS "Admins can view outbound emails" ON public.outbound_emails;

CREATE POLICY "Superadmin can view outbound emails"
    ON public.outbound_emails FOR SELECT
    USING (public.is_user_superadmin((select auth.uid())));
