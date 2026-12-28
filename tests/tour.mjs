// Geführte Tour: Auswahl, Play, Schrank, Rondell, Pause, Details, weiter, stoppen, Ende.
import { chromium } from 'playwright'
import { preview } from 'vite'
import { readFileSync, readdirSync } from 'node:fs'
const server = await preview({ preview: { port: 4399 }, logLevel: 'silent' }), U = server.resolvedUrls.local[0], pic = readdirSync('public/cut')[0], plan = JSON.parse(readFileSync('public/data/plan.json'))
const R = t => plan.rooms.find(r => r.type === t && r.name).id, base = { price: 5, status: 'available', h: .4, ar: 1, mode: 'cutout' }
const items = [{ ...base, id: 'k1', title: 'Kettle', room: R('kitchen'), place: 'surface', model: 'kettle', tags: ['kitchen'] }, ...[2, 3].map(k => ({ ...base, id: `k${k}`, title: `Pan ${k}`, room: R('kitchen'), place: 'closet', tags: ['kitchen'] })),
  { ...base, id: 'b1', title: 'Rattle', room: R('kitchen'), place: 'closet', tags: ['baby'] }, { ...base, id: 'l1', title: 'Lamp', room: R('living'), place: 'floor', tags: ['decor'] }, { ...base, id: 's1', title: 'Gone pot', room: R('garage'), place: 'floor', tags: ['kitchen'], status: 'sold' }]
const sale = { title: 'Test', intro: '', area: 'Test', lastDay: '2099-01-10', contact: {}, payment: ['cash'], daily: [{ from: '09:00', to: '12:00' }], backend: { demo: true } }
let ok = 0, bad = 0; const is = (n, v, i = '') => { v ? ok++ : bad++; if (!v) console.log('FEHL', n, i) }
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
async function run(name, o) {
  const c = await browser.newContext(o), errs = [], p = await c.newPage(), t = (n, v, i) => is(`${name}: ${n}`, v, i); p.on('pageerror', e => errs.push(e.message)); p.setDefaultTimeout(25000)
  await c.route('**/data/items.json', r => r.fulfill({ json: items })); await c.route('**/data/sale.json', r => r.fulfill({ json: sale })); await c.route(/\/(photos|cut|full)\//, r => r.fulfill({ path: `public/cut/${pic}` }))
  const said = () => p.locator('.said').innerText(), until = re => p.waitForFunction(([s, f]) => new RegExp(s, f).test(document.querySelector('.said')?.innerText ?? ''), [re.source, re.flags])
  await p.goto(U); await p.locator('.gme').click(); await p.waitForSelector('.cats')
  t('nur Gruppen mit Artikeln', await p.locator('.cats button').count() === 3, await p.locator('.cats').innerText()); t('Verkauftes zählt nicht', /Kitchen 3/.test((await p.locator('.cats').innerText()).replace(/\s+/g, ' ')))
  t('Play ohne Scrollen erreichbar', await p.evaluate(() => { const a = document.querySelector('.play').getBoundingClientRect(), b = document.querySelector('.guides').getBoundingClientRect(); return a.bottom <= b.bottom && a.bottom <= innerHeight }))
  await p.locator('.cats button', { hasText: 'Kitchen' }).click(); await p.locator('.play').click()
  await until(/Kitchen! 3 things/); t('Raum 1 von 1', /Room 1 of 1/.test(await said())); t('Leiste passt in die Breite', await p.evaluate(() => [...document.querySelectorAll('.tour .btn')].every(e => { const r = e.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight }) && document.documentElement.scrollWidth <= innerWidth))
  await until(/Kettle/); if (!o.reducedMotion) { await until(/actual photo/); await p.waitForFunction(() => window.__scene.revealed); t('Modell geht ins echte Foto über', true) } await until(/inside/); if (!o.reducedMotion) { await p.waitForFunction(() => !window.__scene.reveals.length); t('und wieder zurück', true) } await p.waitForFunction(r => window.__scene.closets[r].to === 1, R('kitchen')); t('Schrank geht auf', true)
  await until(/Pan 2/); t('nur Gewünschtes im Rondell', /^2 items/.test(await p.locator('.reelbar strong').innerText()))
  await p.locator('.pp').click(); t('Pause', /Paused/.test(await said())); const a = await said(); await p.waitForTimeout(2600); t('Pause hält', await said() === a)
  await p.locator('.see').click(); await p.waitForSelector('.detail'); t('Details offen, Leiste macht Platz', !(await p.locator('.tour').count()))
  await p.locator('.detail .x').first().click(); await p.waitForSelector('.tour'); await p.locator('.pp').click(); await until(/Pan 3/); t('weiter nach Details', true)
  await until(/That was the tour/); t('Ende in der Übersicht', await p.evaluate(() => location.hash.length < 2)); t('Schrank wieder zu', !(await p.locator('.reel').count()))
  await p.locator('.tour .btn', { hasText: 'Play again' }).click(); await until(/Kitchen!/); await p.locator('canvas').first().click({ position: { x: 30, y: 60 } }); await p.waitForTimeout(300); t('eigene Bedienung hält an', !(await p.locator('.tour').count()) || /Paused/.test(await said()))
  if (await p.locator('.tour').count()) await p.locator('[aria-label="Stop the tour"]').click(); t('Stop beendet', !(await p.locator('.tour').count()))
  await p.locator('.playtour').click(); await p.locator('.cats button', { hasText: 'Kitchen' }).click(); await p.locator('.play').click(); await until(/Kitchen!|Living room!/); t('alles ansehen: 2 Räume', /of 2/.test(await said()), await said())
  await p.locator('[aria-label="Next room"]').click(); await until(/Room 2 of 2/); t('nächster Raum', true); await p.locator('[aria-label="Room before"]').click(); await until(/Room 1 of 2/); t('Raum zurück', true)
  t('keine Fehler', !errs.length, errs.join()); await c.close()
}
// Auf langsamen Rechnern einzeln: node tests/tour.mjs Handy
const all = await Promise.allSettled([['Computer', { viewport: { width: 1300, height: 760 } }], ['Handy', { viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true }], ['Ruhig', { viewport: { width: 360, height: 640 }, reducedMotion: 'reduce' }]].filter(r => !process.argv[2] || r[0] === process.argv[2]).map(r => run(...r)))
for (const x of all) if (x.status === 'rejected') { bad++; console.log('FEHL', String(x.reason).slice(0, 500)) }
console.log(`${ok}/${ok + bad} geführte Tour`); await browser.close(); await server.close(); process.exit(bad ? 1 : 0)
