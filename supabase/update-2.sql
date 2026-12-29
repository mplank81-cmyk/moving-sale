-- Zweites Update für die laufende Verkaufsseite: Hinweise an Claude, Karten „Zu klären“, Update-Knopf und Besucherzähler auf der Verkäuferseite.
-- Alles einmal in den Supabase SQL Editor einfügen und ausführen, gefahrlos wiederholbar. Vorher muss update.sql gelaufen sein.
-- Legt nur Neues an. Reservierungen, Angebote, Verkauftes, Verkäufer und schon geschriebene Hinweise bleiben unverändert. Alles steht genauso in setup.sql.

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

notify pgrst, 'reload schema';
select 'Fertig. Auf der Verkäuferseite könnt ihr jetzt Hinweise schreiben, Fragen beantworten und Besuche sehen.' as ergebnis;
