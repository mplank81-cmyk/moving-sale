-- Fünftes Update für die laufende Verkaufsseite: Abholadresse direkt nach dem Reservieren.
-- Alles einmal in den Supabase SQL Editor einfügen und ausführen, gefahrlos wiederholbar. Vorher müssen update.sql bis update-4.sql gelaufen sein.
-- Legt nur Neues an. Reservierungen und alles andere bleiben unverändert. Die Adresse selbst hier NICHT eintragen, das geht danach auf der Verkäuferseite. Alles steht genauso in setup.sql.

-- Abholadresse, höchstens eine. Niemand liest sie direkt: Verkäufer über seller_address, Käufer nur zur eigenen Reservierung über order_address.
create table if not exists public.pickup_address (one boolean primary key default true check (one), address text not null check (length(address) between 1 and 200), at timestamptz not null default now());
alter table public.pickup_address enable row level security;
revoke all on public.pickup_address from public, anon, authenticated;

-- Ohne Angabe nur lesen, leerer Text löscht die Adresse. Zurück kommt, was jetzt gilt.
create or replace function public.seller_address(p_address text default null) returns text language plpgsql security definer set search_path = '' as $$
declare v text := btrim(regexp_replace(p_address, '\s+', ' ', 'g'));
begin
  if not public.is_seller() then raise exception 'not allowed' using errcode = '42501'; end if;
  if v = '' then delete from public.pickup_address where one;
  elsif v is not null then
    if length(v) > 200 or v ~ '[[:cntrl:]]' then raise exception 'address' using errcode = '22023'; end if;
    insert into public.pickup_address (address) values (v) on conflict (one) do update set address = excluded.address, at = now();
  end if;
  return coalesce((select address from public.pickup_address), '');
end $$;

-- Nur mit der geheimen Nummer einer offenen Reservierung, in der mindestens ein Artikel fest zugesagt ist. In allen anderen Fällen dieselbe leere Antwort.
-- Gezählt werden nur unbekannte Nummern, damit wiederholtes Ansehen der eigenen Reservierung nie gesperrt wird.
create or replace function public.order_address(p_id uuid) returns text language plpgsql security definer set search_path = '' as $$
declare v_sender text := public.sale_sender();
begin
  if p_id is null or public.sale_full('address', v_sender, 30) then return null; end if;
  if not exists (select 1 from public.orders where id = p_id) then
    if v_sender is not null then insert into public.throttle (kind, sender) values ('address', v_sender); end if;
    return null;
  end if;
  return (select a.address from public.pickup_address a where exists (select 1 from public.orders o join public.order_lines l on l.order_id = o.id where o.id = p_id and o.state in ('new', 'confirmed') and l.state = 'held'));
end $$;
revoke execute on function public.seller_address(text), public.order_address(uuid) from public, anon, authenticated;
grant execute on function public.order_address(uuid) to anon, authenticated;
grant execute on function public.seller_address(text) to authenticated;

notify pgrst, 'reload schema';
select 'Fertig. Tragt die Adresse jetzt auf der Verkäuferseite unter „Abholadresse“ ein.' as ergebnis;
