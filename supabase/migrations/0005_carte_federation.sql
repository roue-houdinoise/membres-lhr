-- Carte de la fédération (FBC) : demandée année par année et payée à part de l'inscription
alter table public.affiliations
  add column carte boolean not null default false,
  add column carte_prix numeric(8,2) check (carte_prix >= 0),  -- vide = prix inconnu
  add column carte_payee boolean,                              -- vide = paiement non précisé
  add column carte_date date,
  add constraint carte_absente_sans_detail
    check (carte or (carte_prix is null and carte_payee is null and carte_date is null)),
  add constraint carte_date_si_payee check (carte_date is null or carte_payee is true);

alter table public.tarifs add column carte numeric(8,2) check (carte >= 0);  -- vide = prix pas encore connu
