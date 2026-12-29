-- Échange de taille : la commande d'origine reste inchangée. L'échange est une ligne à part, gratuite,
-- et la pièce rendue (taille_rendue) rentre dans le stock.
alter table public.commandes
  add column echange_de bigint references public.commandes (id),
  add column taille_rendue text,
  add constraint commandes_echange check (
    (echange_de is null and taille_rendue is null)
    or (echange_de is not null and trim(taille_rendue) <> '' and article_id is not null and prix = 0 and not pour_stock));
create index commandes_echange_de on public.commandes (echange_de);

create or replace function private.stock_disponible(p_article bigint, p_taille text) returns int
language sql stable set search_path = '' as $$
  select (coalesce((select sum(m.nombre) from public.stock_mouvements m where m.article_id = p_article and lower(trim(m.taille)) = lower(trim(p_taille))), 0)
    + coalesce((select sum(case when c.pour_stock then c.recu else -c.quantite end) from public.commandes c
        where c.article_id = p_article and lower(trim(c.taille)) = lower(trim(p_taille)) and (c.pour_stock or c.du_stock)), 0)
    + coalesce((select sum(c.quantite) from public.commandes c
        where c.article_id = p_article and lower(trim(c.taille_rendue)) = lower(trim(p_taille))), 0))::int;
$$;

create or replace function private.verifier_stock() returns trigger
language plpgsql set search_path = '' as $$
declare x record;
begin
  for x in
    select distinct (l ->> 'article_id')::bigint as article, lower(trim(t.taille)) as taille
    from unnest(array[case when tg_op <> 'INSERT' then to_jsonb(old) end, case when tg_op <> 'DELETE' then to_jsonb(new) end]) l
    cross join lateral (values
      (case when tg_table_name = 'stock_mouvements' or (l ->> 'pour_stock')::boolean or (l ->> 'du_stock')::boolean then l ->> 'taille' end),
      (l ->> 'taille_rendue')) t(taille)
    where l is not null and t.taille is not null
    order by 1, 2
  loop
    perform private.reserver_stock(x.article, x.taille);
    if private.stock_disponible(x.article, x.taille) < 0 then
      raise exception 'stock insuffisant' using errcode = 'P0001';
    end if;
  end loop;
  return null;
end $$;

-- On ne peut pas échanger plus de pièces que le membre n'en a reçu
create function private.verifier_echanges() returns trigger
language plpgsql set search_path = '' as $$
begin
  if exists (
    select 1 from public.commandes o
    where o.id in (new.id, new.echange_de)
      and o.livre < (select coalesce(sum(e.quantite), 0) from public.commandes e where e.echange_de = o.id)
  ) then
    raise exception 'plus de pièces échangées que distribuées' using errcode = 'P0001';
  end if;
  return null;
end $$;
create trigger commandes_echanges after insert or update on public.commandes for each row execute function private.verifier_echanges();

create function public.echanger_article(p_id bigint, p_nombre int, p_taille text, p_date date, p_du_stock boolean, p_remis boolean) returns bigint
language plpgsql set search_path = '' as $$
declare o public.commandes; deja int; v_id bigint;
begin
  select * into o from public.commandes where id = p_id for update;
  if not found or o.pour_stock or o.article_id is null then raise exception 'échange impossible' using errcode = 'P0001'; end if;
  select coalesce(sum(quantite), 0) into deja from public.commandes where echange_de = p_id;
  if p_nombre is null or p_nombre < 1 or p_nombre > o.recu - deja or lower(trim(p_taille)) = lower(trim(o.taille)) then
    raise exception 'échange impossible' using errcode = 'P0001';
  end if;
  -- Une pièce essayée puis rendue compte comme distribuée
  if o.livre < deja + p_nombre then
    update public.commandes set livre = deja + p_nombre, date_livraison = p_date where id = p_id;
  end if;
  insert into public.commandes (membre_id, nom, prenom, article_id, article, prix, taille, quantite, date_commande, du_stock, recu, livre, date_livraison, echange_de, taille_rendue)
  values (o.membre_id, o.nom, o.prenom, o.article_id, o.article, 0, trim(p_taille), p_nombre, p_date, p_du_stock,
    case when p_du_stock then p_nombre else 0 end, case when p_du_stock and p_remis then p_nombre else 0 end,
    case when p_du_stock and p_remis then p_date end, p_id, o.taille)
  returning id into v_id;
  return v_id;
end $$;

revoke all on function private.verifier_echanges(), public.echanger_article(bigint, int, text, date, boolean, boolean) from public, anon;
grant execute on function public.echanger_article(bigint, int, text, date, boolean, boolean) to authenticated;
