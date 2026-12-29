-- Drittes Update für die laufende Verkaufsseite: andere Besucher als Figuren, Fotos auf der Verkäuferseite löschen und hochladen.
-- Alles einmal in den Supabase SQL Editor einfügen und ausführen, gefahrlos wiederholbar. Vorher müssen update.sql und update-2.sql gelaufen sein.
-- Legt nur Neues an. Reservierungen, Angebote, Verkauftes, Verkäufer und Hinweise bleiben unverändert. Alles steht genauso in setup.sql.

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

notify pgrst, 'reload schema';
select 'Fertig. Besucher sehen jetzt einander, und ihr könnt Fotos löschen und hochladen.' as ergebnis;
