-- Groove Radar: tablas de cada usuario. Pégalo en Supabase → SQL Editor → Run.
create table if not exists public.sessions (
  user_id uuid not null references auth.users(id) on delete cascade,
  id text not null,
  name text not null default '',
  ids jsonb not null default '[]'::jsonb,
  upd bigint not null default 0,
  primary key (user_id, id)
);
create table if not exists public.reactions (
  user_id uuid not null references auth.users(id) on delete cascade,
  track_id text not null,
  v smallint not null check (v in (1, -1)),
  at bigint not null default 0,
  primary key (user_id, track_id)
);
alter table public.sessions enable row level security;
alter table public.reactions enable row level security;
-- Cada persona solo ve y cambia lo suyo.
create policy "sesiones propias" on public.sessions for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "reacciones propias" on public.reactions for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
