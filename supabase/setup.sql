-- Reservierungen für den Wohnungsverkauf. Einmal im Supabase SQL Editor ausführen, NACHDEM unter
-- Authentication > Users die Verkäufer angelegt sind. Kann gefahrlos wiederholt werden.
-- Fremde dürfen: sehen, was reserviert oder verkauft ist, reservieren, die eigene Reservierung stornieren. Sonst nichts.

create table if not exists public.sellers (user_id uuid primary key references auth.users(id) on delete cascade);
create table if not exists public.orders (
  id uuid primary key, code text not null, name text not null, phone text not null, slot text not null default '', note text not null default '',
  state text not null default 'new' check (state in ('new', 'confirmed', 'done', 'cancelled')), created_at timestamptz not null default now()
);
create table if not exists public.order_lines (
  order_id uuid not null references public.orders(id) on delete cascade, item_id text not null, price int not null, offer int,
  state text not null check (state in ('held', 'offer', 'released', 'sold')), primary key (order_id, item_id)
);
-- Eine Zeile = Artikel ist nicht mehr frei. Der Primärschlüssel sorgt dafür, dass immer nur eine Person ihn bekommt.
create table if not exists public.holds (
  item_id text primary key, state text not null check (state in ('held', 'sold')), order_id uuid references public.orders(id) on delete set null
);
-- Jede Abholzeit nur einmal, gleiche Technik wie bei den Artikeln.
create table if not exists public.slots (slot text primary key, order_id uuid not null references public.orders(id) on delete cascade);
create index if not exists slots_order on public.slots (order_id);
-- Zugang für den Google-Kalender: nur der Prüfwert des geheimen Schlüssels wird gespeichert.
create table if not exists public.calendar_keys (hash text primary key);
-- Notizzettel am Artikel: Angebote, die alle als Betrag sehen, und die kurze Reservierung. Beides läuft nach 15 Minuten ab.
-- bidder ist eine geheime Zufallsnummer je Gerät und wird nie ausgegeben.
create table if not exists public.bids (
  item_id text not null, bidder uuid not null, amount int not null check (amount between 1 and 999999), created_at timestamptz not null default now(), primary key (item_id, bidder)
);
create table if not exists public.carts (item_id text primary key, bidder uuid not null, until timestamptz not null);
create index if not exists orders_phone on public.orders (phone);
create index if not exists orders_created on public.orders (created_at);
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

alter table public.sellers enable row level security;
alter table public.orders enable row level security;
alter table public.order_lines enable row level security;
alter table public.holds enable row level security;
alter table public.slots enable row level security;
alter table public.calendar_keys enable row level security;
alter table public.bids enable row level security;
alter table public.carts enable row level security;
revoke all on public.slots, public.calendar_keys, public.bids, public.carts from public, anon, authenticated;
grant select (slot) on public.slots to anon, authenticated;
revoke all on public.sellers, public.orders, public.order_lines, public.holds from public, anon, authenticated;
-- order_id bleibt verborgen: Wer die Nummer kennt, kann stornieren.
grant select (item_id, state) on public.holds to anon, authenticated;
grant select on public.orders, public.order_lines to authenticated;

create or replace function public.is_seller() returns boolean language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.sellers where user_id = (select auth.uid())) $$;

drop policy if exists holds_read on public.holds;
create policy holds_read on public.holds for select to anon, authenticated using (true);
drop policy if exists slots_read on public.slots;
create policy slots_read on public.slots for select to anon, authenticated using (true);
drop policy if exists orders_read on public.orders;
create policy orders_read on public.orders for select to authenticated using (public.is_seller());
drop policy if exists lines_read on public.order_lines;
create policy lines_read on public.order_lines for select to authenticated using (public.is_seller());

-- Immer nur einer nach dem anderen je Artikel. Feste Reihenfolge, damit sich zwei nicht gegenseitig blockieren.
create or replace function public.lock_items(p_items text[]) returns void language plpgsql security definer set search_path = '' as $$
declare v text;
begin
  for v in select distinct x from unnest(p_items) x order by x loop perform pg_advisory_xact_lock(hashtext('sale-item-' || v)); end loop;
end $$;

-- Nur US-Nummern (+1), gespeichert als elf Ziffern. Alles andere ergibt null. Gleiche Regel wie src/phone.ts.
create or replace function public.sale_phone(p text) returns text language plpgsql immutable set search_path = '' as $$
declare v text := regexp_replace(coalesce(p, ''), '[^0-9+]', '', 'g'); d text := regexp_replace(v, '[^0-9]', '', 'g');
begin
  if v like '00%' then d := substr(d, 3);
  elsif v not like '+%' and length(d) = 10 then d := '1' || d; end if;
  if d ~ '^1[2-9][0-9]{2}[2-9][0-9]{6}$' then return d; end if;
  return null;
end $$;

-- Prüfwert des Absenders. cf-connecting-ip setzt Cloudflare vor Supabase selbst. x-forwarded-for könnte der Absender fälschen und zählt deshalb nicht.
-- Fehlt die Angabe, ist das Ergebnis null, und es gelten nur die gemeinsamen Obergrenzen.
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

-- Hat dieser Absender in der letzten Stunde schon p_max Einträge dieser Art? Sperrt ihn bis zum Ende des Aufrufs, damit gleichzeitige Versuche nacheinander zählen.
create or replace function public.sale_full(p_kind text, p_sender text, p_max int) returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if p_sender is null then return false; end if;
  perform pg_advisory_xact_lock(hashtext('sale-sender-' || p_sender));
  delete from public.throttle where at < now() - interval '1 hour';
  return (select count(*) from public.throttle where kind = p_kind and sender = p_sender) >= p_max;
end $$;

-- Abholzeit: ein echtes Datum im Viertelstundentakt, nicht vergangen und höchstens 45 Tage voraus, Ortszeit Kalifornien.
create or replace function public.sale_slot(p text) returns boolean language plpgsql stable set search_path = '' as $$
declare v timestamp; v_now timestamp := now() at time zone 'America/Los_Angeles';
begin
  if p is null or p !~ '^20[0-9]{2}-[01][0-9]-[0-3][0-9] [0-2][0-9]:(00|15|30|45)$' then return false; end if;
  v := p::timestamp;
  return to_char(v, 'YYYY-MM-DD HH24:MI') = p and v > v_now and v < v_now + interval '45 days';
exception when data_exception then return false;
end $$;

-- Alles oder nichts: Ist ein Artikel schon weg, wird nichts reserviert und der Käufer erfährt, welcher.
drop function if exists public.reserve(uuid, text, text, text, text, jsonb);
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
      if exists (select 1 from public.busy_slots where slot = v_slot) then raise exception 'slot' using errcode = 'P0001'; end if;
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

-- Gemeinsamer innerer Schritt, von außen nicht aufrufbar.
create or replace function public.release_order(p_id uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  delete from public.holds where order_id = p_id and state = 'held';
  delete from public.slots where order_id = p_id;
  update public.order_lines set state = 'released' where order_id = p_id and state in ('held', 'offer');
  update public.orders set state = 'cancelled' where id = p_id;
end $$;

create or replace function public.cancel_order(p_id uuid) returns boolean language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.orders where id = p_id and state in ('new', 'confirmed') for update;
  if not found then return false; end if;
  perform public.release_order(p_id); return true;
end $$;

-- Stand der eigenen Reservierung. Nur wer die geheime Nummer hat, bekommt etwas zurück, und nie Name oder Telefon.
create or replace function public.my_order(p_id uuid) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('state', o.state, 'slot', o.slot, 'lines', (select jsonb_object_agg(l.item_id, l.state) from public.order_lines l where l.order_id = o.id)) from public.orders o where o.id = p_id
$$;

-- Verkauftes ist für andere Angebote vorbei. Bleibt einer Bestellung dadurch nichts mehr, wird sie samt Termin frei.
create or replace function public.drop_offers(p_items text[]) returns void language plpgsql security definer set search_path = '' as $$
declare v uuid;
begin
  for v in select o.id from public.orders o where o.state in ('new', 'confirmed') and exists (select 1 from public.order_lines l where l.order_id = o.id and l.item_id = any (p_items) and l.state = 'offer') order by o.id for update loop
    update public.order_lines set state = 'released' where order_id = v and item_id = any (p_items) and state = 'offer';
    if not exists (select 1 from public.order_lines where order_id = v and state in ('held', 'offer')) then perform public.release_order(v); end if;
  end loop;
end $$;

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

-- Termin verschieben. Leer = noch offen.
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

-- Liest der Google-Kalender alle paar Minuten. Ohne passenden Schlüssel kommt nichts zurück.
create or replace function public.calendar_feed(p_key text) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform 1 from public.calendar_keys where hash = encode(sha256(convert_to(coalesce(p_key, ''), 'UTF8')), 'hex');
  if not found then raise exception 'not allowed' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'code', o.code, 'name', o.name, 'phone', o.phone, 'slot', o.slot, 'note', o.note, 'state', o.state,
    'lines', (select coalesce(jsonb_agg(jsonb_build_object('id', l.item_id, 'price', l.price, 'offer', l.offer, 'state', l.state) order by l.item_id), '[]'::jsonb) from public.order_lines l where l.order_id = o.id)))
    from public.orders o where o.slot <> '' and o.state <> 'cancelled'), '[]'::jsonb);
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

-- Verkauf außerhalb der Seite, zum Beispiel über Marketplace.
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

-- Alle Zettel: Beträge je Artikel und die laufenden 15 Minuten in Sekunden. Nie, von wem sie sind, nur ob es das eigene Gerät ist.
-- more: das eigene Freihalten lässt sich noch einmal verlängern. offers: left ist die Restzeit eines nur angeklebten Angebots, null heißt abgeschickt und ohne Frist. bids braucht nur noch die ältere Seite.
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

-- Angebot anheften, ändern oder (ohne Betrag) abnehmen. Unverbindlich, sperrt nichts, verschwindet nach 15 Minuten. Den Betrag ändern verlängert nicht.
-- Mit Name und Telefon abgeschickt steht es in order_lines und bleibt, bis die Verkäufer entscheiden.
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

-- Passt noch ein Artikel hinein? Dreißig je Gerät und je Absender, damit ein ganzes Paket geht, aber niemand alles blockiert. Sonst wird nichts freigehalten, reservieren geht trotzdem.
create or replace function public.hold_room(p_bidder uuid, p_sender text) returns boolean language sql stable security definer set search_path = '' as $$
  select p_sender is distinct from 'voll' and count(*) < 300 and count(*) filter (where bidder = p_bidder) < 30 and count(*) filter (where sender = p_sender) < 30 from public.carts where until > now()
$$;

-- 15 Minuten freihalten, damit man in Ruhe Name und Abholzeit eintragen kann. Nochmal tippen verlängert nicht.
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

-- Freihalten einmal um 15 Minuten verlängern. Ist die Zeit schon um, nur, wenn der Artikel noch frei ist. Gibt zurück, was jetzt für dieses Gerät freigehalten wird.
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

-- Verkäufer nehmen alle Zettel eines Artikels ab, zum Beispiel bei Unsinn.
create or replace function public.seller_clear(p_item text) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_seller() then raise exception 'not allowed' using errcode = '42501'; end if;
  delete from public.bids where item_id = p_item; delete from public.carts where item_id = p_item;
end $$;

-- Löscht Namen und Nummern aller abgeschlossenen und freigegebenen Reservierungen. Verkauft bleibt verkauft.
create or replace function public.seller_purge() returns int language plpgsql security definer set search_path = '' as $$
declare v int;
begin
  if not public.is_seller() then raise exception 'not allowed' using errcode = '42501'; end if;
  delete from public.orders where state in ('done', 'cancelled'); get diagnostics v = row_count; return v;
end $$;

-- Nur die eigenen Funktionen anfassen, nichts anderes im Projekt.
revoke execute on function public.sale_phone(text), public.sale_sender(), public.sale_full(text, text, int), public.sale_slot(text), public.hold_room(uuid, text), public.drop_offers(text[]), public.lock_items(text[]), public.notes_feed(uuid), public.place_bid(uuid, text, int), public.hold_item(uuid, text, boolean), public.extend_items(uuid, text[]), public.seller_clear(text), public.is_seller(), public.reserve(uuid, text, text, text, text, jsonb, uuid), public.cancel_order(uuid), public.my_order(uuid), public.release_order(uuid),
  public.seller_order(uuid, text), public.seller_line(uuid, text, text), public.seller_item(text, text), public.seller_purge(), public.seller_slot(uuid, text), public.calendar_feed(text), public.order_feed(text) from public, anon, authenticated;
grant execute on function public.notes_feed(uuid), public.place_bid(uuid, text, int), public.hold_item(uuid, text, boolean), public.extend_items(uuid, text[]), public.reserve(uuid, text, text, text, text, jsonb, uuid), public.cancel_order(uuid), public.my_order(uuid), public.calendar_feed(text), public.order_feed(text) to anon, authenticated;
grant execute on function public.is_seller(), public.seller_order(uuid, text), public.seller_line(uuid, text, text), public.seller_item(text, text), public.seller_purge(), public.seller_clear(text), public.seller_slot(uuid, text) to authenticated;

-- Zusammenarbeit der Verkäufer mit Claude: Hinweise zu Artikeln, Karten „Zu klären“ und die Bitte um ein Update.
-- Käufer sehen davon nie etwas. Geschrieben wird nur über die Funktionen darunter.
create table if not exists public.seller_notes (
  id uuid primary key, item_id text not null, body text not null check (length(body) between 1 and 1000), created_at timestamptz not null default now(), done_at timestamptz, answer text not null default ''
);
create index if not exists seller_notes_item on public.seller_notes (item_id);
-- Eine Karte gehört zu einem Artikel auf der Seite (item_id) oder zu einem noch nicht veröffentlichten Foto. Das Foto liegt nur hier, höchstens 150 KB, JPEG oder WebP.
create table if not exists public.review_cards (
  id uuid primary key, item_id text, question text not null check (length(question) between 1 and 300), photo bytea, has_photo boolean generated always as (photo is not null) stored,
  created_at timestamptz not null default now(), reply text not null default '' check (length(reply) <= 1000), choice text not null default '' check (choice in ('', 'sell', 'keep')), replied_at timestamptz, done_at timestamptz, answer text not null default '',
  check (item_id is not null or photo is not null),
  check (photo is null or (octet_length(photo) between 100 and 153600 and (substring(photo from 1 for 3) = '\xffd8ff'::bytea or (substring(photo from 1 for 4) = 'RIFF'::bytea and substring(photo from 9 for 4) = 'WEBP'::bytea))))
);
-- Genau eine Zeile: wann zuletzt um ein Update gebeten wurde und wann Claude damit fertig war.
create table if not exists public.claude_request (one boolean primary key default true check (one), requested_at timestamptz not null, handled_at timestamptz, message text not null default '');
-- Eigener Zugang für Claude: nur der Prüfwert des geheimen Schlüssels. Er gilt nicht für den Kalender und der Kalenderschlüssel nicht hier.
create table if not exists public.claude_keys (hash text primary key);
alter table public.seller_notes enable row level security;
alter table public.review_cards enable row level security;
alter table public.claude_request enable row level security;
alter table public.claude_keys enable row level security;
revoke all on public.seller_notes, public.review_cards, public.claude_request, public.claude_keys from public, anon, authenticated;
grant select on public.seller_notes, public.claude_request to authenticated;
-- Ohne photo, das kommt einzeln über card_photo.
grant select (id, item_id, question, has_photo, created_at, reply, choice, replied_at, done_at, answer) on public.review_cards to authenticated;
drop policy if exists seller_notes_read on public.seller_notes;
create policy seller_notes_read on public.seller_notes for select to authenticated using (public.is_seller());
drop policy if exists review_cards_read on public.review_cards;
create policy review_cards_read on public.review_cards for select to authenticated using (public.is_seller());
drop policy if exists claude_request_read on public.claude_request;
create policy claude_request_read on public.claude_request for select to authenticated using (public.is_seller());

-- Hinweis speichern. Kommt derselbe noch einmal an (Funkloch), bleibt es einer, und der neuere Text gilt.
create or replace function public.seller_note(p_id uuid, p_item text, p_text text) returns void language plpgsql security definer set search_path = '' as $$
declare v text := btrim(regexp_replace(replace(coalesce(p_text, ''), chr(13), ''), '[\x01-\x09\x0B-\x1F\x7F]', ' ', 'g'), E' \n');
begin
  if not public.is_seller() then raise exception 'not allowed' using errcode = '42501'; end if;
  if p_id is null or coalesce(p_item, '') !~ '^[a-z0-9]{1,8}$' or length(v) not between 1 and 1000 then raise exception 'note' using errcode = 'P0001'; end if;
  insert into public.seller_notes as n (id, item_id, body) values (p_id, p_item, v) on conflict (id) do update set body = excluded.body where n.done_at is null and n.item_id = excluded.item_id;
end $$;

-- Offenen Hinweis zurücknehmen, zum Beispiel bei einem Vertipper. Erledigte bleiben stehen.
create or replace function public.seller_note_drop(p_id uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_seller() then raise exception 'not allowed' using errcode = '42501'; end if;
  delete from public.seller_notes where id = p_id and done_at is null;
end $$;

-- Karte beantworten: Text, Verkaufen oder Nicht verkaufen, oder beides. Ändern geht, bis Claude sie erledigt hat. Beides leer heißt wieder unbeantwortet.
create or replace function public.seller_card(p_id uuid, p_reply text, p_choice text) returns void language plpgsql security definer set search_path = '' as $$
declare v text := btrim(regexp_replace(replace(coalesce(p_reply, ''), chr(13), ''), '[\x01-\x09\x0B-\x1F\x7F]', ' ', 'g'), E' \n'); c text := coalesce(p_choice, '');
begin
  if not public.is_seller() then raise exception 'not allowed' using errcode = '42501'; end if;
  if length(v) > 1000 or c not in ('', 'sell', 'keep') then raise exception 'note' using errcode = 'P0001'; end if;
  update public.review_cards set reply = v, choice = c, replied_at = case when v = '' and c = '' then null else clock_timestamp() end where id = p_id and done_at is null;
  if not found then raise exception 'state' using errcode = 'P0001'; end if;
end $$;

-- Vorschaubild einer Karte als Base64, nur für angemeldete Verkäufer.
create or replace function public.card_photo(p_id uuid) returns text language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_seller() then raise exception 'not allowed' using errcode = '42501'; end if;
  return (select translate(encode(photo, 'base64'), E'\n', '') from public.review_cards where id = p_id);
end $$;

-- Um ein Update bitten. Noch einmal tippen erneuert die Bitte, damit nichts untergeht, was inzwischen dazukam.
create or replace function public.seller_request() returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_seller() then raise exception 'not allowed' using errcode = '42501'; end if;
  insert into public.claude_request (requested_at) values (clock_timestamp()) on conflict (one) do update set requested_at = excluded.requested_at;
end $$;

-- Schlüssel aus dem Aufruf oder aus der Kopfzeile x-claude-key. So kann ihn eine Umgebung mitschicken, ohne dass ihn jemand im Chat sieht.
create or replace function public.claude_key_ok(p_key text) returns boolean language plpgsql stable security definer set search_path = '' as $$
declare v text := coalesce(p_key, nullif(current_setting('request.headers', true), '')::json ->> 'x-claude-key', '');
begin
  return length(v) >= 32 and exists (select 1 from public.claude_keys where hash = encode(sha256(convert_to(v, 'UTF8')), 'hex'));
end $$;

-- Für Claude: die Bitte um ein Update, alle offenen Hinweise und alle offenen Karten, älteste zuerst. Keine Käuferdaten, keine Bestellungen, keine Bilder.
create or replace function public.claude_feed(p_key text default null) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.claude_key_ok(p_key) then raise exception 'not allowed' using errcode = '42501'; end if;
  return jsonb_build_object(
    'request', (select jsonb_build_object('at', r.requested_at, 'open', r.handled_at is null or r.handled_at < r.requested_at, 'handled', r.handled_at) from public.claude_request r),
    'notes', coalesce((select jsonb_agg(jsonb_build_object('id', n.id, 'item', n.item_id, 'text', n.body, 'at', n.created_at) order by n.created_at) from public.seller_notes n where n.done_at is null), '[]'::jsonb),
    'cards', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'item', c.item_id, 'photo', c.has_photo, 'question', c.question, 'reply', c.reply, 'choice', c.choice, 'replied', c.replied_at, 'at', c.created_at) order by c.created_at, c.id) from public.review_cards c where c.done_at is null), '[]'::jsonb));
end $$;

-- Für Claude: einen offenen Hinweis auf erledigt setzen, mit kurzer Antwort. false: unbekannt oder schon erledigt.
create or replace function public.claude_note_done(p_id uuid, p_answer text, p_key text default null) returns boolean language plpgsql security definer set search_path = '' as $$
declare v text := btrim(regexp_replace(replace(coalesce(p_answer, ''), chr(13), ''), '[\x01-\x09\x0B-\x1F\x7F]', ' ', 'g'), E' \n');
begin
  if not public.claude_key_ok(p_key) then raise exception 'not allowed' using errcode = '42501'; end if;
  if length(v) not between 1 and 500 then raise exception 'answer' using errcode = 'P0001'; end if;
  update public.seller_notes set done_at = now(), answer = v where id = p_id and done_at is null;
  return found;
end $$;

-- Für Claude: eine Karte anlegen, das Vorschaubild als Base64. Dieselbe Nummer noch einmal ersetzt sie, solange niemand geantwortet hat. false: schon beantwortet oder erledigt.
create or replace function public.claude_card(p_id uuid, p_question text, p_item text default null, p_photo text default null, p_key text default null) returns boolean language plpgsql security definer set search_path = '' as $$
declare v text := btrim(regexp_replace(replace(coalesce(p_question, ''), chr(13), ''), '[\x01-\x09\x0B-\x1F\x7F]', ' ', 'g'), E' \n'); b bytea;
begin
  if not public.claude_key_ok(p_key) then raise exception 'not allowed' using errcode = '42501'; end if;
  if p_id is null or length(v) not between 1 and 300 or (p_item is not null and p_item !~ '^[a-z0-9]{1,8}$') or (p_item is null and p_photo is null) then raise exception 'card' using errcode = 'P0001'; end if;
  if length(p_photo) > 210000 then raise exception 'photo' using errcode = 'P0001'; end if;
  b := decode(p_photo, 'base64');
  if (select count(*) from public.review_cards) >= 1000 then raise exception 'full' using errcode = 'P0001'; end if;
  insert into public.review_cards as c (id, item_id, question, photo) values (p_id, p_item, v, b)
    on conflict (id) do update set item_id = excluded.item_id, question = excluded.question, photo = excluded.photo where c.replied_at is null and c.done_at is null;
  return found;
exception when check_violation then raise exception 'photo' using errcode = 'P0001';
end $$;

-- Für Claude: eine Karte auf erledigt setzen. p_replied ist der Zeitpunkt der gelesenen Antwort (replied aus claude_feed, sonst null).
-- false: Inzwischen wurde neu geantwortet. Dann erst neu lesen, damit keine Änderung verloren geht.
create or replace function public.claude_card_done(p_id uuid, p_answer text, p_replied timestamptz, p_key text default null) returns boolean language plpgsql security definer set search_path = '' as $$
declare v text := btrim(regexp_replace(replace(coalesce(p_answer, ''), chr(13), ''), '[\x01-\x09\x0B-\x1F\x7F]', ' ', 'g'), E' \n');
begin
  if not public.claude_key_ok(p_key) then raise exception 'not allowed' using errcode = '42501'; end if;
  if length(v) not between 1 and 500 then raise exception 'answer' using errcode = 'P0001'; end if;
  update public.review_cards set done_at = now(), answer = v where id = p_id and done_at is null and replied_at is not distinct from p_replied;
  return found;
end $$;

-- Für Claude: die Bitte um ein Update als bearbeitet melden. p_at ist der Zeitpunkt aus claude_feed. false: Inzwischen wurde neu gebeten.
create or replace function public.claude_request_done(p_at timestamptz, p_message text, p_key text default null) returns boolean language plpgsql security definer set search_path = '' as $$
declare v text := btrim(regexp_replace(replace(coalesce(p_message, ''), chr(13), ''), '[\x01-\x09\x0B-\x1F\x7F]', ' ', 'g'), E' \n');
begin
  if not public.claude_key_ok(p_key) then raise exception 'not allowed' using errcode = '42501'; end if;
  if length(v) > 500 then raise exception 'answer' using errcode = 'P0001'; end if;
  update public.claude_request set handled_at = clock_timestamp(), message = v where requested_at = p_at;
  return found;
end $$;

revoke execute on function public.seller_note(uuid, text, text), public.seller_note_drop(uuid), public.seller_card(uuid, text, text), public.card_photo(uuid), public.seller_request(), public.claude_key_ok(text), public.claude_feed(text), public.claude_note_done(uuid, text, text),
  public.claude_card(uuid, text, text, text, text), public.claude_card_done(uuid, text, timestamptz, text), public.claude_request_done(timestamptz, text, text) from public, anon, authenticated;
grant execute on function public.seller_note(uuid, text, text), public.seller_note_drop(uuid), public.seller_card(uuid, text, text), public.card_photo(uuid), public.seller_request() to authenticated;
grant execute on function public.claude_feed(text), public.claude_note_done(uuid, text, text), public.claude_card(uuid, text, text, text, text), public.claude_card_done(uuid, text, timestamptz, text), public.claude_request_done(timestamptz, text, text) to anon, authenticated;
-- Besucherzähler: je Tag und Gerät eine Zeile mit einer Zufallsnummer, die nur zum Zählen da ist. Keine Internetadresse, kein Name, keine Verbindung zu Reservierungen.
create table if not exists public.visits (day date not null, visitor uuid not null, visits int not null default 1, last_at timestamptz not null default now(), primary key (day, visitor));
alter table public.visits enable row level security;
revoke all on public.visits from public, anon, authenticated;

-- Ein neuer Besuch zählt erst nach 30 Minuten Pause. Neu laden zählt also nicht doppelt. Höchstens 60 Aufrufe je Stunde und Anschluss und 5000 Geräte am Tag.
create or replace function public.count_visit(p_visitor uuid) returns void language plpgsql security definer set search_path = '' as $$
declare v_day date := (now() at time zone 'America/Los_Angeles')::date; v_sender text := public.sale_sender();
begin
  if p_visitor is null or public.sale_full('visit', v_sender, 60) then return; end if;
  if v_sender is not null then insert into public.throttle (kind, sender) values ('visit', v_sender); end if;
  update public.visits set visits = visits + (last_at < now() - interval '30 minutes')::int, last_at = now() where day = v_day and visitor = p_visitor;
  if found or (select count(*) from public.visits where day = v_day) >= 5000 then return; end if;
  insert into public.visits (day, visitor) values (v_day, p_visitor) on conflict do nothing;
end $$;

create or replace function public.seller_visits() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_day date := (now() at time zone 'America/Los_Angeles')::date;
begin
  if not public.is_seller() then raise exception 'not allowed' using errcode = '42501'; end if;
  return (select jsonb_build_object('today', v_day, 'since', min(day), 'people', count(distinct visitor), 'visits', coalesce(sum(visits), 0),
    'days', coalesce((select jsonb_agg(d order by d.day desc) from (select day, count(*) as people, sum(visits) as visits from public.visits where day > v_day - 14 group by day) d), '[]')) from public.visits);
end $$;
revoke execute on function public.count_visit(uuid), public.seller_visits() from public, anon, authenticated;
grant execute on function public.count_visit(uuid) to anon, authenticated;
grant execute on function public.seller_visits() to authenticated;

-- Andere Besucher als kleine Figuren: eine Zeile je Besuch, nur solange er dauert. Zufallsnummer, gewählte Figur, Raum und angesehener Artikel. Kein Name, keine Internetadresse.
create table if not exists public.strollers (id uuid primary key, tag int not null default (random() * 2147483646)::int, figure text not null, room text not null, item text not null default '', sender text, seen_at timestamptz not null default now());
alter table public.strollers enable row level security;
revoke all on public.strollers from public, anon, authenticated;

-- Meldet den eigenen Stand und gibt die anderen zurück, die in den letzten 25 Sekunden da waren. Ohne Nummer nur zuschauen, mit leerer Figur gehen.
-- Die geheime Nummer der anderen verlässt die Datenbank nie. Höchstens 20 Besuche je Anschluss und 200 insgesamt.
create or replace function public.stroll(p_id uuid default null, p_figure text default '', p_room text default '', p_item text default '') returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_sender text;
begin
  if p_figure !~ '^[a-z]{0,12}$' or p_room !~ '^[a-z0-9]{0,20}$' or p_item !~ '^[a-z0-9]{0,12}$' then raise exception 'bad' using errcode = '22023'; end if;
  if p_id is not null and p_figure = '' then delete from public.strollers where id = p_id;
  elsif p_id is not null then
    update public.strollers set figure = p_figure, room = p_room, item = p_item, seen_at = now() where id = p_id;
    if not found then
      delete from public.strollers where seen_at < now() - interval '25 seconds'; v_sender := public.sale_sender();
      if (select count(*) from public.strollers) < 200 and (v_sender is null or (select count(*) from public.strollers where sender = v_sender) < 20) then
        insert into public.strollers (id, figure, room, item, sender) values (p_id, p_figure, p_room, p_item, v_sender) on conflict (id) do nothing;
      end if;
    end if;
  end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('k', s.tag, 'f', s.figure, 'r', s.room, 'i', s.item) order by s.tag), '[]') from public.strollers s where s.seen_at > now() - interval '25 seconds' and s.id is distinct from p_id);
end $$;
revoke execute on function public.stroll(uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.stroll(uuid, text, text, text) to anon, authenticated;

-- Fotos, die Verkäufer auf der Verkäuferseite gelöscht (hidden) oder hochgeladen (added) haben. Alle dürfen das lesen, ändern nur Verkäufer.
create table if not exists public.item_photos (item_id text not null, photo text not null, state text not null check (state in ('hidden', 'added')), at timestamptz not null default clock_timestamp(), primary key (item_id, photo));
alter table public.item_photos enable row level security;
revoke all on public.item_photos from public, anon, authenticated;
grant select (item_id, photo, state, at) on public.item_photos to anon, authenticated;
drop policy if exists item_photos_read on public.item_photos;
create policy item_photos_read on public.item_photos for select to anon, authenticated using (true);

create or replace function public.seller_photo(p_item text, p_photo text, p_action text) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_seller() then raise exception 'not allowed' using errcode = '42501'; end if;
  if p_item !~ '^[a-z0-9]{1,12}$' or p_photo !~ '^([a-z0-9]{1,16}|u-[0-9a-f-]{36})$' or (p_action in ('add', 'drop')) <> (p_photo like 'u-%') then raise exception 'photo' using errcode = '22023'; end if;
  if p_action = 'hide' then insert into public.item_photos (item_id, photo, state) values (p_item, p_photo, 'hidden') on conflict do nothing;
  elsif p_action in ('show', 'drop') then delete from public.item_photos where item_id = p_item and photo = p_photo;
  elsif p_action = 'add' then
    if (select count(*) from public.item_photos where item_id = p_item and state = 'added') >= 20 then raise exception 'full'; end if;
    insert into public.item_photos (item_id, photo, state) values (p_item, p_photo, 'added') on conflict do nothing;
  else raise exception 'photo' using errcode = '22023'; end if;
end $$;
revoke execute on function public.seller_photo(text, text, text) from public, anon, authenticated;
grant execute on function public.seller_photo(text, text, text) to authenticated;

-- Speicher für hochgeladene Fotos: öffentlich ansehen, hochladen und löschen nur als Verkäufer. Höchstens 2 MB, nur JPEG.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values ('sale-photos', 'sale-photos', true, 2097152, array['image/jpeg']) on conflict (id) do update set public = true, file_size_limit = 2097152, allowed_mime_types = array['image/jpeg'];
drop policy if exists sale_photos_read on storage.objects;
create policy sale_photos_read on storage.objects for select to authenticated using (bucket_id = 'sale-photos' and public.is_seller());
drop policy if exists sale_photos_add on storage.objects;
create policy sale_photos_add on storage.objects for insert to authenticated with check (bucket_id = 'sale-photos' and public.is_seller());
drop policy if exists sale_photos_drop on storage.objects;
create policy sale_photos_drop on storage.objects for delete to authenticated using (bucket_id = 'sale-photos' and public.is_seller());

-- Reihenfolge der Fotos, wie die Verkäufer sie gelegt haben. Das erste ist das Hauptbild. Alle dürfen das lesen, ändern nur Verkäufer.
create table if not exists public.item_order (item_id text primary key, photos text[] not null, at timestamptz not null default clock_timestamp());
alter table public.item_order enable row level security;
revoke all on public.item_order from public, anon, authenticated;
grant select (item_id, photos) on public.item_order to anon, authenticated;
drop policy if exists item_order_read on public.item_order;
create policy item_order_read on public.item_order for select to anon, authenticated using (true);

create or replace function public.seller_order(p_item text, p_photos text[]) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_seller() then raise exception 'not allowed' using errcode = '42501'; end if;
  if coalesce(p_item, '') !~ '^[a-z0-9]{1,12}$' or coalesce(cardinality(p_photos), 0) not between 1 and 60 or exists (select 1 from unnest(p_photos) p where p is null or p !~ '^([a-z0-9]{1,16}|u-[0-9a-f-]{36})$') then raise exception 'photo' using errcode = '22023'; end if;
  insert into public.item_order (item_id, photos) values (p_item, p_photos) on conflict (item_id) do update set photos = excluded.photos, at = clock_timestamp();
end $$;
revoke execute on function public.seller_order(text, text[]) from public, anon, authenticated;
grant execute on function public.seller_order(text, text[]) to authenticated;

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

-- Zeiten, zu denen die Verkäufer laut ihrem Kalender nicht können. Es steht nur die Uhrzeit hier, nie Titel, Ort oder Grund.
-- Käufer bekommen die Zeiten über busy_feed, ohne zu sehen, warum etwas nicht geht. Schon vereinbarte Abholungen bleiben davon unberührt.
create table if not exists public.busy_slots (slot text primary key);
create table if not exists public.busy_sync (one boolean primary key default true check (one), at timestamptz not null);
alter table public.busy_slots enable row level security;
alter table public.busy_sync enable row level security;
revoke all on public.busy_slots, public.busy_sync from public, anon, authenticated;

alter table public.busy_sync add column if not exists unread int not null default 0; -- so viele Termine oder Serien ließen sich nicht lesen
drop function if exists public.busy_set(text, text[]); -- frühere Fassung ohne diese Zahl

-- Ersetzt den ganzen Bestand auf einmal, nur mit dem Kalenderschlüssel. Stimmt etwas nicht, bleibt der alte Stand. Vergangenes und zu Fernes wird weggelassen.
create or replace function public.busy_set(p_key text, p_slots text[], p_unread int default 0) returns int language plpgsql security definer set search_path = '' as $$
declare v int;
begin
  perform 1 from public.calendar_keys where hash = encode(sha256(convert_to(coalesce(p_key, ''), 'UTF8')), 'hex');
  if not found then raise exception 'not allowed' using errcode = '42501'; end if;
  if p_slots is null or cardinality(p_slots) > 5000 or exists (select 1 from unnest(p_slots) p where p is null or p !~ '^20[0-9]{2}-[01][0-9]-[0-3][0-9] [0-2][0-9]:(00|15|30|45)$') then raise exception 'slots' using errcode = '22023'; end if;
  perform pg_advisory_xact_lock(hashtext('sale-busy'));
  delete from public.busy_slots where slot <> all (p_slots);
  insert into public.busy_slots (slot) select distinct p from unnest(p_slots) p where public.sale_slot(p) on conflict (slot) do nothing;
  insert into public.busy_sync (at, unread) values (clock_timestamp(), least(greatest(coalesce(p_unread, 0), 0), 9999)) on conflict (one) do update set at = excluded.at, unread = excluded.unread;
  select count(*) into v from public.busy_slots; return v;
end $$;

-- Als eine Liste, damit nie nur ein Teil ankommt.
create or replace function public.busy_feed() returns text[] language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(slot order by slot), '{}') from public.busy_slots
$$;
-- Für die Verkäufer dazu, vor wie vielen Sekunden zuletzt abgeglichen wurde. null: noch nie.
create or replace function public.seller_busy() returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_seller() then raise exception 'not allowed' using errcode = '42501'; end if;
  return jsonb_build_object('age', (select greatest(0, extract(epoch from now() - at))::int from public.busy_sync), 'unread', coalesce((select unread from public.busy_sync), 0), 'busy', public.busy_feed());
end $$;
revoke execute on function public.busy_set(text, text[], int), public.busy_feed(), public.seller_busy() from public, anon, authenticated;
grant execute on function public.busy_set(text, text[], int), public.busy_feed() to anon, authenticated;
grant execute on function public.seller_busy() to authenticated;

-- Verkäufer ist nur, wer hier mit E-Mail genannt ist und sie bestätigt hat. Vor dem Ausführen eintragen, mehrere mit Komma trennen.
-- Nur im SQL Editor eintragen, nie hier im Repository. Schon eingetragene Verkäufer bleiben unverändert.
insert into public.sellers (user_id) select id from auth.users where lower(email) = any (array['HIER-EURE-EMAIL-EINTRAGEN']) and email_confirmed_at is not null on conflict do nothing;
notify pgrst, 'reload schema';
select u.email as verkaeufer from public.sellers s join auth.users u on u.id = s.user_id;
