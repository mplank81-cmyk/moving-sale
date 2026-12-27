// Letzte Prüfung vor dem Veröffentlichen: vollständige Daten, erreichbarer Kontakt, nichts Privates.
import { existsSync, readFileSync, readdirSync } from 'node:fs'
const root = new URL('../', import.meta.url), at = p => new URL(p, root), json = f => JSON.parse(readFileSync(at(`public/data/${f}.json`), 'utf8'))
const items = json('items'), sale = json('sale'), plan = json('plan'), bad = [], rooms = new Set(plan.rooms.map(r => r.id)), ids = new Set()
const need = (ok, msg) => { if (!ok) bad.push(msg) }
for (const i of items) {
  const n = `#${i.id} ${i.title}`
  need(/^[a-z0-9]{1,8}$/.test(i.id) && !ids.has(i.id), `${n}: Nummer fehlt, ist ungültig oder doppelt`); ids.add(i.id)
  need(i.title?.trim() && rooms.has(i.room), `${n}: Titel oder Raum stimmt nicht`)
  need(['floor', 'surface', 'closet', 'wall'].includes(i.place) && ['available', 'pending', 'sold'].includes(i.status) && ['cutout', 'card'].includes(i.mode) && [undefined, 'clothes', 'book'].includes(i.kind), `${n}: Platz, Status oder Bildart unbekannt`)
  need(Number.isInteger(i.price) && i.price >= 0 && i.h > 0 && i.h < 4 && i.ar > 0, `${n}: Preis, Höhe oder Seitenverhältnis stimmt nicht`)
  for (const f of [`photos/${i.id}`, ...(i.mode === 'cutout' ? [`cut/${i.id}`] : []), ...(i.more ?? []).map(m => `photos/${m}`), ...(i.full ? [i.id, ...(i.more ?? [])].map(m => `full/${m}`) : [])]) need(existsSync(at(`public/${f}.webp`)), `${n}: Bild ${f}.webp fehlt`)
}
const c = sale.contact
need(c.sms || c.whatsapp || c.email, 'Kein Kontaktweg eingetragen')
for (const k of ['sms', 'whatsapp']) if (c[k]) need(/^\+\d{10,15}$/.test(c[k].replace(/[\s()-]/g, '')), `${k}: Nummer mit Ländervorwahl angeben, z. B. +1 408 …`)
if (c.email) need(/^\S+@\S+\.\S+$/.test(c.email), 'E-Mail-Adresse stimmt nicht')
need(/^\d{4}-\d\d-\d\d$/.test(sale.lastDay) && (sale.pickup?.length || sale.daily?.length) && sale.payment.length, 'Letzter Tag, Abholzeiten oder Zahlarten fehlen')
for (const w of sale.pickup ?? []) need(/^\d{4}-\d\d-\d\d$/.test(w.date) && /^\d\d:(00|15|30|45)$/.test(w.from) && /^\d\d:(00|15|30|45)$/.test(w.to) && w.from < w.to && w.date <= sale.lastDay, `Abholfenster ${w.date} stimmt nicht`)
const be = sale.backend ?? {}
need(!be.demo && /^https:\/\/[a-z0-9]+\.supabase\.co$/.test(be.url ?? ''), 'Supabase ist noch nicht eingetragen (backend.url in sale.json), die Seite läuft im Testmodus')
const role = k => { try { return JSON.parse(Buffer.from(k.split('.')[1], 'base64url')).role } catch { return null } }
if (be.key) need(be.key.startsWith('sb_publishable_') || role(be.key) === 'anon', 'STOPP: backend.key ist nicht der öffentliche Schlüssel (sb_publishable_…). Geheime Schlüssel gehören nie auf die Seite')
else need(false, 'backend.key fehlt')
need(items.every(i => i.status === 'available'), 'Status in items.json bitte auf available lassen, Verkauftes wird auf der Verkäuferseite eingetragen')
for (const w of sale.daily ?? []) need(/^\d\d:(00|15|30|45)$/.test(w.from) && /^\d\d:(00|15|30|45)$/.test(w.to) && w.from < w.to, 'Tägliche Zeiten stimmen nicht')
need([15, 30, 60].includes(sale.step ?? 30), 'step muss 15, 30 oder 60 sein')
need(!sale.sample && !items.some(i => /^Sample photo/.test(i.credit ?? '')), 'Es sind noch Beispielartikel enthalten')
// Bilder dürfen keine Metadaten tragen (Standort, Uhrzeit, Gerät).
for (const d of ['photos', 'cut', 'full']) for (const f of existsSync(at(`public/${d}`)) ? readdirSync(at(`public/${d}`)).filter(f => f !== '.gitkeep') : []) {
  const b = readFileSync(at(`public/${d}/${f}`)); need(f.endsWith('.webp') && !b.includes('EXIF') && !b.includes('XMP '), `${d}/${f}: kein WebP oder enthält Metadaten`)
  need(items.some(i => i.id === f.slice(0, -5) || i.more?.includes(f.slice(0, -5))), `${d}/${f}: gehört zu keinem Artikel, bitte löschen`)
}
// private-words.txt (nicht im Repository): ein Wort je Zeile, z. B. Straße, Wohnungsnummer, Nachname.
const words = existsSync(at('private-words.txt')) ? readFileSync(at('private-words.txt'), 'utf8').split('\n').map(s => s.trim().toLowerCase()).filter(Boolean) : []
need(words.length, 'private-words.txt fehlt: Straße, Wohnungsnummer und Nachnamen eintragen')
const text = ['public/data/items.json', 'public/data/sale.json', 'public/data/plan.json', 'index.html', 'README.md'].map(f => [f, readFileSync(at(f), 'utf8').toLowerCase()])
for (const w of words) for (const [f, t] of text) need(!t.includes(w), `${f} enthält ein privates Wort (${w[0]}…)`)
if (bad.length) { console.log(bad.map(b => `- ${b}`).join('\n')); console.log(`\n${bad.length} Punkte offen, noch nicht veröffentlichen.`); process.exit(1) }
console.log(`${items.length} Artikel geprüft, bereit zum Veröffentlichen.`)
