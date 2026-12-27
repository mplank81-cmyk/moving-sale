#!/usr/bin/env bash
# Beendet nur, was tests/db.sh gestartet hat.
W=$1; kill "$(cat $W/pgrst.pid)" 2>/dev/null; D=$(cat $W/pgdir); B=$(ls -d /usr/lib/postgresql/*/bin | tail -1); cd /tmp
if [ "$(id -u)" = 0 ]; then runuser -u nobody -- $B/pg_ctl -D $D/data -m fast stop >/dev/null; else $B/pg_ctl -D $D/data -m fast stop >/dev/null; fi; rm -rf "$D"
