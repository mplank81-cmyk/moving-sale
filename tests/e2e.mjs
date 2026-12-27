// Browserprüfung gegen dist/. Daten werden abgefangen, damit der Test unabhängig vom echten Bestand ist.
import { chromium } from 'playwright'
import { preview } from 'vite'
import { mkdirSync, readFileSync, readdirSync } from 'node:fs'
mkdirSync('tests/output', { recursive: true })
const server = await preview({ preview: { port: 4390 }, logLevel: 'silent' }), URL0 = server.resolvedUrls.local[0]
const plan = JSON.parse(readFileSync('public/data/plan.json')), pics = readdirSync('public/cut').map(f => f.slice(0, -5))
const rm = t => plan.rooms.find(r => r.type === t && !r.partOf)?.id ?? plan.rooms[0].id
const I = (id, title, room, place, price, o = {}) => ({ id, title, room, place, price, status: 'available', h: .5, ar: 1, mode: 'cutout', ...o })
const items = [I('01', 'Oak desk', rm('living'), 'floor', 100, { tags: ['table'], size: '40 in' }), I('02', 'Floor lamp', rm('living'), 'floor', 30, { h: 1.4, ar: .4 }), I('03', 'Wine glasses', rm('kitchen'), 'closet', 20, { h: .2 }), I('04', 'Old stool', rm('bedroom'), 'floor', 15, { status: 'sold' }), I('05', 'Bike', rm('living'), 'floor', 90, { status: 'pending' }), I('06', 'Free plant', rm('bedroom'), 'surface', 0), I('07', '<img src=x onerror=window.__xss=1>', rm('bedroom'), 'floor', 5),
  ...Array.from({ length: 40 }, (_, n) => I(`x${n}`, `Box ${n}`, rm('bath'), 'floor', 5, { h: .9, ar: 1.2 }))]
const sale = { title: 'Moving sale test', intro: '', area: 'Test', lastDay: '2099-01-01', contact: { sms: '+1 555 010 0123', whatsapp: '+1 555 010 0123', email: 'a@example.com' }, payment: ['Zelle', 'cash'], pickup: [{ date: '2099-01-03', from: '10:00', to: '13:00' }, { date: '2099-01-04', from: '14:00', to: '16:00', full: ['14:00'] }, { date: '2020-01-01', from: '10:00', to: '12:00' }] }
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
let ok = 0, fail = 0; const is = (name, v, info = '') => { v ? ok++ : fail++; console.log(v ? 'OK  ' : 'FEHL', name, v ? '' : info) }
async function open(tag, o = {}, hash = '') {
  const c = await browser.newContext({ viewport: { width: 1360, height: 860 }, reducedMotion: 'reduce', ...o }), p = await c.newPage(), errs = [], ext = []
  if (o.nogl) await p.addInitScript(() => { const g = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (t, ...a) { return /webgl/.test(t) ? null : g.call(this, t, ...a) } })
  p.on('pageerror', e => errs.push(e.message)); p.on('console', m => m.type() === 'error' && errs.push(m.text())); p.on('request', r => { if (!r.url().startsWith(URL0) && !/^(data|blob):/.test(r.url())) ext.push(r.url()) })
  await p.route('**/data/items.json', r => r.fulfill({ json: o.items ?? items })); await p.route('**/data/sale.json', r => r.fulfill({ json: sale }))
  await p.route(/\/(photos|cut)\//, r => { const n = Math.abs([...r.request().url()].reduce((h, c) => h * 31 + c.charCodeAt(0) | 0, 7)) % pics.length; return r.fulfill({ path: `public/cut/${pics[n]}.webp` }) })
  await p.goto(URL0 + hash); await p.waitForSelector('h1')
  return { p, c, done: async () => { is(`${tag}: keine Fehler, keine fremden Server`, !errs.length && !ext.length, JSON.stringify([errs, ext])); await c.close() } }
}
const ready = p => p.waitForFunction(() => { const i = window.__scene?.info; return i && i.nodes > 0 && i.loaded === i.nodes }, null, { timeout: 20000 })

async function desktop() {
  const { p, done } = await open('Desktop'); await ready(p)
  is('Beschriftungen der Räume', await p.locator('.label').count() >= 3)
  const lab = p.locator('.label', { hasText: 'Living' }).first(); await lab.click()
  is('Klick auf Raum öffnet ihn', p.url().endsWith(`#${rm('living')}`))
  await p.waitForTimeout(400)
  const pos = await p.evaluate(() => window.__scene.screenPos('01')), box = await p.locator('.canvas').boundingBox()
  await p.mouse.click(box.x + pos.x, box.y + pos.y); await p.waitForSelector('.detail')
  is('Klick auf das Foto im Raum öffnet den richtigen Artikel', (await p.locator('.detail h2').textContent()) === 'Oak desk')
  await p.fill('#offer', '12.5'); await p.click('text=Stick it on'); is('Ungültiges Angebot abgelehnt', (await p.locator('#oerr').textContent()).includes('whole dollar'))
  await p.fill('#offer', '70'); await p.click('text=Stick it on'); is('Angebot als Post-it', (await p.locator('.detail .postit').textContent()) === '$70')
  await p.locator('.grid button', { hasText: 'Wine glasses' }).click(); await p.waitForTimeout(500)
  is('Liste führt zum Artikel im Schrank, Schrank ist offen', await p.evaluate(() => window.__scene.screenPos('03')?.visible === true))
  await p.click('text=I’ll take it for $20')
  await p.locator('.grid button', { hasText: 'Old stool' }).click(); is('Verkauftes ist nicht bestellbar', !(await p.locator('.detail .btn.main').count()) && await p.locator('text=found a new home').isVisible())
  await p.locator('.grid button', { hasText: 'Bike' }).click(); is('Reserviert ist gekennzeichnet', await p.locator('.detail >> text=On hold').isVisible())
  await p.screenshot({ path: 'tests/output/desktop.png' })
  await p.click('header .btn'); is('Kalender zeigt nur künftige Tage', await p.locator('.days button').count() === 3)
  await p.locator('.days button', { hasText: 'Jan 4' }).click(); is('Volle Uhrzeit fehlt', (await p.locator('.times button').allTextContents()).join() === '2:30 pm,3 pm,3:30 pm')
  await p.locator('.times button', { hasText: '2:30 pm' }).click(); await p.fill('#name', 'Sam & Jo'); await p.fill('#ask', 'Elevator?')
  const sms = await p.locator('a[href^="sms:"]').getAttribute('href'), msg = decodeURIComponent(sms.split('body=')[1])
  is('SMS fertig ausgefüllt', sms.startsWith('sms:+15550100123?&body=') && ['#01 Oak desk: my offer $70 (listed $100)', '#03 Wine glasses: $20', 'Total: $90', 'Pickup: Sun, Jan 4, 2:30 pm', 'Name: Sam & Jo', 'Note: Elevator?'].every(x => msg.includes(x)), msg)
  is('WhatsApp und E-Mail vorhanden', await p.locator('a[href^="https://wa.me/15550100123"]').count() === 1 && await p.locator('a[href^="mailto:a@example.com"]').count() === 1)
  await p.screenshot({ path: 'tests/output/list.png' })
  await p.reload(); await p.waitForSelector('h1'); is('Liste bleibt nach Neuladen', (await p.locator('header .btn b').textContent()) === '2')
  await p.fill('#q', 'table'); is('Suche über Stichwörter', (await p.locator('.grid li').count()) === 1)
  is('Eingaben werden nie als HTML ausgeführt', !(await p.evaluate(() => window.__xss)))
  await done()
}
async function phone() {
  const { p, done } = await open('Handy', { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }, '#item-02'); await ready(p)
  is('Direktlink öffnet Artikel', (await p.locator('.detail h2').textContent()) === 'Floor lamp')
  is('Kein seitliches Scrollen', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  is('Seite lässt sich über dem 3D-Bild scrollen', await p.evaluate(() => getComputedStyle(document.querySelector('canvas')).touchAction === 'pan-y'))
  await p.tap('text=I’ll take it for $30'); await p.tap('text=Go to my list'); is('Liste passt aufs Handy', await p.evaluate(() => { const d = document.querySelector('dialog'); return d.open && d.scrollWidth <= innerWidth }))
  await p.screenshot({ path: 'tests/output/phone.png' }); await p.tap('dialog [aria-label=Close]')
  await p.evaluate(id => { location.hash = id }, rm('bath')); await p.waitForTimeout(500)
  const more = p.locator('.over button', { hasText: 'More items' }), n = Number((await more.textContent()).match(/of (\d+)/)[1]), seen = new Set()
  for (let i = 0; i < n; i++) { await ready(p); for (const x of await p.evaluate(ids => ids.filter(i => window.__scene.screenPos(i)), items.map(i => i.id))) seen.add(x); await more.tap(); await p.waitForTimeout(200) }
  is('Überfüllter Raum: alle 40 Artikel über Seiten erreichbar', [...Array(40).keys()].every(k => seen.has(`x${k}`)), `${seen.size}`)
  await done()
}
// Fotos groß ansehen, mit echten Zweifingergesten.
async function zoom() {
  const { p, c, done } = await open('Zoom', { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }, '#item-01'); await ready(p)
  const cdp = await c.newCDPSession(p), pinch = async (x, y, a, b) => { const at = d => [{ x: x - d, y, id: 0 }, { x: x + d, y, id: 1 }]; await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(a) }); for (let i = 1; i <= 8; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(a + (b - a) * i / 8) }); await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await p.waitForTimeout(200) }
  const k = () => p.evaluate(() => Number(/scale\(([\d.]+)/.exec(document.querySelector('.pan img').style.transform)?.[1] ?? 1))
  const box = await p.locator('.canvas').boundingBox(), dist = () => p.evaluate(() => { const s = window.__scene; return s.cam.position.distanceTo(s.ctl.target) }), d0 = await dist()
  await pinch(box.x + 190, box.y + 120, 30, 90); is('3D-Raum: mit zwei Fingern näher heran', await dist() < d0 * .8, `${d0} ${await dist()}`)
  await p.tap('.shot'); await p.waitForSelector('dialog.zoomer[open]'); is('Foto füllt den Bildschirm', await p.evaluate(() => { const r = document.querySelector('.pan img').getBoundingClientRect(); return r.width >= innerWidth - 1 || r.height >= innerHeight - 1 }))
  await pinch(195, 400, 40, 120); const z = await k(); is('Foto: mit zwei Fingern vergrößern', z > 2.4 && z < 3.6, z); await p.screenshot({ path: 'tests/output/zoom.png' })
  await pinch(195, 400, 150, 20); is('… und wieder verkleinern', await k() === 1, await k())
  await p.touchscreen.tap(195, 400); await p.touchscreen.tap(195, 400); await p.waitForTimeout(100); is('Doppeltipp vergrößert', await k() === 3, await k())
  await p.tap('[aria-label="Zoom photo out"]'); is('Knöpfe', await k() < 2); await p.tap('[aria-label="Close photo"]'); await p.waitForSelector('dialog.zoomer', { state: 'detached', timeout: 3000 }).catch(() => {}); is('Schließen führt zurück zum Artikel', !(await p.locator('dialog.zoomer').count()) && await p.locator('.detail h2').isVisible()); await done()
}
async function flat() {
  const { p, c } = await open('Ohne 3D', { nogl: true }); is('Ohne 3D bleibt die Liste nutzbar', await p.locator('.nogl').isVisible() && await p.locator('.grid li').count() === items.length)
  await p.locator('.grid button', { hasText: 'Oak desk' }).click(); await p.click('text=I’ll take it for $100'); is('Ohne 3D kann man bestellen', (await p.locator('header .btn b').textContent()) === '1'); await c.close()
}
await Promise.all([desktop(), phone(), flat(), zoom()].map(x => x.catch(e => is('Testlauf', false, e.message))))
await browser.close(); await server.close(); console.log(`${ok} von ${ok + fail} Prüfungen bestanden`); process.exit(fail ? 1 : 0)
