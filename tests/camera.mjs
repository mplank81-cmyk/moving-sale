// Aufruf: node tests/camera.mjs. Kamera auf der Verkäuferseite: neuer Artikel, vorhandener Artikel, Abbruch, kein Netz. Nachgemachte Kamera. Vorher tests/db.sh ORDNER.
import { chromium } from 'playwright'
import { preview } from 'vite'
import { createHmac } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { noGuide } from './noguide.mjs'
const server = await preview({ preview: { port: 4423 }, logLevel: 'silent' }), U = server.resolvedUrls.local[0]
let ok = 0, bad = 0; const is = (n, v, i = '') => { v ? ok++ : bad++; if (!v) console.log('FEHL', n, JSON.stringify(i)?.slice(0, 900)) }
const b64 = x => Buffer.from(JSON.stringify(x)).toString('base64url'), h0 = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: '00000000-0000-4000-8000-000000000001', role: 'authenticated', exp: 4e9 })}`, seller = `${h0}.${createHmac('sha256', 'test-secret-only-for-local-tests-0123456789').update(h0).digest('base64url')}`
const sql = q => execFileSync('psql', ['-qAt', '-h', '127.0.0.1', '-p', '54329', '-U', 'postgres', '-c', q]).toString().trim()
const until = async (f, ms = 20000) => { for (let t = 0; t < ms; t += 200) { if (await f()) return true; await new Promise(r => setTimeout(r, 200)) } return false }
const sale = { title: 'Test', intro: '', area: 'Test', lastDay: '2099-01-10', contact: { sms: '+1 555 010 0123' }, payment: ['cash'], daily: [{ from: '10:00', to: '13:00' }], backend: { url: 'https://test.supabase.co', key: 'k' } }
const browser = noGuide(await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] })), files = new Map(), errs = []; let off = false
try {
  const c = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }); await c.addInitScript(() => Object.defineProperty(navigator, 'webdriver', { get: () => false })); await c.route('**/data/sale.json', r => r.fulfill({ json: sale }))
  await c.route('https://test.supabase.co/**', async r => { const q = r.request(), u = new URL(q.url()), h = q.headers(), name = u.pathname.split('/').pop(); if (u.pathname === '/auth/v1/token') return r.fulfill({ json: { access_token: seller, refresh_token: 'r', expires_in: 3600 } }); if (u.pathname.startsWith('/auth')) return r.fulfill({ json: {} })
    if (u.pathname.startsWith('/storage')) { if (q.method() === 'POST') { if (off) return r.abort(); files.set(name, q.postDataBuffer()); return r.fulfill({ json: {} }) } if (q.method() === 'DELETE') { files.delete(name); return r.fulfill({ json: {} }) } return files.has(name) ? r.fulfill({ contentType: 'image/jpeg', body: files.get(name) }) : r.fulfill({ status: 404 }) }
    const x = await fetch(`http://127.0.0.1:54330${u.pathname.replace('/rest/v1', '')}${u.search}`, { method: q.method(), headers: { 'content-type': 'application/json', ...(h.authorization ? { authorization: h.authorization } : {}) }, body: q.postData() ?? undefined }); return r.fulfill({ status: x.status, contentType: 'application/json', body: await x.text() }) })
  const p = await c.newPage(); p.on('pageerror', e => errs.push(e.message)); await p.goto(U + '#seller'); await p.fill('#email', 'x@example.com'); await p.fill('#pw', 'x'); await p.click('form .btn.main'); await p.locator('.tabs button', { hasText: 'Artikel' }).click()
  const f = p.frameLocator('.camera iframe'), cam = p.locator('.camera'), n = () => +sql("select count(*) from public.item_photos where state = 'added'")
  // Ein Foto machen und annehmen, egal was die Prüfung zum Testbild sagt
  const snap = async () => { await f.locator('#shut:not([disabled])').click(); await f.locator('#keep').click({ timeout: 25000 }) }
  await p.locator('.shoot').click(); await f.locator('.kinds').waitFor(); is('Kamera füllt den Bildschirm', await cam.evaluate(e => { const r = e.getBoundingClientRect(); return r.width === 390 && r.height === 844 })); await p.screenshot({ path: 'tests/output/camera-1.png' })
  await f.locator('#x').click(); is('Schließen ohne Foto', await until(async () => !(await cam.count())) && n() === 0)
  await p.locator('.shoot').click(); await f.locator('.kinds button').first().click(); await snap(); is('Erstes Foto lädt sofort hoch', await until(async () => n() === 1 && files.size === 1)); await p.screenshot({ path: 'tests/output/camera-2.png' })
  is('Kamera läuft weiter', await f.locator('#shut').isVisible()); off = true; await snap(); is('Ohne Netz: Meldung', await until(async () => (await cam.innerText()).includes('Keine Verbindung')))
  await f.locator('#skip').click(); await cam.locator('textarea').waitFor(); is('Fertig erst nach dem Hochladen', await cam.locator('.btn.main').isDisabled()); off = false; await cam.locator('button', { hasText: 'Noch einmal' }).click(); is('Nachgeholt', await until(async () => n() === 2 && (await cam.innerText()).includes('2 Fotos hochgeladen')))
  await cam.locator('textarea').fill('Holzpuzzle, 8 Dollar'); await p.screenshot({ path: 'tests/output/camera-3.png' }); await cam.locator('button', { hasText: 'Nächsten Artikel' }).click(); await f.locator('.kinds').waitFor(); await f.locator('#x').click(); await cam.waitFor({ state: 'detached' })
  is('Text gehört zum Artikel', sql("select count(*) from public.seller_notes n where body = 'Holzpuzzle, 8 Dollar' and item_id ~ '^n[a-z0-9]{7}$' and exists (select 1 from public.item_photos p where p.item_id = n.item_id)") === '1')
  is('In der Liste „Neu fotografiert“', await until(async () => (await p.locator('.fresh').innerText().catch(() => '')).includes('Holzpuzzle')) && await p.locator('.fresh .strip img').count() === 2); await p.locator('.fresh').scrollIntoViewIfNeeded(); await p.waitForTimeout(500); await p.screenshot({ path: 'tests/output/camera-4.png' })
  is('Käufer sehen es nicht', !(await p.locator('.stock').last().innerText()).includes('Holzpuzzle'))
  await p.fill('.find input', '#286'); const li = p.locator('.stock').last().locator('li').first(); await li.locator('.link', { hasText: 'Mit Kamera' }).click(); await f.locator('.kinds button').first().click(); await snap(); await until(() => n() === 3); await f.locator('#x').click(); await cam.locator('.btn.main:not([disabled])').click()
  is('Foto am vorhandenen Artikel', await until(async () => await li.locator('.strip img').count() === 4) && sql("select count(*) from public.item_photos where item_id = '286'") === '1')
  is('Bild klein genug', [...files.values()].every(b => b.length < 2e6 && b[0] === 0xff)); await p.locator('.fresh .btn', { hasText: 'Löschen' }).click(); await p.locator('.fresh .btn', { hasText: 'Alle Fotos' }).click(); is('Neuer Artikel gelöscht', await until(async () => !(await p.locator('.fresh').count()) && files.size === 1 && n() === 1 && sql('select count(*) from public.seller_notes') === '0'))
  const alone = await c.newPage(); await alone.goto(U + 'kamera/index.html'); is('Allein geöffnet: Fotos bleiben auf dem Handy', (await alone.locator('.foot').innerText()).includes('stay on this phone') && !(await alone.locator('#x').count()))
  is('Keine Fehler', !errs.length, errs)
} catch (e) { is('Abbruch', false, e.message) } finally { await browser.close(); await server.close() }
console.log(`Kamera: ${ok} von ${ok + bad} bestanden`); process.exit(bad ? 1 : 0)
