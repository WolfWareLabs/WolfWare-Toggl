-- Scheduled jobs: timer-auto-stop (every hour) and hard-delete-job (daily).
-- Requires pg_cron, pg_net, vault (enable in Dashboard → Database → Extensions if needed).
--
-- Before jobs succeed at run time, create Vault secrets (Dashboard → SQL Editor):
--   SELECT vault.create_secret('YOUR_SUPABASE_ANON_KEY', 'anon_key');
--   SELECT vault.create_secret('YOUR_PROJECT_REF', 'project_ref');
--   -- project_ref is the short id only (the subdomain before .supabase.co, no https).
--
-- URLs are built at execution time from project_ref so the same migration works in every environment.

create extension if not exists pg_cron;
create extension if not exists pg_net;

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
