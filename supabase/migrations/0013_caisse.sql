-- Mode de paiement des cotisations et des cartes (vide = non précisé, par exemple pour les années reprises de l'Excel)
alter table public.affiliations
  add column mode text check (mode in ('liquide', 'banque')),
  add column carte_mode text check (carte_mode in ('liquide', 'banque'));

-- Détail des paiements d'équipements : un article peut être payé en plusieurs fois, à des dates différentes.
-- Cette table est remplie automatiquement ; personne n'y écrit directement.
create table public.paiements_commandes (
  id bigint generated always as identity primary key,
  commande_id bigint not null references public.commandes (id) on delete cascade,
  montant numeric(8,2) not null check (montant > 0),
  mode text check (mode in ('liquide', 'banque')),
  date_paiement date not null,
  cree_le timestamptz not null default now()
);
create index paiements_commandes_commande on public.paiements_commandes (commande_id);
alter table public.paiements_commandes enable row level security;
revoke all on public.paiements_commandes from anon, authenticated;
grant select on public.paiements_commandes to authenticated;
create policy "Réservé aux responsables" on public.paiements_commandes for select to authenticated
  using ((select private.est_responsable()));

insert into public.paiements_commandes (commande_id, montant, mode, date_paiement)
  select id, montant_paye, mode, coalesce(date_paiement, current_date) from public.commandes where montant_paye > 0;

create function private.noter_paiement() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  avant numeric := case when tg_op = 'UPDATE' then old.montant_paye else 0 end;
  ecart numeric := new.montant_paye - avant;
  p record;
begin
  if ecart > 0 then
    insert into public.paiements_commandes (commande_id, montant, mode, date_paiement)
      values (new.id, ecart, new.mode, coalesce(new.date_paiement, current_date));
    return null;
  end if;
  -- Montant diminué : c'est une correction, on retire à partir du dernier paiement
  while ecart < 0 loop
    select * into p from public.paiements_commandes where commande_id = new.id order by id desc limit 1;
    exit when not found;
    if p.montant <= -ecart then
      delete from public.paiements_commandes where id = p.id;
      ecart := ecart + p.montant;
    else
      update public.paiements_commandes set montant = p.montant + ecart where id = p.id;
      ecart := 0;
    end if;
  end loop;
  -- Date ou mode corrigés : ils concernent le dernier paiement
  if tg_op = 'UPDATE' and new.montant_paye > 0 and (new.mode, new.date_paiement) is distinct from (old.mode, old.date_paiement) then
    update public.paiements_commandes set mode = new.mode, date_paiement = coalesce(new.date_paiement, date_paiement)
      where id = (select max(id) from public.paiements_commandes where commande_id = new.id);
  end if;
  return null;
end $$;
revoke all on function private.noter_paiement() from public, anon, authenticated;
create trigger commandes_paiements after insert or update on public.commandes for each row execute function private.noter_paiement();
