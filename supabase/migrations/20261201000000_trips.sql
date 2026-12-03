-- Salidas de Senda: plan con hora de regreso, posición en vivo y avisos a contactos.
-- Solo las Edge Functions (con la clave de servicio) leen y escriben: RLS activo sin políticas.

create table if not exists public.trips (
  id uuid primary key,
  name text not null,
  notes text,
  return_by timestamptz not null,
  grace_min int not null default 60 check (grace_min between 0 and 1440),
  contacts jsonb not null default '[]'::jsonb,
  share_token text not null unique,
  owner_secret_hash text not null,
  status text not null default 'active' check (status in ('active', 'closed')),
  started_at timestamptz not null default now(),
  closed_at timestamptz,
  alerted_at timestamptz,
  battery_alerted_at timestamptz,
  last_lat double precision,
  last_lon double precision,
  last_ele double precision,
  last_acc double precision,
  last_at timestamptz,
  last_battery real
);

create index if not exists trips_overdue_idx on public.trips (return_by) where status = 'active' and alerted_at is null;

create table if not exists public.trip_positions (
  trip_id uuid not null references public.trips (id) on delete cascade,
  at timestamptz not null,
  lat double precision not null,
  lon double precision not null
);
create index if not exists trip_positions_trip_idx on public.trip_positions (trip_id, at);

alter table public.trips enable row level security;
alter table public.trip_positions enable row level security;

-- Privacidad: borrar las salidas cerradas hace más de 30 días (ver 20261201000100_cron.sql).
create or replace function public.purge_old_trips() returns void language sql as $$
  delete from public.trips where status = 'closed' and closed_at < now() - interval '30 days';
$$;
