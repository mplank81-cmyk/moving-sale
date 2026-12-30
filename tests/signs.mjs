// Was ist zu haben? Preisschilder, Wackeln und Hinweise an Schränken.
import { readFileSync } from 'node:fs'
import { chromium } from 'playwright'
import { preview } from 'vite'
const server = await preview({ preview: { port: 4393 }, logLevel: 'silent' }), U = server.resolvedUrls.local[0]
let ok = 0, bad = 0; const is = (n, v, i = '') => { v ? ok++ : bad++; if (!v) console.log('FEHL', n, i) }
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
async function run(name, o) {
  const c = await browser.newContext({ viewport: { width: 1000, height: 640 }, ...o }), p = await c.newPage(), errs = []; p.on('pageerror', e => errs.push(e.message)); await p.route(/supabase/, r => r.fulfill({ json: [] }))
  await p.goto(`${U}#kitchen`); await p.waitForFunction(() => { const i = window.__scene?.info; return i && i.nodes > 0 && i.loaded === i.nodes && !i.busy }, null, { timeout: 30000 }); await p.waitForTimeout(400)
  const s = await p.evaluate(() => { const s = window.__scene, all = [...s.nodes.values()], here = all.filter(n => n.room === 'kitchen' && n.group.visible); return { free: here.filter(n => n.last.item.status === 'available' && !n.last.note).every(n => n.price?.visible), other: all.filter(n => n.last.item.status !== 'available' && n.price).length, far: all.filter(n => n.room !== 'kitchen' && n.price?.visible).length, hints: s.hints.filter(h => h.s.visible).length, n: here.length } })
  is(`${name}: jeder freie Artikel im Raum trägt ein Preisschild`, s.n > 3 && s.free, JSON.stringify(s)); is(`${name}: Verkauftes nicht`, s.other === 0); is(`${name}: andere Räume nicht`, s.far === 0); is(`${name}: Hinweis am Schrank`, s.hints === 1)
  const moved = await p.evaluate(async () => { const s = window.__scene, t0 = performance.now(), hit = new Set(); let most = 0; while (performance.now() - t0 < 9000) { await new Promise(r => requestAnimationFrame(r)); for (const n of s.nodes.values()) { const a = 2 * Math.acos(Math.min(1, Math.abs(n.group.quaternion.w))); if (a > .005) { hit.add(n.id); most = Math.max(most, a) } } if (s.nudge?.h) hit.add('Schrank') } return { hit: [...hit], most } })
  if (o.reducedMotion) is(`${name}: nichts wackelt`, !moved.hit.length, JSON.stringify(moved)); else is(`${name}: nacheinander wackelt etwas, nur leicht`, moved.hit.length >= 2 && moved.most < .14, JSON.stringify(moved))
  const box = await p.locator('.canvas').boundingBox(), at = f => p.evaluate(f), tap = async q => { await p.mouse.click(box.x + q.x, box.y + q.y); await p.waitForTimeout(500) }
  await tap(await at(() => { const s = window.__scene, h = s.hints.find(h => h.s.visible); return s.project(h.s.position.clone()) })); is(`${name}: Hinweis öffnet den Schrank`, await p.locator('.reel').count() === 1); is(`${name}: Hinweis dann weg`, await at(() => !window.__scene.hints.some(h => h.s.visible)))
  await p.goto(`${U}#garage`); await p.waitForFunction(() => { const i = window.__scene.info; return i.room === 'garage' && !i.busy }); await p.waitForTimeout(300)
  // Vom Startblick: Das Schild des teuersten Artikels (E-Bike 102) liegt im Bild und öffnet genau diesen Artikel. Danach jedes weitere Schild im Bild ebenso: Nichts steht davor.
  const tags = await at(() => { const s = window.__scene, c = document.querySelector('.canvas'); return [...s.nodes.values()].filter(n => n.room === 'garage' && n.price?.visible).map(n => ({ id: n.id, ...s.project(n.price.position.clone()) })).filter(q => q.x > 40 && q.y > 20 && q.x < c.clientWidth - 40 && q.y < c.clientHeight - 20) })
  const g = tags.find(t => t.id === '102'); is(`${name}: Schild von 102 liegt im Startblick`, !!g && tags.length > 3, JSON.stringify(tags.map(t => t.id)))
  if (g) { await tap(g); is(`${name}: Preisschild von 102 öffnet 102`, p.url().endsWith('#item-102'), p.url()); const titel = JSON.parse(readFileSync('public/data/items.json')).find(i => i.id === '102').title; is(`${name}: 102 liegt im Rondell vorn, die Kamera bleibt stehen`, await p.locator('.reel .caption strong').textContent() === titel) }
  const wrong = []
  for (const t of tags.filter(t => t.id !== '102')) { await p.goto('about:blank'); await p.goto(`${U}#garage`); await p.waitForFunction(() => { const i = window.__scene?.info; return i && i.room === 'garage' && i.nodes > 0 && i.loaded === i.nodes && !i.busy }, null, { timeout: 30000 }); await p.waitForTimeout(400); const q = await p.evaluate(id => { const s = window.__scene; return s.project([...s.nodes.values()].find(n => n.id === id).price.position.clone()) }, t.id); await tap(q); if (!p.url().endsWith(`#item-${t.id}`)) wrong.push(`${t.id} -> ${p.url().split('#')[1]}`) }
  is(`${name}: jedes Schild im Startblick öffnet seinen Artikel`, !wrong.length, wrong.join(', '))
  is(`${name}: keine Fehler`, !errs.length, errs.join()); await c.close()
}
for (const x of await Promise.allSettled([run('Computer', {}), run('Ruhig', { reducedMotion: 'reduce' })])) if (x.status === 'rejected') { bad++; console.log('FEHL', String(x.reason).slice(0, 400)) }
console.log(`Schilder: ${ok} von ${ok + bad} bestanden`); await browser.close(); await server.close(); process.exit(bad ? 1 : 0)
