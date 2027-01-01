// Letzte Prüfung vor dem Veröffentlichen: vollständige Daten, erreichbarer Kontakt, nichts Privates. Aufruf: node tools/check.mjs [Ordner], Vorgabe public.
import { existsSync, readFileSync, readdirSync } from 'node:fs'
const dir = process.argv[2] ?? 'public', root = new URL('../', import.meta.url), at = p => new URL(p, root), json = f => JSON.parse(readFileSync(at(`${dir}/data/${f}.json`), 'utf8'))
const items = json('items'), sale = json('sale'), plan = json('plan'), bad = [], rooms = new Set(plan.rooms.map(r => r.id)), ids = new Set()
const need = (ok, msg) => { if (!ok) bad.push(msg) }
for (const i of items) {
  const n = `#${i.id} ${i.title}`
  need(i.id !== 'sperre', `${n}: Diese Nummer steht für gesperrte Abholzeiten und ist für Artikel verboten`)
  need(i.id !== 'umzug', `${n}: Diese Nummer steht für den letzten Verkaufstag und ist für Artikel verboten`)
  need(/^[a-z0-9]{1,8}$/.test(i.id) && !ids.has(i.id), `${n}: Nummer fehlt, ist ungültig oder doppelt`); ids.add(i.id)
  need(i.title?.trim() && rooms.has(i.room), `${n}: Titel oder Raum stimmt nicht`)
  need(['floor', 'surface', 'closet', 'wall'].includes(i.place) && ['available', 'pending', 'sold'].includes(i.status) && ['cutout', 'card'].includes(i.mode) && [undefined, 'clothes', 'book'].includes(i.kind), `${n}: Platz, Status oder Bildart unbekannt`)
  need(i.mount === undefined || (i.mount === true && i.place === 'wall' && i.mode === 'cutout'), `${n}: mount geht nur mit true, place "wall" und freigestelltem Foto`)
  need(Number.isInteger(i.price) && i.price >= 0 && i.h > 0 && i.h < 4 && i.ar > 0, `${n}: Preis, Höhe oder Seitenverhältnis stimmt nicht`)
  need(i.type === undefined || (i.kind === 'clothes' && ['top', 'pants', 'dress', 'skirt', 'jacket', 'shoes', 'accessory'].includes(i.type)), `${n}: type nur bei Kleidung, erlaubt sind top, pants, dress, skirt, jacket, shoes, accessory`)
  need(i.dims === undefined || (Object.keys(i.dims).length && Object.entries(i.dims).every(([k, v]) => 'wdh'.includes(k) && Number.isFinite(v) && v > 0 && v <= 200)), `${n}: dims in Zoll angeben, z. B. {"w": 30, "d": 20, "h": 40}`)
  for (const f of [`photos/${i.id}`, ...(i.mode === 'cutout' ? [`cut/${i.id}`] : []), ...(i.more ?? []).map(m => `photos/${m}`), ...(i.full ? [i.id, ...(i.more ?? [])].map(m => `full/${m}`) : [])]) need(existsSync(at(`${dir}/${f}.webp`)), `${n}: Bild ${f}.webp fehlt`)
}
// Modell, Bereich und fester Platz: am Artikel oder im Grundriss unter "items". Die Platzregeln selbst prüft src/rooms.test.ts.
const models = new Set([...readFileSync(at('src/models.ts'), 'utf8').matchAll(/^  (\w+): \{ w:/gm)].map(m => m[1])), zones = new Set([...readFileSync(at('src/types.ts'), 'utf8').matchAll(/(\w+): \{ name: '/g)].map(m => m[1]))
for (const [id, p] of [...items.map(i => [i.id, i]), ...Object.entries(plan.items ?? {})]) {
  need(p.model === undefined || p.model === 'box' || p.model === 'flat' || models.has(p.model), `#${id}: Modell „${p.model}“ gibt es nicht in src/models.ts`)
  need(p.zone === undefined || zones.has(p.zone), `#${id}: Bereich „${p.zone}“ gibt es nicht (ZONES in src/types.ts)`)
  need(p.at === undefined || ([p.at.x, p.at.z, p.at.r ?? 0, p.at.level ?? 0].every(Number.isFinite) && Math.abs(p.at.x) < 20 && Math.abs(p.at.z) < 20), `#${id}: at braucht x und z in Metern, dazu wahlweise r in Grad und level`)
  need(p.deep === undefined || (p.deep > 0 && p.deep < .5), `#${id}: deep ist die Tiefe eines Quaders in Metern`)
}
for (const d of sale.deals ?? []) {
  const n = `Paket „${d.title}“`, part = (d.items ?? []).map(x => items.find(i => i.id === x)), sum = part.reduce((s, i) => s + (i?.price ?? 0), 0), fit = items.filter(i => (d.items ? d.items.includes(i.id) : i.price > 0 && (!d.kind || i.kind === d.kind) && (d.upTo === undefined || i.price <= d.upTo)))
  need(d.id && sale.deals.filter(x => x.id === d.id).length === 1 && d.title?.trim() && !d.title.includes('$'), `${n}: id fehlt oder ist doppelt, oder der Titel enthält einen Preis`)
  need(d.group === undefined || ['kids', 'baby', 'books', 'home', 'holiday'].includes(d.group), `${n}: group darf nur kids, baby, books, home oder holiday sein`)
  need(Number.isInteger(d.price) && d.price > 0, `${n}: Preis in ganzen Dollar angeben`)
  need(part.every(Boolean) && new Set(d.items).size === part.length, `${n}: enthält unbekannte oder doppelte Artikel`)
  if (d.count === undefined) need(part.length >= 2 && part.length <= 30 && sum > d.price, `${n}: braucht 2 bis 30 Artikel und muss billiger sein als einzeln ($${sum})`)
  else need(Number.isInteger(d.count) && d.count >= 2 && d.count <= 30 && (d.items || d.kind) && fit.length >= d.count, `${n}: count, items oder kind stimmt nicht, oder es passen zu wenige Artikel`)
}
const c = sale.contact
need(c.sms || c.whatsapp || c.email, 'Kein Kontaktweg eingetragen')
for (const k of ['sms', 'whatsapp']) if (c[k]) need(/^\+\d{10,15}$/.test(c[k].replace(/[\s()-]/g, '')), `${k}: Nummer mit Ländervorwahl angeben, z. B. +1 408 …`)
if (c.email) need(/^\S+@\S+\.\S+$/.test(c.email), 'E-Mail-Adresse stimmt nicht')
need(/^\d{4}-\d\d-\d\d$/.test(sale.lastDay) && (sale.pickup?.length || sale.daily?.length) && sale.payment.length, 'Letzter Tag, Abholzeiten oder Zahlarten fehlen')
for (const w of sale.pickup ?? []) need(/^\d{4}-\d\d-\d\d$/.test(w.date) && /^\d\d:(00|15|30|45)$/.test(w.from) && /^\d\d:(00|15|30|45)$/.test(w.to) && w.from < w.to && w.date <= sale.lastDay, `Abholfenster ${w.date} stimmt nicht`)
need(sale.near === undefined || (/\S.*, .*CA/.test(sale.near) && !/^\d+\s|&amp;|example|sample/i.test(sale.near)), 'near: Kreuzung mit Ort angeben, z. B. „Erste Ave & Zweite St, Santa Clara, CA 95051“, ohne Hausnummer')
const be = sale.backend ?? {}
need(!be.demo && /^https:\/\/[a-z0-9]+\.supabase\.co$/.test(be.url ?? ''), 'Supabase ist noch nicht eingetragen (backend.url in sale.json), die Seite läuft im Testmodus')
const role = k => { try { return JSON.parse(Buffer.from(k.split('.')[1], 'base64url')).role } catch { return null } }
if (be.key) need(be.key.startsWith('sb_publishable_') || role(be.key) === 'anon', 'STOPP: backend.key ist nicht der öffentliche Schlüssel (sb_publishable_…). Geheime Schlüssel gehören nie auf die Seite')
else need(false, 'backend.key fehlt')
need(items.every(i => i.status === 'available'), 'Status in items.json bitte auf available lassen, Verkauftes wird auf der Verkäuferseite eingetragen')
for (const w of sale.daily ?? []) need(/^\d\d:(00|15|30|45)$/.test(w.from) && /^\d\d:(00|15|30|45)$/.test(w.to) && w.from < w.to, 'Tägliche Zeiten stimmen nicht')
need([15, 30, 60].includes(sale.step ?? 30), 'step muss 15, 30 oder 60 sein')
need(!items.some(i => i.draft), 'Es sind noch Entwürfe enthalten')
need(!sale.sample && !items.some(i => i.credit), 'Es sind noch Beispielartikel enthalten')
// Bilder dürfen keine Metadaten tragen (Standort, Uhrzeit, Gerät).
for (const d of ['photos', 'cut', 'full']) for (const f of existsSync(at(`${dir}/${d}`)) ? readdirSync(at(`${dir}/${d}`)).filter(f => f !== '.gitkeep') : []) {
  const b = readFileSync(at(`${dir}/${d}/${f}`)); need(f.endsWith('.webp') && !b.includes('EXIF') && !b.includes('XMP '), `${d}/${f}: kein WebP oder enthält Metadaten`)
  need(items.some(i => i.id === f.slice(0, -5) || i.more?.includes(f.slice(0, -5))), `${d}/${f}: gehört zu keinem Artikel, bitte löschen`)
}
// private-words.txt (nicht im Repository): ein Wort je Zeile, z. B. Straße, Wohnungsnummer, Nachname.
const words = existsSync(at('private-words.txt')) ? readFileSync(at('private-words.txt'), 'utf8').split('\n').map(s => s.trim().toLowerCase()).filter(Boolean) : []
need(words.length || process.env.CI || process.env.WORKERS_CI, 'private-words.txt fehlt: Straße, Wohnungsnummer und Nachnamen eintragen')
const text = [`${dir}/data/items.json`, `${dir}/data/sale.json`, `${dir}/data/plan.json`, 'index.html', 'README.md'].map(f => [f, readFileSync(at(f), 'utf8').toLowerCase()])
for (const w of words) for (const [f, t] of text) need(!t.includes(w), `${f} enthält ein privates Wort (${w[0]}…)`)
if (bad.length) { console.log(bad.map(b => `- ${b}`).join('\n')); console.log(`\n${bad.length} Punkte offen, noch nicht veröffentlichen.`); process.exit(1) }
console.log(`${items.length} Artikel geprüft, bereit zum Veröffentlichen.`)
