-- Cotisation de chaque année. Sans ligne pour une année, l'application reprend la dernière connue.
create table public.tarifs (
  annee smallint primary key check (annee between 2000 and 2100),
  cycliste numeric(8,2) not null check (cycliste >= 0),
  sympathisant numeric(8,2) not null check (sympathisant >= 0)
);
insert into public.tarifs values (2025, 40, 15), (2026, 40, 15), (2027, 40, 15);

alter table public.tarifs enable row level security;
revoke all on public.tarifs from anon, authenticated;
grant select, insert, update on public.tarifs to authenticated;

create policy "Réservé aux responsables" on public.tarifs
  for all to authenticated
  using ((select private.est_responsable()))
  with check ((select private.est_responsable()));
