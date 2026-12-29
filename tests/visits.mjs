// Besucherzähler: Zählen, Rechte, Grenzen und Anzeige auf der Verkäuferseite. Vorher tests/db.sh ORDNER.
import { chromium } from 'playwright'
import { noGuide } from './noguide.mjs'
import { preview } from 'vite'
import { createHmac, randomUUID } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { mkdirSync } from 'node:fs'
mkdirSync('tests/output', { recursive: true })
const server = await preview({ preview: { port: 4419 }, logLevel: 'silent' }), U = server.resolvedUrls.local[0]
let ok = 0, bad = 0; const is = (n, v, i = '') => { v ? ok++ : bad++; if (!v) console.log('FEHL', n, JSON.stringify(i)?.slice(0, 400)) }
const b64 = x => Buffer.from(JSON.stringify(x)).toString('base64url'), jwt = sub => { const h = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub, role: 'authenticated', exp: 4e9 })}`; return `${h}.${createHmac('sha256', 'test-secret-only-for-local-tests-0123456789').update(h).digest('base64url')}` }
const seller = jwt('00000000-0000-4000-8000-000000000001'), stranger = jwt('00000000-0000-4000-8000-000000000002')
const sql = q => execFileSync('psql', ['-qAt', '-h', '127.0.0.1', '-p', '54329', '-U', 'postgres', '-c', q]).toString().trim(), n = () => sql("select count(*) || '/' || coalesce(sum(visits), 0) from public.visits")
const call = async (path, body, token, ip) => { const r = await fetch(`http://127.0.0.1:54330/${path}`, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json', ...(ip ? { 'cf-connecting-ip': ip } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body && JSON.stringify(body) }), t = await r.text(); return { s: r.status, j: t ? JSON.parse(t) : null } }
const hit = (v, ip) => call('rpc/count_visit', { p_visitor: v }, null, ip), stats = t => call('rpc/seller_visits', {}, t)
const until = async (f, ms = 8000) => { for (let t = 0; t < ms; t += 150) { if (await f()) return true; await new Promise(r => setTimeout(r, 150)) } return false }
const browser = noGuide(await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }))
try {
  let r = await stats(seller); is('Leer', r.s === 200 && r.j.people === 0 && r.j.visits === 0 && r.j.days.length === 0, r)
  const A = randomUUID(), B = randomUUID(); await hit(A); await hit(A); await hit(B); is('Neu laden zählt nicht doppelt', n() === '2/2', n())
  sql("update public.visits set last_at = now() - interval '31 minutes'"); await hit(A); is('Nach 30 Minuten neuer Besuch', n() === '2/3', n())
  sql(`insert into public.visits values ((now() at time zone 'America/Los_Angeles')::date - 1, '${A}', 4), ((now() at time zone 'America/Los_Angeles')::date - 20, '${randomUUID()}', 1)`)
  r = await stats(seller); is('Gleiche Person an zwei Tagen nur einmal', r.j.people === 3 && r.j.visits === 8, r); is('Tage neueste zuerst, höchstens 14 zurück', r.j.days.length === 2 && r.j.days[0].day === r.j.today && r.j.days[0].people === 2 && r.j.days[1].visits === 4, r)
  is('Käufer sieht keine Zahlen', (await stats()).s >= 400); is('Fremdes Konto sieht keine Zahlen', (await stats(stranger)).s >= 400)
  for (const t of [undefined, stranger, seller]) is('Tabelle nicht lesbar', (await call('visits?select=*', null, t)).s >= 400)
  is('Unsinn abgelehnt', (await hit('abc')).s >= 400); const before = n(); await hit(null); is('Leer zählt nicht', n() === before)
  sql('delete from public.throttle'); for (let k = 0; k < 65; k++) await hit(randomUUID(), '203.0.113.9'); is('Höchstens 60 je Anschluss und Stunde', sql("select count(*) from public.throttle where kind = 'visit'") === '60' && n().startsWith('64/'), n())
  sql("delete from public.visits; insert into public.visits (day, visitor) select (now() at time zone 'America/Los_Angeles')::date, gen_random_uuid() from generate_series(1, 5000)"); await hit(randomUUID()); is('Höchstens 5000 am Tag', n() === '5000/5000', n())
  sql('delete from public.visits; delete from public.throttle')
  // Browser: missing ahmt die Datenbank vor dem Update nach.
  let missing = false; const sale = { title: 'Test', intro: '', area: 'Test', lastDay: '2099-01-10', contact: { sms: '+1 555 010 0123' }, payment: ['cash'], daily: [{ from: '10:00', to: '13:00' }], backend: { url: 'https://test.supabase.co', key: 'k' } }, sent = [], errs = []
  const ctx = async (human = true) => { const c = await browser.newContext({ reducedMotion: 'reduce', viewport: { width: 390, height: 844 } }); if (human) await c.addInitScript(() => Object.defineProperty(navigator, 'webdriver', { get: () => false })); await c.route('**/data/sale.json', r => r.fulfill({ json: sale }))
    await c.route('https://test.supabase.co/**', async r => { const q = r.request(), u = new URL(q.url()), h = q.headers(); if (u.pathname === '/auth/v1/token') return r.fulfill({ json: { access_token: seller, refresh_token: 'r', expires_in: 3600 } }); if (u.pathname.startsWith('/auth')) return r.fulfill({ json: {} })
      if (u.pathname.endsWith('/count_visit')) sent.push(q.postDataJSON()); if (missing && /_visits?$/.test(u.pathname)) return r.fulfill({ status: 404, json: { code: 'PGRST202', message: `Could not find the function public.${u.pathname.split('/').pop()} without parameters in the schema cache` } })
      const x = await fetch(`http://127.0.0.1:54330${u.pathname.replace('/rest/v1', '')}${u.search}`, { method: q.method(), headers: { 'content-type': 'application/json', ...(h.authorization ? { authorization: h.authorization } : {}) }, body: q.postData() ?? undefined }); return r.fulfill({ status: x.status, contentType: 'application/json', body: await x.text() }) }); return c }
  const page = async c => { const p = await c.newPage(); p.on('pageerror', e => errs.push(e.message)); return p }, open = async (p, h = '') => { await p.goto('about:blank'); await p.goto(U + h); await p.waitForSelector('footer, .seller'); await p.waitForTimeout(700) }
  const buyer = await ctx(), p = await page(buyer); await open(p); is('Besuch gezählt', n() === '1/1', n()); await open(p); is('Zweites Laden, gleiche Person', sent.length === 2 && sent[0].p_visitor === sent[1].p_visitor && n() === '1/1', sent)
  is('Schriftzug führt zur Homepage', await p.locator('header .brand').isVisible() && await p.locator('header .brand').getAttribute('href') === 'https://roombye.com/');
  is('Anmeldung oben erreichbar', await p.locator('header .login').isVisible() && await p.locator('header .login').getAttribute('href') === '#seller');
  is('Nummer ist nicht die der Zettel', await p.evaluate(v => localStorage.getItem('moving-sale-device-v1') !== v, sent[0].p_visitor)); is('Hinweis im Fuß', (await p.locator('footer').innerText()).includes('count visits anonymously'))
  const robot = await ctx(false), q = await page(robot); await open(q); is('Automatische Prüfung zählt nicht', sent.length === 2)
  const own = await ctx(), s = await page(own); await open(s, '#seller'); is('Anmeldeseite zählt nicht', sent.length === 2); await s.fill('#email', 'x@example.com'); await s.fill('#pw', 'x'); await s.click('form .btn.main')
  await s.waitForSelector('.visits'); { const t = await s.locator('.visits summary').innerText(); is('Zahl auf der Verkäuferseite', t === 'Besucher heute: 1 · insgesamt: 1', t) }; await s.click('.visits summary'); is('Tage', (await s.locator('.visits').innerText()).includes('Heute') && (await s.locator('.visits').innerText()).includes('1 Person, 1 Besuch')); is('Nichts ragt heraus', await s.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); await s.screenshot({ path: 'tests/output/visits.png', deviceScaleFactor: 1 })
  await s.locator('.top .link', { hasText: 'Abmelden' }).click(); await open(s); is('Eigenes Gerät zählt auch nach dem Abmelden nicht', sent.length === 2)
  missing = true; const c3 = await ctx(), z = await page(c3); await open(z); is('Ohne Update läuft die Seite normal', await z.locator('footer').count() === 1 && sent.length === 3); await open(z, '#seller'); await z.fill('#email', 'x@example.com'); await z.fill('#pw', 'x'); await z.click('form .btn.main'); is('Ohne Update: ein Satz', await until(async () => (await z.locator('.seller').innerText()).includes('Besucherzähler: startet')))
  is('Keine Fehler', !errs.length, errs)
} finally { await browser.close(); await server.close() }
console.log(`${ok} OK, ${bad} FEHL`); process.exit(bad ? 1 : 0)
