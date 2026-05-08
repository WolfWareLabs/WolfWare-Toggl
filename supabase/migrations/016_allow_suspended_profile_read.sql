-- Allow suspended users to authenticate and reach the paywall screen.
-- They still cannot read/write business data because those policies keep
-- the is_user_active checks.

DROP POLICY IF EXISTS "Users can view own profile" ON public.profiles;

CREATE POLICY "Users can view own profile"
    ON public.profiles FOR SELECT
    USING (
        (select auth.uid()) = id
    );
