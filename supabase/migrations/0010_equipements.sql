-- Équipements : catalogue, lots commandés au fournisseur et articles commandés par les membres
create table public.articles (
  id bigint generated always as identity primary key,
  nom text not null unique check (trim(nom) <> ''),
  prix numeric(8,2) not null check (prix >= 0),
  ordre int not null default 100,
  actif boolean not null default true
);
insert into public.articles (nom, prix, ordre) values
  ('Maillot manches courtes normal', 55, 1), ('Maillot manches courtes pro homme/femme', 70, 2),
  ('Maillot manches longues normal', 60, 3), ('Maillot manches longues pro', 80, 4),
  ('Cuissard Lycra', 75, 5), ('Combinaison', 120, 6), ('Collant', 85, 7), ('Coupe-vent Body', 58, 8),
  ('Veste Windtex', 110, 9), ('Veste Gabba ML', 145, 10), ('Couvre-chaussures', 35, 11), ('Gants', 18, 12), ('Manchettes', 20, 13);

create table public.lots (
  id bigint generated always as identity primary key,
  nom text not null unique check (trim(nom) <> ''),
  date_commande date,                       -- vide = lot en préparation, pas encore envoyé au fournisseur
  remarque text,
  cree_le timestamptz not null default now(),
  modifie_le timestamptz not null default now()
);

create table public.commandes (
  id bigint generated always as identity primary key,
  membre_id bigint references public.membres (id) on delete set null,
  nom text not null check (trim(nom) <> ''),
  prenom text,
  article text not null check (trim(article) <> ''),   -- nom et prix au moment de la commande
  prix numeric(8,2) not null check (prix >= 0),
  taille text not null check (trim(taille) <> ''),
  quantite int not null check (quantite between 1 and 99),
  date_commande date not null,
  lot_id bigint references public.lots (id) on delete set null,
  recu int not null default 0 check (recu >= 0),
  date_reception date,
  livre int not null default 0 check (livre >= 0),
  date_livraison date,
  montant_paye numeric(8,2) not null default 0 check (montant_paye >= 0),
  mode text check (mode in ('liquide', 'banque')),
  date_paiement date,
  remarque text,
  cree_le timestamptz not null default now(),
  modifie_le timestamptz not null default now(),
  constraint commandes_quantites check (livre <= recu and recu <= quantite),
  constraint commandes_recu_dans_un_lot check (recu = 0 or lot_id is not null),
  constraint commandes_pas_trop_paye check (montant_paye <= prix * quantite)
);
create index commandes_membre on public.commandes (membre_id);
create index commandes_lot on public.commandes (lot_id);

create trigger lots_modification before update on public.lots for each row execute function private.noter_modification();
create trigger commandes_modification before update on public.commandes for each row execute function private.noter_modification();

alter table public.articles enable row level security;
alter table public.lots enable row level security;
alter table public.commandes enable row level security;
revoke all on public.articles, public.lots, public.commandes from anon, authenticated;
grant select, insert, update, delete on public.articles, public.lots, public.commandes to authenticated;
create policy "Réservé aux responsables" on public.articles for all to authenticated
  using ((select private.est_responsable())) with check ((select private.est_responsable()));
create policy "Réservé aux responsables" on public.lots for all to authenticated
  using ((select private.est_responsable())) with check ((select private.est_responsable()));
create policy "Réservé aux responsables" on public.commandes for all to authenticated
  using ((select private.est_responsable())) with check ((select private.est_responsable()));

-- Opérations sur plusieurs articles à la fois : tout réussit ou rien n'est changé.
-- Elles s'exécutent avec les droits de la personne connectée (les règles ci-dessus s'appliquent).
create function public.creer_lot(p_nom text, p_date date, p_remarque text, p_lignes bigint[]) returns bigint
language plpgsql set search_path = '' as $$
declare v_id bigint; n int;
begin
  insert into public.lots (nom, date_commande, remarque) values (p_nom, p_date, p_remarque) returning id into v_id;
  update public.commandes set lot_id = v_id where id = any (p_lignes) and lot_id is null;
  get diagnostics n = row_count;
  if n <> cardinality(p_lignes) then raise exception 'articles déjà dans un lot' using errcode = 'P0001'; end if;
  return v_id;
end $$;

create function public.recevoir_articles(p_lignes jsonb, p_date date) returns int
language plpgsql set search_path = '' as $$
declare n int;
begin
  update public.commandes c set recu = c.recu + x.nombre, date_reception = p_date
    from jsonb_to_recordset(p_lignes) as x(id bigint, nombre int) where c.id = x.id and x.nombre > 0;
  get diagnostics n = row_count;
  return n;
end $$;

create function public.livrer_articles(p_ids bigint[], p_date date) returns int
language plpgsql set search_path = '' as $$
declare n int;
begin
  update public.commandes set livre = recu, date_livraison = p_date where id = any (p_ids) and recu > livre;
  get diagnostics n = row_count;
  return n;
end $$;

create function public.payer_articles(p_ids bigint[], p_date date, p_mode text) returns int
language plpgsql set search_path = '' as $$
declare n int;
begin
  update public.commandes set montant_paye = prix * quantite, date_paiement = p_date, mode = p_mode
    where id = any (p_ids) and montant_paye < prix * quantite;
  get diagnostics n = row_count;
  return n;
end $$;

revoke all on function public.creer_lot(text, date, text, bigint[]), public.recevoir_articles(jsonb, date),
  public.livrer_articles(bigint[], date), public.payer_articles(bigint[], date, text) from public, anon;
grant execute on function public.creer_lot(text, date, text, bigint[]), public.recevoir_articles(jsonb, date),
  public.livrer_articles(bigint[], date), public.payer_articles(bigint[], date, text) to authenticated;
