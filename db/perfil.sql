-- Perfil de gustos de cada usuario nuevo (playlist de Spotify o YouTube) y sus recomendaciones.
create table if not exists public.user_profile (
  user_id uuid primary key references auth.users(id) on delete cascade,
  source_url text not null,
  name text not null default '',
  src text not null default '',
  date text not null default '',
  lib jsonb not null default '[]'::jsonb,
  disc jsonb not null default '[]'::jsonb,
  summary jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
alter table public.user_profile enable row level security;
create policy "perfil propio" on public.user_profile for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
