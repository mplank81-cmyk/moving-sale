// Jeder Schrank und jedes Regal: Nach dem Öffnen steht die Kamera davor, nichts dazwischen, Möbel ganz im Bild.
import { chromium } from 'playwright'
import { noGuide } from './noguide.mjs'
import { preview } from 'vite'
import { mkdirSync, readFileSync, readdirSync } from 'node:fs'
mkdirSync('tests/output', { recursive: true })
const server = await preview({ preview: { port: 4395 }, logLevel: 'silent' }), U = server.resolvedUrls.local[0], pic = readdirSync('public/cut')[0], plan = JSON.parse(readFileSync('public/data/plan.json'))
const rooms = plan.rooms.filter(r => r.fixtures?.some(f => f.kind === 'closet' || f.kind === 'shelf')).map(r => r.id)
const items = rooms.map((r, k) => ({ id: `k${k}`, title: `Thing ${r}`, room: r, place: 'closet', price: 5, status: 'available', h: .3, ar: 1, mode: 'cutout' }))
const sale = { title: 'Test', intro: '', area: 'Test', lastDay: '2099-01-10', contact: {}, payment: ['cash'], daily: [{ from: '09:00', to: '12:00' }], backend: { demo: true } }
let ok = 0, bad = 0; const is = (n, v, i = '') => { v ? ok++ : bad++; if (!v) console.log('FEHL', n, i) }
const browser = noGuide(await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }))
async function look(name, o) {
  const c = await browser.newContext({ reducedMotion: 'reduce', ...o })
  await c.route('**/data/items.json', r => r.fulfill({ json: items })); await c.route('**/data/sale.json', r => r.fulfill({ json: sale })); await c.route(/\/(photos|cut|full)\//, r => r.fulfill({ path: `public/cut/${pic}` }))
  for (const r of rooms) {
    const p = await c.newPage(); await p.goto(`${U}#${r}`); await p.waitForSelector('.over .btn'); await p.waitForTimeout(500); await p.locator('.over .btn').first().click(); await p.waitForSelector('.reel'); await p.waitForTimeout(700)
    const v = await p.evaluate(id => window.__scene.frames(id), r)
    is(`${name}, ${r}: Schrank im Bild, freie Sicht`, v && v.inView && !v.blocked && v.facing > .6, JSON.stringify(v))
    await p.addStyleTag({ content: '.reel{display:none!important}' }); await p.screenshot({ path: `tests/output/closet-${name}-${r}.png` }); await p.close()
  }
}
await Promise.all([look('desk', { viewport: { width: 1200, height: 820 } }), look('phone', { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })].map(p => p.catch(e => is('Lauf', false, e.message.slice(0, 300)))))
await browser.close(); await server.close(); console.log(`Schränke: ${ok} von ${ok + bad} bestanden`); process.exit(bad ? 1 : 0)
