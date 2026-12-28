-- Soupers et voyages en car
create table public.evenements (
  id bigint generated always as identity primary key,
  nom text not null check (trim(nom) <> ''),
  type text not null check (type in ('souper', 'car')),
  date date not null,
  heure time,
  lieu text,
  date_limite date,
  places int check (places > 0),               -- vide = pas de limite
  tarifs jsonb not null default '[]' check (jsonb_typeof(tarifs) = 'array'),  -- [{"nom": "...", "prix": 25}], prix null = pas encore connu
  menus jsonb not null default '[]' check (jsonb_typeof(menus) = 'array'),    -- ["Porchetta", "Poulet"]
  infos text,
  cree_le timestamptz not null default now(),
  modifie_le timestamptz not null default now()
);

-- Une ligne par personne, membre ou non
create table public.inscriptions (
  id bigint generated always as identity primary key,
  evenement_id bigint not null references public.evenements (id) on delete cascade,
  membre_id bigint references public.membres (id) on delete set null,
  reservation uuid not null,                   -- personnes inscrites ensemble
  nom text not null check (trim(nom) <> ''),
  prenom text,
  groupe smallint check (groupe between 1 and 5),
  tarif text,
  montant numeric(8,2) check (montant >= 0),   -- vide = prix pas encore connu
  menu text,
  attente boolean not null default false,
  paye boolean not null default false,
  mode text check (mode in ('liquide', 'banque')),
  date_paiement date,
  remarque text,
  cree_le timestamptz not null default now(),
  modifie_le timestamptz not null default now(),
  check (paye or (mode is null and date_paiement is null))
);
create unique index inscriptions_membre_unique on public.inscriptions (evenement_id, membre_id) where membre_id is not null;
create index inscriptions_membre on public.inscriptions (membre_id);

create trigger evenements_modification before update on public.evenements
  for each row execute function private.noter_modification();
create trigger inscriptions_modification before update on public.inscriptions
  for each row execute function private.noter_modification();

alter table public.evenements enable row level security;
alter table public.inscriptions enable row level security;
revoke all on public.evenements, public.inscriptions from anon, authenticated;
grant select, insert, update, delete on public.evenements, public.inscriptions to authenticated;

create policy "Réservé aux responsables" on public.evenements for all to authenticated
  using ((select private.est_responsable())) with check ((select private.est_responsable()));
create policy "Réservé aux responsables" on public.inscriptions for all to authenticated
  using ((select private.est_responsable())) with check ((select private.est_responsable()));
