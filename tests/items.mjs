// Jeder echte Artikel, der offen im Raum steht: Nach dem Antippen ist er ganz im Bild und nichts steht davor.
// Am Computer und in Handygröße. Aufruf: node tests/items.mjs   Bilder der Fehler: tests/output/seen-<größe>-<nummer>.png
import { chromium } from 'playwright'
import { noGuide } from './noguide.mjs'
import { preview } from 'vite'
import { mkdirSync, readFileSync } from 'node:fs'
mkdirSync('tests/output', { recursive: true })
const server = await preview({ preview: { port: 4399 }, logLevel: 'silent' }), U = server.resolvedUrls.local[0]
const items = JSON.parse(readFileSync('public/data/items.json')).filter(i => !i.credit), open = items.filter(i => i.place !== 'closet')
const sale = { title: 'Test', intro: '', area: 'Test', lastDay: '2099-01-10', contact: {}, payment: ['cash'], daily: [{ from: '09:00', to: '12:00' }], backend: { demo: true } }
const browser = noGuide(await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }))
let ok = 0, bad = 0; const is = (n, v, i = '') => { v ? ok++ : bad++; if (!v) console.log('FEHL', n, i) }
async function look(name, o) {
  const c = await browser.newContext({ reducedMotion: 'reduce', ...o })
  await c.route('**/data/items.json', r => r.fulfill({ json: items })); await c.route('**/data/sale.json', r => r.fulfill({ json: sale }))
  // In Gruppen nebeneinander, das spart Zeit.
  for (let k = 0; k < open.length; k += 3) await Promise.all(open.slice(k, k + 3).map(async i => {
    const p = await c.newPage(), errs = []; p.on('pageerror', e => errs.push(e.message))
    await p.goto(`${U}#item-${i.id}`, { timeout: 120000 }); await p.waitForFunction(() => { const s = window.__scene?.info; return s && s.loaded === s.nodes && !s.busy }, null, { timeout: 60000 }); await p.waitForTimeout(500)
    const v = await p.evaluate(id => window.__scene.seen(id), i.id), good = !!v && v.inView && v.free && v.visible && !errs.length
    is(`${name}, #${i.id} ${i.title}: nach dem Antippen ganz im Bild und frei zu sehen`, good, JSON.stringify([v, errs]))
    if (!good) await p.screenshot({ path: `tests/output/seen-${name}-${i.id}.png` })
    await p.close()
  }))
}
await Promise.all([look('desk', { viewport: { width: 1300, height: 760 } }), look('phone', { viewport: { width: 390, height: 800 }, hasTouch: true, isMobile: true })].map(p => p.catch(e => is('Lauf', false, e.message.slice(0, 300)))))
await browser.close(); await server.close(); console.log(`Artikel im Bild: ${ok} von ${ok + bad} bestanden`); process.exit(bad ? 1 : 0)
