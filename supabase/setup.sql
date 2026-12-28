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
alter table public.carts add column if not exists extended boolean not null default false; -- schon einmal um 15 Minuten verlängert
create index if not exists orders_phone on public.orders (phone);
create index if not exists orders_created on public.orders (created_at);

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

-- Alles oder nichts: Ist ein Artikel schon weg, wird nichts reserviert und der Käufer erfährt, welcher.
drop function if exists public.reserve(uuid, text, text, text, text, jsonb);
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

create or replace function public.seller_order(p_id uuid, p_action text) returns void language plpgsql security definer set search_path = '' as $$
declare v_state text;
begin
  if not public.is_seller() then raise exception 'not allowed' using errcode = '42501'; end if;
  select state into v_state from public.orders where id = p_id for update;
  if p_action = 'confirm' and v_state = 'new' then update public.orders set state = 'confirmed' where id = p_id;
  elsif p_action = 'release' and v_state in ('new', 'confirmed') then perform public.release_order(p_id);
  elsif p_action = 'done' and v_state in ('new', 'confirmed') then
    update public.holds set state = 'sold' where order_id = p_id;
    update public.order_lines set state = case state when 'held' then 'sold' when 'offer' then 'released' else state end where order_id = p_id;
    update public.orders set state = 'done' where id = p_id;
  elsif p_action = 'undo' and v_state = 'done' then
    update public.holds set state = 'held' where order_id = p_id;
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
  else raise exception 'state' using errcode = 'P0001'; end if;
end $$;

-- Termin verschieben. Leer = noch offen.
create or replace function public.seller_slot(p_id uuid, p_slot text) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_seller() then raise exception 'not allowed' using errcode = '42501'; end if;
  if p_slot is null or (p_slot <> '' and p_slot !~ '^20[0-9]{2}-[01][0-9]-[0-3][0-9] [0-2][0-9]:(00|15|30|45)$') then raise exception 'state' using errcode = 'P0001'; end if;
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

-- 15 Minuten freihalten, damit man in Ruhe Name und Abholzeit eintragen kann. Nochmal tippen verlängert nicht.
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

-- Freihalten einmal um 15 Minuten verlängern. Ist die Zeit schon um, nur, wenn der Artikel noch frei ist. Gibt zurück, was jetzt für dieses Gerät freigehalten wird.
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
revoke execute on function public.sale_phone(text), public.lock_items(text[]), public.notes_feed(uuid), public.place_bid(uuid, text, int), public.hold_item(uuid, text, boolean), public.extend_items(uuid, text[]), public.seller_clear(text), public.is_seller(), public.reserve(uuid, text, text, text, text, jsonb, uuid), public.cancel_order(uuid), public.my_order(uuid), public.release_order(uuid),
  public.seller_order(uuid, text), public.seller_line(uuid, text, text), public.seller_item(text, text), public.seller_purge(), public.seller_slot(uuid, text), public.calendar_feed(text), public.order_feed(text) from public, anon, authenticated;
grant execute on function public.notes_feed(uuid), public.place_bid(uuid, text, int), public.hold_item(uuid, text, boolean), public.extend_items(uuid, text[]), public.reserve(uuid, text, text, text, text, jsonb, uuid), public.cancel_order(uuid), public.my_order(uuid), public.calendar_feed(text), public.order_feed(text) to anon, authenticated;
grant execute on function public.is_seller(), public.seller_order(uuid, text), public.seller_line(uuid, text, text), public.seller_item(text, text), public.seller_purge(), public.seller_clear(text), public.seller_slot(uuid, text) to authenticated;

-- Alle bis jetzt angelegten Nutzer sind Verkäufer. Wer sich später selbst registriert, ist es nicht.
insert into public.sellers (user_id) select id from auth.users where not exists (select 1 from public.sellers) on conflict do nothing;
notify pgrst, 'reload schema';
select u.email as verkaeufer from public.sellers s join auth.users u on u.id = s.user_id;
