// Figur, die herumführt: Auswahl, Hinweise, Sterne, ausschalten, merken.
import { chromium } from 'playwright'
import { preview } from 'vite'
import { mkdirSync, readFileSync, readdirSync } from 'node:fs'
mkdirSync('tests/output', { recursive: true })
const server = await preview({ preview: { port: 4397 }, logLevel: 'silent' }), U = server.resolvedUrls.local[0], pic = readdirSync('public/cut')[0], plan = JSON.parse(readFileSync('public/data/plan.json'))
const T = ['living', 'kitchen', 'bedroom'], rooms = T.map(t => plan.rooms.find(r => r.type === t && r.name).id)
const items = rooms.map((room, k) => ({ id: `g${k}`, title: `Thing ${k}, blue`, room, place: 'floor', price: 5, status: 'available', h: .5, ar: 1, mode: 'cutout', tags: ['toy'] })).concat({ id: 's1', title: 'Hidden cup', room: rooms[1], place: 'closet', price: 1, status: 'available', h: .2, ar: 1, mode: 'cutout' })
const more = ['bath', 'garage'].map((t, k) => ({ ...items[0], id: `m${k}`, title: `More ${k}`, room: plan.rooms.find(r => r.type === t && r.name).id }))
const sale = { title: 'Test', intro: '', area: 'Test', lastDay: '2099-01-10', contact: {}, payment: ['cash'], daily: [{ from: '09:00', to: '12:00' }], backend: { demo: true } }
let ok = 0, bad = 0; const is = (n, v, i = '') => { v ? ok++ : bad++; if (!v) console.log('FEHL', n, i) }
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
async function run(name, o, many = true) {
  const c = await browser.newContext(o), errs = []
  await c.route('**/data/items.json', r => r.fulfill({ json: many ? items.concat(more) : items })); await c.route('**/data/sale.json', r => r.fulfill({ json: sale })); await c.route(/\/(photos|cut|full)\//, r => r.fulfill({ path: `public/cut/${pic}` }))
  const p = await c.newPage(), t = (n, v, i) => is(`${name}: ${n}`, v, i); p.on('pageerror', e => errs.push(e.message)); await p.goto(U)
  await p.waitForSelector('.gme'); await p.waitForTimeout(1800)
  t('sauberer Start ohne Auswahlfenster', !(await p.locator('.guides').count()) && /I am Roombye.*January 10.*show you around/is.test(await p.locator('.gsay').innerText()))
  t('Figur steht unten links', await p.evaluate(() => { const a = document.querySelector('.gme').getBoundingClientRect(), b = document.querySelector('.canvas').getBoundingClientRect(); return a.left - b.left < 40 && b.bottom - a.bottom < 40 }))
  await p.locator('.gme').click(); await p.waitForSelector('.guides'); t('sieben Figuren', await p.locator('.guides li').count() === 7)
  const inside = s => p.evaluate(q => { const a = document.querySelector(q)?.getBoundingClientRect(), b = document.querySelector('.canvas').getBoundingClientRect(); return !!a && a.left >= b.left && a.right <= b.right && a.top >= b.top && a.bottom <= b.bottom }, s)
  t('Auswahl passt ins Bild', await inside('.guides'))
  await p.locator('.guides button', { hasText: 'Honey' }).click(); await p.locator('.guides .link', { hasText: 'on my own' }).click(); 
  // Ohne Tour bleibt man in der Übersicht, niemand wird in einen Raum gefahren.
  const over = async () => p.evaluate(() => !location.hash.slice(1) && !window.__scene.inside && !window.__scene.flying && document.querySelectorAll('.label').length > 2), stays = async (n, silent = true) => { await p.waitForTimeout(1500); t(`${n}: bleibt in der Übersicht`, await over() && !(await p.locator('.guides').count())); t(`${n}: kurzer Hinweis`, await p.locator('.tip').innerText().catch(() => '') === 'Tap a room to step inside.' && !(await p.locator('.gsay:visible').count())) }
  await stays('Auf eigene Faust')
  t('jedes Raumschild ist antippbar', await p.evaluate(() => [...document.querySelectorAll('.label')].every(e => { const r = e.getBoundingClientRect(); return e.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)) && r.height >= 32 })))
  await p.waitForFunction(() => !document.querySelector('.tip'), null, { timeout: 11000 }); t('Hinweis geht von selbst weg', await over())
  // Die Tour führt weiter durch die Haustür.
  await p.locator('.playtour').click(); await p.locator('.play').click()
  if (o.reducedMotion) t('ohne Bewegung direkt hinein', true)
  else { t('kündigt die Haustür an', /Honey.*front door/.test(await p.locator('.gsay').innerText())); t('Namensschilder weg', !(await p.locator('.label').count())); await p.waitForFunction(() => window.__scene.closets['@front'].to === 1); t('Haustür geht auf', !await p.evaluate(() => location.hash.length > 1)) }
  await p.waitForSelector('.tour'); await p.waitForFunction(() => location.hash.length > 1); await p.locator('[aria-label="Stop the tour"]').click(); await p.locator('.rooms button', { hasText: 'Whole' }).click(); await p.locator('.rooms button', { hasText: 'Living' }).click(); await p.waitForSelector('.gsay:visible')
  await p.waitForFunction(r => location.hash === `#${r}`, rooms[0]); t('Sprechblase im Bild', await inside('.gsay')); t('im Wohnzimmer', true)
  // Sternensuche nur auf Wunsch.
  t('fragt nach dem Spiel', /For kids/.test(await p.locator('.gsay').innerText())); t('vorher keine Sterne', !(await p.locator('.gstar, .gcount').count()))
  await p.locator('.gsay .link', { hasText: 'just looking' }).click(); t('Nein: keine Sterne', !(await p.locator('.gstar, .gcount').count()))
  // Sie steht im Raum: auf dem Boden, frei, im Bild, und läuft beim Umdrehen mit.
  const pose = () => p.evaluate(() => { const e = document.querySelector('.gme'), a = e.getBoundingClientRect(), b = document.querySelector('.canvas').getBoundingClientRect(), g = document.querySelector('.gsay').getBoundingClientRect(); return { x: a.x + a.width / 2 - b.x, y: a.bottom - b.y, w: b.width, on: e.style.visibility === 'visible', under: a.bottom > g.top + 14 && a.left < g.right - 20, still: !e.classList.contains('walk') } })
  const rest = () => p.waitForFunction(() => !window.__scene.flying && !document.querySelector('.gme').classList.contains('walk'), null, { timeout: 9000 }).catch(async () => { throw Error(`${name}: kommt nicht zur Ruhe ${await p.evaluate(() => [window.__scene.flying, document.querySelector('.gme').className, document.querySelector('.gme').style.transform, document.querySelector('.gsay').innerText, location.hash].join(' | '))}`) })
  await p.waitForTimeout(1900); await rest(); const a = await pose(); t('steht im Bild', a.on && a.x > 20 && a.x < a.w - 20 && !a.under, JSON.stringify(a))
  { const b = await p.locator('.canvas').boundingBox(); const yaw = await p.evaluate(() => window.__scene.heading); await p.mouse.move(b.x + b.width * .25, b.y + 90); await p.mouse.down(); await p.mouse.move(b.x + b.width * .8, b.y + 90, { steps: 5 }); await p.mouse.up(); await p.waitForTimeout(1900); await rest(); const c = await pose(); t('kommt beim Umdrehen mit', c.on && c.x > 0 && c.x < c.w && await p.evaluate(y => Math.abs(window.__scene.heading - y) > .3, yaw), JSON.stringify(c)); await p.locator('.rooms button', { hasText: 'Whole' }).click(); await p.locator('.rooms button', { hasText: 'Living' }).click(); await p.waitForTimeout(300) }
  // Reihum alle Hinweise: Artikel wird genannt, nie zum Reservieren aufgefordert.
  const said = []; for (let i = 0; i < 6; i++) { said.push(await p.locator('.gsay p').innerText()); if (/Thing 0/.test(said.at(-1))) { await p.waitForTimeout(2500); t('Hand zeigt auf den Artikel', await p.locator('.ghand').evaluate(e => { const s = window.__scene.screenPos('g0'), m = new DOMMatrix(e.style.transform); return e.style.visibility === 'visible' && Math.abs(m.e - s.x) < 60 })) } await p.locator('.gme').evaluate(e => e.click()) }
  t('nennt den Artikel ohne Zusatz', said.some(x => /Thing 0$/.test(x)), said.join(' | ')); t('drängt nicht', !said.some(x => /reserve|buy|offer/i.test(x)))
  t('Raum füllt den Bildschirm', await p.evaluate(() => { const c = document.querySelector('.canvas').getBoundingClientRect(); return innerHeight - c.bottom < 2 && c.height > innerHeight * .74 }))
  t('Figur bleibt dezent', await p.evaluate(() => document.querySelector('.gme').getBoundingClientRect().height < document.querySelector('.canvas').getBoundingClientRect().height * .34))
  await p.mouse.move(1, 1); await p.evaluate(() => document.activeElement?.blur()); await p.waitForFunction(() => document.querySelector('.gsay').hidden, null, { timeout: 12000 }); t('Sprechblase geht von selbst zu', true); await p.locator('.gme').evaluate(e => e.click())
  await p.locator('.gsay .gx').click(); t('Hinweis lässt sich wegklicken', !(await p.locator('.gsay').isVisible())); await p.locator('.gme').click(); t('kommt auf Tippen wieder', await p.locator('.gsay').isVisible())
  // Spiel im Auswahlfenster einschalten. Finden, Rabatt und Schrank prüft stars.mjs.
  await p.locator('.gsay .link', { hasText: 'Tour' }).click(); await p.locator('.guides .spruch').click(); t('Spiel nachträglich an', /I hid/.test(await p.locator('.yay').innerText()))
  // Alle Sterne: an Kindersachen, durch Umschauen erreichbar.
  const total = many ? 5 : 3, got = () => p.evaluate(() => JSON.parse(localStorage['moving-sale-stars-v1']))
  for (let n = 1; n <= total; n++) {
    const id = (await got()).hide[0], at = items.concat(more).find(i => i.id === id)?.room; if (!at) { t(`Stern ${n} vorhanden`, false); break }
    await p.evaluate(() => { location.hash = '' }); await p.waitForTimeout(250); await p.evaluate(r => { location.hash = r }, at); await p.waitForTimeout(1900); const box = await p.locator('.canvas').boundingBox(); let seen = false
    for (let k = 0; k < 19 && !seen; k++) { seen = await p.locator('.gstar').evaluate(e => e.style.visibility === 'visible' && (() => { const r = e.getBoundingClientRect(); return e.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)) })()); if (!seen) { await p.mouse.move(box.x + box.width * .8, box.y + 130); await p.mouse.down(); await p.mouse.move(box.x + box.width * .35, box.y + 130, { steps: 4 }); await p.mouse.up(); await p.waitForTimeout(350) } }
    t(`Stern in ${at} erreichbar`, seen); if (!seen) break
    await p.locator('.gstar').click({ force: true }); t(`Stern ${n} zählt`, (await p.locator('.gcount').innerText()).includes(`${n}/${total}`))
  }
  t('Jubel am Ende', await p.locator('.yay', { hasText: 'all the stars! 10% off' }).waitFor({ timeout: 3000 }).then(() => true, () => false)); t('Figur jubelt mit', await p.locator('.gme .dance').count() === 1); await p.screenshot({ path: `tests/output/guide-${name}.png` })
  await p.goto(`${U}#item-g0`); await p.reload(); await p.waitForSelector('.detail'); t('macht der Artikelkarte Platz', !(await p.locator('.guide').count()))
  await p.goto(U); await p.reload(); await p.waitForSelector('.gme'); t('Roombye begrüßt immer', /I am Roombye/.test(await p.locator('.gsay').innerText())); t('zwei Wege: Tour oder überspringen', (await p.locator('.gsay div button').allInnerTexts()).join('|') === '▶ Start the tour|Skip and explore'); await p.locator('.gsay .btn', { hasText: 'Start the tour' }).click(); t('Figur gemerkt', /Honey/.test(await p.locator('.guides li [aria-pressed=true]').innerText())); await p.locator('.guides .gx').click(); await stays('Nach Schließen'); // Schließen allein genügt schon
  await p.reload(); await p.waitForSelector('.gsay .link'); await p.locator('.gsay .link', { hasText: 'Skip' }).click(); await stays('Skip'); await p.locator('.label', { hasText: 'Living' }).click(); await p.waitForFunction(r => location.hash === `#${r}`, rooms[0]); await p.waitForTimeout(1200); t('selbst gewählter Raum, die Figur bleibt still', !(await p.locator('.gsay').isVisible())); await p.locator('.rooms button', { hasText: 'Whole' }).click(); await p.waitForTimeout(600); t('Hinweis kommt nicht noch einmal', !(await p.locator('.tip').count()))
  for (const [n, f] of [['Escape', async () => {}], ['Escape im Fenster', () => p.locator('.gsay .btn').click()]]) { await p.goto(U); await p.reload(); await p.waitForSelector('.gsay .btn'); await f(); await p.keyboard.press('Escape'); await stays(n) } t('geführt von der gewählten Figur', /Honey/.test(await p.locator('.gme').getAttribute('aria-label'))); await p.goto(U); await p.reload(); await p.waitForSelector('.gsay')
  // Unterwegs etwas anderes antippen: Der Rundgang drängt sich nicht vor.
  if (!o.reducedMotion) { await p.locator('.gme').click(); await p.locator('.play').click(); await p.waitForTimeout(500); await p.locator('.rooms button', { hasText: 'Kitchen' }).click(); await p.waitForTimeout(6000); t('eigene Wahl gewinnt', await p.evaluate(() => location.hash) === `#${rooms[1]}`) } else await p.locator('.rooms button', { hasText: 'Kitchen' }).click()
  t('Sterne gemerkt', (await p.locator('.gcount').innerText()).includes(`${total}/${total}`))
  await p.reload(); await p.waitForSelector('.gme'); t('neu geladen beginnt es vorn', await p.evaluate(() => !location.hash.slice(1)))
  await p.locator('.gsay .btn', { hasText: 'Start the tour' }).click(); await p.locator('.guides .link', { hasText: 'Turn the guide off' }).click(); t('ausschaltbar', !(await p.locator('.guide').count()) && await p.locator('.getguide').isVisible())
  await p.reload(); await p.waitForSelector('.getguide'); t('bleibt aus', !(await p.locator('.guides').count())); t('Aus heißt aus, keine Einladung', !(await p.locator('.gsay').count())); t('keine Fehler', !errs.length, errs.join()); await c.close()
}
/** Leerer Schrank geht auf, sagt ehrlich, dass nichts drin ist. Voller Schrank öffnet sich über die Figur. */
const closets = async () => { const c = await browser.newContext({ viewport: { width: 1200, height: 820 } }), p = await c.newPage(); await c.addInitScript(() => { localStorage['moving-sale-guide-v1'] = JSON.stringify({ id: 'bubbles' }); localStorage['moving-sale-stars-v1'] = JSON.stringify({ on: false, hide: [], found: [] }) })
  await c.route('**/data/items.json', r => r.fulfill({ json: items })); await c.route('**/data/sale.json', r => r.fulfill({ json: sale })); await c.route(/\/(photos|cut|full)\//, r => r.fulfill({ path: `public/cut/${pic}` }))
  await p.goto(`${U}#${rooms[1]}`); await p.waitForSelector('.gsay .btn'); is('voller Schrank zuerst', /Let’s open the cabinet! 1 thing inside/.test(await p.locator('.gsay').innerText()), await p.locator('.gsay').innerText()); await p.locator('.gsay .btn').click(); await p.waitForFunction(r => window.__scene.closets[r].to === 1, rooms[1]); is('Figur öffnet den Schrank', true)
  const empty = await p.evaluate(ids => ids.find(i => window.__scene.closets[i] && !window.__scene.closets[i].bare), plan.rooms.filter(r => r.name && !items.some(i => i.room === r.id && i.place === 'closet')).map(r => r.id))
  if (empty) { await p.goto(`${U}#${empty}`); await p.waitForTimeout(600); for (let i = 0; i < 6 && !/opens, too/.test(await p.locator('.gsay').innerText()); i++) await p.locator('.gme').evaluate(e => e.click()); await p.locator('.gsay .btn').click(); await p.waitForFunction(r => window.__scene.closets[r].to === 1, empty); is('leerer Schrank ehrlich', /Nothing in here yet/.test(await p.locator('.gsay').innerText())) } else console.log('kein leerer Schrank mit Türen im Grundriss')
  await c.close() }
const direct = async () => { const c = await browser.newContext(), p = await c.newPage(); await c.route('**/data/items.json', r => r.fulfill({ json: items })); await p.goto(`${U}#item-g0`); await p.waitForSelector('.detail'); is('Direktlink: keine Auswahl im Weg', !(await p.locator('.guides').count())); await p.keyboard.press('Escape'); await p.waitForTimeout(500); is('Direktlink zum Artikel bleibt dort', await p.evaluate(() => location.hash) === '#item-g0' && !(await p.locator('text=Tap a room to step').count())); const q = await c.newPage(); await q.goto(`${U}#${rooms[1]}`); await q.waitForSelector('.gme, .getguide'); await q.waitForTimeout(1500); is('Direktlink zum Raum bleibt dort', await q.evaluate(() => location.hash) === `#${rooms[1]}`); await c.close() }
await Promise.all([run('desk', { viewport: { width: 1200, height: 820 } }), run('phone', { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }), run('ruhig', { viewport: { width: 1000, height: 760 }, reducedMotion: 'reduce' }, false), direct(), closets()].map(p => p.catch(e => is('Lauf', false, e.message.slice(0, 400)))))
await browser.close(); await server.close(); console.log(`Führung: ${ok} von ${ok + bad} bestanden`); process.exit(bad ? 1 : 0)
