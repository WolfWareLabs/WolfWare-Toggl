-- Replace pg_cron jobs that used a hardcoded Supabase project URL in 009 with the
-- Vault project_ref + anon_key pattern (same bodies as current 009_scheduled_jobs.sql).
--
-- Applies cleanly on:
--   - DBs that already ran the old 009 (hardcoded ref): removes stale URLs.
--   - DBs that ran the new 009 first: unschedules then re-schedules identical jobs (no-op effect).
--
-- Ensure Vault secrets anon_key and project_ref exist before relying on cron (see 009 comments).

select cron.unschedule('timer-auto-stop');
select cron.unschedule('hard-delete-job');

select cron.schedule(
  'timer-auto-stop',
  '0 * * * *',
  $$
  select net.http_post(
    url := 'https://' || (select decrypted_secret::text from vault.decrypted_secrets where name = 'project_ref' limit 1) || '.supabase.co/functions/v1/timer-auto-stop',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (select decrypted_secret::text from vault.decrypted_secrets where name = 'anon_key' limit 1)
    ),
    body := '{}'::jsonb
  ) as request_id;
  $$
);

select cron.schedule(
  'hard-delete-job',
  '0 3 * * *',
  $$
  select net.http_post(
    url := 'https://' || (select decrypted_secret::text from vault.decrypted_secrets where name = 'project_ref' limit 1) || '.supabase.co/functions/v1/hard-delete-job',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (select decrypted_secret::text from vault.decrypted_secrets where name = 'anon_key' limit 1)
    ),
    body := '{}'::jsonb
  ) as request_id;
  $$
);
