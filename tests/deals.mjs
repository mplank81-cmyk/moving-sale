// Pakete, Mengenpreis, Kleiderfilter, Maße, Gratis-Ansicht. Mit echter Datenbank und zwei Käufern (vorher tests/db.sh ORDNER).
import { DAY, LABEL } from './day.mjs'
import { chromium } from 'playwright'
import { noGuide } from './noguide.mjs'
import { preview } from 'vite'
import { createHmac } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { mkdirSync, readdirSync } from 'node:fs'
mkdirSync('tests/output', { recursive: true })
const server = await preview({ preview: { port: 4396 }, logLevel: 'silent' }), U = server.resolvedUrls.local[0], pic = readdirSync('public/cut')[0]
const I = (id, title, price, o = {}) => ({ id, title, room: 'living', place: 'closet', price, status: 'available', h: .3, ar: .7, mode: 'card', ...o })
const N = 14, books = Array.from({ length: N }, (_, k) => I(`b${k}`, `Book ${k}`, 2 + k % 4, { kind: 'book' })), T = ['top', 'pants', 'dress', 'top', 'jacket'], Z = ['Size M', '32 x 32', 'Size S', 'Size L', 'Size M']
const clothes = Array.from({ length: 10 }, (_, k) => I(`c${k}`, `Cloth ${k}`, 5 + k, { room: 'closet', kind: 'clothes', type: T[k % 5], size: Z[k % 5], mode: 'cutout', h: .8 }))
const items = [...books, ...clothes, I('d1', 'Oak desk', 100, { place: 'floor', dims: { w: 48, d: 24, h: 30 }, h: .7, ar: 1.2, mode: 'cutout' }), I('f1', 'Free plant', 0, { place: 'surface', mode: 'cutout' }), I('f2', 'Free box', 0, { room: 'garage', place: 'floor', mode: 'cutout' })]
const sale = { title: 'Test', intro: '', area: 'Test', lastDay: '2099-01-10', contact: { sms: '+1 555 010 0123' }, payment: ['cash'], pickup: [{ date: DAY, from: '10:00', to: '13:00' }], backend: { url: 'https://test.supabase.co', key: 'sb_publishable_test' }, deals: [{ id: 'books', title: 'All 14 books', price: 25, items: books.map(b => b.id) }, { id: 'cl', title: 'Any 5 clothes', price: 20, count: 5, kind: 'clothes' }] }
let ok = 0, bad = 0; const is = (n, v, i = '') => { v ? ok++ : bad++; if (!v) console.log('FEHL', n, String(i).slice(0, 600)) }, errs = []
const b64 = x => Buffer.from(JSON.stringify(x)).toString('base64url'), h0 = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: '00000000-0000-4000-8000-000000000001', role: 'authenticated', exp: 4e9 })}`, jwt = `${h0}.${createHmac('sha256', 'test-secret-only-for-local-tests-0123456789').update(h0).digest('base64url')}`
const sql = q => execFileSync('psql', ['-qAt', '-h', '127.0.0.1', '-p', '54329', '-U', 'postgres', '-c', q]).toString().trim(), reset = () => sql('delete from public.orders; delete from public.holds; delete from public.carts; delete from public.bids'), expire = () => sql("update public.carts set until = now() - interval '1 second'")
const browser = noGuide(await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }))
async function person(hash = '', o = {}) {
  const c = await browser.newContext({ viewport: { width: 1200, height: 820 }, reducedMotion: 'reduce', ...o })
  await c.route('**/data/items.json', r => r.fulfill({ json: items })); await c.route('**/data/sale.json', r => r.fulfill({ json: sale })); await c.route(/\/(photos|cut|full)\//, r => r.fulfill({ path: `public/cut/${pic}` }))
  await c.route('https://test.supabase.co/**', async r => {
    const q = r.request(), u = new URL(q.url()), h = q.headers(); if (u.pathname === '/auth/v1/token') return r.fulfill({ json: { access_token: jwt, refresh_token: 'r', expires_in: 3600 } })
    const x = await fetch(`http://127.0.0.1:54330${u.pathname.replace('/rest/v1', '')}${u.search}`, { method: q.method(), headers: { 'content-type': 'application/json', ...(h.authorization ? { authorization: h.authorization } : {}) }, body: q.postData() ?? undefined })
    return r.fulfill({ status: x.status, contentType: 'application/json', body: await x.text() })
  })
  const p = await c.newPage(); p.on('pageerror', e => errs.push(e.message)); await p.goto(U + hash); await p.waitForSelector('h1'); await p.waitForTimeout(600); return p
}
const peek = async p => { await p.evaluate(() => dispatchEvent(new Event('focus'))); await p.waitForTimeout(600) }
const go = async (p, id) => { await p.evaluate(h => { location.hash = h }, `item-${id}`); await p.waitForSelector('.detail'); await p.waitForTimeout(250) }
const list = p => p.click('header .btn.note'), shut = p => p.click('dialog [aria-label=Close]')
const fill = async (p, name, phone, time) => { if (time) { await p.locator('.days button', { hasText: LABEL }).click(); await p.locator('.times button', { hasText: time }).click() } await p.fill('#name', name); await p.fill('#phone', phone); await p.check('#sure') }
const send = async p => { await p.locator('form.form .btn.main').click(); await p.waitForTimeout(900) }
const txt = async l => (await l.textContent()).replace(/\s+/g, ' ')
try {
  reset(); const a = await person(), b = await person('', { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })
  // Paket sehen und nehmen
  is('Beide Angebote stehen über der Liste', await a.locator('.deals li').count() === 2 && (await txt(a.locator('.deals'))).includes('All 14 books for $25'), await txt(a.locator('main')))
  await go(a, 'b3'); is('Artikelkarte zeigt das Paket mit Ersparnis', (await txt(a.locator('.detail .deal'))).includes('All 14 books for $25 instead of $47'), await txt(a.locator('.detail'))); is('Rondell zeigt es auch', (await txt(a.locator('.dealbar'))).includes('Take all 14'), await a.locator('.dealbar').count())
  await a.screenshot({ path: 'tests/output/deal-item.png' }); await go(b, 'b3'); await b.screenshot({ path: 'tests/output/deal-item-phone.png', fullPage: true })
  // Zwei zugleich: A das ganze Paket, B ein Teil daraus
  await Promise.all([a.locator('.detail .deal .btn').click(), b.locator('.detail > .btn.main').click()]); await a.waitForTimeout(1800); await Promise.all([peek(a), peek(b)])
  const held = () => sql("select count(*) || '/' || count(distinct bidder) from public.carts where until > now()"), aHas = /14/.test(await a.locator('header .btn.note b').innerText()), bHas = (await b.locator('header .btn.note b').innerText()) === '1'
  is('Genau eine Person gewinnt, nie halbe Pakete', aHas !== bHas && held() === (aHas ? '14/1' : '1/1'), `${aHas} ${bHas} ${held()}`)
  // Sicher geregelter Fall 1: B hält ein Teil, A bekommt das Paket nicht
  reset(); for (const p of [a, b]) { await p.evaluate(() => localStorage.clear()); await p.goto('about:blank'); await p.goto(`${U}#item-b5`); await p.waitForSelector('.detail'); await p.waitForTimeout(600) }
  sql("insert into public.carts values ('b9', gen_random_uuid(), now() + interval '9 minutes')"); await a.locator('.detail .deal .btn').click(); await a.waitForTimeout(1200)
  is('Ein Teil fremd gehalten: Paket geht nicht, nichts bleibt hängen', held() === '1/1' && await a.locator('header .btn.note b').innerText() === '0' && (await txt(a.locator('.detail'))).includes('no longer available as a set'), held() + await txt(a.locator('.detail'))); is('Dann auch nicht mehr beworben', await a.locator('.deals li').count() === 1 && !(await txt(a.locator('.deals'))).includes('books'))
  // Fall 2: Paket gehalten, B kann kein Teil nehmen
  reset(); await Promise.all([peek(a), peek(b)]); await a.locator('.detail .deal .btn').click(); await a.waitForTimeout(1300); await peek(b); is('Alle 14 werden gehalten', held() === '14/1', held()); is('Andere können kein Teil nehmen', !(await b.locator('.detail .btn.main').count()) && (await txt(b.locator('.detail'))).includes('reserving this right now'), await txt(b.locator('.detail')))
  await list(b); await shut(b); await a.setViewportSize({ width: 390, height: 844 }); await a.waitForTimeout(300); is('Handy mit Countdown: nichts ragt heraus', await a.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('header .btn.note, header .btn.note *')].every(e => e.getBoundingClientRect().right <= innerWidth))); await a.setViewportSize({ width: 1200, height: 820 })
  // Liste, Summe, Mengenpreis
  for (const k of [0, 1, 2, 3]) { await go(a, `c${k}`); await a.locator('.detail > .btn.main').click(); await a.waitForTimeout(250) } is('Mengenpreis zählt mit', (await txt(a.locator('.detail .deal'))).includes('1 more to go'), await txt(a.locator('.detail'))); await go(a, 'c9'); await a.locator('.detail > .btn.main').click(); await a.waitForTimeout(300); is('Mengenpreis erreicht', (await txt(a.locator('.detail .deal'))).includes('lower price is on your list'), await txt(a.locator('.detail')))
  await go(a, 'd1'); is('Maße in Zoll und cm', (await txt(a.locator('.detail dl'))).includes('48 W × 24 D × 30 H in (122 × 61 × 76 cm)'), await txt(a.locator('.detail dl'))); await a.locator('.detail > .btn.main').click(); await a.waitForTimeout(300)
  await list(a); const L = await txt(a.locator('dialog')); is('Liste: beide Pakete, Ersparnis, Summe', L.includes('All 14 books$25') && L.includes('Any 5 clothes$20') && L.includes('You save$42') && L.includes('Total$145'), L); await a.screenshot({ path: 'tests/output/deal-list.png' })
  await a.locator('.onlist [aria-label="Remove Cloth 9"]').click(); await a.waitForTimeout(400); is('Teil entfernt: wieder Einzelpreise', (await txt(a.locator('dialog'))).includes('Total$151'), await txt(a.locator('dialog'))); await shut(a); await go(a, 'c9'); await a.locator('.detail > .btn.main').click(); await a.waitForTimeout(300); await list(a)
  await fill(a, 'Ann Ray', '4085550131', '10:30 am'); await send(a); const R = await txt(a.locator('dialog .order')); is('Reservierung zeigt Pakete und dieselbe Summe', R.includes('All 14 books') && R.includes('Any 5 clothes') && R.includes('$25') && R.includes('$20') && R.includes('Total$145'), R + await txt(a.locator('dialog'))); await a.screenshot({ path: 'tests/output/deal-reserved.png' })
  is('Datenbank: 20 Zeilen, Summe gleich', sql('select count(*) || \'/\' || sum(price) from public.order_lines') === '20/145', sql('select count(*) || \'/\' || sum(price) from public.order_lines')); await peek(b); is('Reserviertes Paket ist für andere weg', !(await b.locator('.deals').textContent().catch(() => '')).includes('books') && !(await b.locator('.detail .deal .btn').count()))
  // Verkäuferseite, SMS
  const s = await person('#seller'); await s.fill('#email', 'x@example.com'); await s.fill('#pw', 'x'); await s.click('form .btn.main'); await s.waitForSelector('.card'); const card = s.locator('.card'), C = await txt(card); is('Verkäufer: Teil von Paket, keine falsche Warnung, Summe', C.includes('Teil von „All 14 books for $25“') && !C.includes('Achtung') && C.includes('Summe: $145'), C); await s.screenshot({ path: 'tests/output/deal-seller.png', fullPage: true })
  const sms = decodeURIComponent(await card.locator('a[href^="sms:"]').getAttribute('href')); is('SMS nennt Pakete und Summe', sms.includes('- All 14 books for $25: #b0') && sms.includes('- Any 5 clothes for $20: Cloth') && sms.includes('Total: $145'), sms)
  await card.locator('li', { hasText: 'Book 3' }).locator('.btn').first().click(); await card.locator('li', { hasText: 'Book 3' }).locator('.btn').first().click(); await s.waitForTimeout(600); const after = 145 - Number(sql("select price from public.order_lines where item_id='b3'")); is('Teil freigegeben: Hinweis, Summen gleich', (await txt(card)).includes('nicht mehr vollständig') && (await txt(card)).includes(`Summe: $${after}`) && decodeURIComponent(await card.locator('a[href^="sms:"]').getAttribute('href')).includes(`Total: $${after}`), await txt(card)); await peek(a); is('Käufer sieht dieselbe Summe', (await txt(a.locator('dialog .order'))).includes(`Total$${after}`), await txt(a.locator('dialog .order')))
  // Uhr abgelaufen, beide schicken gleichzeitig ab
  reset(); for (const p of [a, b]) { await p.evaluate(() => localStorage.clear()); await p.goto('about:blank'); await p.goto(`${U}#item-b7`); await p.waitForSelector('.detail'); await p.waitForTimeout(600) }
  await a.locator('.detail .deal .btn').click(); await a.waitForTimeout(1300); expire(); await peek(b); await b.locator('.detail > .btn.main').click(); await b.waitForTimeout(500); expire(); await Promise.all([peek(a), peek(b)])
  for (const [p, n, f] of [[a, 'Ann', '4085550141'], [b, 'Bo', '4085550142']]) { await list(p); await fill(p, n, f) } await Promise.all([send(a), send(b)]); await a.waitForTimeout(600)
  const lines = sql("select string_agg(n::text, ',') from (select count(*) n from public.order_lines group by order_id) x"); is('Gleichzeitig abgeschickt: Paket ganz oder gar nicht', lines === '14' || lines === '1', lines); if (lines === '1') { const E = await txt(a.locator('dialog')); is('Verlierer erfährt, dass der Paketpreis wegfällt', E.includes('Book 7') && E.includes('check the total') && !E.includes('All 14 books$25'), E) }
  await Promise.all([shut(a), shut(b)]); reset()
  // Kleiderfilter
  const w = await person('#closet'); await w.click('.over .btn'); await w.waitForSelector('.reel'); await w.waitForTimeout(500); const cap = () => txt(w.locator('.caption')), max = async () => Number(await w.locator('.time').getAttribute('max')) + 1
  is('Filter da, nach Art und Größe', (await txt(w.locator('.sift'))).includes('Tops (4)') && (await txt(w.locator('.sift'))).includes('S (2)'), await txt(w.locator('.reel'))); await w.selectOption('[aria-label="Type of clothing"]', 'top'); await w.waitForTimeout(400); is('Nur Oberteile', await max() === 4 && (await txt(w.locator('.sift [role=status]'))) === '4 of 10'); await w.selectOption('[aria-label="Size"]', 'L'); await w.waitForTimeout(400); is('Oberteile in L', await max() === 2 && (await cap()).includes('Size L'), await cap()); await w.screenshot({ path: 'tests/output/filter.png' })
  await w.selectOption('[aria-label="Type of clothing"]', 'pants'); await w.waitForTimeout(400); is('Unpassende Größe fällt weg', await w.locator('[aria-label="Size"]').count() === 0 && await max() === 2, await txt(w.locator('.sift'))); await w.locator('.grid button', { hasText: 'Cloth 2' }).click(); await w.waitForTimeout(700); is('Direkt gewählter Artikel hebt den Filter auf', (await cap()).includes('Cloth 2') && await max() === 10, await cap())
  await w.locator('.rooms button', { hasText: 'Living' }).click(); await w.waitForTimeout(400); await w.click('.over .btn'); await w.waitForSelector('.reel'); is('Kein Filter bei Büchern', !(await w.locator('.sift').count()))
  // Gratis
  await w.click('.reelbar > .btn'); await w.locator('.chip').click(); await w.waitForTimeout(200); is('Gratis: nur Artikel für $0', await w.locator('.grid li').count() === 2 && (await txt(w.locator('.count'))).startsWith('2 free items'), await txt(w.locator('.count'))); await w.locator('.chip').click(); is('… und zurück', await w.locator('.grid li').count() === items.length)
  const d = await person('#free'); is('Direktlink #free', await d.locator('.grid li').count() === 2); sql("insert into public.holds (item_id, state) values ('f1','sold'),('f2','sold')"); await peek(d); is('Nichts mehr gratis: Knopf weg, alles sichtbar', !(await d.locator('.chip').count()) && await d.locator('.grid li').count() === items.length, await d.locator('.grid li').count())
  is('Handy: nichts ragt heraus', await b.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
} catch (e) { is('Testlauf', false, e.message) }
is('Keine Skriptfehler', !errs.length, errs.join()); await browser.close(); await server.close(); console.log(`Pakete: ${ok} von ${ok + bad} bestanden`); process.exit(bad ? 1 : 0)
