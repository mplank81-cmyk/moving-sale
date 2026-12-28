#!/usr/bin/env bash
# Startet PostgreSQL + PostgREST lokal mit Supabase-ähnlichen Rollen. Aufruf: tests/db.sh ARBEITSORDNER (mit postgrest darin)
set -e; W=$1; HERE=$(cd "$(dirname "$0")/.." && pwd); B=$(ls -d /usr/lib/postgresql/*/bin | tail -1)
U=nobody; [ "$(id -u)" = 0 ] || U=$(id -un); as() { if [ "$(id -u)" = 0 ]; then runuser -u $U -- "$@"; else "$@"; fi; }
cd /tmp; D=$(as mktemp -d /tmp/bhpg.XXXX); as $B/initdb -D $D/data -U postgres -A trust -E UTF8 --locale=C.UTF-8 >/dev/null
as $B/pg_ctl -D $D/data -o "-p 54329 -k $D -c listen_addresses=127.0.0.1" -l $D/log -w start >/dev/null
P="psql -q -h 127.0.0.1 -p 54329 -U postgres -v ON_ERROR_STOP=1"
$P <<'SQL'
create role anon; create role authenticated; create role authenticator login noinherit; grant anon, authenticated to authenticator;
create schema auth; create table auth.users (id uuid primary key, email text, email_confirmed_at timestamptz default now());
create function auth.uid() returns uuid language sql stable as $$ select (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')::uuid $$;
grant usage on schema auth, public to anon, authenticated; grant execute on function auth.uid() to anon, authenticated;
alter default privileges in schema public grant all on tables to anon, authenticated; alter default privileges in schema public grant all on functions to anon, authenticated;
insert into auth.users values ('00000000-0000-4000-8000-000000000001', 'seller@example.com');
SQL
# Wie beim Einrichten: die eigene E-Mail als Verkäufer eintragen
sed 's/HIER-EURE-EMAIL-EINTRAGEN/seller@example.com/' $HERE/supabase/setup.sql > $W/setup.sql; chmod a+r $W/setup.sql
$P -f $W/setup.sql >/dev/null; $P -f $W/setup.sql >/dev/null 2>&1
$P -c "insert into auth.users values ('00000000-0000-4000-8000-000000000002', 'fremd@example.com')"; $P -f $W/setup.sql 2>/dev/null
$P -c "insert into public.calendar_keys values (encode(sha256('kalender-test'), 'hex'))"
PGRST_DB_URI="postgres://authenticator@127.0.0.1:54329/postgres" PGRST_DB_SCHEMAS=public PGRST_DB_ANON_ROLE=anon PGRST_JWT_SECRET=test-secret-only-for-local-tests-0123456789 PGRST_SERVER_PORT=54330 nohup $W/postgrest >$W/pgrst.log 2>&1 & echo $! > $W/pgrst.pid; echo $D > $W/pgdir
