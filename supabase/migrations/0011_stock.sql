-- Stock du club. Le nombre disponible n'est pas enregistré : il est toujours recalculé.
--   disponible = corrections et inventaires + articles reçus pour le stock - articles pris par les membres
alter table public.commandes
  add column article_id bigint references public.articles (id),
  add column pour_stock boolean not null default false,   -- commandé au fournisseur pour le stock, sans membre
  add column du_stock boolean not null default false;     -- commande d'un membre servie depuis le stock
update public.commandes c set article_id = a.id from public.articles a where a.nom = c.article;
create index commandes_article on public.commandes (article_id);

alter table public.commandes
  drop constraint commandes_recu_dans_un_lot,
  add constraint commandes_recu_dans_un_lot check (recu = 0 or lot_id is not null or du_stock),
  add constraint commandes_pour_stock check (not pour_stock or (article_id is not null and membre_id is null and not du_stock and prix = 0 and livre = 0)),
  add constraint commandes_du_stock check (not du_stock or (article_id is not null and lot_id is null and recu = quantite));

create table public.stock_mouvements (
  id bigint generated always as identity primary key,
  article_id bigint not null references public.articles (id),
  taille text not null check (trim(taille) <> ''),
  nombre int not null check (nombre <> 0 and nombre between -999 and 999),
  motif text not null check (trim(motif) <> ''),
  date_mouvement date not null,
  cree_le timestamptz not null default now()
);
create index stock_mouvements_article on public.stock_mouvements (article_id);
alter table public.stock_mouvements enable row level security;
revoke all on public.stock_mouvements from anon, authenticated;
grant select, insert on public.stock_mouvements to authenticated;
create policy "Réservé aux responsables" on public.stock_mouvements for all to authenticated
  using ((select private.est_responsable())) with check ((select private.est_responsable()));

create function private.stock_disponible(p_article bigint, p_taille text) returns int
language sql stable set search_path = '' as $$
  select (coalesce((select sum(m.nombre) from public.stock_mouvements m where m.article_id = p_article and lower(trim(m.taille)) = lower(trim(p_taille))), 0)
    + coalesce((select sum(case when c.pour_stock then c.recu else -c.quantite end) from public.commandes c
        where c.article_id = p_article and lower(trim(c.taille)) = lower(trim(p_taille)) and (c.pour_stock or c.du_stock)), 0))::int;
$$;

-- Deux responsables ne peuvent pas prendre la même dernière pièce : chacun attend son tour
create function private.reserver_stock(p_article bigint, p_taille text) returns void
language sql set search_path = '' as $$
  select pg_advisory_xact_lock(hashtextextended('stock ' || p_article || ' ' || lower(trim(p_taille)), 0));
$$;

create function private.verifier_stock() returns trigger
language plpgsql set search_path = '' as $$
declare x record;
begin
  for x in
    select distinct (l ->> 'article_id')::bigint as article, lower(trim(l ->> 'taille')) as taille
    from unnest(array[case when tg_op <> 'INSERT' then to_jsonb(old) end, case when tg_op <> 'DELETE' then to_jsonb(new) end]) l
    where l is not null and (tg_table_name = 'stock_mouvements' or (l ->> 'pour_stock')::boolean or (l ->> 'du_stock')::boolean)
    order by 1, 2
  loop
    perform private.reserver_stock(x.article, x.taille);
    if private.stock_disponible(x.article, x.taille) < 0 then
      raise exception 'stock insuffisant' using errcode = 'P0001';
    end if;
  end loop;
  return null;
end $$;
create trigger commandes_stock after insert or update or delete on public.commandes for each row execute function private.verifier_stock();
create trigger mouvements_stock after insert or update or delete on public.stock_mouvements for each row execute function private.verifier_stock();

-- Note le nombre réellement compté ; la différence devient une correction datée
create function public.compter_stock(p_article bigint, p_taille text, p_compte int, p_date date, p_motif text) returns int
language plpgsql set search_path = '' as $$
declare ecart int;
begin
  if p_compte is null or p_compte < 0 then raise exception 'nombre invalide' using errcode = 'P0001'; end if;
  perform private.reserver_stock(p_article, p_taille);
  ecart := p_compte - private.stock_disponible(p_article, p_taille);
  if ecart <> 0 then
    insert into public.stock_mouvements (article_id, taille, nombre, motif, date_mouvement) values (p_article, trim(p_taille), ecart, p_motif, p_date);
  end if;
  return ecart;
end $$;

revoke all on function private.stock_disponible(bigint, text), private.reserver_stock(bigint, text), private.verifier_stock(),
  public.compter_stock(bigint, text, int, date, text) from public, anon;
grant execute on function private.stock_disponible(bigint, text), private.reserver_stock(bigint, text),
  public.compter_stock(bigint, text, int, date, text) to authenticated;
