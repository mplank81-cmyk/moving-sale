# Moving sale

Begehbarer Wohnungsverkauf als statische Webseite: 3D-Räume, echte Fotos, Merkliste mit Angeboten, Anfrage per SMS, WhatsApp oder E-Mail. Mit Supabase (kostenlose Stufe) lassen sich Artikel verbindlich reservieren, ohne bleibt es bei der Anfrage.

```bash
npm install
npm run dev        # ansehen
npm test           # Logiktests
npm run build && npm run test:e2e   # Browserprüfung
tests/db.sh ORDNER && node tests/db.mjs   # Datenbankregeln gegen echtes PostgreSQL + PostgREST (Programm postgrest liegt in ORDNER)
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
| `public/data/sale.json` | Titel, letzter Tag, Kontakt, Zahlarten, Abholzeiten, `backend` (`{"url", "key"}` oder `{"demo": true}`) |
| `supabase/setup.sql` | Tabellen, Schutzregeln und Funktionen, einmal im SQL Editor ausführen |
| `public/data/plan.json` | Grundriss, Räume in Metern |
| `tools/photo.py` | Handyfoto (auch HEIC) freistellen, ohne Metadaten speichern |
| `private-words.txt` | Nicht im Repository: Wörter, die nie veröffentlicht werden dürfen |

Veröffentlichen: Push auf `main`, GitHub Pages (Quelle: GitHub Actions) baut und stellt online. Verkauft und reserviert wird auf der Verkäuferseite `#seller` eingetragen.

## Reservieren

- Reservieren geht ganz oder gar nicht: Ist ein Artikel weg, wird nichts reserviert. Angebote unter Preis sperren nichts, bis sie angenommen werden.
- Käufer brauchen kein Konto. Name und Telefon sehen nur Konten in `sellers`. Das sind alle, die beim ersten Ausführen von `setup.sql` schon angelegt waren.
- „I’ll take it“ hält einen Artikel 15 Minuten frei (`carts`), der Countdown steht für alle auf dem Zettel. Danach ist er ohne Reservierung wieder frei. Angebote (`bids`) sehen alle als Betrag, nie mit Namen, sieben Tage lang. Abgleich alle 6 Sekunden.
- Abgeschlossene Reservierungen werden nie automatisch freigegeben. Nach zwei Stunden ohne Bestätigung markiert die Verkäuferseite die Reservierung nur.
- Telefonnummern werden nicht geprüft. Schutz gegen Missbrauch: höchstens 3 offene Reservierungen je Nummer, 40 je Stunde insgesamt.
- Ist die Datenbank nicht erreichbar, bleibt die Anfrage per Nachricht.
