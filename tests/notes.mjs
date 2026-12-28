// Zwei Geräte sehen gegenseitig Angebote und den 15-Minuten-Countdown. Vorher tests/db.sh ORDNER. "alt": Datenbank kennt die Zettel noch nicht. "vorher": Zettel ja, aber Angebote noch ohne Frist.
import { DAY, LABEL } from './day.mjs'
import { chromium } from 'playwright'
import { noGuide } from './noguide.mjs'
import { preview } from 'vite'
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, readdirSync } from 'node:fs'
mkdirSync('tests/output', { recursive: true })
const old = process.argv[2] === 'alt', before = process.argv[2] === 'vorher', T = before ? '' : ' 1[45]:\\d\\d', server = await preview({ preview: { port: 4393 }, logLevel: 'silent' }), U = server.resolvedUrls.local[0], pics = readdirSync('public/cut').map(f => f.slice(0, -5))
const I = (id, title, price, o = {}) => ({ id, title, room: 'living', place: 'floor', price, status: 'available', h: 1.2, ar: .8, mode: 'cutout', ...o }), items = [I('a1', 'Christmas tree', 45), I('a2', 'Floor lamp', 30), I('a3', 'Sofa', 200)]
const sale = { title: 'Moving sale test', intro: '', area: 'Test', lastDay: '2099-01-10', contact: { sms: '+1 555 010 0123' }, payment: ['cash'], pickup: [{ date: DAY, from: '10:00', to: '13:00' }], backend: { url: 'https://test.supabase.co', key: 'k' } }
const sql = q => execFileSync('psql', ['-q', '-h', '127.0.0.1', '-p', '54329', '-U', 'postgres', '-c', q])
let ok = 0, bad = 0; const is = (n, v, i = '') => { v ? ok++ : bad++; if (!v) console.log('FEHL', n, i) }
const browser = noGuide(await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })), errs = []; let down = false
async function person(phone) {
  const c = await browser.newContext(phone ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, reducedMotion: 'reduce' } : { viewport: { width: 1200, height: 820 }, reducedMotion: 'reduce' })
  await c.route('**/data/items.json', r => r.fulfill({ json: items })); await c.route('**/data/sale.json', r => r.fulfill({ json: sale })); await c.route(/\/(photos|cut)\//, r => r.fulfill({ path: `public/cut/${pics[0]}.webp` }))
  await c.route('https://test.supabase.co/**', async r => { if (down) return r.abort(); const q = r.request(), u = new URL(q.url()), x = await fetch(`http://127.0.0.1:54330${u.pathname.replace('/rest/v1', '')}${u.search}`, { method: q.method(), headers: { 'content-type': 'application/json' }, body: q.postData() ?? undefined }); return r.fulfill({ status: x.status, contentType: 'application/json', body: await x.text() }) })
  const p = await c.newPage(); p.on('pageerror', e => errs.push(e.message)); await p.goto(U); await p.waitForSelector('.grid li'); await p.waitForTimeout(600); return p
}
const card = (p, t) => p.locator('.grid li', { hasText: t }), note = async (p, t) => (await card(p, t).locator('.postit').evaluateAll(a => a[0]?.innerText ?? '')).replace(/\s+/g, ' ').trim()
const open = async (p, t) => { await card(p, t).locator('button').click(); await p.waitForSelector('.detail') }, offer = async (p, t, n) => { await open(p, t); await p.fill('#offer', String(n)); await p.click('text=Stick it on') }
const until = async (f, ms = 9000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await f()) return true; await new Promise(r => setTimeout(r, 200)) } return false }
const two = x => new RegExp(`^\\$30 2 offers${T}$`).test(x), age = (i, left) => sql(`update public.bids set created_at = now() - interval '15 minutes' + interval '${left} seconds' where item_id = '${i}'`), peek = async p => { await p.evaluate(() => dispatchEvent(new Event('focus'))); await p.waitForTimeout(500) }
/** Verkürzte Zeit: Angebote kurz vor dem Ablauf. */
async function timer(a, b) {
  // Ändern verlängert nicht, auch nicht nach Neuladen
  age('a3', 100); await peek(a); is('Restzeit kommt von der Datenbank', /\$150 1:\d\d/.test(await note(a, 'Sofa')), await note(a, 'Sofa')); await a.reload(); await a.waitForSelector('.detail'); await a.waitForTimeout(700); is('Neuladen startet den Countdown nicht neu', /\$150 1:\d\d/.test(await note(a, 'Sofa')), await note(a, 'Sofa'))
  await a.click('header .btn.note'); is('Liste zeigt Restzeit des Angebots', /Your offer, listed \$200, 1:\d\d left/.test(await a.locator('dialog').innerText()), await a.locator('dialog').innerText()); await a.click('dialog [aria-label=Close]')
  await open(b, 'Sofa'); is('Angebot sperrt nicht: Andere können es nehmen', await b.locator('.detail .btn.main').count() === 1)
  const sent = []; a.on('request', r => { if (r.url().endsWith('/place_bid')) sent.push(r.postDataJSON()) })
  age('a3', 6); await Promise.all([peek(a), peek(b)]); is('Läuft ab: bei beiden weg', await until(async () => await note(a, 'Sofa') === '' && await note(b, 'Sofa') === '', 10000), `${await note(a, 'Sofa')} | ${await note(b, 'Sofa')}`)
  is('Auch von der eigenen Liste, mit Hinweis', (await a.locator('.detail').innerText()).includes('Your $150 offer has come off') && (await a.locator('header .btn.note b').innerText()) === '0', await a.locator('.detail').innerText()); await a.screenshot({ path: 'tests/output/notes-over-phone.png' })
  await a.waitForTimeout(9000); await a.reload(); await a.waitForSelector('.detail'); await a.waitForTimeout(3500); is('Nicht von selbst neu angeklebt, auch nicht nach Neuladen', !sent.some(x => x.p_amount) && await note(b, 'Sofa') === '', JSON.stringify(sent))
  // Abgelaufen, während die Seite zu war
  await offer(a, 'Sofa', 120); await until(async () => /\$120/.test(await note(b, 'Sofa'))); await a.evaluate(() => { const k = 'moving-sale-list-v1', v = JSON.parse(localStorage.getItem(k)); v.picks.forEach(p => { p.at -= 60000 }); localStorage.setItem(k, JSON.stringify(v)) }); await a.goto('about:blank'); age('a3', -60); await a.goto(U); await a.waitForSelector('.grid li'); is('Während die Seite zu war abgelaufen: Hinweis oben', await until(async () => (await a.locator('p.sample').innerText().catch(() => '')).includes('Your $120 offer for Sofa has come off')), await a.locator('body').innerText().then(x => x.slice(0, 300))); await a.click('p.sample button'); is('Hinweis lässt sich schließen', !(await a.locator('p.sample').count()))
  // Abgeschickt: ohne Frist
  await offer(a, 'Sofa', 130); await a.waitForTimeout(700); await a.click('.detail .btn.main'); await a.locator('.days button', { hasText: LABEL }).click(); await a.locator('.times button').first().click(); await a.fill('#name', 'Kim'); await a.fill('#phone', '4085550179'); await a.check('#sure'); await a.locator('form.form .btn.main').click(); is('Angebot abgeschickt', await until(() => a.locator('dialog .order').count()), await a.locator('dialog').innerText())
  is('Abgeschicktes steht ohne Countdown für alle', await until(async () => await note(b, 'Sofa') === '$130'), await note(b, 'Sofa')); age('a3', -5); await b.waitForTimeout(1000); await peek(b); is('… und bleibt', await note(b, 'Sofa') === '$130')
  await a.click('dialog [aria-label=Close]')
}
try {
  const [a, b] = await Promise.all([person(true), person(false)])
  await Promise.all([offer(a, 'Christmas tree', 30), offer(b, 'Christmas tree', 25)])
  if (old) {
    await a.waitForTimeout(1500); is('Alte Datenbank: eigenes Angebot bleibt', await note(a, 'Christmas tree') === '$30', await note(a, 'Christmas tree')); is('Alte Datenbank: Seite läuft normal', !(await a.locator('p.sample').count()) && (await a.locator('.how').innerText()).includes('Offers stay private'))
    await open(a, 'Sofa'); await a.locator('.detail .btn.main').click(); await a.click('.detail .btn.main'); await a.locator('.days button').last().click(); await a.fill('#name', 'Sam'); await a.fill('#phone', '4085550177'); await a.check('#sure'); await a.locator('form.form .btn.main').click(); is('Alte Datenbank: Reservieren geht', await until(() => a.locator('dialog .order').count()), await a.locator('dialog').innerText())
  } else {
    is('Beide sehen das höchste Angebot ohne Neuladen', await until(async () => two(await note(a, 'Christmas tree')) && two(await note(b, 'Christmas tree'))), `${await note(a, 'Christmas tree')} | ${await note(b, 'Christmas tree')}`)
    is('Wer höher liegt, weiß es', (await a.locator('.detail').innerText()).includes('Yours is the highest of 2') && (await b.locator('.detail').innerText()).includes('The highest offer is $30'), await b.locator('.detail').innerText())
    if (before) { is('Vor dem Update: kein Countdown, kein Versprechen', !/\d:\d\d/.test(await a.locator('.detail').innerText()) && !(await a.locator('.how').innerText()).includes('comes off')); sql("update public.bids set created_at = now() - interval '2 days'"); await a.reload(); await a.waitForSelector('.detail'); await a.waitForTimeout(2500); is('Vor dem Update: Angebot bleibt nach zwei Tagen', two(await note(a, 'Christmas tree')) && (await a.locator('header .btn.note b').innerText()) === '1', await note(a, 'Christmas tree')) }
    else { is('Countdown in der Detailansicht und Erklärung', /\$30\s+1[45]:\d\d/.test(await a.locator('.detail .postit').innerText()) && (await a.locator('.how').innerText()).includes('comes off by itself after 15 minutes'), await a.locator('.detail').innerText()); const t1 = await note(b, 'Christmas tree'); await b.waitForTimeout(2100); is('Angebot: Countdown läuft', await note(b, 'Christmas tree') !== t1); is('Zettel im 3D-Raum zeigt ihn auch', await b.evaluate(() => /^n:\$30\n2 offers\n1[45]:\d\d$/.test([...window.__scene.nodes.values()].find(n => n.id === 'a1').face.getObjectByName('tag')?.userData.t))) }
    await a.waitForTimeout(500); await Promise.all([a.screenshot({ path: 'tests/output/notes-offer-phone.png' }), b.screenshot({ path: 'tests/output/notes-offer.png' })])
    await open(a, 'Floor lamp'); await a.locator('.detail .btn.main').click(); is('Eigener Countdown', await until(async () => /^Reserved 1[45]:\d\d$/.test(await note(a, 'Floor lamp'))), await note(a, 'Floor lamp'))
    is('Andere sehen denselben Countdown', await until(async () => /^Reserved 14:\d\d$/.test(await note(b, 'Floor lamp'))), await note(b, 'Floor lamp')); const n1 = await note(b, 'Floor lamp'); await b.waitForTimeout(2200); is('Er läuft', await note(b, 'Floor lamp') !== n1)
    await open(b, 'Floor lamp'); is('Andere können es nicht nehmen, aber bieten', (await b.locator('.detail').innerText()).includes('Someone is reserving') && !(await b.locator('.detail .btn.main').count()) && await b.locator('#offer').count() === 1)
    is('Countdown auch oben und in der Liste', /14:\d\d/.test(await a.locator('header .timer').innerText())); await Promise.all([a.waitForTimeout(700), b.waitForTimeout(700)]); await Promise.all([a.screenshot({ path: 'tests/output/notes-hold-phone.png' }), b.screenshot({ path: 'tests/output/notes-hold.png' })])
    await a.click('header .btn.note'); is('Liste zeigt Restzeit', /Held for you, 14:\d\d left/.test(await a.locator('dialog').innerText())); await a.screenshot({ path: 'tests/output/notes-list-phone.png' }); await a.click('dialog [aria-label=Close]')
    sql("update public.carts set until = now() + interval '8 seconds'"); is('Nach Ablauf wird es bei beiden frei', await until(async () => !(await note(b, 'Floor lamp')).startsWith('Reserved') && !(await note(a, 'Floor lamp')).startsWith('Reserved') && await b.locator('.detail .btn.main').count() === 1, 18000), await note(b, 'Floor lamp'))
    await b.locator('.detail .btn.main').click(); is('Andere nehmen es, erste Person erfährt es', await until(async () => (await a.locator('.detail').innerText()).includes('Someone is reserving')), await a.locator('.detail').innerText())
    await b.click('.detail .btn.main'); await b.locator('.days button').last().click(); await b.fill('#name', 'Jo'); await b.fill('#phone', '4085550178'); await b.check('#sure'); await b.locator('form.form .btn.main').click(); is('Fertig reserviert', await until(() => b.locator('dialog .order').count())); is('Danach fest, ohne Countdown', await until(async () => await card(a, 'Floor lamp').locator('.badge').count() === 1 && await note(a, 'Floor lamp') === ''))
    await b.click('dialog [aria-label=Close]'); is('Mitgeschicktes Angebot bleibt für alle sichtbar', await until(async () => two(await note(a, 'Christmas tree'))), await note(a, 'Christmas tree'))
    down = true; await open(a, 'Christmas tree'); await a.locator('.detail >> text=Remove').click(); await offer(a, 'Sofa', 150); await a.waitForTimeout(500); down = false; is('Angebot aus dem Funkloch wird nachgereicht', await until(async () => new RegExp(`^\\$150${T}$`).test(await note(b, 'Sofa')), 14000), await note(b, 'Sofa'))
    if (!before) await timer(a, b)
  }
  is('Keine Skriptfehler', !errs.length, errs.join())
} catch (e) { is('Testlauf', false, e.message) }
await browser.close(); await server.close(); console.log(`Zettel${old ? ' (alte Datenbank)' : before ? ' (vor dem Update)' : ''}: ${ok} von ${ok + bad} bestanden`); process.exit(bad ? 1 : 0)
