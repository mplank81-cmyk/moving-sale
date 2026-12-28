-- Update für eine schon laufende Verkaufsseite. Einmal im Supabase SQL Editor ausführen, gefahrlos wiederholbar.
-- Neu: Angebote laufen nach 15 Minuten ab, Freihalten lässt sich einmal verlängern, nur US-Telefonnummern, E-Mails an die Verkäufer, ganze Pakete freihalten.
-- Reservierungen, abgeschickte Angebote und Verkauftes bleiben unverändert. Nur angeklebte Angebote, die älter als 15 Minuten sind, verschwinden.
-- Alle Funktionen stehen genauso in setup.sql.

alter table public.carts add column if not exists extended boolean not null default false; -- schon einmal um 15 Minuten verlängert

-- Telefonnummern prüfen: nur USA (+1). Bestehende Bestellungen bleiben, wie sie sind.
create or replace function public.sale_phone(p text) returns text language plpgsql immutable set search_path = '' as $$
declare v text := regexp_replace(coalesce(p, ''), '[^0-9+]', '', 'g'); d text := regexp_replace(v, '[^0-9]', '', 'g');
begin
  if v like '00%' then d := substr(d, 3);
  elsif v not like '+%' and length(d) = 10 then d := '1' || d; end if;
  if d ~ '^1[2-9][0-9]{2}[2-9][0-9]{6}$' then return d; end if;
  return null;
end $$;

-- Reservieren wie bisher, aber mit dieser Prüfung.
create or replace function public.reserve(p_id uuid, p_name text, p_phone text, p_slot text, p_note text, p_lines jsonb, p_bidder uuid default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_phone text := public.sale_phone(p_phone);
  v_name text := btrim(coalesce(p_name, ''));
  v_slot text := btrim(coalesce(p_slot, ''));
  v_code text; v_taken text[]; v_n int;
begin
  if p_id is null then return jsonb_build_object('ok', false, 'error', 'items'); end if;
  select code into v_code from public.orders where id = p_id;
  if found then return jsonb_build_object('ok', true, 'code', v_code); end if;
  if length(v_name) not between 1 and 60 then return jsonb_build_object('ok', false, 'error', 'name'); end if;
  if v_phone is null then return jsonb_build_object('ok', false, 'error', 'phone'); end if;
  if p_lines is null or jsonb_typeof(p_lines) <> 'array' then return jsonb_build_object('ok', false, 'error', 'items'); end if;
  v_n := jsonb_array_length(p_lines);
  if v_n not between 1 and 30 or exists (
    select 1 from jsonb_array_elements(p_lines) l
    where coalesce(l ->> 'id', '') !~ '^[a-z0-9]{1,8}$' or coalesce(l ->> 'price', '') !~ '^[0-9]{1,6}$' or coalesce(l ->> 'offer', '1') !~ '^[1-9][0-9]{0,5}$'
  ) or (select count(distinct l ->> 'id') from jsonb_array_elements(p_lines) l) <> v_n
  then return jsonb_build_object('ok', false, 'error', 'items'); end if;
  if v_slot <> '' and v_slot !~ '^20[0-9]{2}-[01][0-9]-[0-3][0-9] [0-2][0-9]:(00|15|30|45)$' then return jsonb_build_object('ok', false, 'error', 'slot'); end if;
  -- Einfacher Schutz gegen Missbrauch
  if (select count(*) from public.orders where phone = v_phone and state in ('new', 'confirmed')) >= 3 then return jsonb_build_object('ok', false, 'error', 'limit'); end if;
  if (select count(*) from public.orders where created_at > now() - interval '1 hour') >= 40 then return jsonb_build_object('ok', false, 'error', 'busy'); end if;

  v_code := upper(substr(replace(p_id::text, '-', ''), 1, 5));
  begin
    perform public.lock_items(array(select l ->> 'id' from jsonb_array_elements(p_lines) l));
    select array_agg(c.item_id) into v_taken from public.carts c join jsonb_array_elements(p_lines) l on l ->> 'id' = c.item_id
      where l ->> 'offer' is null and c.until > now() and c.bidder is distinct from p_bidder;
    if v_taken is not null then raise exception 'taken' using errcode = 'P0001'; end if;
    insert into public.orders (id, code, name, phone, slot, note) values (p_id, v_code, v_name, v_phone, v_slot, left(btrim(coalesce(p_note, '')), 400));
    insert into public.holds (item_id, state, order_id)
      select l ->> 'id', 'held', p_id from jsonb_array_elements(p_lines) l where l ->> 'offer' is null order by l ->> 'id'
      on conflict (item_id) do nothing;
    select array_agg(h.item_id) into v_taken from public.holds h join jsonb_array_elements(p_lines) l on l ->> 'id' = h.item_id where h.order_id is distinct from p_id;
    if v_taken is not null then raise exception 'taken' using errcode = 'P0001'; end if;
    if v_slot <> '' then
      insert into public.slots (slot, order_id) values (v_slot, p_id) on conflict (slot) do nothing;
      if not found then raise exception 'slot' using errcode = 'P0001'; end if;
    end if;
    insert into public.order_lines (order_id, item_id, price, offer, state)
      select p_id, l ->> 'id', (l ->> 'price')::int, (l ->> 'offer')::int, case when l ->> 'offer' is null then 'held' else 'offer' end from jsonb_array_elements(p_lines) l;
    delete from public.carts c using jsonb_array_elements(p_lines) l where c.item_id = l ->> 'id' and (l ->> 'offer' is null or c.bidder = p_bidder);
    delete from public.bids b using jsonb_array_elements(p_lines) l where b.item_id = l ->> 'id' and b.bidder = p_bidder;
  exception
    when unique_violation then return jsonb_build_object('ok', true, 'code', v_code); -- doppelt gesendet
    when raise_exception then
      if sqlerrm = 'slot' then return jsonb_build_object('ok', false, 'error', 'slot'); end if;
      return jsonb_build_object('ok', false, 'error', 'taken', 'items', to_jsonb(v_taken));
  end;
  return jsonb_build_object('ok', true, 'code', v_code);
end $$;

-- Alle Zettel mit Restzeit.
create or replace function public.notes_feed(p_bidder uuid default null) returns jsonb language sql stable security definer set search_path = '' as $$
  with n as (
    select item_id, amount, ceil(extract(epoch from created_at + interval '15 minutes' - now()))::int as secs, bidder is not distinct from p_bidder as mine from public.bids where created_at > now() - interval '15 minutes'
    union all select l.item_id, l.offer, null, false from public.order_lines l join public.orders o on o.id = l.order_id where l.state = 'offer' and o.state in ('new', 'confirmed')
  )
  select jsonb_build_object(
    'bids', (select coalesce(jsonb_object_agg(x.item_id, x.a), '{}'::jsonb) from (select n.item_id, jsonb_agg(n.amount order by n.amount desc) a from n group by n.item_id) x),
    'offers', (select coalesce(jsonb_object_agg(x.item_id, x.a), '{}'::jsonb) from (select n.item_id, jsonb_agg(jsonb_build_object('amount', n.amount, 'left', n.secs, 'mine', n.mine) order by n.amount desc, n.secs desc nulls first) a from n group by n.item_id) x),
    'carts', (select coalesce(jsonb_object_agg(c.item_id, jsonb_build_object('left', ceil(extract(epoch from c.until - now()))::int, 'mine', c.bidder is not distinct from p_bidder, 'more', c.bidder is not distinct from p_bidder and not c.extended)), '{}'::jsonb) from public.carts c where c.until > now()))
$$;

-- Angebot anheften, 15 Minuten lang. Den Betrag ändern verlängert nicht.
create or replace function public.place_bid(p_bidder uuid, p_item text, p_amount int default null) returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if p_bidder is null or coalesce(p_item, '') !~ '^[a-z0-9]{1,8}$' then return false; end if;
  delete from public.bids where created_at <= now() - interval '15 minutes';
  if p_amount is null then delete from public.bids where item_id = p_item and bidder = p_bidder; return true; end if;
  if p_amount not between 1 and 999999 then return false; end if;
  -- Einfacher Schutz gegen Missbrauch
  if (select count(*) from public.bids where bidder = p_bidder and item_id <> p_item) >= 30 or (select count(*) from public.bids where item_id = p_item) >= 100
    or (select count(*) from public.bids) >= 150 then return false; end if;
  insert into public.bids (item_id, bidder, amount) values (p_item, p_bidder, p_amount) on conflict (item_id, bidder) do update set amount = excluded.amount;
  return true;
end $$;

-- Freihalten, jetzt bis zu dreißig Artikel, damit ein ganzes Paket passt.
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

-- Freihalten einmal um 15 Minuten verlängern.
create or replace function public.extend_items(p_bidder uuid, p_items text[]) returns text[] language plpgsql security definer set search_path = '' as $$
declare v text; c public.carts%rowtype; v_kept text[] := '{}';
begin
  if p_bidder is null or coalesce(cardinality(p_items), 0) not between 1 and 30 then return v_kept; end if;
  perform public.lock_items(p_items);
  for v in select distinct x from unnest(p_items) x where x ~ '^[a-z0-9]{1,8}$' order by x loop
    if exists (select 1 from public.holds where item_id = v) then continue; end if;
    select * into c from public.carts where item_id = v for update;
    if found and c.until > clock_timestamp() then
      if c.bidder <> p_bidder then continue; end if;
      if not c.extended then update public.carts set until = until + interval '15 minutes', extended = true where item_id = v; end if;
    else
      if found and c.bidder = p_bidder and c.extended then continue; end if;
      if (select count(*) from public.carts where bidder = p_bidder and item_id <> v and until > now()) >= 30 then continue; end if;
      insert into public.carts (item_id, bidder, until, extended) values (v, p_bidder, now() + interval '15 minutes', true)
        on conflict (item_id) do update set bidder = excluded.bidder, until = excluded.until, extended = true;
    end if;
    v_kept := v_kept || v;
  end loop;
  return v_kept;
end $$;

-- Für die E-Mails an die Verkäufer. Gleicher Schlüssel wie der Kalender.
create or replace function public.order_feed(p_key text) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform 1 from public.calendar_keys where hash = encode(sha256(convert_to(coalesce(p_key, ''), 'UTF8')), 'hex');
  if not found then raise exception 'not allowed' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'code', o.code, 'name', o.name, 'phone', o.phone, 'slot', o.slot, 'note', o.note, 'state', o.state,
    'lines', (select coalesce(jsonb_agg(jsonb_build_object('id', l.item_id, 'price', l.price, 'offer', l.offer, 'state', l.state) order by l.item_id), '[]'::jsonb) from public.order_lines l where l.order_id = o.id)) order by o.created_at)
    from public.orders o where o.created_at > now() - interval '30 days'), '[]'::jsonb);
end $$;

revoke execute on function public.sale_phone(text), public.reserve(uuid, text, text, text, text, jsonb, uuid), public.notes_feed(uuid), public.place_bid(uuid, text, int), public.hold_item(uuid, text, boolean), public.extend_items(uuid, text[]), public.order_feed(text) from public, anon, authenticated;
grant execute on function public.reserve(uuid, text, text, text, text, jsonb, uuid), public.notes_feed(uuid), public.place_bid(uuid, text, int), public.hold_item(uuid, text, boolean), public.extend_items(uuid, text[]), public.order_feed(text) to anon, authenticated;
notify pgrst, 'reload schema';
select 'Fertig. Weiter mit dem Google-Programm.' as ergebnis;
