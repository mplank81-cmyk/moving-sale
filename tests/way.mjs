// Teil 1: Abholort und Anfahrt vor dem Reservieren.
import { chromium } from 'playwright'
import { noGuide } from './noguide.mjs'
import { preview } from 'vite'
import { mkdirSync, readdirSync } from 'node:fs'
mkdirSync('tests/output', { recursive: true })
const server = await preview({ preview: { port: 4435 }, logLevel: 'silent' }), U = server.resolvedUrls.local[0], pic = readdirSync('public/cut')[0], NEAR = 'Example Ave & Sample St, Testville, CA'
const items = ['Desk', 'Lamp', 'Sofa'].map((title, k) => ({ id: `w${k}`, title, room: 'living', place: 'floor', price: 20, status: k === 2 ? 'sold' : 'available', h: .8, ar: 1, mode: 'cutout' }))
let ok = 0, bad = 0; const is = (n, v, i = '') => { v ? ok++ : bad++; if (!v) console.log('FEHL', n, String(i).slice(0, 500)) }, errs = []
const browser = noGuide(await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }))
async function person(o = {}, extra = {}, hash = '') {
  const c = await browser.newContext({ viewport: { width: 1200, height: 820 }, reducedMotion: 'reduce', ...o }), sale = { title: 'Test', intro: '', area: 'Testville, CA', near: NEAR, lastDay: '2099-01-10', contact: { sms: '+1 555 010 0123' }, payment: ['cash'], daily: [{ from: '10:00', to: '13:00' }], backend: { demo: true }, ...extra }
  await c.route('**/data/items.json', r => r.fulfill({ json: items })); await c.route('**/data/sale.json', r => r.fulfill({ json: sale })); await c.route(/\/(photos|cut|full)\//, r => r.fulfill({ path: `public/cut/${pic}` }))
  const p = await c.newPage(); p.on('pageerror', e => errs.push(e.message)); await p.goto(U + hash); await p.waitForSelector('h1'); return p
}
const link = async l => { const a = l.locator('a', { hasText: 'Check the drive' }); return [await a.getAttribute('href'), await a.getAttribute('target'), await a.getAttribute('rel')].join('|') }, want = t => `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(t)}|_blank|noopener noreferrer`
try {
  for (const [n, o] of [['Computer', {}], ['Handy', { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }]]) {
    const p = await person(o, {}, '#item-w0'), d = p.locator('.detail'); await d.waitFor()
    is(`${n}: Artikel nennt Kreuzung`, (await d.locator('dl').innerText()).includes(`Near ${NEAR}`) && await link(d) === want(NEAR), await d.innerText()); await p.locator('.detail dl').scrollIntoViewIfNeeded(); await p.screenshot({ path: `tests/output/way-artikel-${n}.png` })
    await d.locator('.btn.main').click(); await p.locator('.detail .picked .btn.main').click(); const f = p.locator('form.form'); await f.waitFor()
    is(`${n}: Liste nennt Kreuzung, noch vor dem Termin`, (await f.innerText()).includes(`Near ${NEAR}`) && await link(f) === want(NEAR) && (await f.locator('.place').boundingBox()).y < (await f.locator('.days').boundingBox()).y && (await f.locator('.place').innerText()).includes('after you reserve'), await f.innerText())
    is(`${n}: nichts ragt hinaus`, await p.evaluate(() => { const s = document.querySelector('.sheet'); return s.scrollWidth <= s.clientWidth && document.documentElement.scrollWidth <= innerWidth })); await f.locator('.place').scrollIntoViewIfNeeded(); await p.screenshot({ path: `tests/output/way-liste-${n}.png` }); await p.context().close()
  }
  { const p = await person({}, { near: undefined }, '#item-w0'), d = p.locator('.detail'); await d.waitFor(); is('Ohne Kreuzung steht der Ort da', (await d.locator('dl').innerText()).includes('Testville, CA') && !(await d.innerText()).includes('Near') && await link(d) === want('Testville, CA')); await p.context().close() }
  { const p = await person({}, {}, '#item-w2'); await p.locator('.detail').waitFor(); is('Verkauftes braucht keine Anfahrt', !(await p.locator('.detail a', { hasText: 'drive' }).count())); await p.context().close() }
  is('Keine Seitenfehler', !errs.length, errs)
} catch (e) { bad++; console.log('FEHL Abbruch', e.stack.slice(0, 900)) }
console.log(`Anfahrt: ${ok} von ${ok + bad} bestanden`); await browser.close(); await server.close(); process.exit(bad ? 1 : 0)
