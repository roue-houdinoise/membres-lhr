-- Jamais plus d'inscrits que de places, même si deux responsables inscrivent en même temps
create function private.verifier_places() returns trigger
language plpgsql set search_path = ''
as $$
declare
  maximum int;
begin
  if new.attente or (tg_op = 'UPDATE' and not old.attente and old.evenement_id = new.evenement_id) then
    return new;
  end if;
  -- Le verrou fait passer les inscriptions l'une après l'autre
  select places into maximum from public.evenements where id = new.evenement_id for update;
  if maximum is not null and (select count(*) from public.inscriptions
      where evenement_id = new.evenement_id and not attente and id <> new.id) >= maximum then
    raise exception 'evenement complet' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger inscriptions_places before insert or update on public.inscriptions
  for each row execute function private.verifier_places();

create function private.verifier_nombre_places() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if new.places is not null and new.places is distinct from old.places and (select count(*) from public.inscriptions
      where evenement_id = new.id and not attente) > new.places then
    raise exception 'moins de places que d''inscrits' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger evenements_places before update on public.evenements
  for each row execute function private.verifier_nombre_places();
