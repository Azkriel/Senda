-- Tareas programadas. Antes de aplicar esta migración, guarda dos secretos en Vault
-- (SQL Editor del panel de Supabase), reemplazando los valores:
--
--   select vault.create_secret('https://<proyecto>.supabase.co/functions/v1/overdue', 'senda_overdue_url');
--   select vault.create_secret('<un texto largo y aleatorio>', 'senda_cron_secret');
--
-- El mismo texto aleatorio va como CRON_SECRET en los secretos de las Edge Functions.

create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.schedule(
  'senda-overdue',
  '*/5 * * * *',
  $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'senda_overdue_url'),
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'senda_cron_secret')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 30000
  );
  $$
);

select cron.schedule('senda-purge', '17 4 * * *', $$ select public.purge_old_trips(); $$);
