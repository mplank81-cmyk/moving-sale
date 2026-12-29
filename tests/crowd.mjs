// Aufruf: node tests/crowd.mjs [raum|fotos]. Andere Besucher als Figuren, Fotos löschen und hochladen: Rechte, Grenzen und Oberfläche. Vorher tests/db.sh ORDNER.
import { chromium } from 'playwright'
import { noGuide } from './noguide.mjs'
import { preview } from 'vite'
import { createHmac, randomUUID } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync } from 'node:fs'
mkdirSync('tests/output', { recursive: true })
const server = await preview({ preview: { port: process.argv[2] === 'fotos' ? 4422 : 4421 }, logLevel: 'silent' }), U = server.resolvedUrls.local[0]
let ok = 0, bad = 0; const is = (n, v, i = '') => { v ? ok++ : bad++; if (!v) console.log('FEHL', Math.round(performance.now() / 1000), n, JSON.stringify(i)?.slice(0, 1600)) }
const b64 = x => Buffer.from(JSON.stringify(x)).toString('base64url'), jwt = sub => { const h = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub, role: 'authenticated', exp: 4e9 })}`; return `${h}.${createHmac('sha256', 'test-secret-only-for-local-tests-0123456789').update(h).digest('base64url')}` }
const seller = jwt('00000000-0000-4000-8000-000000000001'), stranger = jwt('00000000-0000-4000-8000-000000000002')
const sql = q => execFileSync('psql', ['-qAt', '-h', '127.0.0.1', '-p', '54329', '-U', 'postgres', '-c', q]).toString().trim()
const call = async (path, body, token, ip) => { const r = await fetch(`http://127.0.0.1:54330/${path}`, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json', ...(ip ? { 'cf-connecting-ip': ip } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body && JSON.stringify(body) }), t = await r.text(); return { s: r.status, j: t ? JSON.parse(t) : null } }
const stroll = (id, f, r, i = '', ip) => call('rpc/stroll', { p_id: id, p_figure: f, p_room: r, p_item: i }, null, ip), pic = (i, p, a, t = seller) => call('rpc/seller_photo', { p_item: i, p_photo: p, p_action: a }, t)
const until = async (f, ms = 9000) => { for (let t = 0; t < ms; t += 200) { if (await f()) return true; await new Promise(r => setTimeout(r, 200)) } return false }
const browser = noGuide(await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }))
try {
  const A = randomUUID(), B = randomUUID(); let r = await stroll(A, 'cozy', 'kitchen'); is('Allein: niemand sonst', r.j?.length === 0, r)
  r = await stroll(B, 'fig', 'living', '104'); is('B sieht A', r.j.length === 1 && r.j[0].f === 'cozy' && r.j[0].r === 'kitchen', r); is('Geheime Nummer bleibt geheim', !JSON.stringify(r.j).includes(A) && Object.keys(r.j[0]).sort().join() === 'f,i,k,r')
  is('Nur zuschauen', (await stroll(null, '', '')).j.length === 2 && sql('select count(*) from public.strollers') === '2'); await stroll(A, '', ''); is('Gehen', (await stroll(B, 'fig', 'living')).j.length === 0)
  sql("update public.strollers set seen_at = now() - interval '26 seconds'"); is('Nach 25 Sekunden weg', (await stroll(null, '', '')).j.length === 0)
  for (const [n, a] of [['Figur', [A, '<b>', 'x']], ['Raum', [A, 'fig', "x'; drop"]], ['Artikel', [A, 'fig', 'x', '../']]]) is(`Unsinn abgelehnt: ${n}`, (await stroll(...a)).s >= 400)
  for (let k = 0; k < 23; k++) await stroll(randomUUID(), 'fig', 'living', '', '203.0.113.7'); is('Höchstens 20 je Anschluss', sql('select count(*) from public.strollers where sender is not null') === '20', sql('select count(*) from public.strollers'))
  is('Tabelle nicht lesbar', (await call('strollers?select=*')).s >= 400 && (await call('strollers?select=*', null, seller)).s >= 400); sql('delete from public.strollers')
  // Rechte an Fotos
  for (const t of [null, stranger]) is('Fotos ändert kein Fremder', (await pic('104', '104b', 'hide', t)).s >= 400)
  is('Schreiben an der Funktion vorbei geht nicht', (await call('item_photos', { item_id: 'x', photo: 'y', state: 'hidden' }, seller)).s >= 400); for (const [p, a] of [['../x', 'hide'], ['104', 'add'], ['u-1', 'add'], ['104', 'weg']]) is('Unsinn abgelehnt', (await pic('104', p, a)).s >= 400, [p, a])
  const st = (sub, q) => { try { sql(`begin; set local role authenticated; set local request.jwt.claims = '{"sub":"${sub}"}'; ${q}; commit`); return true } catch { return false } }, put = b => `insert into storage.objects (bucket_id, name) values ('${b}', 'x.jpg')`
  is('Speicher: Verkäufer darf', st('00000000-0000-4000-8000-000000000001', put('sale-photos'))); is('Speicher: Fremde nicht', !st('00000000-0000-4000-8000-000000000002', put('sale-photos'))); is('Speicher: andere Ablage nicht', !st('00000000-0000-4000-8000-000000000001', put('andere')))
  // Oberfläche
  const sale = { title: 'Test', intro: '', area: 'Test', lastDay: '2099-01-10', contact: { sms: '+1 555 010 0123' }, payment: ['cash'], daily: [{ from: '10:00', to: '13:00' }], backend: { url: 'https://test.supabase.co', key: 'k' } }, files = new Map(), errs = [], heads = []; let missing = false
  const ctx = async (o = {}) => { const c = await browser.newContext({ viewport: { width: 640, height: 480 }, ...o }); await c.addInitScript(() => Object.defineProperty(navigator, 'webdriver', { get: () => false })); await c.route('**/data/sale.json', r => r.fulfill({ json: sale }))
    await c.route('https://test.supabase.co/**', async r => { const q = r.request(), u = new URL(q.url()), h = q.headers(), name = u.pathname.split('/').pop(); if (u.pathname === '/auth/v1/token') return r.fulfill({ json: { access_token: seller, refresh_token: 'r', expires_in: 3600 } }); if (u.pathname.startsWith('/auth')) return r.fulfill({ json: {} })
      if (u.pathname.startsWith('/storage')) { if (q.method() === 'POST') { heads.push(h); files.set(name, q.postDataBuffer()); return r.fulfill({ json: {} }) } if (q.method() === 'DELETE') { files.delete(name); return r.fulfill({ json: {} }) } return files.has(name) ? r.fulfill({ contentType: 'image/jpeg', body: files.get(name) }) : r.fulfill({ status: 404 }) }
      if (missing && /stroll|item_photos/.test(u.pathname)) return r.fulfill({ status: 404, json: { message: name === 'stroll' ? 'Could not find the function public.stroll(p_figure) in the schema cache' : "Could not find the table 'public.item_photos' in the schema cache" } })
      const x = await fetch(`http://127.0.0.1:54330${u.pathname.replace('/rest/v1', '')}${u.search}`, { method: q.method(), headers: { 'content-type': 'application/json', ...(h.authorization ? { authorization: h.authorization } : {}) }, body: q.postData() ?? undefined }); return r.fulfill({ status: x.status, contentType: 'application/json', body: await x.text() }) }); return c }
  const page = async (c, h = '') => { const p = await c.newPage(); p.on('pageerror', e => errs.push(e.message)); await p.goto(U + h); await p.waitForSelector('footer, .seller'); return p }, others = p => p.evaluate(() => window.__scene.others)
  if (process.argv[2] !== 'fotos') {
  const ca = await ctx(), a = await page(ca); is('Allein: keine Anzeige', !(await a.locator('.here').count())); await a.locator('nav.rooms button', { hasText: 'Living room' }).click()
  const X = randomUUID(); await stroll(X, 'maple', 'living'); const beat = setInterval(() => void stroll(X, 'maple', ...spot), 3000); let spot = ['living']
  is('Anzeige „1 other person“', await until(async () => (await a.locator('.here').allInnerTexts())[0]?.includes('1 other person is looking around'))); is('Figur kommt an', await until(async () => { const o = await others(a); return o.length === 1 && !o[0].moving && o[0].key === 'living|' }, 15000), await others(a)); is('A wird selbst gemeldet', (await stroll(X, 'maple', 'living')).j.some(o => o.r === 'living'))
  await a.waitForTimeout(700); await a.screenshot({ path: 'tests/output/crowd-room.png' }); spot = ['living', '104']; is('Geht zum Artikel', await until(async () => (await others(a))[0]?.key === 'living|104' && !(await others(a))[0].moving, 15000))
  await a.locator('nav.rooms button', { hasText: 'Whole apartment' }).click(); await a.waitForTimeout(900); spot = ['kitchen']; is('Hüpft in die Küche', await until(async () => (await others(a))[0]?.moving, 9000)); await a.screenshot({ path: 'tests/output/crowd-over.png' })
  await a.locator('footer .link', { hasText: 'Hide my figure' }).click(); is('Ausblenden: andere sehen mich nicht', await until(async () => !(await stroll(X, 'maple', 'kitchen')).j.length)); is('Ich sehe andere weiter', (await others(a)).length === 1)
  clearInterval(beat); await stroll(X, '', ''); is('Verschwindet', await until(async () => !(await others(a)).length && !(await a.locator('.here').count()), 12000)); await ca.close(); sql('delete from public.strollers')
  }
  if (process.argv[2] !== 'fotos') {
  const ca = await ctx(), a = await page(ca)
  // Viele: höchstens sechs Figuren im Raum, gezählt werden alle
  for (let k = 0; k < 9; k++) await stroll(randomUUID(), ['cozy', 'fig', 'honey'][k % 3], 'living'); await stroll(randomUUID(), 'quatsch', 'living'); await a.locator('nav.rooms button', { hasText: 'Living room' }).click(); is('Höchstens sechs', await until(async () => (await others(a)).length === 6), [await others(a), await a.locator('.here').allInnerTexts(), sql('select count(*), max(now() - seen_at) from public.strollers')]); is('Abstand', await until(async () => { const o = await others(a); return o.every(x => !x.moving) && o.every((x, i) => o.every((y, j) => i === j || Math.hypot(x.x - y.x, x.z - y.z) > .3)) }, 15000), await others(a)); await a.screenshot({ path: 'tests/output/crowd-many.png' }); await ca.close(); sql('delete from public.strollers')
  }
  if (process.argv[2] !== 'raum') {
  // Verkäufer: Fotos
  const cs = await ctx({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }), s = await page(cs, '#seller'); await s.fill('#email', 'x@example.com'); await s.fill('#pw', 'x'); await s.click('form .btn.main'); await s.locator('.tabs button', { hasText: 'Artikel' }).click(); await s.fill('.find input', '#286')
  const li = s.locator('.stock li').first(), n = () => li.locator('.strip img').count(); await li.waitFor(); await li.locator('.shots').waitFor(); is('Drei Fotos', await n() === 3); await li.locator('.link', { hasText: 'Dieses Foto löschen' }).click(); is('Erst nach Rückfrage', sql('select count(*) from public.item_photos') === '0'); await li.locator('.link', { hasText: 'Wirklich löschen?' }).click()
  is('Hauptbild gelöscht', await until(async () => await n() === 2) && sql('select photo || state from public.item_photos') === '286hidden'); is('Erklärung zum 3D-Raum', (await li.innerText()).includes('Im 3D-Raum bleibt'))
  const jpg = Buffer.from(await s.evaluate(async () => { const c = document.createElement('canvas'); c.width = 3000; c.height = 2000; const g = c.getContext('2d'); g.fillStyle = '#c33'; g.fillRect(0, 0, 3000, 2000); return c.toDataURL('image/jpeg').split(',')[1] }), 'base64'), secret = Buffer.concat([jpg.subarray(0, 2), Buffer.from([0xff, 0xe1, 0, 18]), Buffer.from('Exif\0\0GPS-GEHEIM'), jpg.subarray(2)])
  await li.locator('input[type=file]').setInputFiles([{ name: 'a.jpg', mimeType: 'image/jpeg', buffer: secret }]); is('Hochgeladen', await until(async () => await n() === 3) && files.size === 1); const f = [...files.values()][0]; is('Ohne versteckte Angaben, klein', !f.includes('GEHEIM') && f.length < 2e5 && heads[0].authorization === `Bearer ${seller}`)
  is('Wird angezeigt', await until(() => li.locator('.strip img').last().evaluate(i => { i.scrollIntoView(); return i.naturalWidth === 1400 }))); await s.screenshot({ path: 'tests/output/shots.png' })
  await li.locator('input[type=file]').setInputFiles([{ name: 'b.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('kein bild') }]); is('Kaputte Datei: klare Meldung', await until(async () => (await s.locator('.pops').innerText().catch(() => '')).includes('nicht öffnen')))
  // Käufer sieht es sofort
  const cb = await ctx(), b = await page(cb, '#item-286'); is('Käufer: neue Reihenfolge', await until(async () => { const t = await b.locator('.thumbs img').evaluateAll(x => x.map(i => i.src)); return t.length === 3 && t[0].endsWith('286b.webp') && t[2].includes('/public/sale-photos/u-') }), await b.locator('.thumbs img').evaluateAll(x => x.map(i => i.src))); await cb.close()
  await li.locator('.link', { hasText: 'zurückholen' }).click(); is('Zurückgeholt', await until(async () => await n() === 4)); await li.locator('.strip').evaluate(e => e.scrollTo({ left: 1e5 })); await s.waitForTimeout(600); await li.locator('.link', { hasText: 'Dieses Foto löschen' }).click(); await li.locator('.link', { hasText: 'Wirklich löschen?' }).click(); is('Hochgeladenes ganz gelöscht', await until(async () => await n() === 3 && !files.size && sql('select count(*) from public.item_photos') === '0'))
  await cs.close()
  }
  missing = true; const cm = await ctx(), m = await page(cm); await m.waitForTimeout(1200); is('Ohne Update läuft die Seite normal', !(await m.locator('.here, footer .link').count())); await m.goto('about:blank'); await m.goto(U + '#seller'); await m.fill('#email', 'x@example.com'); await m.fill('#pw', 'x'); await m.click('form .btn.main'); await m.locator('.tabs button', { hasText: 'Artikel' }).click(); is('Ohne Update: ein Satz, keine Knöpfe', await until(async () => (await m.locator('.seller').innerText()).includes('update-3.sql')) && !(await m.locator('.shots').count()))
  is('Keine Fehler', !errs.length, errs)
} catch (e) { is('Abbruch', false, e.message) } finally { await browser.close(); await server.close() }
console.log(`Besucher und Fotos: ${ok} von ${ok + bad} bestanden`); process.exit(bad ? 1 : 0)
