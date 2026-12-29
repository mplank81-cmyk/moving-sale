// Bilder aller Räume zum Durchsehen, mit den echten Artikeln (ohne Beispiele), am Computer und in Handygröße.
// Aufruf: node tests/rooms.mjs [raum ...] [artikelnummer ...]   Ergebnis: tests/output/room-<größe>-<raum>-<blick>.png und item-<größe>-<nummer>-<blick>.png
// Prüft nebenbei: keine Fehler in der Konsole, alle Artikel geladen.
import { chromium } from 'playwright'
import { noGuide } from './noguide.mjs'
import { createServer } from 'vite'
import { mkdirSync, readFileSync } from 'node:fs'
mkdirSync('tests/output', { recursive: true })
const server = await createServer({ server: { port: 4397 }, logLevel: 'silent' }); await server.listen(); const U = server.resolvedUrls.local[0]
const plan = JSON.parse(readFileSync('public/data/plan.json')), items = JSON.parse(readFileSync('public/data/items.json')).filter(i => process.env.ALL || !i.credit)
const args = process.argv.slice(2), close = args.filter(a => /^\d/.test(a)), want = args.filter(a => !/^[\d-]/.test(a) && a !== 'overview' && a !== 'reel'), rooms = (close.length || args.includes('overview') || args.includes('reel')) && !want.length ? [] : plan.rooms.filter(r => r.name && (want.length ? want.includes(r.id) : items.some(i => i.room === r.id)))
const sale = { title: 'Test', intro: '', area: 'Test', lastDay: '2099-01-10', contact: {}, payment: ['cash'], daily: [{ from: '09:00', to: '12:00' }], backend: { demo: true } }
const browser = noGuide(await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }))
let bad = 0
async function look(name, o) {
  const c = await browser.newContext({ reducedMotion: 'reduce', ...o })
  await c.route('**/data/items.json', r => r.fulfill({ json: items })); await c.route('**/data/sale.json', r => r.fulfill({ json: sale }))
  await Promise.all(rooms.map(async r => {
    const p = await c.newPage(), errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => m.type() === 'error' && errs.push(m.text()))
    await p.goto(`${U}#${r.id}`); await p.waitForFunction(() => { const i = window.__scene?.info; return i && i.loaded === i.nodes }, null, { timeout: 60000 }); await p.waitForTimeout(900)
    await p.screenshot({ path: `tests/output/room-${name}-${r.id}-0.png` })
    // Weitere Blicke: aus den vorderen Ecken und von hinten in den Raum.
    // VIEWS="x,z,drehung,neigung;…" in Metern im Raum ersetzt die vier üblichen Blicke.
    const own = process.env.VIEWS?.split(';').map(v => v.split(',').map(Number)), views = own ?? [[.15, .92, -.6, -.2], [.85, .92, .6, -.2], [.5, .3, Math.PI, -.25], [.5, .6, 0, -.3]].map(([u, v, a, b]) => [u * r.w, v * r.d, a, b])
    for (const [n, [u, v, yaw, pitch]] of views.entries()) { await p.evaluate(([x, z, yaw, pitch]) => window.__scene.peek(x, z, yaw, pitch), [(o.isMobile && r.narrow ? r.narrow.x : r.x) + u, (o.isMobile && r.narrow ? r.narrow.z : r.z) + v, yaw, pitch]); await p.waitForTimeout(250); await p.screenshot({ path: `tests/output/room-${name}-${r.id}-${n + 1}.png` }) }
    if (errs.length) { bad++; console.log('FEHL', name, r.id, errs.slice(0, 3)) }
    const i = await p.evaluate(() => window.__scene.info); console.log(name, r.id, 'Dreiecke', i.tris, 'Aufrufe', i.calls)
    await p.close()
  }))
  // "overview": die ganze Wohnung von oben. "reel": das Rondell des Kinderzimmers und ein Zettel an einem Modell.
  if (args.includes('overview')) { const p = await c.newPage(); await p.goto(U); await p.waitForFunction(() => { const i = window.__scene?.info; return i && i.loaded === i.nodes }, null, { timeout: 60000 }); await p.waitForTimeout(900); await p.screenshot({ path: `tests/output/room-${name}-overview.png` }); await p.close() }
  if (args.includes('reel')) {
    const p = await c.newPage(); await p.goto(`${U}#bedroom2`); await p.waitForSelector('.over .btn'); await p.waitForTimeout(900); await p.locator('.over .btn').first().click(); await p.waitForSelector('.reel'); await p.waitForTimeout(900); await p.screenshot({ path: `tests/output/room-${name}-reel-0.png` })
    await p.locator('.kinds button').nth(3).click(); await p.waitForTimeout(700); await p.screenshot({ path: `tests/output/room-${name}-reel-1.png` })
    await p.goto(`${U}#item-161`); await p.waitForSelector('.detail'); await p.fill('#offer', '40'); await p.click('text=Stick it on'); await p.waitForTimeout(900); await p.screenshot({ path: `tests/output/room-${name}-note.png` }); await p.close()
  }
  // Einzelne Artikel aus der Nähe: so wie nach dem Antippen, dazu von der Seite.
  await Promise.all(close.map(async id => {
    const p = await c.newPage(); await p.goto(`${U}#item-${id}`); await p.waitForFunction(() => { const i = window.__scene?.info; return i && i.loaded === i.nodes && !i.busy }, null, { timeout: 60000 }); await p.waitForTimeout(900)
    await p.addStyleTag({ content: '.detail{display:none!important}' }); await p.screenshot({ path: `tests/output/item-${name}-${id}-0.png` })
    for (const [n, a] of [-1, 1].entries()) { await p.evaluate(([id, a]) => window.__scene.around(id, a), [id, a]); await p.waitForTimeout(250); await p.screenshot({ path: `tests/output/item-${name}-${id}-${n + 1}.png` }) }
    await p.close()
  }))
}
await Promise.all([look('desk', { viewport: { width: 1300, height: 760 } }), look('phone', { viewport: { width: 390, height: 800 }, hasTouch: true, isMobile: true })].map(p => p.catch(e => { bad++; console.log('FEHL', e.message.slice(0, 300)) })))
await browser.close(); await server.close(); console.log(bad ? `Räume: ${bad} Fehler` : 'Räume: Bilder in tests/output'); process.exit(bad ? 1 : 0)
