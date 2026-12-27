// Zwei Geräte sehen gegenseitig Angebote und den 15-Minuten-Countdown. Vorher tests/db.sh ORDNER. "alt": Datenbank kennt die Zettel noch nicht.
import { chromium } from 'playwright'
import { preview } from 'vite'
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, readdirSync } from 'node:fs'
mkdirSync('tests/output', { recursive: true })
const old = process.argv[2] === 'alt', server = await preview({ preview: { port: 4393 }, logLevel: 'silent' }), U = server.resolvedUrls.local[0], pics = readdirSync('public/cut').map(f => f.slice(0, -5))
const I = (id, title, price, o = {}) => ({ id, title, room: 'living', place: 'floor', price, status: 'available', h: 1.2, ar: .8, mode: 'cutout', ...o }), items = [I('a1', 'Christmas tree', 45), I('a2', 'Floor lamp', 30), I('a3', 'Sofa', 200)]
const sale = { title: 'Moving sale test', intro: '', area: 'Test', lastDay: '2099-01-10', contact: { sms: '+1 555 010 0123' }, payment: ['cash'], pickup: [{ date: '2099-01-03', from: '10:00', to: '13:00' }], backend: { url: 'https://test.supabase.co', key: 'k' } }
const sql = q => execFileSync('psql', ['-q', '-h', '127.0.0.1', '-p', '54329', '-U', 'postgres', '-c', q])
let ok = 0, bad = 0; const is = (n, v, i = '') => { v ? ok++ : bad++; if (!v) console.log('FEHL', n, i) }
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }), errs = []; let down = false
async function person(phone) {
  const c = await browser.newContext(phone ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, reducedMotion: 'reduce' } : { viewport: { width: 1200, height: 820 }, reducedMotion: 'reduce' })
  await c.route('**/data/items.json', r => r.fulfill({ json: items })); await c.route('**/data/sale.json', r => r.fulfill({ json: sale })); await c.route(/\/(photos|cut)\//, r => r.fulfill({ path: `public/cut/${pics[0]}.webp` }))
  await c.route('https://test.supabase.co/**', async r => { if (down) return r.abort(); const q = r.request(), u = new URL(q.url()), x = await fetch(`http://127.0.0.1:54330${u.pathname.replace('/rest/v1', '')}${u.search}`, { method: q.method(), headers: { 'content-type': 'application/json' }, body: q.postData() ?? undefined }); return r.fulfill({ status: x.status, contentType: 'application/json', body: await x.text() }) })
  const p = await c.newPage(); p.on('pageerror', e => errs.push(e.message)); await p.goto(U); await p.waitForSelector('.grid li'); await p.waitForTimeout(600); return p
}
const card = (p, t) => p.locator('.grid li', { hasText: t }), note = async (p, t) => (await card(p, t).locator('.postit').count()) ? await card(p, t).locator('.postit').innerText().then(x => x.replace(/\s+/g, ' ').trim()) : ''
const open = async (p, t) => { await card(p, t).locator('button').click(); await p.waitForSelector('.detail') }, offer = async (p, t, n) => { await open(p, t); await p.fill('#offer', String(n)); await p.click('text=Stick it on') }
const until = async (f, ms = 9000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await f()) return true; await new Promise(r => setTimeout(r, 200)) } return false }
try {
  const [a, b] = await Promise.all([person(true), person(false)])
  await Promise.all([offer(a, 'Christmas tree', 30), offer(b, 'Christmas tree', 25)])
  if (old) {
    await a.waitForTimeout(1500); is('Alte Datenbank: eigenes Angebot bleibt', await note(a, 'Christmas tree') === '$30', await note(a, 'Christmas tree')); is('Alte Datenbank: Seite läuft normal', !(await a.locator('p.sample').count()) && (await a.locator('.how').innerText()).includes('Offers stay private'))
    await open(a, 'Sofa'); await a.locator('.detail .btn.main').click(); await a.click('.detail .btn.main'); await a.locator('.days button').last().click(); await a.fill('#name', 'Sam'); await a.fill('#phone', '4085550177'); await a.check('#sure'); await a.locator('form.form .btn.main').click(); is('Alte Datenbank: Reservieren geht', await until(() => a.locator('dialog .order').count()), await a.locator('dialog').innerText())
  } else {
    is('Beide sehen das höchste Angebot ohne Neuladen', await until(async () => await note(a, 'Christmas tree') === '$30 2 offers' && await note(b, 'Christmas tree') === '$30 2 offers'), `${await note(a, 'Christmas tree')} | ${await note(b, 'Christmas tree')}`)
    is('Wer höher liegt, weiß es', (await a.locator('.detail').innerText()).includes('Yours is the highest of 2') && (await b.locator('.detail').innerText()).includes('The highest offer is $30'), await b.locator('.detail').innerText())
    await a.waitForTimeout(500); await Promise.all([a.screenshot({ path: 'tests/output/notes-offer-phone.png' }), b.screenshot({ path: 'tests/output/notes-offer.png' })])
    await open(a, 'Floor lamp'); await a.locator('.detail .btn.main').click(); is('Eigener Countdown', await until(async () => /^Reserved 1[45]:\d\d$/.test(await note(a, 'Floor lamp'))), await note(a, 'Floor lamp'))
    is('Andere sehen denselben Countdown', await until(async () => /^Reserved 14:\d\d$/.test(await note(b, 'Floor lamp'))), await note(b, 'Floor lamp')); const n1 = await note(b, 'Floor lamp'); await b.waitForTimeout(2200); is('Er läuft', await note(b, 'Floor lamp') !== n1)
    await open(b, 'Floor lamp'); is('Andere können es nicht nehmen, aber bieten', (await b.locator('.detail').innerText()).includes('Someone is reserving') && !(await b.locator('.detail .btn.main').count()) && await b.locator('#offer').count() === 1)
    is('Countdown auch oben und in der Liste', /14:\d\d/.test(await a.locator('header .timer').innerText())); await Promise.all([a.waitForTimeout(700), b.waitForTimeout(700)]); await Promise.all([a.screenshot({ path: 'tests/output/notes-hold-phone.png' }), b.screenshot({ path: 'tests/output/notes-hold.png' })])
    await a.click('header .btn'); is('Liste zeigt Restzeit', /Held for you, 14:\d\d left/.test(await a.locator('dialog').innerText())); await a.screenshot({ path: 'tests/output/notes-list-phone.png' }); await a.click('dialog [aria-label=Close]')
    sql("update public.carts set until = now() + interval '8 seconds'"); is('Nach Ablauf wird es bei beiden frei', await until(async () => !(await note(b, 'Floor lamp')).startsWith('Reserved') && !(await note(a, 'Floor lamp')).startsWith('Reserved') && await b.locator('.detail .btn.main').count() === 1, 18000), await note(b, 'Floor lamp'))
    await b.locator('.detail .btn.main').click(); is('Andere nehmen es, erste Person erfährt es', await until(async () => (await a.locator('.detail').innerText()).includes('Someone is reserving')), await a.locator('.detail').innerText())
    await b.click('.detail .btn.main'); await b.locator('.days button').last().click(); await b.fill('#name', 'Jo'); await b.fill('#phone', '4085550178'); await b.check('#sure'); await b.locator('form.form .btn.main').click(); is('Fertig reserviert', await until(() => b.locator('dialog .order').count())); is('Danach fest, ohne Countdown', await until(async () => await card(a, 'Floor lamp').locator('.badge').count() === 1 && await note(a, 'Floor lamp') === ''))
    await b.click('dialog [aria-label=Close]'); is('Mitgeschicktes Angebot bleibt für alle sichtbar', await until(async () => await note(a, 'Christmas tree') === '$30 2 offers'), await note(a, 'Christmas tree'))
    down = true; await open(a, 'Christmas tree'); await a.locator('.detail >> text=Remove').click(); await offer(a, 'Sofa', 150); await a.waitForTimeout(500); down = false; is('Angebot aus dem Funkloch wird nachgereicht', await until(async () => await note(b, 'Sofa') === '$150', 14000), await note(b, 'Sofa'))
  }
  is('Keine Skriptfehler', !errs.length, errs.join())
} catch (e) { is('Testlauf', false, e.message) }
await browser.close(); await server.close(); console.log(`Zettel${old ? ' (alte Datenbank)' : ''}: ${ok} von ${ok + bad} bestanden`); process.exit(bad ? 1 : 0)
