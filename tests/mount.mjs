// Artikel an einer Halterung (mount), mit dem heutigen Foto und einem gezeichneten Rad genau von der Seite.
import { chromium } from 'playwright'
import { noGuide } from './noguide.mjs'
import { preview } from 'vite'
import { mkdirSync, readFileSync } from 'node:fs'
mkdirSync('tests/output', { recursive: true })
const server = await preview({ preview: { port: 4397 }, logLevel: 'silent' }), U = server.resolvedUrls.local[0], all = JSON.parse(readFileSync('public/data/items.json')).filter(i => i.credit || Number(i.id) < 105).map(i => (i.drawn ? { ...i, ar: 1.6 } : i)), bike = all.find(i => i.mount), plan = JSON.parse(readFileSync('public/data/plan.json'))
const sale = { title: 'Test', intro: '', area: 'Test', lastDay: '2099-01-10', contact: {}, payment: ['cash'], daily: [{ from: '09:00', to: '12:00' }], backend: { demo: true } }
const side = `<svg xmlns="http://www.w3.org/2000/svg" width="1020" height="600" fill="none" stroke="#7fae8c" stroke-width="22"><g stroke="#222" stroke-width="24"><circle cx="190" cy="410" r="175"/><circle cx="830" cy="410" r="175"/><path d="M700 40h130M755 40v90M270 60h-90q-60 60 10 90"/></g><path d="M190 410 280 90M290 150 745 140M300 190 540 420M745 130 690 420H540M690 420h140L745 170"/></svg>`
let ok = 0, bad = 0; const is = (n, v, i = '') => { v ? ok++ : bad++; if (!v) console.log('FEHL', n, i) }
const browser = noGuide(await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }))
async function look(name, o, change = {}, photo) {
  const c = await browser.newContext({ reducedMotion: 'reduce', ...o }), items = all.map(i => (i.id === bike.id ? { ...i, ...change } : i)), errs = []
  await c.route('**/data/items.json', r => r.fulfill({ json: items })); await c.route('**/data/sale.json', r => r.fulfill({ json: sale }))
  // Ohne feste Plätze, Modelle und festen Startblick aus dem Grundriss: Hier geht es um die Halterung für Fotos.
  await c.route('**/data/plan.json', r => r.fulfill({ json: { rooms: plan.rooms.map(({ view, ...r }) => r) } }))
  if (photo) await c.route(`**/cut/${bike.id}.webp`, r => r.fulfill({ contentType: 'image/svg+xml', body: photo }))
  const p = await c.newPage(); p.on('pageerror', e => errs.push(e.message)); await p.goto(`${U}#${bike.room}`)
  const ready = () => p.waitForFunction(() => { const i = window.__scene?.info; return i && i.nodes > 0 && i.loaded === i.nodes }, null, { timeout: 20000 }).then(() => p.waitForTimeout(400))
  const state = () => p.evaluate(id => { const s = window.__scene, n = [...s.nodes.values()].find(x => x.id === id), at = [-1, 1].flatMap(x => [-1, 1].map(y => s.project(n.group.position.clone().add({ x: x * n.size.x / 2, y: y * n.size.y / 2, z: 0 })))), b = s.host; return { inView: at.every(q => q.x >= 0 && q.x <= b.clientWidth && q.y >= 0 && q.y <= b.clientHeight), share: (at[2].x - at[0].x) / b.clientWidth, top: n.group.position.y + n.size.y / 2, kind: n.placed.spot.kind, tag: n.face.getObjectByName('tag')?.userData.t ?? '', ratio: n.size.x / n.size.y } }, bike.id)
  const tap = async () => { const q = await p.evaluate(id => window.__scene.screenPos(id), bike.id), b = await p.locator('.canvas').boundingBox(); await p.mouse.click(b.x + q.x, b.y + q.y); await p.waitForTimeout(400) }
  const shot = async x => p.screenshot({ path: `tests/output/mount-${name}-${x}.png` })
  await ready(); let s = await state(); await shot('raum')
  is(`${name}: hängt und ist beim Betreten ganz im Bild`, s.kind === 'wall' && s.inView && s.share > .15, JSON.stringify(s))
  const low = await p.evaluate(id => { const s = window.__scene, n = [...s.nodes.values()].find(x => x.room === s.room.id && x.id !== id && x.placed.spot.kind === 'floor'), c = s.r.domElement.getBoundingClientRect(), z = document.querySelector('.zoom').getBoundingClientRect(), e = n.face, at = [-1, 1].flatMap(x => [0, 1].map(y => { const q = s.project(e.localToWorld(n.group.position.clone().set(x * n.size.x / 2, y * n.size.y, 0))); return { x: c.left + q.x, y: c.top + q.y } })); return { inView: at.every(q => q.x >= c.left && q.x <= c.right && q.y >= c.top && q.y <= c.bottom), free: !(Math.max(...at.map(q => q.x)) > z.left && Math.max(...at.map(q => q.y)) > z.top), roll: Math.abs(at[2].y - at[0].y) / Math.abs(at[2].x - at[0].x) } }, bike.id)
  is(`${name}: was darunter steht, ist ganz zu sehen, gerade und nicht vom Knopf verdeckt`, low.inView && low.free && low.roll < .2, JSON.stringify(low))
  if (change.status === 'sold') is(`${name}: verkauft`, s.tag === 'sold', s.tag)
  await tap(); is(`${name}: Klick im Raum öffnet die Artikelkarte`, p.url().endsWith(`#item-${bike.id}`) && await p.locator('.detail').isVisible(), p.url())
  // Im Raum angetippt bleibt die Kamera stehen, der Artikel liegt im Rondell vorn (view.mjs). Heran fährt sie bei Links und aus der Liste.
  is(`${name}: im Rondell vorn`, await p.locator('.reel .caption strong').textContent() === bike.title); await p.evaluate(r => { location.hash = r }, bike.room); await p.waitForTimeout(400); await p.evaluate(i => { location.hash = `item-${i}` }, bike.id); await p.waitForTimeout(500)
  s = await state(); is(`${name}: groß und ganz im Bild`, s.inView && s.share > .5, JSON.stringify(s))
  if (!change.status) { await p.fill('#offer', '3000'); await p.click('text=Stick it on'); await p.waitForTimeout(500); s = await state(); is(`${name}: Zettel am Artikel`, s.tag.startsWith('n:$3,000'), s.tag) }
  await shot('artikel')
  await p.evaluate(() => { location.hash = '' }); await p.waitForTimeout(500); s = await state(); await shot('wohnung'); is(`${name}: Übersicht, bleibt vor der Wand`, s.top <= 1.5 && s.inView, JSON.stringify(s))
  await tap(); is(`${name}: Klick in der Übersicht`, p.url().endsWith(`#item-${bike.id}`), p.url()); is(`${name}: keine Fehler`, !errs.length, errs.join()); await c.close()
}
const desk = { viewport: { width: 1360, height: 860 } }, phone = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }
await Promise.all([look('desk', desk), look('phone', phone), look('sold', desk, { status: 'sold' }), look('side', desk, { ar: 1.7 }, side), look('side-phone', phone, { ar: 1.7 }, side)].map(p => p.catch(e => is('Lauf', false, e.message.slice(0, 300)))))
await browser.close(); await server.close(); console.log(`Halterung: ${ok} von ${ok + bad} bestanden`); process.exit(bad ? 1 : 0)
