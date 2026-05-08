# Galop Toggl - Setup Guide

This guide walks you through setting up the Galop Toggl application from scratch.

## Prerequisites

- Node.js 20+ installed
- npm or yarn package manager
- Supabase account (free tier works)
- Supabase CLI (optional, for local development)

## Installing Supabase CLI

The Supabase CLI is useful for managing migrations, deploying Edge Functions, and linking your local project to your Supabase project.

### Option 1: Homebrew (macOS - Recommended)

```bash
brew install supabase/tap/supabase
```

**Note**: If you get an error about Command Line Tools, update them first:
```bash
sudo rm -rf /Library/Developer/CommandLineTools
sudo xcode-select --install
```

### Option 2: npm (as dev dependency)

Install Supabase CLI as a project dependency (recommended for projects):

```bash
npm install supabase --save-dev
```

Then use it with `npx`:
```bash
npx supabase --version
npx supabase login
```

### Option 3: Using npx (No Installation - Recommended)

You can use Supabase CLI without installing it globally:
```bash
npx supabase --version
```

### Verify Installation

After installation, verify it works:

**If installed via Homebrew:**
```bash
supabase --version
```

**If using npx or npm dev dependency:**
```bash
npx supabase --version
```

### Login to Supabase

Once installed, log in to your Supabase account:

**If installed via Homebrew:**
```bash
supabase login
```

**If using npx or npm dev dependency:**
```bash
npx supabase login
```

This will open your browser to authenticate. After logging in, you can link your project.

### Link Your Project

To link your local project to your Supabase project:

1. Get your project reference ID from the Supabase Dashboard (Settings → General → Reference ID)
2. Run:

   **If installed via Homebrew:**
   ```bash
   supabase link --project-ref your-project-ref
   ```

   **If using npx or npm dev dependency:**
   ```bash
   npx supabase link --project-ref your-project-ref
   ```

## Step 1: Environment Variables

1. Copy the example environment file:
   ```bash
   cp .env.example .env.local
   ```

2. Get your Supabase credentials:
   - Go to [Supabase Dashboard](https://app.supabase.com)
   - Select your project (or create a new one)
   - Navigate to **Settings** → **API**
   - Copy the following:
     - **Project URL** → `VITE_SUPABASE_URL`
     - **anon/public key** → `VITE_SUPABASE_ANON_KEY`

3. Edit `.env.local` and paste your credentials:
   ```env
   VITE_SUPABASE_URL=https://your-project.supabase.co
   VITE_SUPABASE_ANON_KEY=your-anon-key-here
   ```

## Step 2: Database Setup

### Option A: Using Supabase CLI (Recommended)

1. Link your project:
   ```bash
   supabase link --project-ref your-project-ref
   ```

2. Run migrations:
   ```bash
   supabase db push
   ```

### Option B: Using Supabase Dashboard

1. Go to **SQL Editor** in your Supabase Dashboard
2. Run each migration file in order:
   - `001_profiles.sql`
   - `002_departments.sql`
   - `003_time_entries.sql`
   - `004_password_reset_codes.sql`
   - `005_user_invites.sql`
   - `006_outbound_emails.sql`
   - `007_rls_policies.sql`

## Step 3: Create First Admin User

**Important**: The first admin must be created manually.

1. **Create user in Supabase Auth**:
   - Go to **Authentication** → **Users** → **Add User**
   - Choose **Create new user**
   - Enter email and password (must meet requirements: 8+ chars, uppercase, lowercase, number, special char)
   - Copy the user's UUID (shown after creation)

2. **Create profile in database**:
   - Go to **SQL Editor**
   - Run the following SQL (replace placeholders):
   ```sql
   INSERT INTO public.profiles (
       id,
       email,
       first_name,
       last_name,
       role,
       timezone,
       is_active
   ) VALUES (
       'USER_UUID_HERE',  -- Paste UUID from step 1
       'admin@example.com',  -- Admin email
       'Admin',
       'User',
       'admin',
       'Europe/Skopje',  -- Or your timezone
       true
   );
   ```

   See `supabase/migrations/000_create_first_admin.sql` for detailed instructions.

## Step 4: Deploy Edge Functions

### Using Supabase CLI

Deploy all functions at once:
```bash
supabase functions deploy
```

Or deploy individually:
```bash
supabase functions deploy timer-auto-stop
supabase functions deploy invite-user
supabase functions deploy invite-accept
supabase functions deploy invite-validate
supabase functions deploy password-reset
supabase functions deploy overlap-validation
supabase functions deploy export-pdf
supabase functions deploy hard-delete-job
```

### Using Supabase Dashboard

1. Go to **Edge Functions** in your Supabase Dashboard
2. For each function in `supabase/functions/`:
   - Click **Create a new function**
   - Copy the contents of `index.ts` into the editor
   - Copy the contents of `deno.json` into the function's import map
   - Deploy

## Step 5: Configure Edge Function Secrets

1. Go to **Edge Functions** → **Secrets** in Supabase Dashboard
2. Set the following secrets:
   - `SUPABASE_SERVICE_ROLE_KEY` — Already set by default (found in Settings → API)
   - `APP_URL` — Your frontend URL (used by **invite-user** for invite links):
     - Development: `http://localhost:5173` (or your Vite port)
     - Production: Your production URL (e.g. `https://your-app.vercel.app`)
   - `SMTP_USER` — SMTP username (e.g. Gmail address). Required for **invite-user**, **timer-auto-stop**, and **password-reset** to send emails.
   - `SMTP_PASS` — SMTP password (e.g. Gmail App Password). Required for **invite-user**, **timer-auto-stop**, and **password-reset**.
   - `EMAIL_FROM` — (Optional) Sender address; defaults to `SMTP_USER` if unset. Used by invite-user, timer-auto-stop, and password-reset.

## Step 6: Set Up Scheduled Jobs

The project includes migration `009_scheduled_jobs.sql`, which schedules:

- **timer-auto-stop** — every hour (0 * * * *)
- **hard-delete-job** — daily at 03:00 UTC (0 3 * * *)

**Using the migration (recommended)**

1. Enable **pg_cron** and **pg_net** in Supabase Dashboard → Database → Extensions (if not already enabled).
2. Apply the migration (if you haven’t already):
   ```bash
   supabase db push
   ```
   Or run the SQL in `supabase/migrations/009_scheduled_jobs.sql` via the SQL Editor.
3. Store **Vault** secrets (SQL Editor) — cron builds function URLs at run time from **`project_ref`** and sends `Authorization: Bearer` from **`anon_key`**:
   ```sql
   SELECT vault.create_secret('YOUR_SUPABASE_ANON_KEY', 'anon_key');
   SELECT vault.create_secret('YOUR_PROJECT_REF', 'project_ref');
   ```
   Use the anon key from Settings → API. **`project_ref`** is only the project subdomain (e.g. `abcdxyz` from `https://abcdxyz.supabase.co`).

4. If this database **already had** the old 009 with hardcoded URLs, apply migration **`014_reschedule_cron_vault_project_ref.sql`** (or `supabase db push`) so jobs pick up the Vault-based URLs.

**Alternative: External cron**

Use a service like [cron-job.org](https://cron-job.org) or GitHub Actions to POST to your Edge Function URLs with `Authorization: Bearer YOUR_ANON_OR_SERVICE_ROLE_KEY`.

## Step 7: Email Service Configuration

The **invite-user**, **timer-auto-stop**, and **password-reset** Edge Functions send email via Gmail SMTP. Set `SMTP_USER`, `SMTP_PASS`, and (optionally) `EMAIL_FROM` as Edge Function secrets so all three can send:

- **invite-user** — invite link emails
- **timer-auto-stop** — notification when a timer is auto-stopped after 8 hours
- **password-reset** — 6-digit reset code emails

### Gmail SMTP (development)

1. **Create a Gmail App Password**
   - Go to [Google Account Security](https://myaccount.google.com/security) (2FA must be enabled)
   - Under "2-Step Verification", open "App passwords"
   - Create one for "Mail" / "Other" (e.g. "Galop Toggl") and copy the 16-character password

2. **Set Edge Function secrets** (run from project root):
   ```bash
   supabase secrets set SMTP_USER=your@gmail.com
   supabase secrets set SMTP_PASS=your16charapppassword
   supabase secrets set EMAIL_FROM=your@gmail.com   # optional, defaults to SMTP_USER
   ```
   Use your Gmail address and the 16-character app password from Google (no spaces).

3. Redeploy the functions that send email after changing secrets:
   ```bash
   supabase functions deploy invite-user
   supabase functions deploy timer-auto-stop
   supabase functions deploy password-reset
   ```

### Other options (production)

For production, use a dedicated provider (Resend, SendGrid, etc.) with domain verification, or configure Supabase Auth SMTP in the dashboard.

## Step 8: Install Frontend Dependencies

```bash
npm install
```

## Step 9: Start Development Server

```bash
npm run dev
```

The app should now be running at `http://localhost:5173` (or the port shown in terminal).

## Step 10: Verify Setup

1. ✅ Environment variables configured
2. ✅ Database migrations applied
3. ✅ RLS policies active
4. ✅ First admin user created
5. ✅ Edge Functions deployed
6. ✅ Edge Function secrets configured
7. ✅ Email service configured (or background job)
8. ✅ Frontend dependencies installed
9. ✅ Scheduled jobs configured

## Troubleshooting

### Edge Functions Not Working

- Verify secrets are set correctly in Supabase Dashboard
- Check function logs in **Edge Functions** → **Logs**
- Ensure `APP_URL` matches your frontend URL

### Database Errors

- Verify all migrations ran successfully
- Check RLS policies are enabled
- Ensure first admin profile exists and `role = 'admin'`

### Authentication Issues

- Verify `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` are correct
- Check browser console for errors
- Verify user exists in `auth.users` and `profiles` tables

## Next Steps

- Set up email sending (if not done)
- Configure scheduled jobs (if not done)
- Test all features:
  - User login/logout
  - Timer start/stop
  - Time entry creation
  - Admin user management
  - Department management
  - Analytics and exports

## Production Deployment

See `README.md` for deployment instructions to Vercel.

## Post-Migration Status (Mar 2026)

- Web production migration is complete.
- Production web URL: `https://galop-toggl-web-nu.vercel.app`
- Production backend: Supabase project `iixxstgbkcdbozpwazqc`
- Both production and preview web deployments are hosted under the new Vercel account/project.
- Branch mapping in Vercel:
  - `main` -> Production (prod Supabase env vars)
  - `development` and other pre-production deploys -> Preview (dev Supabase env vars)
- Optional cleanup remaining: disconnect/archive the old personal Vercel project when convenient.
