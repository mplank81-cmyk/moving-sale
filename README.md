# Moving sale

Begehbarer Wohnungsverkauf als statische Webseite: 3D-Räume, echte Fotos, Merkliste mit Angeboten, Anfrage per SMS, WhatsApp oder E-Mail. Mit Supabase (kostenlose Stufe) lassen sich Artikel verbindlich reservieren, ohne bleibt es bei der Anfrage.

```bash
npm install
npm run dev        # ansehen
npm test           # Logiktests
npm run build && npm run test:e2e   # Browserprüfung
tests/db.sh ORDNER && node tests/db.mjs   # Datenbankregeln gegen echtes PostgreSQL + PostgREST (Programm postgrest liegt in ORDNER)
node tests/notes.mjs                     # Zettel mit Countdown, braucht tests/db.sh; "vorher" und "alt" für ältere Datenbanken
node tests/phone.mjs                     # US-Nummern, braucht tests/db.sh
node tests/hold.mjs                      # Meldungen und Verlängern, braucht tests/db.sh
node tests/mount.mjs                     # Artikel an einer Halterung, Computer und Handy
node tests/reserve.mjs demo              # Reservierung im Browser; "db" statt "demo" nach frischem tests/db.sh
tests/db-stop.sh ORDNER
npm run check      # vor jedem Veröffentlichen
npm run listings -- https://ADRESSE/   # Texte für Marketplace, Craigslist, Nextdoor
node tools/share-image.mjs          # Vorschaubild für geteilte Links (nach dem Build)
```

| Datei | Inhalt |
|---|---|
| `public/data/items.json` | Artikel: Preis, Raum, Platz, Status (`available`, `pending`, `sold`) |
| | `place: "closet"` kommt in Schrank oder Regal und ins Rondell. `kind: "clothes"` hängt an der Stange, `kind: "book"` klappt auf |
| | `type` (nur Kleidung): `top`, `pants`, `dress`, `skirt`, `jacket`, `shoes`, `accessory`. Ab 8 Teilen erscheint der Filter |
| | `mount: true` mit `place: "wall"`: hängt groß an einer Halterung an der besten freien Wand und ist der Blickfang im Raum, zum Beispiel ein Fahrrad. Das größte Stück bis 1 m Höhe, das im selben Raum auf dem Boden steht, kommt direkt darunter. Mit einem Foto genau von der Seite geht es ohne weitere Angaben. Passt es an keine Wand, steht es auf dem Boden |
| | `dims: {"w": 30, "d": 20, "h": 40}`: Maße in Zoll, nur nachgemessene. Zentimeter rechnet die Seite |
| `deals` in `public/data/sale.json` | Paket: `{"id": "books", "title": "All 14 books", "price": 25, "items": ["30", "31"]}`. Mengenpreis: `{"id": "clothes5", "title": "Any 5 clothes", "price": 20, "count": 5, "kind": "clothes"}`, mit `upTo` nur Teile bis zu diesem Einzelpreis |
| `public/data/sale.json` | Titel, letzter Tag, Kontakt, Zahlarten, Abholzeiten, `backend` (`{"url", "key"}` oder `{"demo": true}`) |
| `supabase/setup.sql` | Tabellen, Schutzregeln und Funktionen, einmal im SQL Editor ausführen |
| `supabase/update.sql` | Dasselbe für eine schon laufende Datenbank: nur die geänderten Funktionen, wiederholbar |
| `public/data/plan.json` | Grundriss, Räume in Metern |
| | Einrichtung ohne Verkauf: `bed`, `sofa`, `toys` unter `fixtures`, `"theme": "kids"` für ein Kinderzimmer. Freie Regalplätze füllen sich von selbst mit heller Deko (`fillers` in `src/decor.ts`) und räumen sie, sobald dort ein Artikel steht. Den Startblick wählt `entrance` in `src/scene.ts` |
| `tools/photo.py` | Handyfoto (auch HEIC) freistellen, ohne Metadaten speichern |
| `private-words.txt` | Nicht im Repository: Wörter, die nie veröffentlicht werden dürfen |

Veröffentlichen: Push auf `main`, GitHub Pages (Quelle: GitHub Actions) baut und stellt online. Verkauft und reserviert wird auf der Verkäuferseite `#seller` eingetragen.

## Reservieren

- Reservieren geht ganz oder gar nicht: Ist ein Artikel weg, wird nichts reserviert. Angebote unter Preis sperren nichts, bis sie angenommen werden.
- Käufer brauchen kein Konto. Name und Telefon sehen nur Konten in `sellers`. Das sind alle, die beim ersten Ausführen von `setup.sql` schon angelegt waren.
- „I’ll take it“ hält einen Artikel 15 Minuten frei (`carts`), der Countdown steht für alle auf dem Zettel. Danach ist er ohne Reservierung wieder frei. Abgleich alle 6 Sekunden.
- Angebote (`bids`) sehen alle als Betrag, nie mit Namen. Nur angeklebt laufen sie nach 15 Minuten ab, mit Countdown auf dem Zettel. Den Betrag ändern verlängert nicht. Mit Name und Telefon abgeschickt (`order_lines`) bleiben sie ohne Frist, bis die Verkäufer entscheiden. Kennt die Datenbank die Frist noch nicht, zeigt die Seite Angebote ohne Countdown.
- Abgeschlossene Reservierungen werden nie automatisch freigegeben. Nach zwei Stunden ohne Bestätigung markiert die Verkäuferseite die Reservierung nur.
- Kurz vor dem Ablauf fragt die Seite, ob es 15 Minuten mehr sein sollen (`extend_items`). Das geht je Freihalten einmal, gebunden an das Gerät, und nimmt niemandem etwas weg.
- Telefonnummern: nur USA (`src/phone.ts`, in der Datenbank `sale_phone`), gespeichert mit Landesvorwahl. Ob die Nummer der Person gehört, wird nicht geprüft. Schutz gegen Missbrauch: höchstens 3 offene Reservierungen je Nummer, 40 je Stunde insgesamt.
- Ist die Datenbank nicht erreichbar, bleibt die Anfrage per Nachricht.
