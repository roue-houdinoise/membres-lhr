-- Fiches des membres. Le type, le statut et la cotisation dépendent de l'année : ils auront leur propre table.
create table public.membres (
  id bigint generated always as identity primary key,
  nom text not null check (trim(nom) <> ''),
  prenom text not null check (trim(prenom) <> ''),
  date_naissance date,
  lieu_naissance text,
  sexe text check (sexe in ('H', 'F')),
  telephone text,
  gsm text,
  email text,
  rue text,
  numero text,
  boite text,
  code_postal text,
  localite text,
  date_adhesion date,
  groupe smallint check (groupe between 1 and 5),
  fbc boolean not null default false,
  contact_urgence text,
  remarques text,
  cree_le timestamptz not null default now(),
  modifie_le timestamptz not null default now()
);

create function private.noter_modification() returns trigger
language plpgsql set search_path = ''
as $$ begin new.modifie_le := clock_timestamp(); return new; end $$;

create trigger membres_modification before update on public.membres
  for each row execute function private.noter_modification();

alter table public.membres enable row level security;
revoke all on public.membres from anon, authenticated;
grant select, insert, update, delete on public.membres to authenticated;

create policy "Réservé aux responsables" on public.membres
  for all to authenticated
  using ((select private.est_responsable()))
  with check ((select private.est_responsable()));
