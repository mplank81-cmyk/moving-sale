// Figur, die herumführt: Auswahl, Hinweise, Sterne, ausschalten, merken.
import { chromium } from 'playwright'
import { preview } from 'vite'
import { mkdirSync, readFileSync, readdirSync } from 'node:fs'
mkdirSync('tests/output', { recursive: true })
const server = await preview({ preview: { port: 4397 }, logLevel: 'silent' }), U = server.resolvedUrls.local[0], pic = readdirSync('public/cut')[0], plan = JSON.parse(readFileSync('public/data/plan.json'))
const T = ['living', 'kitchen', 'bedroom'], rooms = T.map(t => plan.rooms.find(r => r.type === t && r.name).id)
const items = rooms.map((room, k) => ({ id: `g${k}`, title: `Thing ${k}, blue`, room, place: 'floor', price: 5, status: 'available', h: .5, ar: 1, mode: 'cutout' })).concat({ id: 's1', title: 'Hidden cup', room: rooms[1], place: 'closet', price: 1, status: 'available', h: .2, ar: 1, mode: 'cutout' })
const more = ['bath', 'garage'].map((t, k) => ({ ...items[0], id: `m${k}`, title: `More ${k}`, room: plan.rooms.find(r => r.type === t && r.name).id }))
const sale = { title: 'Test', intro: '', area: 'Test', lastDay: '2099-01-10', contact: {}, payment: ['cash'], daily: [{ from: '09:00', to: '12:00' }], backend: { demo: true } }
let ok = 0, bad = 0; const is = (n, v, i = '') => { v ? ok++ : bad++; if (!v) console.log('FEHL', n, i) }
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
async function run(name, o, many = true) {
  const c = await browser.newContext(o), errs = []
  await c.route('**/data/items.json', r => r.fulfill({ json: many ? items.concat(more) : items })); await c.route('**/data/sale.json', r => r.fulfill({ json: sale })); await c.route(/\/(photos|cut|full)\//, r => r.fulfill({ path: `public/cut/${pic}` }))
  const p = await c.newPage(), t = (n, v, i) => is(`${name}: ${n}`, v, i); p.on('pageerror', e => errs.push(e.message)); await p.goto(U)
  await p.waitForSelector('.gme'); await p.waitForTimeout(1800)
  t('sauberer Start ohne Auswahlfenster', !(await p.locator('.guides').count()) && /tap me/i.test(await p.locator('.gsay').innerText()))
  t('Figur steht unten links', await p.evaluate(() => { const a = document.querySelector('.gme').getBoundingClientRect(), b = document.querySelector('.canvas').getBoundingClientRect(); return a.left - b.left < 40 && b.bottom - a.bottom < 40 }))
  await p.locator('.gme').click(); await p.waitForSelector('.guides'); t('sieben Figuren', await p.locator('.guides li').count() === 7)
  const inside = s => p.evaluate(q => { const a = document.querySelector(q)?.getBoundingClientRect(), b = document.querySelector('.canvas').getBoundingClientRect(); return !!a && a.left >= b.left && a.right <= b.right && a.top >= b.top && a.bottom <= b.bottom }, s)
  t('Auswahl passt ins Bild', await inside('.guides'))
  await p.locator('.guides button', { hasText: 'Honey' }).click(); 
  if (o.reducedMotion) t('ohne Bewegung direkt hinein', true)
  else { t('kündigt die Haustür an', /Honey.*front door/.test(await p.locator('.gsay').innerText())); t('Namensschilder weg', !(await p.locator('.label').count())); await p.waitForFunction(() => window.__scene.closets['@front'].to === 1); t('Haustür geht auf', !await p.evaluate(() => location.hash.length > 1)) }
  await p.waitForFunction(r => location.hash === `#${r}`, rooms[0]); t('Sprechblase im Bild', await inside('.gsay')); t('führt ins Wohnzimmer', true)
  // Reihum alle Hinweise: Artikel wird genannt, nie zum Reservieren aufgefordert.
  const said = []; for (let i = 0; i < 6; i++) { said.push(await p.locator('.gsay p').innerText()); if (/Thing 0/.test(said.at(-1))) { await p.waitForTimeout(2500); t('Hand zeigt auf den Artikel', await p.locator('.ghand').evaluate(e => { const s = window.__scene.screenPos('g0'), m = new DOMMatrix(e.style.transform); return e.style.visibility === 'visible' && Math.abs(m.e - s.x) < 60 })) } await p.locator('.gsay .link', { hasText: 'Next' }).click() }
  t('nennt den Artikel ohne Zusatz', said.some(x => /Thing 0$/.test(x)), said.join(' | ')); t('drängt nicht', !said.some(x => /reserve|buy|offer/i.test(x)))
  await p.locator('.gsay .gx').click(); t('Hinweis lässt sich wegklicken', !(await p.locator('.gsay').isVisible())); await p.locator('.gme').click(); t('kommt auf Tippen wieder', await p.locator('.gsay').isVisible())
  // Alle Sterne: je Raum mit Artikeln einer, durch Umschauen erreichbar.
  const total = many ? 5 : 3
  for (let n = 1; n <= total; n++) {
    const got = await p.evaluate(async () => { const zz = ms => new Promise(r => setTimeout(r, ms)), done = JSON.parse(localStorage['moving-sale-guide-v1']).stars; for (const b of document.querySelectorAll('.rooms button')) { if (b.textContent.startsWith('Whole')) continue; b.click(); await zz(250); if (document.querySelector('.gstar')) return location.hash.slice(1) } return null })
    if (!got) { t(`Stern ${n} vorhanden`, false); break }
    await p.waitForTimeout(1700); const box = await p.locator('.canvas').boundingBox(); let seen = false
    for (let k = 0; k < 14 && !seen; k++) { seen = await p.locator('.gstar').evaluate(e => e.style.visibility === 'visible' && (() => { const r = e.getBoundingClientRect(); return e.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)) })()); if (!seen) { await p.mouse.move(box.x + box.width * .8, box.y + 90); await p.mouse.down(); await p.mouse.move(box.x + box.width * .35, box.y + 90, { steps: 4 }); await p.mouse.up(); await p.waitForTimeout(350) } }
    t(`Stern in ${got} erreichbar`, seen); if (!seen) break
    await p.locator('.gstar').click({ force: true }); t(`Stern ${n} zählt`, (await p.locator('.gcount').innerText()).includes(`${n}/${total}`))
  }
  t('Jubel am Ende', /all the stars/.test(await p.locator('.gsay').innerText())); await p.screenshot({ path: `tests/output/guide-${name}.png` })
  await p.goto(`${U}#item-g0`); await p.reload(); await p.waitForSelector('.detail'); t('macht der Artikelkarte Platz', !(await p.locator('.guide').count()))
  await p.goto(U); await p.reload(); await p.waitForSelector('.gme'); t('Figur gemerkt', /Honey/.test(await p.locator('.gsay').innerText()))
  // Unterwegs etwas anderes antippen: Der Rundgang drängt sich nicht vor.
  if (!o.reducedMotion) { await p.locator('.gme').click(); await p.waitForTimeout(500); await p.locator('.rooms button', { hasText: 'Kitchen' }).click(); await p.waitForTimeout(6000); t('eigene Wahl gewinnt', await p.evaluate(() => location.hash) === `#${rooms[1]}`) } else await p.locator('.rooms button', { hasText: 'Kitchen' }).click()
  t('Sterne gemerkt', (await p.locator('.gcount').innerText()).includes(`${total}/${total}`))
  await p.reload(); await p.waitForSelector('.gme'); t('neu geladen beginnt es vorn', await p.evaluate(() => !location.hash.slice(1)))
  await p.locator('.gsay .link', { hasText: 'Change' }).click(); await p.locator('.guides .link').click(); t('ausschaltbar', !(await p.locator('.guide').count()) && await p.locator('.getguide').isVisible())
  await p.reload(); await p.waitForSelector('.getguide'); t('bleibt aus', !(await p.locator('.guides').count())); t('Aus heißt aus, keine Einladung', !(await p.locator('.gsay').count())); t('keine Fehler', !errs.length, errs.join()); await c.close()
}
const direct = async () => { const c = await browser.newContext(), p = await c.newPage(); await c.route('**/data/items.json', r => r.fulfill({ json: items })); await p.goto(`${U}#item-g0`); await p.waitForSelector('.detail'); is('Direktlink: keine Auswahl im Weg', !(await p.locator('.guides').count())); await c.close() }
await Promise.all([run('desk', { viewport: { width: 1200, height: 820 } }), run('phone', { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }), run('ruhig', { viewport: { width: 1000, height: 760 }, reducedMotion: 'reduce' }, false), direct()].map(p => p.catch(e => is('Lauf', false, e.message.slice(0, 400)))))
await browser.close(); await server.close(); console.log(`Führung: ${ok} von ${ok + bad} bestanden`); process.exit(bad ? 1 : 0)
