-- Update für eine schon laufende Verkaufsseite. Einmal im Supabase SQL Editor ausführen, gefahrlos wiederholbar.
-- Neu: Angebote laufen nach 15 Minuten ab, Freihalten lässt sich einmal verlängern, nur US-Telefonnummern, echte Abholzeiten, Schutz gegen Missbrauch, E-Mails an die Verkäufer.
-- Reservierungen, abgeschickte Angebote, Verkauftes und die Verkäufer bleiben unverändert. Nur angeklebte Angebote, die älter als 15 Minuten sind, verschwinden.
-- Alles steht genauso in setup.sql.

-- Schutz gegen Missbrauch je Absender. Gespeichert wird nur ein Prüfwert der Internetadresse mit einem zufälligen Zusatz,
-- der jeden Tag wechselt. Die Adresse selbst steht nirgends, die Einträge verschwinden nach einer Stunde.
create table if not exists public.throttle (kind text not null, sender text not null, at timestamptz not null default now());
create index if not exists throttle_find on public.throttle (kind, sender, at);
create table if not exists public.throttle_salt (one boolean primary key default true check (one), salt text not null, made timestamptz not null default now());
alter table public.throttle enable row level security;
alter table public.throttle_salt enable row level security;
revoke all on public.throttle, public.throttle_salt from public, anon, authenticated;
alter table public.carts add column if not exists extended boolean not null default false; -- schon einmal um 15 Minuten verlängert
alter table public.carts add column if not exists sender text;
alter table public.bids add column if not exists sender text;

-- Telefonnummern prüfen: nur USA (+1). Bestehende Bestellungen bleiben, wie sie sind.
create or replace function public.sale_phone(p text) returns text language plpgsql immutable set search_path = '' as $$
declare v text := regexp_replace(coalesce(p, ''), '[^0-9+]', '', 'g'); d text := regexp_replace(v, '[^0-9]', '', 'g');
begin
  if v like '00%' then d := substr(d, 3);
  elsif v not like '+%' and length(d) = 10 then d := '1' || d; end if;
  if d ~ '^1[2-9][0-9]{2}[2-9][0-9]{6}$' then return d; end if;
  return null;
end $$;

-- Prüfwert des Absenders. cf-connecting-ip setzt Cloudflare vor Supabase selbst, x-forwarded-for wäre fälschbar. Fehlt die Angabe, gelten nur die gemeinsamen Obergrenzen.
create or replace function public.sale_sender() returns text language plpgsql security definer set search_path = '' as $$
declare v_ip inet; v_salt text;
begin
  v_ip := nullif(nullif(current_setting('request.headers', true), '')::json ->> 'cf-connecting-ip', '')::inet;
  if v_ip is null then return null; end if;
  if family(v_ip) = 6 then v_ip := network(set_masklen(v_ip, 64)); end if; -- ein Anschluss hat bei IPv6 sehr viele Adressen
  insert into public.throttle_salt (salt) values (gen_random_uuid()::text || gen_random_uuid()::text) on conflict (one) do nothing;
  update public.throttle_salt set salt = gen_random_uuid()::text || gen_random_uuid()::text, made = now() where made < now() - interval '1 day';
  select salt into v_salt from public.throttle_salt;
  return encode(sha256(convert_to(v_salt || host(v_ip), 'UTF8')), 'hex');
exception when data_exception then return null;
end $$;

-- Zählt Aufrufe je Absender in der letzten Stunde.
create or replace function public.sale_full(p_kind text, p_sender text, p_max int) returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if p_sender is null then return false; end if;
  perform pg_advisory_xact_lock(hashtext('sale-sender-' || p_sender));
  delete from public.throttle where at < now() - interval '1 hour';
  return (select count(*) from public.throttle where kind = p_kind and sender = p_sender) >= p_max;
end $$;

-- Abholzeit: echtes Datum, nicht vergangen, höchstens 45 Tage voraus, Ortszeit Kalifornien.
create or replace function public.sale_slot(p text) returns boolean language plpgsql stable set search_path = '' as $$
declare v timestamp; v_now timestamp := now() at time zone 'America/Los_Angeles';
begin
  if p is null or p !~ '^20[0-9]{2}-[01][0-9]-[0-3][0-9] [0-2][0-9]:(00|15|30|45)$' then return false; end if;
  v := p::timestamp;
  return to_char(v, 'YYYY-MM-DD HH24:MI') = p and v > v_now and v < v_now + interval '45 days';
exception when data_exception then return false;
end $$;

-- Reservieren wie bisher, mit diesen Prüfungen.
create or replace function public.reserve(p_id uuid, p_name text, p_phone text, p_slot text, p_note text, p_lines jsonb, p_bidder uuid default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_phone text := public.sale_phone(p_phone);
  v_name text := btrim(translate(coalesce(p_name, ''), '<>', ''));
  v_note text := left(btrim(translate(regexp_replace(replace(coalesce(p_note, ''), chr(13), ''), '[\x01-\x09\x0B-\x1F\x7F]', ' ', 'g'), '<>', '')), 400);
  v_sender text;
  v_slot text := btrim(coalesce(p_slot, ''));
  v_code text; v_state text; v_taken text[]; v_n int;
begin
  if p_id is null then return jsonb_build_object('ok', false, 'error', 'items'); end if;
  -- Doppelt gesendet zählt einmal, aber nur, solange die Reservierung noch gilt. Sonst sähe eine stornierte wie eine neue aus.
  select code, state into v_code, v_state from public.orders where id = p_id;
  if found then return case when v_state in ('new', 'confirmed') then jsonb_build_object('ok', true, 'code', v_code) else jsonb_build_object('ok', false, 'error', 'items') end; end if;
  -- Zeilenumbrüche und unsichtbare Steuerzeichen könnten in Mail und Kalender falsche Zeilen vortäuschen.
  if length(v_name) not between 1 and 60 or v_name ~ '[\x01-\x1F\x7F-\x9F\u2028-\u202E\u2066-\u2069]' then return jsonb_build_object('ok', false, 'error', 'name'); end if;
  if v_phone is null then return jsonb_build_object('ok', false, 'error', 'phone'); end if;
  if p_lines is null or jsonb_typeof(p_lines) <> 'array' then return jsonb_build_object('ok', false, 'error', 'items'); end if;
  v_n := jsonb_array_length(p_lines);
  if v_n not between 1 and 30 or exists (
    select 1 from jsonb_array_elements(p_lines) l
    where coalesce(l ->> 'id', '') !~ '^[a-z0-9]{1,8}$' or coalesce(l ->> 'price', '') !~ '^[0-9]{1,6}$' or coalesce(l ->> 'offer', '1') !~ '^[1-9][0-9]{0,5}$'
  ) or (select count(distinct l ->> 'id') from jsonb_array_elements(p_lines) l) <> v_n
  then return jsonb_build_object('ok', false, 'error', 'items'); end if;
  if v_slot <> '' and not public.sale_slot(v_slot) then return jsonb_build_object('ok', false, 'error', 'slot'); end if;
  -- Schutz gegen Missbrauch. Gleiche Nummer und gleicher Absender kommen nacheinander dran, sonst überholen sich gleichzeitige Aufrufe beim Zählen.
  perform pg_advisory_xact_lock(hashtext('sale-phone-' || v_phone));
  select code, state into v_code, v_state from public.orders where id = p_id;
  if found then return case when v_state in ('new', 'confirmed') then jsonb_build_object('ok', true, 'code', v_code) else jsonb_build_object('ok', false, 'error', 'items') end; end if;
  v_sender := public.sale_sender();
  if public.sale_full('order', v_sender, 8) then return jsonb_build_object('ok', false, 'error', 'busy'); end if;
  if (select count(*) from public.orders where phone = v_phone and state in ('new', 'confirmed')) >= 3 then return jsonb_build_object('ok', false, 'error', 'limit'); end if;
  if (select count(*) from public.orders where created_at > now() - interval '1 hour') >= 200 then return jsonb_build_object('ok', false, 'error', 'busy'); end if;

  v_code := upper(substr(replace(p_id::text, '-', ''), 1, 5));
  begin
    perform public.lock_items(array(select l ->> 'id' from jsonb_array_elements(p_lines) l));
    select array_agg(c.item_id) into v_taken from public.carts c join jsonb_array_elements(p_lines) l on l ->> 'id' = c.item_id
      where l ->> 'offer' is null and c.until > now() and c.bidder is distinct from p_bidder;
    if v_taken is not null then raise exception 'taken' using errcode = 'P0001'; end if;
    insert into public.orders (id, code, name, phone, slot, note) values (p_id, v_code, v_name, v_phone, v_slot, v_note);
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
  if v_sender is not null then insert into public.throttle (kind, sender) values ('order', v_sender); end if;
  return jsonb_build_object('ok', true, 'code', v_code);
end $$;

-- Verkauft: übrige Angebote darauf freigeben.
create or replace function public.drop_offers(p_items text[]) returns void language plpgsql security definer set search_path = '' as $$
declare v uuid;
begin
  for v in select o.id from public.orders o where o.state in ('new', 'confirmed') and exists (select 1 from public.order_lines l where l.order_id = o.id and l.item_id = any (p_items) and l.state = 'offer') order by o.id for update loop
    update public.order_lines set state = 'released' where order_id = v and item_id = any (p_items) and state = 'offer';
    if not exists (select 1 from public.order_lines where order_id = v and state in ('held', 'offer')) then perform public.release_order(v); end if;
  end loop;
end $$;

-- Bestellung bestätigen, freigeben, abschließen oder zurücknehmen, ohne Doppelverkauf.
create or replace function public.seller_order(p_id uuid, p_action text) returns void language plpgsql security definer set search_path = '' as $$
declare v_state text; v_items text[];
begin
  if not public.is_seller() then raise exception 'not allowed' using errcode = '42501'; end if;
  select state into v_state from public.orders where id = p_id for update;
  if p_action = 'confirm' and v_state = 'new' then update public.orders set state = 'confirmed' where id = p_id;
  elsif p_action = 'release' and v_state in ('new', 'confirmed') then perform public.release_order(p_id);
  elsif p_action = 'done' and v_state in ('new', 'confirmed') then
    update public.holds set state = 'sold' where order_id = p_id;
    update public.order_lines set state = case state when 'held' then 'sold' when 'offer' then 'released' else state end where order_id = p_id;
    update public.orders set state = 'done' where id = p_id;
    perform public.drop_offers(array(select item_id from public.order_lines where order_id = p_id and state = 'sold'));
  elsif p_action = 'undo' and v_state = 'done' then
    -- Inzwischen könnte ein Artikel wieder frei oder schon anderweitig vergeben sein. Nur wenn alle noch zu haben sind, geht es zurück.
    v_items := array(select item_id from public.order_lines where order_id = p_id and state = 'sold');
    perform public.lock_items(v_items);
    if exists (select 1 from public.holds where item_id = any (v_items) and order_id is distinct from p_id) or exists (select 1 from public.carts where item_id = any (v_items) and until > now()) then raise exception 'taken' using errcode = 'P0001'; end if;
    insert into public.holds (item_id, state, order_id) select x, 'held', p_id from unnest(v_items) x order by x on conflict (item_id) do update set state = 'held';
    update public.order_lines set state = 'held' where order_id = p_id and state = 'sold';
    update public.orders set state = 'confirmed' where id = p_id;
  else raise exception 'state' using errcode = 'P0001'; end if;
end $$;

-- Einzelne Zeile annehmen oder ablehnen. Bleibt nichts übrig, wird die Bestellung frei.
create or replace function public.seller_line(p_id uuid, p_item text, p_action text) returns void language plpgsql security definer set search_path = '' as $$
declare v_line text;
begin
  if not public.is_seller() then raise exception 'not allowed' using errcode = '42501'; end if;
  perform 1 from public.orders where id = p_id and state in ('new', 'confirmed') for update;
  if not found then raise exception 'state' using errcode = 'P0001'; end if;
  select state into v_line from public.order_lines where order_id = p_id and item_id = p_item for update;
  if p_action = 'accept' and v_line = 'offer' then
    insert into public.holds (item_id, state, order_id) values (p_item, 'held', p_id) on conflict (item_id) do nothing;
    if not found then raise exception 'taken' using errcode = 'P0001'; end if;
    update public.order_lines set state = 'held' where order_id = p_id and item_id = p_item;
    delete from public.carts where item_id = p_item;
  elsif p_action = 'drop' and v_line in ('held', 'offer') then
    delete from public.holds where item_id = p_item and order_id = p_id;
    update public.order_lines set state = 'released' where order_id = p_id and item_id = p_item;
    -- Nichts mehr übrig: Termin freigeben, zählt auch nicht mehr zu den drei offenen.
    if not exists (select 1 from public.order_lines where order_id = p_id and state in ('held', 'offer')) then perform public.release_order(p_id); end if;
  else raise exception 'state' using errcode = 'P0001'; end if;
end $$;

-- Verkauf außerhalb der Seite.
create or replace function public.seller_item(p_item text, p_state text) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_seller() then raise exception 'not allowed' using errcode = '42501'; end if;
  if p_item !~ '^[a-z0-9]{1,8}$' or p_state not in ('available', 'held', 'sold') then raise exception 'state' using errcode = 'P0001'; end if;
  delete from public.holds h where h.item_id = p_item and not exists (select 1 from public.orders o where o.id = h.order_id and o.state in ('new', 'confirmed'));
  perform 1 from public.holds where item_id = p_item;
  if found then raise exception 'in_order' using errcode = 'P0001'; end if;
  if p_state <> 'available' then
    insert into public.holds (item_id, state) values (p_item, p_state) on conflict (item_id) do nothing;
    if not found then raise exception 'in_order' using errcode = 'P0001'; end if;
    delete from public.carts where item_id = p_item;
    if p_state = 'sold' then perform public.drop_offers(array[p_item]); end if;
  end if;
end $$;

-- Termin verschieben, mit derselben Datumsprüfung.
create or replace function public.seller_slot(p_id uuid, p_slot text) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_seller() then raise exception 'not allowed' using errcode = '42501'; end if;
  if p_slot is null or (p_slot <> '' and not public.sale_slot(p_slot)) then raise exception 'date' using errcode = 'P0001'; end if;
  perform 1 from public.orders where id = p_id and state in ('new', 'confirmed') for update;
  if not found then raise exception 'state' using errcode = 'P0001'; end if;
  delete from public.slots where order_id = p_id;
  if p_slot <> '' then
    insert into public.slots (slot, order_id) values (p_slot, p_id) on conflict (slot) do nothing;
    if not found then raise exception 'slot' using errcode = 'P0001'; end if;
  end if;
  update public.orders set slot = p_slot where id = p_id;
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
declare v_sender text;
begin
  if p_bidder is null or coalesce(p_item, '') !~ '^[a-z0-9]{1,8}$' then return false; end if;
  delete from public.bids where created_at <= now() - interval '15 minutes';
  if p_amount is null then delete from public.bids where item_id = p_item and bidder = p_bidder; return true; end if;
  if p_amount not between 1 and 999999 then return false; end if;
  -- Schutz gegen Missbrauch: je Gerät, je Artikel, je Absender und insgesamt
  v_sender := public.sale_sender(); perform public.sale_full('bid', v_sender, 0);
  if (select count(*) from public.bids where bidder = p_bidder and item_id <> p_item) >= 30 or (select count(*) from public.bids where sender = v_sender and (item_id, bidder) is distinct from (p_item, p_bidder)) >= 40 or (select count(*) from public.bids where item_id = p_item) >= 100
    or (select count(*) from public.bids) >= 500 then return false; end if;
  insert into public.bids (item_id, bidder, amount, sender) values (p_item, p_bidder, p_amount, v_sender) on conflict (item_id, bidder) do update set amount = excluded.amount;
  return true;
end $$;

-- Grenzen für das Freihalten: je Gerät, je Absender und insgesamt.
create or replace function public.hold_room(p_bidder uuid, p_sender text) returns boolean language sql stable security definer set search_path = '' as $$
  select p_sender is distinct from 'voll' and count(*) < 300 and count(*) filter (where bidder = p_bidder) < 30 and count(*) filter (where sender = p_sender) < 30 from public.carts where until > now()
$$;

-- Freihalten, bis zu dreißig Artikel, damit ein ganzes Paket passt.
create or replace function public.hold_item(p_bidder uuid, p_item text, p_on boolean default true) returns boolean language plpgsql security definer set search_path = '' as $$
declare v_sender text;
begin
  if p_bidder is null or coalesce(p_item, '') !~ '^[a-z0-9]{1,8}$' then return false; end if;
  if p_on is not true then delete from public.carts where item_id = p_item and bidder = p_bidder; return true; end if;
  v_sender := public.sale_sender(); if public.sale_full('hold', v_sender, 60) then v_sender := 'voll'; end if;
  perform public.lock_items(array[p_item]);
  delete from public.carts where until <= now();
  if exists (select 1 from public.holds where item_id = p_item) then return false; end if;
  if exists (select 1 from public.carts where item_id = p_item) then return exists (select 1 from public.carts where item_id = p_item and bidder = p_bidder); end if;
  if not public.hold_room(p_bidder, v_sender) then return null; end if;
  insert into public.carts (item_id, bidder, until, sender) values (p_item, p_bidder, now() + interval '15 minutes', v_sender) on conflict (item_id) do nothing;
  if found and v_sender is not null then insert into public.throttle (kind, sender) values ('hold', v_sender); end if;
  return exists (select 1 from public.carts where item_id = p_item and bidder = p_bidder);
end $$;

-- Freihalten einmal um 15 Minuten verlängern.
create or replace function public.extend_items(p_bidder uuid, p_items text[]) returns text[] language plpgsql security definer set search_path = '' as $$
declare v text; c public.carts%rowtype; v_kept text[] := '{}'; v_sender text;
begin
  if p_bidder is null or coalesce(cardinality(p_items), 0) not between 1 and 30 then return v_kept; end if;
  v_sender := public.sale_sender(); if public.sale_full('hold', v_sender, 60) then v_sender := 'voll'; end if;
  perform public.lock_items(p_items);
  for v in select distinct x from unnest(p_items) x where x ~ '^[a-z0-9]{1,8}$' order by x loop
    if exists (select 1 from public.holds where item_id = v) then continue; end if;
    select * into c from public.carts where item_id = v for update;
    if found and c.until > clock_timestamp() then
      if c.bidder <> p_bidder then continue; end if;
      if not c.extended then update public.carts set until = until + interval '15 minutes', extended = true where item_id = v; end if;
    else
      if found and c.bidder = p_bidder and c.extended then continue; end if;
      if not public.hold_room(p_bidder, v_sender) then continue; end if;
      insert into public.carts (item_id, bidder, until, extended, sender) values (v, p_bidder, now() + interval '15 minutes', true, v_sender)
        on conflict (item_id) do update set bidder = excluded.bidder, until = excluded.until, extended = true, sender = excluded.sender;
      if v_sender is not null then insert into public.throttle (kind, sender) values ('hold', v_sender); end if;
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

revoke execute on function public.sale_phone(text), public.sale_sender(), public.sale_full(text, text, int), public.sale_slot(text), public.hold_room(uuid, text), public.drop_offers(text[]), public.seller_slot(uuid, text), public.seller_order(uuid, text), public.seller_line(uuid, text, text), public.seller_item(text, text), public.reserve(uuid, text, text, text, text, jsonb, uuid), public.notes_feed(uuid), public.place_bid(uuid, text, int), public.hold_item(uuid, text, boolean), public.extend_items(uuid, text[]), public.order_feed(text) from public, anon, authenticated;
grant execute on function public.reserve(uuid, text, text, text, text, jsonb, uuid), public.notes_feed(uuid), public.place_bid(uuid, text, int), public.hold_item(uuid, text, boolean), public.extend_items(uuid, text[]), public.order_feed(text) to anon, authenticated;
grant execute on function public.seller_slot(uuid, text), public.seller_order(uuid, text), public.seller_line(uuid, text, text), public.seller_item(text, text) to authenticated;
notify pgrst, 'reload schema';
select 'Fertig. Weiter mit dem Google-Programm.' as ergebnis;
