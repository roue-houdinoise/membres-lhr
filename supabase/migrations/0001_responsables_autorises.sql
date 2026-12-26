-- Personnes autorisées à utiliser l'application.
-- Les adresses s'ajoutent dans Supabase, jamais dans ce dépôt.
create table public.responsables (
  email text primary key check (email = lower(trim(email)) and email like '%_@_%'),
  nom text,
  ajoute_le timestamptz not null default now()
);

create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated;

-- Vrai si la personne connectée figure dans la liste des responsables
create function private.est_responsable() returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.responsables r
    where r.email = lower(auth.jwt() ->> 'email')
  );
$$;
revoke all on function private.est_responsable() from public;
grant execute on function private.est_responsable() to authenticated;

alter table public.responsables enable row level security;
revoke all on public.responsables from anon, authenticated;
grant select on public.responsables to authenticated;

create policy "Les responsables voient la liste" on public.responsables
  for select to authenticated
  using ((select private.est_responsable()));
