// Rondell im Schrank: jede Bedienart einmal, mit Büchern und Kleidung, am Computer und am Handy.
import { chromium } from 'playwright'
import { noGuide } from './noguide.mjs'
import { preview } from 'vite'
import { mkdirSync, readdirSync } from 'node:fs'
mkdirSync('tests/output', { recursive: true })
const server = await preview({ preview: { port: 4394 }, logLevel: 'silent' }), U = server.resolvedUrls.local[0], pic = readdirSync('public/cut')[0]
const I = (id, title, room, kind, o = {}) => ({ id, title, room, place: 'closet', kind, price: 5, status: 'available', h: kind === 'book' ? .24 : .8, ar: .7, mode: kind === 'book' ? 'card' : 'cutout', ...o })
const items = [...Array.from({ length: 24 }, (_, k) => I(`b${k}`, `Book ${k}`, 'living', 'book', k === 5 ? { status: 'sold' } : {})), ...Array.from({ length: 9 }, (_, k) => I(`c${k}`, `Shirt ${k}`, 'closet', 'clothes', { size: 'Size M' })), I('x1', 'Shoe box', 'closet', undefined), I('g1', 'Glass set', 'kitchen', undefined), { ...I('t1', 'Lamp', 'living'), place: 'surface' }]
const sale = { title: 'Test', intro: '', area: 'Test', lastDay: '2099-01-10', contact: {}, payment: ['cash'], daily: [{ from: '09:00', to: '12:00' }], backend: { demo: true } }
let ok = 0, bad = 0; const is = (n, v, i = '') => { v ? ok++ : bad++; if (!v) console.log('FEHL', n, i) }, errs = []
const browser = noGuide(await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }))
async function person(hash, o = {}) {
  const c = await browser.newContext({ viewport: { width: 1200, height: 820 }, ...o })
  await c.route('**/data/items.json', r => r.fulfill({ json: items })); await c.route('**/data/sale.json', r => r.fulfill({ json: sale })); await c.route(/\/(photos|cut|full)\//, r => r.fulfill({ path: `public/cut/${pic}` }))
  const p = await c.newPage(); p.on('pageerror', e => errs.push(e.message)); await p.goto(U + hash); await p.waitForSelector('.grid li'); await p.waitForTimeout(700); return p
}
const at = async p => Number(await p.locator('.time').inputValue()), rest = p => p.waitForTimeout(1100), title = p => p.locator('.caption strong').innerText()
const center = async p => { const b = await p.locator('.ring').boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2, b] }
async function desk() {
  const p = await person('#living'); is('Regal lädt zum Stöbern ein', (await p.locator('.over').innerText()).includes('Browse shelf (23)'), await p.locator('.over').innerText()); is('Viele Bücher, keine zweite Seite', !(await p.locator('text=More items').count()))
  await p.click('.over .btn'); await p.waitForSelector('.reel'); await rest(p); is('Startet beim ersten Buch', await title(p) === 'Book 0' && await at(p) === 0); is('Nur wenige Karten auf einmal', await p.locator('.card3').count() <= 13)
  const [cx, cy] = await center(p)
  await p.mouse.move(cx, cy); await p.mouse.wheel(0, 240); await rest(p); const w = await at(p); is('Mausrad scrollt', w >= 1 && w <= 3, w); for (let i = 0; i < 4; i++) await p.mouse.wheel(-60, 0); await rest(p); is('Seitlich auf dem Trackpad', await at(p) === 0, await at(p)); is('Seite bleibt dabei stehen', await p.evaluate(() => scrollY) === 0)
  await p.mouse.move(cx, cy); await p.mouse.down(); for (let i = 1; i <= 12; i++) await p.mouse.move(cx - i * 25, cy); await p.waitForTimeout(150); await p.mouse.up(); await rest(p); const d = await at(p); is('Ziehen scrollt', d >= 1 && d <= 5, d); is('Ziehen öffnet nichts', !(await p.locator('.detail').count()))
  const circle = async (dir, turns) => { for (let i = 0; i <= turns * 28; i++) { const a = dir * i / 28 * 2 * Math.PI; await p.mouse.move(cx + 80 * Math.cos(a), cy + 80 * Math.sin(a)) } await rest(p) }
  await circle(1, 3); const r = await at(p); is('Kreise rechtsherum blättern vor', r > d + 5, `${d} ${r}`); await circle(-1, 3); is('Kreise linksherum blättern zurück', await at(p) < r - 5, await at(p))
  const q = await at(p); await p.mouse.move(cx - 300, cy); await p.mouse.move(cx + 300, cy + 20, { steps: 30 }); await rest(p); is('Gerade Mausbewegung blättert nicht', await at(p) === q)
  await p.locator('.time').fill('12'); await rest(p); is('Zeitleiste springt', await title(p) === 'Book 13', await title(p)); is('Verkauftes fehlt im Rondell', await p.locator('.time').getAttribute('max') === '22')
  await p.locator('.reel').focus(); await p.keyboard.press('ArrowRight'); await rest(p); is('Pfeiltasten', await at(p) === 13); await p.screenshot({ path: 'tests/output/reel-books.png' })
  await p.locator('.time').fill('0'); await rest(p); await p.locator('.reel').focus(); await p.keyboard.press('ArrowLeft'); await rest(p); is('Ring: vor dem ersten kommt das letzte', await at(p) === 22, await at(p))
  const box = await p.locator('.ring').boundingBox(), side = await p.locator('.card3').nth(7).boundingBox(); await p.mouse.click(side.x + side.width * .5, box.y + box.height / 2); await rest(p); is('Nachbar antippen holt ihn nach vorn', await at(p) !== 22 && !(await p.locator('.detail').count()), await at(p))
  const t = await title(p); await p.mouse.click(cx, cy); await p.waitForSelector('.detail'); is('Vorderes antippen zeigt die Karte', (await p.locator('.detail h2').innerText()) === t); await rest(p); is('Rondell bleibt daneben offen', await p.locator('.reel').count() === 1 && await title(p) === t)
  await p.locator('.detail .btn.main').click(); await p.waitForSelector('.detail .picked'); await rest(p); is('Zettel mit Countdown am Buch', /Reserved\s*1[45]:\d\d/.test(await p.locator('.card3 .postit').innerText()), await p.locator('.card3 .postit').innerText())
  await p.click('.detail .x'); await rest(p); is('Karte zu: weiter stöbern an derselben Stelle', await title(p) === t); await p.click('.reelbar .btn'); await rest(p); is('Schließen', !(await p.locator('.reel').count()) && p.url().endsWith('#living'))
  await p.locator('.grid button', { hasText: 'Book 17' }).click(); await rest(p); is('Liste führt ins Regal zum richtigen Buch', await title(p) === 'Book 17'); await p.locator('.grid button', { hasText: 'Lamp' }).click(); await rest(p); is('Artikel außerhalb: Rondell weg', !(await p.locator('.reel').count()) && await p.locator('.detail h2').innerText() === 'Lamp')
}
async function wear() {
  const p = await person('#closet'); is('Kleidung hängt sichtbar im Schrank', await p.evaluate(() => window.__scene.screenPos('c0')?.visible === true)); await p.click('.over .btn'); await rest(p)
  is('Kleidung und Übriges getrennt', (await p.locator('.kinds').innerText()).replace(/\s+/g, ' ') === 'Clothes 9 More 1', await p.locator('.kinds').innerText()); is('Größe steht dabei', (await p.locator('.caption').innerText()).includes('Size M')); await p.screenshot({ path: 'tests/output/reel-clothes.png' })
  await p.locator('.kinds button', { hasText: 'More' }).click(); await rest(p); is('Reiter wechselt', await title(p) === 'Shoe box'); await p.locator('.reel').focus(); await p.keyboard.press('Escape'); await rest(p); is('Escape schließt', !(await p.locator('.reel').count()))
  await p.locator('.rooms button', { hasText: 'Kitchen' }).click(); await rest(p); await p.click('text=Open cabinet (1 inside)'); await rest(p); is('Auch mit einem einzigen Artikel', await title(p) === 'Glass set' && !(await p.locator('.time').count())); await p.click('text=See details'); await p.waitForSelector('.detail')
}
async function phone() {
  const p = await person('#living', { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, reducedMotion: 'reduce' }); await p.tap('.over .btn'); await rest(p); const [cx, cy, b] = await center(p), c = await p.context().newCDPSession(p)
  const swipe = async (dx, dy) => { await c.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: cx, y: cy }] }); for (let i = 1; i <= 10; i++) { await c.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: cx + dx * i / 10, y: cy + dy * i / 10 }] }); await p.waitForTimeout(16) } await c.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await rest(p) }
  await swipe(-150, 6); const n = await at(p); is('Handy: wischen', n >= 1, n); const y = await p.evaluate(() => scrollY); await swipe(0, -160); is('Handy: hoch wischen scrollt die Seite', await p.evaluate(() => scrollY) > y && await at(p) === n); await p.evaluate(() => scrollTo(0, 0)); await rest(p)
  await p.screenshot({ path: 'tests/output/reel-phone.png' }); await p.touchscreen.tap(cx, cy); await p.waitForSelector('.detail'); is('Handy: antippen öffnet', true); is('Nichts ragt seitlich heraus', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); void b
}
await Promise.all([desk, wear, phone].map(f => f().catch(e => is(f.name, false, e.message.slice(0, 300)))))
is('Keine Skriptfehler', !errs.length, errs.join()); await browser.close(); await server.close(); console.log(`Rondell: ${ok} von ${ok + bad} bestanden`); process.exit(bad ? 1 : 0)
