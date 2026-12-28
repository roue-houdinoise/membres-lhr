-- Textes du bulletin d'adhésion, modifiables dans l'application. Leur contenu n'est pas dans ce dépôt.
create table public.textes (
  cle text primary key check (cle in ('titre', 'paiement', 'note', 'lettre')),
  contenu text not null default '' check (length(contenu) <= 10000),
  modifie_le timestamptz not null default now()
);
create trigger textes_modification before update on public.textes
  for each row execute function private.noter_modification();

alter table public.textes enable row level security;
revoke all on public.textes from anon, authenticated;
grant select, insert, update on public.textes to authenticated;

create policy "Réservé aux responsables" on public.textes
  for all to authenticated
  using ((select private.est_responsable()))
  with check ((select private.est_responsable()));
