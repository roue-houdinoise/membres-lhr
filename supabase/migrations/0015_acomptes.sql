-- Acomptes : argent déjà reçu pour une inscription qui n'est pas encore payée en entier.
-- Une fois le reste reçu, l'inscription passe à « payé » et garde ses acomptes, avec leur date et leur mode.
create table public.acomptes (
  id bigint generated always as identity primary key,
  inscription_id bigint not null references public.inscriptions (id) on delete cascade,
  montant numeric(8,2) not null check (montant > 0),
  mode text not null check (mode in ('liquide', 'banque')),
  date_paiement date not null,
  cree_le timestamptz not null default now()
);
create index acomptes_inscription on public.acomptes (inscription_id);
alter table public.acomptes enable row level security;
revoke all on public.acomptes from anon, authenticated;
grant select, insert, delete on public.acomptes to authenticated;
create policy "Réservé aux responsables" on public.acomptes for all to authenticated
  using ((select private.est_responsable())) with check ((select private.est_responsable()));

-- Note un montant reçu pour une ou plusieurs lignes : tout réussit ou rien n'est changé.
-- p_lignes : [{"id": 12, "montant": 25, "reste": 25}] ; « reste » est ce que l'écran affichait.
-- S'il a changé entre-temps, rien n'est noté : deux responsables ne peuvent pas noter le même paiement.
create function public.encaisser_inscriptions(p_lignes jsonb, p_date date, p_mode text) returns int
language plpgsql set search_path = '' as $$
declare l record; i record; deja numeric; n int := 0;
begin
  for l in select * from jsonb_to_recordset(p_lignes) as x(id bigint, montant numeric, reste numeric) order by x.id loop
    select s.montant, s.paye, s.attente into i from public.inscriptions s where s.id = l.id for update;
    select coalesce(sum(a.montant), 0) into deja from public.acomptes a where a.inscription_id = l.id;
    if (not i.paye and not i.attente and i.montant - deja = l.reste and l.montant > 0 and l.montant <= l.reste) is not true then
      raise exception 'inscription modifiée entre-temps' using errcode = 'P0001';
    end if;
    if l.montant = l.reste then
      update public.inscriptions set paye = true, mode = p_mode, date_paiement = p_date where id = l.id;
    else
      insert into public.acomptes (inscription_id, montant, mode, date_paiement) values (l.id, l.montant, p_mode, p_date);
    end if;
    n := n + 1;
  end loop;
  return n;
end $$;

-- Même chose pour les équipements ; le détail des paiements se remplit tout seul (voir 0013)
create function public.encaisser_articles(p_lignes jsonb, p_date date, p_mode text) returns int
language plpgsql set search_path = '' as $$
declare l record; reste numeric; n int := 0;
begin
  for l in select * from jsonb_to_recordset(p_lignes) as x(id bigint, montant numeric, reste numeric) order by x.id loop
    select c.prix * c.quantite - c.montant_paye into reste from public.commandes c where c.id = l.id for update;
    if (reste = l.reste and l.montant > 0 and l.montant <= reste) is not true then
      raise exception 'commande modifiée entre-temps' using errcode = 'P0001';
    end if;
    update public.commandes set montant_paye = montant_paye + l.montant, date_paiement = p_date, mode = p_mode where id = l.id;
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function public.encaisser_inscriptions(jsonb, date, text), public.encaisser_articles(jsonb, date, text) from public, anon;
grant execute on function public.encaisser_inscriptions(jsonb, date, text), public.encaisser_articles(jsonb, date, text) to authenticated;
