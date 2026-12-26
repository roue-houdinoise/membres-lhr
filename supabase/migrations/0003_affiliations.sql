-- Une affiliation par membre et par année calendrier (elle se termine toujours le 31/12)
create table public.affiliations (
  id bigint generated always as identity primary key,
  membre_id bigint not null references public.membres (id) on delete cascade,
  annee smallint not null check (annee between 2000 and 2100),
  type text not null check (type in ('cycliste', 'sympathisant')),
  -- un membre du comité fait automatiquement partie de l'assemblée générale
  statut text not null default 'simple' check (statut in ('simple', 'ag', 'comite')),
  cotisation numeric(8,2) check (cotisation >= 0),            -- vide = montant inconnu
  equipement text,
  montant_equipement numeric(8,2) not null default 0 check (montant_equipement >= 0),
  paye boolean not null default false,
  date_paiement date,                                         -- vide = date inconnue
  cree_le timestamptz not null default now(),
  modifie_le timestamptz not null default now(),
  unique (membre_id, annee),
  check (paye or date_paiement is null)
);
create index affiliations_annee on public.affiliations (annee);

create trigger affiliations_modification before update on public.affiliations
  for each row execute function private.noter_modification();

alter table public.affiliations enable row level security;
revoke all on public.affiliations from anon, authenticated;
grant select, insert, update, delete on public.affiliations to authenticated;

create policy "Réservé aux responsables" on public.affiliations
  for all to authenticated
  using ((select private.est_responsable()))
  with check ((select private.est_responsable()));
