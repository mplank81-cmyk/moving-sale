-- Sechstes Update für die laufende Verkaufsseite: Zeiten aus eurem Kalender werden nicht mehr angeboten.
-- Alles einmal in den Supabase SQL Editor einfügen und ausführen, gefahrlos wiederholbar. Vorher müssen update.sql bis update-5.sql gelaufen sein.
-- Reservierungen und alles andere bleiben unverändert. Danach update.sql nicht noch einmal ausführen, sonst fehlt die Prüfung in reserve() wieder. Alles steht genauso in setup.sql.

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

-- Wie bisher, neu ist nur die Prüfung auf busy_slots: Eine belegte Zeit gilt wie eine vergebene.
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

notify pgrst, 'reload schema';
select 'Fertig. Sobald der Kalender abgeglichen wird, verschwinden belegte Zeiten aus der Auswahl.' as ergebnis;
