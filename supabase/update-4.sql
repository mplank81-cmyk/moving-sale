-- Viertes Update für die laufende Verkaufsseite: Reihenfolge der Fotos.
-- Alles einmal in den Supabase SQL Editor einfügen und ausführen, gefahrlos wiederholbar. Vorher muss update-3.sql gelaufen sein.
-- Legt nur Neues an. Alles steht genauso in setup.sql.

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

notify pgrst, 'reload schema';
select 'Fertig. Ihr könnt die Fotos jetzt sortieren.' as ergebnis;
