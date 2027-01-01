-- Demandes de paiement par e-mail : une par réservation d'événement, ou une par membre pour ses équipements.
-- Le numéro sert de communication (SOUPER-0042) et ne change jamais.
create table public.demandes (
  id bigint generated always as identity primary key,
  reservation uuid unique,
  membre_id bigint unique references public.membres (id) on delete cascade,
  email text check (length(email) <= 200),       -- seulement si la personne n'a pas d'adresse dans sa fiche
  dernier_envoi timestamptz,
  dernier_montant numeric(8,2),
  nb_envois int not null default 0,
  cree_le timestamptz not null default now(),
  check (num_nonnulls(reservation, membre_id) = 1)
);
alter table public.demandes enable row level security;
revoke all on public.demandes from anon, authenticated;
grant select, insert, update on public.demandes to authenticated;
create policy "Réservé aux responsables" on public.demandes for all to authenticated
  using ((select private.est_responsable())) with check ((select private.est_responsable()));

-- Compte du club, bénéficiaire et adresse d'envoi : lisibles par les responsables, modifiables seulement dans Supabase.
-- Les valeurs ne sont pas dans le dépôt, qui est public.
create table public.reglages (
  cle text primary key check (cle in ('iban', 'beneficiaire', 'expediteur')),
  contenu text not null check (trim(contenu) <> '')
);
alter table public.reglages enable row level security;
revoke all on public.reglages from anon, authenticated;
grant select on public.reglages to authenticated;
create policy "Réservé aux responsables" on public.reglages for select to authenticated
  using ((select private.est_responsable()));
