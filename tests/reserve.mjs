// Reservierung durchgängig im Browser. "demo": Testmodus. "db": gegen echtes PostgreSQL + PostgREST (vorher tests/db.sh ORDNER).
import { DAY, LABEL } from './day.mjs'
import { chromium } from 'playwright'
import { noGuide } from './noguide.mjs'
import { preview } from 'vite'
import { createHmac } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, readdirSync } from 'node:fs'
mkdirSync('tests/output', { recursive: true })
const mode = process.argv[2] ?? 'demo', db = mode === 'db', server = await preview({ preview: { port: db ? 4392 : 4391 }, logLevel: 'silent' }), URL0 = server.resolvedUrls.local[0]
const plan = JSON.parse(readFileSync('public/data/plan.json')), pics = readdirSync('public/cut').map(f => f.slice(0, -5))
const I = (id, title, price, o = {}) => ({ id, title, room: 'living', place: 'floor', price, status: 'available', h: .6, ar: 1, mode: 'cutout', ...o })
const items = [I('a1', 'Oak desk', 100), I('a2', 'Floor lamp', 30), I('a3', 'Sofa', 200), I('a4', 'Free plant', 0), I('a5', 'Bike', 90, { room: 'garage' }), I('a6', 'Old stool', 10, { status: 'sold' })]
const sale = { title: 'Moving sale test', intro: '', area: 'Test', lastDay: '2099-01-10', contact: { sms: '+1 555 010 0123' }, payment: ['Zelle', 'cash'], pickup: [{ date: DAY, from: '10:00', to: '13:00' }], backend: db ? { url: 'https://test.supabase.co', key: 'sb_publishable_test' } : { demo: true } }
let ok = 0, fail = 0; const is = (n, v, i = '') => { v ? ok++ : fail++; if (!v) console.log('FEHL', n, i) }
const b64 = x => Buffer.from(JSON.stringify(x)).toString('base64url'), jwt = () => { const h = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: '00000000-0000-4000-8000-000000000001', role: 'authenticated', exp: 4e9 })}`; return `${h}.${createHmac('sha256', 'test-secret-only-for-local-tests-0123456789').update(h).digest('base64url')}` }
const browser = noGuide(await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }))
let down = false, lose = false, refreshed = 0; const seen = []
async function person(o = {}) {
  const c = await browser.newContext({ viewport: { width: 1200, height: 820 }, reducedMotion: 'reduce', ...o }), errs = []
  await c.route('**/data/items.json', r => r.fulfill({ json: items })); await c.route('**/data/sale.json', r => r.fulfill({ json: sale }))
  await c.route(/\/(photos|cut)\//, r => r.fulfill({ path: `public/cut/${pics[r.request().url().charCodeAt(r.request().url().length - 6) % pics.length]}.webp` }))
  await c.route('https://test.supabase.co/**', async r => {
    const q = r.request(), u = new URL(q.url()), h = q.headers(); if (down) return r.abort()
    seen.push([u.pathname, h.apikey, h.authorization ?? ''])
    if (u.pathname === '/auth/v1/token') { const b = q.postDataJSON(); if (u.searchParams.get('grant_type') === 'refresh_token') refreshed++; else if (b.password !== 'richtig') return r.fulfill({ status: 400, json: { error_code: 'invalid_credentials' } }); return r.fulfill({ json: { access_token: jwt(), refresh_token: 'r', expires_in: refreshed ? 3600 : 30 } }) }
    const x = await fetch(`http://127.0.0.1:54330${u.pathname.replace('/rest/v1', '')}${u.search}`, { method: q.method(), headers: { 'content-type': 'application/json', ...(h.authorization ? { authorization: h.authorization } : {}) }, body: q.postData() ?? undefined })
    const body = await x.text(); if (lose && u.pathname.endsWith('/reserve')) { lose = false; return r.abort() }
    return r.fulfill({ status: x.status, contentType: 'application/json', body })
  })
  const page = async (hash = '') => { const p = await c.newPage(); p.on('pageerror', e => errs.push(e.message)); await p.goto(URL0 + hash); await p.waitForSelector('h1'); return p }
  return { page, errs, c }
}
const add = async (p, t, offer) => { await p.locator('.grid button', { hasText: t }).click(); if (offer) { await p.fill('#offer', offer); await p.click('text=Stick it on') } else await p.locator('.detail .btn.main').click(); await p.waitForSelector('.detail .picked') }
const fill = async (p, name, phone, time = true) => { if (!(await p.evaluate(() => document.querySelector('dialog').open))) await p.click('header .btn.note'); if (time) { await p.locator('.days button', { hasText: LABEL }).click(); await p.locator('.times button', { hasText: '10:30 am' }).click() } await p.fill('#name', name); await p.fill('#phone', phone); await p.check('#sure') }
const send = async p => { await p.locator('form.form .btn.main').click(); await p.waitForFunction(() => !document.querySelector('form.form .btn.main')?.disabled) }
const err = p => p.locator('form.form .err').textContent()
const peek = async p => { await p.evaluate(() => dispatchEvent(new Event('focus'))); await p.waitForTimeout(500) }
try {
  const A = await person(), a = await A.page(); let B = db ? await person({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }) : A, b = await B.page()
  await add(a, 'Oak desk'); await add(a, 'Floor lamp', '20'); await a.click('header .btn.note')
  await a.locator('form.form .btn.main').click(); is('Name Pflicht', (await err(a)).includes('name')); await a.fill('#name', 'Sam Lee'); await a.locator('form.form .btn.main').click(); is('Telefon Pflicht', (await err(a)).includes('phone'))
  await a.fill('#phone', '(408) 555-0101'); await a.locator('form.form .btn.main').click(); is('Zusage Pflicht', (await err(a)).includes('confirm'))
  await fill(a, 'Sam Lee', '(408) 555-0101'); await a.screenshot({ path: `tests/output/reserve-form-${mode}.png` })
  // Beide haben den Tisch in der Liste, aber niemand hält ihn mehr frei (15 Minuten vorbei): Dann entscheidet, wer zuerst abschickt.
  const expire = () => execFileSync('psql', ['-q', '-h', '127.0.0.1', '-p', '54329', '-U', 'postgres', '-c', "update public.carts set until = now() - interval '1 second'"])
  if (db) { expire(); await peek(b); await add(b, 'Oak desk'); expire(); await add(b, 'Sofa'); await Promise.all([peek(a), peek(b)]); await fill(b, 'Jo Kim', '408 555 0102'); await b.locator('.times button', { hasText: '11:30 am' }).click(); await Promise.all([send(a), send(b)]) } else await send(a)
  const won = async p => await p.locator('dialog .order').count()
  if (db) {
    is('Gleichzeitig: genau eine Person bekommt den Tisch', (await won(a)) + (await won(b)) === 1, `${await won(a)} ${await won(b)}`)
    const [w, l] = (await won(a)) ? [a, b] : [b, a]; is('Zweite Person erfährt, welcher Artikel weg ist', (await err(l)).includes('Oak desk'), await err(l))
    is('Weg ist weg, Rest bleibt reservierbar', await l.locator('.mine li', { hasText: 'Reserved by someone else' }).count() === 1); await l.screenshot({ path: 'tests/output/reserve-taken.png' }); await send(l); is('Rest reserviert', await won(l) === 1); void w
  }
  { const t = await a.locator('dialog .order').first().textContent(); is('Bestätigung sagt, wie es weitergeht, Käufer muss nichts senden', /Code [0-9A-F]{5}/.test(t) && /Nothing to send/.test(t) && /We text you at \(\d{3}\) \d{3}-\d{4}/.test(t) && !(await a.locator('dialog .order .send').count()), t) }
  { const r = await a.locator('dialog .order').first().evaluate(o => { const n = o.querySelector('.next').getBoundingClientRect(), b = o.getBoundingClientRect(); return n.top >= b.top && n.bottom <= b.bottom && n.left >= b.left && n.right <= b.right && getComputedStyle(o.querySelector('.next')).position === 'static' }); is('„You’re all set“ steht im Kasten, nicht darüber', r) }
  await a.screenshot({ path: `tests/output/reserved-${mode}.png` })
  await a.reload(); await a.waitForSelector('h1'); await a.click('header .btn.note'); is('Reservierung bleibt nach Neuladen', await won(a) === 1); await a.click('dialog [aria-label=Close]')

  const S = db ? await person() : A, s = await S.page('#seller')
  if (db) { await s.fill('#email', 'x@example.com'); await s.fill('#pw', 'falsch'); await s.click('form .btn.main'); await s.waitForSelector('.err:not(:empty)'); is('Falsches Passwort', (await s.locator('.err').textContent()).includes('stimmt nicht')); await s.fill('#pw', 'richtig'); await s.click('form .btn.main') }
  await s.waitForSelector('.card'); const card = s.locator('.card', { hasText: 'Sam Lee' })
  is('Verkäufer sieht Name, Nummer, Zeit', (await card.textContent()).includes('+14085550101') && (await card.textContent()).includes('10:30 Uhr'), await card.textContent())
  await s.fill('#addr', 'Teststraße 1'); await s.click('.addr .btn'); await s.waitForSelector('text=Gespeichert. Wer reserviert'); const deskMine = (await card.textContent()).includes('Oak desk') && !(await card.locator('.off', { hasText: 'Oak' }).count())
  if (deskMine) is('Antwort-SMS mit Adresse', decodeURIComponent(await card.locator('a[href^="sms:"]').getAttribute('href')).includes('Address: Teststraße 1'))
  await s.screenshot({ path: `tests/output/seller-${mode}.png`, fullPage: true })
  await card.locator('li', { hasText: 'Floor lamp' }).locator('text=Annehmen').click(); await s.waitForTimeout(400); is('Angebot angenommen', !(await card.locator('text=Annehmen').count()))
  await card.locator('.btn', { hasText: 'Ohne SMS bestätigen' }).click(); await s.waitForTimeout(400)
  await a.click('header .btn.note'); await a.waitForSelector('.order.confirmed'); is('Käufer sieht Bestätigung und angenommenes Angebot', (await a.locator('.order.confirmed').first().textContent()).includes('offer accepted')); await a.click('dialog [aria-label=Close]')
  if (db) { await card.locator('text=Termin ändern').click(); const opts = await card.locator('option').allTextContents(); is('Verschieben zeigt nur freie Zeiten', opts.some(x => x.includes('12:00')) && !opts.some(x => x.includes('10:30')) && !opts.some(x => x.includes('11:30')), opts.join('|')); await card.locator('select').selectOption(`${DAY} 12:00`); await s.waitForTimeout(500); is('Termin verschoben', (await card.textContent()).includes('12:00 Uhr'))
    const g = await (await person()).page(); await add(g, 'Free plant'); await g.click('header .btn.note'); await g.locator('.days button', { hasText: LABEL }).click(); is('Vergebene Zeiten sind für andere weg, alte wieder frei', (await g.locator('.times button').allTextContents()).join() === '10 am,10:30 am,11 am,12:30 pm', (await g.locator('.times button').allTextContents()).join()); await g.close() }
  const c2 = db ? b : await A.page(); if (db) await c2.click('dialog [aria-label=Close]'); await peek(c2)
  await c2.locator('.grid button', { hasText: 'Floor lamp' }).click(); is('Andere können Reserviertes nicht nehmen', db ? !(await c2.locator('.detail .btn.main').count()) && (await c2.locator('.detail').textContent()).includes('Someone has reserved') : (await c2.locator('.detail').textContent()).includes('Reserved for you'))
  await card.locator('.btn', { hasText: 'Abgeholt' }).click(); await card.locator('.btn', { hasText: 'Als verkauft' }).click(); await s.waitForTimeout(400); await peek(c2)
  is('Abgeholt wird verkauft', await c2.locator('.grid li.sold', { hasText: 'Floor lamp' }).count() === 1)
  await s.click('text=Artikel >> nth=0'); await s.locator('.tabs button', { hasText: 'Artikel' }).click(); { const li = s.locator('.stock li', { hasText: 'Bike' }); await li.locator('.sell').click(); await li.locator('text=Ja, verkauft').click() } await s.waitForTimeout(600); await peek(c2); is('Verkauf über Marketplace', await c2.locator('.grid li.sold', { hasText: 'Bike' }).count() === 1)
  await s.screenshot({ path: `tests/output/seller-items-${mode}.png` })

  if (db) { expire(); await peek(a) }
  await add(a, 'Free plant'); await fill(a, 'Sam Lee', '4085550109', false)
  if (db) { lose = true; await a.locator('form.form .btn.main').click(); await a.waitForSelector('dialog .order >> text=Free plant', { timeout: 8000 }) } else await send(a)
  is('Auch nach Funkloch genau einmal reserviert', (await a.locator('dialog .order', { hasText: 'Free plant' }).count()) === 1, await a.locator('dialog').textContent())
  const plant = a.locator('dialog .order', { hasText: 'Free plant' }); await plant.locator('text=Cancel reservation').click(); await plant.locator('text=Yes, cancel').click(); await a.waitForTimeout(500); is('Käufer storniert, Artikel wieder frei', !(await plant.count()) && await a.locator('.grid li.available', { hasText: 'Free plant' }).count() === 1)
  if (db) {
    is('Schlüssel nur als apikey, Login nur beim Verkäufer', seen.every(([p, k, t]) => k === 'sb_publishable_test' && !t.includes('sb_') && (!/seller|orders/.test(p) || t.startsWith('Bearer ey'))) && refreshed > 0, JSON.stringify([refreshed, seen.slice(0, 5)]))
    down = true; await a.click('dialog [aria-label=Close]'); await peek(a); is('Datenbank weg: Seite bleibt nutzbar', await a.locator('.sample').textContent().then(t => t.includes('not available')) && await a.locator('.grid li').count() === 6); down = false; await peek(a); is('… und kommt zurück', !(await a.locator('.sample').count()))
  }
  for (const x of new Set([A, B, S])) is('Keine Skriptfehler', !x.errs.length, x.errs.join())
} catch (e) { is('Testlauf', false, e.message) }
await browser.close(); await server.close(); console.log(`${mode}: ${ok} von ${ok + fail} Prüfungen bestanden`); process.exit(fail ? 1 : 0)
