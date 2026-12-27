-- Update: E-Mails an die Verkäufer und ganze Pakete freihalten. Einmal im Supabase SQL Editor ausführen.
-- Ändert keine Daten. Kann gefahrlos wiederholt werden. Voraussetzung: Supabase_Update_Zettel.sql lief schon.

create or replace function public.hold_item(p_bidder uuid, p_item text, p_on boolean default true) returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if p_bidder is null or coalesce(p_item, '') !~ '^[a-z0-9]{1,8}$' then return false; end if;
  if p_on is not true then delete from public.carts where item_id = p_item and bidder = p_bidder; return true; end if;
  perform public.lock_items(array[p_item]);
  delete from public.carts where until <= now();
  if exists (select 1 from public.holds where item_id = p_item) then return false; end if;
  if (select count(*) from public.carts where bidder = p_bidder and item_id <> p_item) >= 30 then return null; end if; -- Ein ganzes Paket passt hinein. Mehr hält niemand frei, reservieren geht trotzdem.
  insert into public.carts (item_id, bidder, until) values (p_item, p_bidder, now() + interval '15 minutes') on conflict (item_id) do nothing;
  return exists (select 1 from public.carts where item_id = p_item and bidder = p_bidder);
end $$;

-- Für die E-Mails an die Verkäufer: alles aus den letzten 30 Tagen, auch ohne Termin und reine Angebote. Gleicher Schlüssel wie der Kalender.
create or replace function public.order_feed(p_key text) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform 1 from public.calendar_keys where hash = encode(sha256(convert_to(coalesce(p_key, ''), 'UTF8')), 'hex');
  if not found then raise exception 'not allowed' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'code', o.code, 'name', o.name, 'phone', o.phone, 'slot', o.slot, 'note', o.note, 'state', o.state,
    'lines', (select coalesce(jsonb_agg(jsonb_build_object('id', l.item_id, 'price', l.price, 'offer', l.offer, 'state', l.state) order by l.item_id), '[]'::jsonb) from public.order_lines l where l.order_id = o.id)) order by o.created_at)
    from public.orders o where o.created_at > now() - interval '30 days'), '[]'::jsonb);
end $$;

revoke execute on function public.hold_item(uuid, text, boolean), public.order_feed(text) from public, anon, authenticated;
grant execute on function public.hold_item(uuid, text, boolean), public.order_feed(text) to anon, authenticated;
notify pgrst, 'reload schema';
select 'Fertig. Weiter mit dem Google-Programm.' as ergebnis;
