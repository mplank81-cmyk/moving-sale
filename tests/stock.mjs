// Verkäuferseite „Artikel“: Verkauft auf Zuruf mit Warnungen, Fotos, Filter, Hinweise an Claude und ihre Rechte. Vorher tests/db.sh ORDNER. "vorher": Datenbank noch ohne update-2.sql.
import { DAY } from './day.mjs'
import { chromium } from 'playwright'
import { noGuide } from './noguide.mjs'
import { preview } from 'vite'
import { createHash, createHmac, randomUUID } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { mkdirSync, readdirSync } from 'node:fs'
mkdirSync('tests/output', { recursive: true })
const before = process.argv[2] === 'vorher', server = await preview({ preview: { port: 4406 }, logLevel: 'silent' }), U = server.resolvedUrls.local[0], pics = readdirSync('public/photos')
const NAMES = ['Desk', 'Lamp', 'Sofa', 'Bike', 'Chair', 'Rug'], items = Array.from({ length: 160 }, (_, k) => ({ id: `n${k}`, title: NAMES[k] ?? `Thing ${k}`, room: k % 2 ? 'garage' : 'living', place: 'floor', price: 50, status: k === 5 ? 'sold' : 'available', h: .8, ar: 1, mode: 'cutout', ...(k ? {} : { more: ['n0b', 'n0c'] }) }))
const sale = { title: 'Test', intro: '', area: 'Test', lastDay: '2099-01-10', contact: { sms: '+1 555 010 0123' }, payment: ['cash'], pickup: [{ date: DAY, from: '10:00', to: '13:00' }], backend: { url: 'https://test.supabase.co', key: 'k' } }
let ok = 0, bad = 0; const is = (n, v, i = '') => { v ? ok++ : bad++; if (!v) console.log('FEHL', n, (typeof i === 'string' ? i : JSON.stringify(i)).slice(0, 500)) }, errs = []
const b64 = x => Buffer.from(JSON.stringify(x)).toString('base64url'), jwt = sub => { const h = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub, role: 'authenticated', exp: 4e9 })}`; return `${h}.${createHmac('sha256', 'test-secret-only-for-local-tests-0123456789').update(h).digest('base64url')}` }
const seller = jwt('00000000-0000-4000-8000-000000000001'), stranger = jwt('00000000-0000-4000-8000-000000000002')
const sql = q => execFileSync('psql', ['-qAt', '-h', '127.0.0.1', '-p', '54329', '-U', 'postgres', '-c', q]).toString().trim(), state = id => sql(`select coalesce((select state from public.holds where item_id = '${id}'), 'frei')`)
const call = async (path, body, token, head = {}, method) => { const r = await fetch(`http://127.0.0.1:54330/${path}`, { method: method ?? (body ? 'POST' : 'GET'), headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}), ...head }, body: body && JSON.stringify(body) }), t = await r.text(); return { s: r.status, j: t ? JSON.parse(t) : null } }, rpc = (f, a, t, h) => call(`rpc/${f}`, a, t, h)
const reserve = (name, lines, slot = '') => rpc('reserve', { p_id: randomUUID(), p_name: name, p_phone: `408555${1000 + Math.floor(Math.random() * 8999)}`, p_slot: slot, p_note: '', p_lines: lines })
const until = async (f, ms = 6000) => { for (let t = 0; t < ms; t += 150) { if (await f()) return true; await new Promise(r => setTimeout(r, 150)) } return false }
const browser = noGuide(await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })), net = { drop: '', seen: [], photos: new Set() }
async function person(o, hash = '') {
  const c = await browser.newContext({ reducedMotion: 'reduce', ...o })
  await c.route('**/data/items.json', r => r.fulfill({ json: items })); await c.route('**/data/sale.json', r => r.fulfill({ json: sale }))
  await c.route(/\/(photos|cut)\//, r => { const n = r.request().url().split('/').pop(); if (hash) net.photos.add(n); return r.fulfill({ path: `public/photos/${pics[(parseInt(n.slice(1)) || 0) % pics.length]}` }) })
  await c.route('https://test.supabase.co/**', async r => {
    const q = r.request(), u = new URL(q.url()), h = q.headers(); if (u.pathname === '/auth/v1/token') return r.fulfill({ json: { access_token: seller, refresh_token: 'r', expires_in: 3600 } })
    if (!hash) net.seen.push(u.pathname)
    const x = await fetch(`http://127.0.0.1:54330${u.pathname.replace('/rest/v1', '')}${u.search}`, { method: q.method(), headers: { 'content-type': 'application/json', ...(h.authorization ? { authorization: h.authorization } : {}) }, body: q.postData() ?? undefined }), body = await x.text()
    if (net.drop && u.pathname.endsWith(net.drop)) { net.drop = ''; return r.abort() }
    return r.fulfill({ status: x.status, contentType: 'application/json', body })
  })
  const p = await c.newPage(); p.on('pageerror', e => errs.push(e.message)); await p.goto(U + hash); await p.waitForSelector('h1'); await p.waitForTimeout(400); return p
}
try {
  const s = await person({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }, '#seller'), buyer = await person({ viewport: { width: 1200, height: 820 } })
  await s.fill('#email', 'x@example.com'); await s.fill('#pw', 'x'); await s.click('form .btn.main'); await s.waitForSelector('.tabs'); await s.locator('.tabs button', { hasText: 'Artikel' }).click(); await s.waitForSelector('.stock li'); await s.waitForTimeout(500)
  const li = t => s.locator('.stock li').filter({ has: s.getByRole('heading', { name: t, exact: true }) }), txt = t => li(t).innerText(), peek = async p => { await p.evaluate(() => { dispatchEvent(new Event('focus')); document.dispatchEvent(new Event('visibilitychange')) }); await p.waitForTimeout(500) }, sold = async t => { await peek(buyer); return await buyer.locator('.grid li.sold', { hasText: t }).count() === 1 }
  const shot = n => s.screenshot({ path: `tests/output/stock-${n}${before ? '-vorher' : ''}.png` })
  // Liste und Fotos
  is('Alle Artikel sind da', await s.locator('.stock li').count() === 160); is('Fotos laden erst bei Bedarf', net.photos.size < 40, String(net.photos.size)); is('Nichts ragt heraus', await s.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); await shot('liste')
  is('Fotozähler', (await txt('Desk')).includes('1 von 3')); await li('Desk').locator('[aria-label="Nächstes Foto"]').click(); is('Blättern', await until(async () => (await txt('Desk')).includes('2 von 3'))); is('Nur ein Foto: keine Pfeile', !(await li('Lamp').locator('.photos button').count()))
  // Verkauft auf Zuruf
  await li('Lamp').locator('.sell').click(); await li('Lamp').locator('.asking').waitFor(); is('Rückfrage ohne Warnung', !(await li('Lamp').locator('.warn').count()) && state('n1') === 'frei'); await li('Lamp').locator('text=Abbrechen').click(); is('Abbrechen ändert nichts', state('n1') === 'frei')
  await li('Lamp').locator('.sell').click(); await li('Lamp').locator('text=Ja, verkauft').click(); is('Verkauft ohne Reservierung', await until(() => state('n1') === 'sold')); is('Käufer sehen Sold', await sold('Lamp')); await s.waitForSelector('text=Rückgängig'); is('Status steht da', (await txt('Lamp')).includes('Verkauft')); await shot('rueckgaengig')
  await s.click('text=Rückgängig'); is('Rückgängig macht frei', await until(() => state('n1') === 'frei') && await until(async () => (await txt('Lamp')).includes('Frei'))); is('Fest Eingetragenes bleibt', (await txt('Rug')).includes('Fest eingetragen') && !(await li('Rug').locator('.sell').count()))
  await li('Lamp').locator('.btn', { hasText: 'Reservieren' }).click(); await li('Lamp').locator('text=Als reserviert eintragen?').click(); is('Von Hand reserviert', await until(() => state('n1') === 'held')); await li('Lamp').locator('.sell').click(); await li('Lamp').locator('text=Ja, verkauft').click(); await until(() => state('n1') === 'sold'); await s.click('text=Rückgängig'); is('Rückgängig stellt „reserviert“ wieder her', await until(() => state('n1') === 'held'))
  // Reserviert von jemandem
  await reserve('Sam Lee', [{ id: 'n2', price: 50 }, { id: 'n10', price: 50 }], `${DAY} 10:30`); await li('Sofa').locator('.sell').click(); await li('Sofa').locator('.asking').waitFor(); is('Warnt mit Name und Termin, obwohl die Ansicht alt war', /Achtung: Sam Lee hat diesen Artikel reserviert, Abholung/.test(await txt('Sofa')), await txt('Sofa')); is('Noch nichts geändert', state('n2') === 'held'); await li('Sofa').scrollIntoViewIfNeeded(); await shot('warnung')
  await li('Sofa').locator('.asking >> text=Zur Reservierung').click(); is('Sprung zur Reservierung', await until(async () => await s.locator('.card', { hasText: 'Sam Lee' }).isVisible())); await s.locator('.tabs button', { hasText: 'Artikel' }).click()
  await li('Sofa').locator('.sell').click(); await li('Sofa').locator('button', { hasText: 'An jemand anderen verkauft' }).click(); is('An jemand anderen verkauft', await until(() => state('n2') === 'sold')); is('Rest der Reservierung bleibt', state('n10') === 'held' && sql("select string_agg(state, ',' order by item_id) from public.order_lines where item_id in ('n2','n10')") === 'held,released'); is('Käufer sehen auch das', await sold('Sofa'))
  // Freihalten und Angebot, erst nach Beginn der Rückfrage
  await li('Bike').locator('.sell').click(); await li('Bike').locator('.asking').waitFor(); await rpc('hold_item', { p_bidder: randomUUID(), p_item: 'n3', p_on: true }); await li('Bike').locator('text=Ja, verkauft').click(); is('Freihalten in letzter Sekunde: fragt neu statt zu überschreiben', await until(async () => /gerade etwas geändert[\s\S]*Jemand hält diesen Artikel gerade frei, noch 15 Min/.test(await txt('Bike'))) && state('n3') === 'frei', await txt('Bike'))
  await li('Bike').locator('text=Trotzdem verkauft').click(); is('Trotzdem verkauft', await until(() => state('n3') === 'sold') && sql("select count(*) from public.carts where item_id = 'n3'") === '0')
  await reserve('Ann', [{ id: 'n4', price: 50, offer: 30 }]); await li('Chair').locator('.sell').click(); await li('Chair').locator('.asking').waitFor(); is('Warnt vor abgelehntem Angebot', (await txt('Chair')).includes('Ein abgeschicktes Angebot wird damit abgelehnt')); await li('Chair').locator('text=Abbrechen').click()
  net.drop = '/seller_item'; await li('Chair').locator('.sell').click(); await li('Chair').locator('text=Trotzdem verkauft').click(); await s.waitForSelector('.pops.low'); is('Funkloch wird gemeldet, auch weit unten auf der Seite', (await s.locator('.pops.low').innerText()).includes('Keine Verbindung'))
  // Filter
  const chip = t => s.locator('.chips button', { hasText: t }), n = () => s.locator('.stock li').count(); await chip('Verkauft').click(); is('Filter Verkauft', await n() === 4, String(await n())); await chip('Reserviert').click(); is('Filter Reserviert', await n() === 2, String(await n())); await chip('Alle').click(); await s.fill('.find input', '#n77'); is('Suche nach Nummer', await n() === 1); await s.fill('.find input', ''); await s.selectOption('.find select', 'garage'); is('Filter Raum', await n() === 80); await s.selectOption('.find select', '')
  if (before) {
    is('Ohne Update: nur ein Satz, kein Hinweisfeld', (await s.locator('.seller').innerText()).includes('update-2.sql') && !(await s.locator('.hints').count()) && !(await chip('Hinweis').count()))
  } else {
    // Hinweise
    const evil = '<img src=x onerror="window.__evil=1"> Kratzer links\nPreis 40'
    await li('Desk').locator('text=Hinweis an Claude schreiben').click(); await li('Desk').locator('textarea').fill(evil); await s.selectOption('.find select', 'garage'); await s.selectOption('.find select', ''); is('Angefangener Hinweis bleibt beim Filtern', await li('Desk').locator('textarea').inputValue() === evil)
    net.drop = '/seller_note'; await li('Desk').locator('text=Hinweis speichern').click(); await s.waitForSelector('.pops.low >> text=Keine Verbindung'); is('Funkloch: Text bleibt stehen', await li('Desk').locator('textarea').inputValue() === evil); await li('Desk').locator('text=Hinweis speichern').click(); await until(async () => !(await li('Desk').locator('textarea').count())); is('Nochmal gespeichert: nur ein Hinweis', sql('select count(*) from public.seller_notes') === '1')
    is('Als Text gezeigt, nie als HTML', (await txt('Desk')).includes('<img src=x') && !(await li('Desk').locator('.hints img').count()) && !(await s.evaluate(() => window.__evil))); is('Mit Zeit und offen', /\d+\.\d+\., \d\d:\d\d · offen/.test(await txt('Desk')), await txt('Desk'))
    for (const t of ['gehört zu Nr. 118', 'Vertippt']) { await li('Desk').locator('text=Hinweis an Claude schreiben').click(); await li('Desk').locator('textarea').fill(t); await li('Desk').locator('text=Hinweis speichern').click(); await until(async () => !(await li('Desk').locator('textarea').count())) }
    is('Mehrere Hinweise', await until(async () => await li('Desk').locator('.hints > div').count() === 3)); const typo = li('Desk').locator('.hints > div', { hasText: 'Vertippt' }); await typo.locator('text=Löschen').click(); await typo.locator('text=Wirklich löschen?').click(); is('Vertippten löschen', await until(async () => await li('Desk').locator('.hints > div').count() === 2))
    await chip('Offener Hinweis').click(); is('Filter offener Hinweis', await n() === 1)
    // Zugang für Claude
    const key = 'nur-fuer-den-test-0123456789abcdefghij', bareKey = 'kurz', add = k => sql(`insert into public.claude_keys values ('${createHash('sha256').update(k).digest('hex')}') on conflict do nothing`); add(key); add(bareKey); add('')
    let r = await rpc('claude_feed', { p_key: key }); r.j = r.j?.notes; is('Lesen: offene Hinweise, älteste zuerst', r.j?.length === 2 && r.j[0].text === evil && r.j[0].item === 'n0' && Object.keys(r.j[0]).sort().join() === 'at,id,item,text', r); const [one, two] = r.j; is('Schlüssel auch als Kopfzeile', (await rpc('claude_feed', {}, undefined, { 'x-claude-key': key })).j?.notes.length === 2)
    for (const [t, a, h] of [['falsch', { p_key: 'x'.repeat(40) }], ['leer', { p_key: '' }], ['fehlt', {}], ['Kalenderschlüssel', { p_key: 'kalender-test' }], ['zu kurz', { p_key: bareKey }], ['falsche Kopfzeile', {}, { 'x-claude-key': 'y'.repeat(40) }]]) { is(`Lesen gesperrt: Schlüssel ${t}`, (await rpc('claude_feed', a, undefined, h)).s >= 400); is(`Antworten gesperrt: Schlüssel ${t}`, (await rpc('claude_note_done', { p_id: one.id, p_answer: 'x', ...a }, undefined, h)).s >= 400) }
    for (const f of ['calendar_feed', 'order_feed']) is(`Hinweis-Schlüssel öffnet ${f} nicht`, (await rpc(f, { p_key: key })).s >= 400)
    is('Antwort leer oder zu lang: abgelehnt', (await rpc('claude_note_done', { p_id: one.id, p_answer: ' ', p_key: key })).s >= 400 && (await rpc('claude_note_done', { p_id: one.id, p_answer: 'x'.repeat(501), p_key: key })).s >= 400)
    r = await rpc('claude_note_done', { p_id: one.id, p_answer: 'Preis ist jetzt 40. <b>ok</b>', p_key: key }); is('Antworten', r.j === true, r); is('Zweite Antwort überschreibt nichts', (await rpc('claude_note_done', { p_id: one.id, p_answer: 'anders', p_key: key })).j === false); is('Unbekannte Nummer', (await rpc('claude_note_done', { p_id: randomUUID(), p_answer: 'x', p_key: key })).j === false); is('Erledigtes steht nicht mehr in der Liste', (await rpc('claude_feed', { p_key: key })).j.notes.map(x => x.id).join() === two.id)
    is('Antwort ändert sonst nichts', sql(`select body || '|' || item_id from public.seller_notes where id = '${one.id}'`) === `${evil}|n0`); await rpc('seller_note_drop', { p_id: one.id }, seller); await rpc('seller_note', { p_id: one.id, p_item: 'n0', p_text: 'neu' }, seller); is('Erledigter Hinweis bleibt unverändert', sql(`select body from public.seller_notes where id = '${one.id}'`) === evil)
    await peek(s); is('Antwort steht beim Artikel', await until(async () => /erledigt[\s\S]*Claude: Preis ist jetzt 40\. <b>ok<\/b>/.test(await txt('Desk'))), await txt('Desk')); await li('Desk').locator('.hints').scrollIntoViewIfNeeded(); await shot('hinweise')
    // Rechte
    for (const [who, t] of [['anonym', undefined], ['fremd angemeldet', stranger]]) {
      for (const q of ['seller_notes?select=*', 'seller_notes?select=body', 'claude_keys?select=*']) { r = await call(q, null, t); is(`${who}: ${q} verborgen`, r.s >= 400 || r.j.length === 0, r) }
      for (const [f, a] of [['seller_note', { p_id: randomUUID(), p_item: 'n0', p_text: 'x' }], ['seller_note_drop', { p_id: two.id }], ['claude_key_ok', { p_key: key }]]) is(`${who}: ${f} gesperrt`, (await rpc(f, a, t)).s >= 400)
    }
    for (const [who, t] of [['anonym', undefined], ['fremd angemeldet', stranger], ['Verkäufer', seller]]) for (const [q, b, m] of [['seller_notes', { id: randomUUID(), item_id: 'n0', body: 'x' }, 'POST'], [`seller_notes?id=eq.${two.id}`, { body: 'x' }, 'PATCH'], [`seller_notes?id=eq.${two.id}`, null, 'DELETE'], ['claude_keys', { hash: 'x' }, 'POST']]) is(`${who}: direkt ${m} ${q.split('?')[0]} gesperrt`, (await call(q, b, t, {}, m)).s >= 400)
    is('Verkäufer liest den Schlüssel nicht', (await call('claude_keys?select=*', null, seller)).s >= 400); is('Bestand unverändert', sql('select count(*) from public.seller_notes') === '2' && sql(`select body from public.seller_notes where id = '${two.id}'`) === 'gehört zu Nr. 118')
    for (const a of [{ p_text: ' \n ' }, { p_text: 'x'.repeat(1001) }, { p_item: "x'; drop" }]) is('Ungültiger Hinweis abgelehnt', (await rpc('seller_note', { p_id: randomUUID(), p_item: 'n0', p_text: 'x', ...a }, seller)).s >= 400)
  }
  is('Käuferseite fragt nie nach Hinweisen', !net.seen.some(p => /claude|card|review|seller/.test(p)), net.seen.filter(p => /claude|card|review|seller/.test(p)))
  is('Keine Seitenfehler', !errs.length, errs)
} catch (e) { bad++; console.log('FEHL Abbruch', e.message.slice(0, 600)) }
console.log(`Verkäuferseite${before ? ' (vor dem Update)' : ''}: ${ok} von ${ok + bad} bestanden`); await browser.close(); await server.close(); process.exit(bad ? 1 : 0)
