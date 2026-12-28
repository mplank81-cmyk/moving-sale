// Meldung beim Freihalten und einmaliges Verlängern, zwei Käufer, verkürzte Zeit. Vorher tests/db.sh ORDNER. "vorher": Datenbank noch ohne Update.
import { DAY } from './day.mjs'
import { chromium } from 'playwright'
import { noGuide } from './noguide.mjs'
import { preview } from 'vite'
import { execFileSync } from 'node:child_process'
import { mkdirSync, readdirSync } from 'node:fs'
mkdirSync('tests/output', { recursive: true })
const before = process.argv[2] === 'vorher', server = await preview({ preview: { port: 4399 }, logLevel: 'silent' }), U = server.resolvedUrls.local[0], pic = readdirSync('public/cut')[0]
const items = ['Desk', 'Lamp', 'Sofa', 'Book A', 'Book B', 'Book C'].map((title, k) => ({ id: `h${k}`, title, room: 'living', place: 'floor', price: 50, status: 'available', h: .8, ar: 1, mode: 'cutout' }))
const sale = { title: 'Test', intro: '', area: 'Test', lastDay: '2099-01-10', contact: { sms: '+1 555 010 0123' }, payment: ['cash'], pickup: [{ date: DAY, from: '10:00', to: '13:00' }], backend: { url: 'https://test.supabase.co', key: 'k' }, deals: [{ id: 'b', title: 'All 3 books', price: 90, items: ['h3', 'h4', 'h5'] }] }
let ok = 0, bad = 0, hang = null, down = false; const is = (n, v, i = '') => { v ? ok++ : bad++; if (!v) console.log('FEHL', n, String(i).slice(0, 400)) }, errs = []
const sql = q => execFileSync('psql', ['-qAt', '-h', '127.0.0.1', '-p', '54329', '-U', 'postgres', '-c', q]).toString().trim(), clean = () => sql('delete from public.orders; delete from public.holds; delete from public.carts; delete from public.bids'), left = (s, w = 'true') => sql(`update public.carts set until = now() + interval '${s} seconds' where ${w}`)
const browser = noGuide(await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }))
async function person(phone) {
  const c = await browser.newContext({ reducedMotion: 'reduce', ...(phone ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true } : { viewport: { width: 1200, height: 820 } }) })
  await c.route('**/data/items.json', r => r.fulfill({ json: items })); await c.route('**/data/sale.json', r => r.fulfill({ json: sale })); await c.route(/\/(photos|cut)\//, r => r.fulfill({ path: `public/cut/${pic}` }))
  await c.route('https://test.supabase.co/**', async r => {
    const q = r.request(), u = new URL(q.url()); if (down) return r.abort(); if (hang && u.pathname.endsWith('/hold_item')) await hang
    const x = await fetch(`http://127.0.0.1:54330${u.pathname.replace('/rest/v1', '')}${u.search}`, { method: q.method(), headers: { 'content-type': 'application/json' }, body: q.postData() ?? undefined }); return r.fulfill({ status: x.status, contentType: 'application/json', body: await x.text() })
  })
  const p = await c.newPage(); p.on('pageerror', e => errs.push(e.message)); await p.goto(U); await p.waitForSelector('.grid li'); await p.waitForTimeout(500); return p
}
const peek = async p => { await p.evaluate(() => dispatchEvent(new Event('focus'))); await p.waitForTimeout(500) }, until = async (f, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await f()) return true; await new Promise(r => setTimeout(r, 100)) } return false }
const open = async (p, t) => { await p.locator('.grid button', { hasText: t }).first().click(); await p.waitForSelector('.detail') }, take = async (p, t) => { await open(p, t); await p.locator('.detail > .btn.main').click() }
const toast = p => p.locator('.pop:not(.ask)').allInnerTexts().then(a => a.join('|')), ask = p => p.locator('.pop.ask'), asks = p => ask(p).count(), YES = 'Reserved for you for 15 minutes'
/** Seite im Hintergrund, wie beim Wechsel in eine andere App. */
const hide = (p, h) => p.evaluate(h => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => h }); document.dispatchEvent(new Event('visibilitychange')) }, h)
try {
  clean(); const [a, b] = await Promise.all([person(true), person(false)])
  let free; hang = new Promise(r => { free = r }); await take(a, 'Desk'); await a.waitForTimeout(500); is('Vor der Bestätigung keine Meldung', await toast(a) === ''); free(); hang = null
  is('Meldung nach der Bestätigung', await until(async () => await toast(a) === YES)); const t0 = Date.now()
  const g = await a.evaluate(() => { const c = document.querySelector('.pop').getBoundingClientRect(), hit = [...document.querySelectorAll('.detail .btn.main, .zoom')].some(e => { const r = e.getBoundingClientRect(); return r.top < c.bottom && r.bottom > c.top && r.left < c.right && r.right > c.left }); return { role: document.querySelector('.pop').parentElement.getAttribute('role'), focus: !!document.activeElement?.closest('.pop'), hit, wide: document.documentElement.scrollWidth > innerWidth } })
  is('Statusmeldung, nimmt keinen Fokus, verdeckt keine Knöpfe', g.role === 'status' && !g.focus && !g.hit && !g.wide, JSON.stringify(g)); await a.screenshot({ path: 'tests/output/hold-toast-phone.png' })
  is('Weg nach drei Sekunden', await until(async () => await toast(a) === '', 5000) && Date.now() - t0 > 2000 && Date.now() - t0 < 4200, Date.now() - t0)
  await take(b, 'Sofa'); await until(async () => await toast(b) === YES); await b.locator('.pop').click(); is('Klick schließt sie', await toast(b) === '')
  await open(b, 'Lamp'); await b.fill('#offer', '20'); await b.click('text=Stick it on'); await b.waitForTimeout(1200); is('Angebot: keine Meldung „reserved“', await toast(b) === '', await toast(b))
  await open(b, 'Book A'); let most = 0; await b.locator('.detail .deal .btn').click(); await until(async () => { most = Math.max(most, await b.locator('.pop').count()); return false }, 2000); is('Paket: genau eine Meldung', most === 1 && await toast(b) === YES, most)
  if (before) { left(60); await Promise.all([peek(a), peek(b)]); await a.waitForTimeout(1500); is('Vor dem Update: Verlängern wird nicht angeboten', !(await asks(a)) && !(await asks(b)) && await a.locator('header .timer').count() === 1) }
  else {
    is('Bei viel Restzeit keine Frage', !(await asks(a)) && !(await asks(b))); left(118, "item_id = 'h0'"); await peek(a); is('Zwei Minuten vorher: Frage mit Restzeit', await until(async () => await asks(a) === 1) && /Desk: your time is almost up\. 1:5\d/.test(await ask(a).innerText()), await ask(a).innerText().catch(() => '')); await a.screenshot({ path: 'tests/output/hold-ask-phone.png' })
    await a.evaluate(() => scrollTo(0, 0)); is('„My list“ bleibt frei', await a.evaluate(() => { const r = document.querySelector('header .btn.note').getBoundingClientRect(); return !!document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)?.closest('header .btn.note') }))
    await a.waitForTimeout(4000); is('Bleibt stehen', await asks(a) === 1); await a.click('header .btn.note'); await a.waitForTimeout(300); is('In der offenen Liste ist sie bedienbar', await a.locator('dialog .pop.ask').count() === 1); await a.screenshot({ path: 'tests/output/hold-ask-list-phone.png' })
    await a.fill('#name', 'An'); await a.locator('#name').focus(); await a.locator('dialog .pop.ask .btn').click(); is('Verlängert mit Bestätigung', await until(async () => await toast(a) === 'Reserved for you for 15 more minutes'), await toast(a)); await peek(a); is('Countdown zeigt die neue Zeit, bei anderen auch', /Held for you, 16:\d\d left/.test(await a.locator('dialog').innerText()) && !(await asks(a)), await a.locator('dialog').innerText()); await peek(b); is('… bei anderen auch', /Reserved\s+16:\d\d/.test(await b.locator('.grid li', { hasText: 'Desk' }).innerText()), await b.locator('.grid li', { hasText: 'Desk' }).innerText()); await a.click('dialog [aria-label=Close]')
    left(60, "item_id = 'h0'"); await peek(a); await a.waitForTimeout(1200); is('Nur einmal', !(await asks(a)))
    left(100, "item_id = 'h2'"); left(200, "item_id in ('h3','h4','h5')"); await peek(b); is('Mehrere zugleich: eine Frage für alle', await until(async () => await asks(b) === 1) && (await ask(b).innerText()).includes('4 items'), await ask(b).innerText().catch(() => '')); await b.screenshot({ path: 'tests/output/hold-ask.png' })
    down = true; await ask(b).locator('.btn').click(); is('Funkloch: Hinweis, Frage bleibt', await until(async () => (await toast(b)).includes('No connection')) && await asks(b) === 1); down = false; await ask(b).locator('.btn').click(); await until(async () => (await toast(b)).includes('15 more')); is('Alle vier verlängert', sql("select count(*) from public.carts where extended and until > now() + interval '10 minutes'") === '4', sql('select item_id, extended, until - now() from public.carts'))
    // Schließen, Ablauf
    clean(); await a.reload(); await a.waitForSelector('.detail'); await a.waitForTimeout(600); await a.locator('.detail .link', { hasText: 'Remove' }).click(); await take(a, 'Desk'); await until(async () => await toast(a) === YES); left(100); await peek(a); await until(async () => await asks(a) === 1); await ask(a).locator('.link').click(); await a.waitForTimeout(1300); is('Schließen: nicht noch einmal fragen', !(await asks(a)))
    await a.locator('.detail .link', { hasText: 'Remove' }).click(); await a.waitForTimeout(500); await take(a, 'Desk'); await until(async () => sql("select count(*) from public.carts where item_id='h0'") === '1'); left(6); await peek(a); await until(async () => await asks(a) === 1); is('Nach dem Ablauf ist die Frage weg', await until(async () => await asks(a) === 0, 9000))
    // Im Hintergrund abgelaufen, noch frei
    await a.locator('.detail .link', { hasText: 'Remove' }).click().catch(() => {}); await a.waitForTimeout(500); await take(a, 'Desk'); await a.waitForTimeout(900); left(3); await peek(a); await hide(a, true); await a.waitForTimeout(3500); await hide(a, false); is('Im Hintergrund abgelaufen: Nachfrage', await until(async () => (await ask(a).innerText().catch(() => '')).includes('Time is up for Desk')), await a.locator('.pops').allInnerTexts()); await ask(a).locator('.btn').click(); is('Noch frei: wieder freigehalten', await until(async () => (await toast(a)).includes('15 more')) && sql("select extended from public.carts where item_id='h0' and until > now()") === 't')
    // Im Hintergrund abgelaufen, jemand anderes ist dran
    await take(a, 'Lamp'); await a.waitForTimeout(900); left(3, "item_id = 'h1'"); await peek(a); await hide(a, true); await a.waitForTimeout(3300); await peek(b); await open(b, 'Lamp'); const rm = b.locator('.detail .link', { hasText: 'Remove' }); if (await rm.count()) await rm.click(); await b.waitForTimeout(500); await b.locator('.detail > .btn.main').click(); await until(async () => await toast(b) === YES); await hide(a, false)
    is('Weg: freundlicher Hinweis, nichts weggenommen', await until(async () => (await toast(a)).includes('Lamp: someone else was faster')) && !(await asks(a)), await a.locator('.pops').allInnerTexts()); await peek(b); is('Die andere Person behält es', /Reserved/.test(await b.locator('.detail .postit').innerText()))
    // Wettlauf: A verlängert, B nimmt, genau beim Ablauf
    clean(); for (const p of [a, b]) { await p.evaluate(() => localStorage.removeItem('moving-sale-list-v1')); await p.goto('about:blank'); await p.goto(U); await p.waitForSelector('.grid li'); await p.waitForTimeout(500) }
    await take(a, 'Sofa'); await until(async () => await toast(a) === YES); left(30); await peek(a); await until(async () => await asks(a) === 1); await open(b, 'Sofa'); left(-1); await peek(b); await b.locator('.detail > .btn.main').waitFor(); await Promise.all([ask(a).locator('.btn').click(), b.locator('.detail > .btn.main').click()]); await a.waitForTimeout(1500); await Promise.all([peek(a), peek(b)])
    const own = async p => /Held for you/.test(await p.locator('.detail').innerText()), A = await own(a), B = await own(b); is('Wettlauf: genau eine Person hält es', A !== B && sql('select count(*) from public.carts where until > now()') === '1', `${A} ${B}`)
  }
} catch (e) { is('Testlauf', false, e.message) }
is('Keine Skriptfehler', !errs.length, errs.join()); await browser.close(); await server.close(); console.log(`Freihalten${before ? ' (vor dem Update)' : ''}: ${ok} von ${ok + bad} bestanden`); process.exit(bad ? 1 : 0)
