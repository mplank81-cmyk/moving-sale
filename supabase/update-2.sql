-- Zweites Update für die laufende Verkaufsseite: Hinweise an Claude auf der Verkäuferseite.
-- Alles einmal in den Supabase SQL Editor einfügen und ausführen, gefahrlos wiederholbar. Vorher muss update.sql gelaufen sein.
-- Legt nur Neues an. Reservierungen, Angebote, Verkauftes, Verkäufer und schon geschriebene Hinweise bleiben unverändert. Alles steht genauso in setup.sql.

-- Hinweise der Verkäufer an Claude, je Artikel. Käufer sehen sie nie. Schreiben geht nur über die Funktionen darunter.
create table if not exists public.seller_notes (
  id uuid primary key, item_id text not null, body text not null check (length(body) between 1 and 1000), created_at timestamptz not null default now(), done_at timestamptz, answer text not null default ''
);
create index if not exists seller_notes_item on public.seller_notes (item_id);
-- Eigener Zugang zum Abarbeiten: nur der Prüfwert des geheimen Schlüssels. Er gilt nicht für den Kalender und der Kalenderschlüssel nicht hier.
create table if not exists public.note_keys (hash text primary key);
alter table public.seller_notes enable row level security;
alter table public.note_keys enable row level security;
revoke all on public.seller_notes, public.note_keys from public, anon, authenticated;
grant select on public.seller_notes to authenticated;
drop policy if exists seller_notes_read on public.seller_notes;
create policy seller_notes_read on public.seller_notes for select to authenticated using (public.is_seller());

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

-- Schlüssel aus dem Aufruf oder aus der Kopfzeile x-note-key. So kann ihn eine Umgebung mitschicken, ohne dass ihn jemand im Chat sieht.
create or replace function public.note_key_ok(p_key text) returns boolean language plpgsql stable security definer set search_path = '' as $$
declare v text := coalesce(p_key, nullif(current_setting('request.headers', true), '')::json ->> 'x-note-key', '');
begin
  return length(v) >= 32 and exists (select 1 from public.note_keys where hash = encode(sha256(convert_to(v, 'UTF8')), 'hex'));
end $$;

-- Zum Abarbeiten: alle offenen Hinweise, älteste zuerst. Sonst nichts aus der Datenbank.
create or replace function public.note_feed(p_key text default null) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.note_key_ok(p_key) then raise exception 'not allowed' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', n.id, 'item', n.item_id, 'text', n.body, 'at', n.created_at) order by n.created_at) from public.seller_notes n where n.done_at is null), '[]'::jsonb);
end $$;

-- Setzt genau einen offenen Hinweis auf erledigt und schreibt die Antwort dazu. Mehr kann dieser Zugang nicht. false: unbekannt oder schon erledigt.
create or replace function public.note_answer(p_id uuid, p_answer text, p_key text default null) returns boolean language plpgsql security definer set search_path = '' as $$
declare v text := btrim(regexp_replace(replace(coalesce(p_answer, ''), chr(13), ''), '[\x01-\x09\x0B-\x1F\x7F]', ' ', 'g'), E' \n');
begin
  if not public.note_key_ok(p_key) then raise exception 'not allowed' using errcode = '42501'; end if;
  if length(v) not between 1 and 500 then raise exception 'answer' using errcode = 'P0001'; end if;
  update public.seller_notes set done_at = now(), answer = v where id = p_id and done_at is null;
  return found;
end $$;

revoke execute on function public.seller_note(uuid, text, text), public.seller_note_drop(uuid), public.note_key_ok(text), public.note_feed(text), public.note_answer(uuid, text, text) from public, anon, authenticated;
grant execute on function public.seller_note(uuid, text, text), public.seller_note_drop(uuid) to authenticated;
grant execute on function public.note_feed(text), public.note_answer(uuid, text, text) to anon, authenticated;
notify pgrst, 'reload schema';
select 'Fertig. Auf der Verkäuferseite könnt ihr jetzt Hinweise schreiben.' as ergebnis;
