// US-Telefonnummer, von der Eingabe bis zur Verkäuferseite. Vorher tests/db.sh ORDNER. "vorher": Datenbank noch ohne Update.
import { DAY } from './day.mjs'
import { chromium } from 'playwright'
import { noGuide } from './noguide.mjs'
import { preview } from 'vite'
import { createHmac } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { mkdirSync, readdirSync } from 'node:fs'
mkdirSync('tests/output', { recursive: true })
const before = process.argv[2] === 'vorher', server = await preview({ preview: { port: 4398 }, logLevel: 'silent' }), U = server.resolvedUrls.local[0], pic = readdirSync('public/cut')[0]
const items = ['Desk', 'Lamp', 'Sofa', 'Bike'].map((title, k) => ({ id: `p${k}`, title, room: 'living', place: 'floor', price: 50, status: 'available', h: .8, ar: 1, mode: 'cutout' }))
const sale = { title: 'Test', intro: '', area: 'Test', lastDay: '2099-01-10', contact: { sms: '+1 555 010 0123' }, payment: ['cash'], pickup: [{ date: DAY, from: '10:00', to: '13:00' }], backend: { url: 'https://test.supabase.co', key: 'k' } }
let ok = 0, bad = 0; const is = (n, v, i = '') => { v ? ok++ : bad++; if (!v) console.log('FEHL', n, String(i).slice(0, 400)) }, errs = [], sent = []
const b64 = x => Buffer.from(JSON.stringify(x)).toString('base64url'), h0 = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: '00000000-0000-4000-8000-000000000001', role: 'authenticated', exp: 4e9 })}`, jwt = `${h0}.${createHmac('sha256', 'test-secret-only-for-local-tests-0123456789').update(h0).digest('base64url')}`
const sql = q => execFileSync('psql', ['-qAt', '-h', '127.0.0.1', '-p', '54329', '-U', 'postgres', '-c', q]).toString().trim()
const browser = noGuide(await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }))
async function person(o, hash = '') {
  const c = await browser.newContext({ reducedMotion: 'reduce', ...o })
  await c.route('**/data/items.json', r => r.fulfill({ json: items })); await c.route('**/data/sale.json', r => r.fulfill({ json: sale })); await c.route(/\/(photos|cut)\//, r => r.fulfill({ path: `public/cut/${pic}` }))
  await c.route('https://test.supabase.co/**', async r => {
    const q = r.request(), u = new URL(q.url()), h = q.headers(); if (u.pathname === '/auth/v1/token') return r.fulfill({ json: { access_token: jwt, refresh_token: 'r', expires_in: 3600 } })
    if (u.pathname.endsWith('/reserve')) sent.push(q.postDataJSON().p_phone)
    const x = await fetch(`http://127.0.0.1:54330${u.pathname.replace('/rest/v1', '')}${u.search}`, { method: q.method(), headers: { 'content-type': 'application/json', ...(h.authorization ? { authorization: h.authorization } : {}) }, body: q.postData() ?? undefined })
    return r.fulfill({ status: x.status, contentType: 'application/json', body: await x.text() })
  })
  const p = await c.newPage(); p.on('pageerror', e => errs.push(e.message)); await p.goto(U + hash); await p.waitForSelector('h1'); await p.waitForTimeout(500); return p
}
const list = p => p.click('header .btn.note'), shut = p => p.click('dialog [aria-label=Close]'), err = p => p.locator('form.form .err').textContent()
const add = async (p, t, offer) => { await p.locator('.grid button', { hasText: t }).click(); if (offer) { await p.fill('#offer', offer); await p.click('text=Stick it on') } else await p.locator('.detail .btn.main').click(); await p.waitForSelector('.detail .picked') }
const send = async p => { await p.locator('form.form .btn.main').click(); await p.waitForFunction(() => !document.querySelector('form.form .btn.main')?.disabled) }
/** Legt den Artikel auf die Liste, falls sie noch leer ist, und schickt ab. */
async function buy(p, title, name, raw, want) { if (await p.locator('header .btn.note b').innerText() === '0') await add(p, title); await list(p); await p.fill('#name', name); await p.fill('#phone', raw); await p.check('#sure'); await send(p); is(`${title}: ${raw} kommt als ${want} an`, sent.at(-1) === `+${want}` && sql(`select phone from public.orders where name = '${name}'`) === want, `${sent.at(-1)} ${await p.locator('dialog').innerText()}`) }
try {
  sql('delete from public.orders; delete from public.holds; delete from public.carts; delete from public.bids')
  const p = await person({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })
  await add(p, 'Desk'); await list(p); is('+1 steht fest davor, mit Hinweis, ohne Auswahl', (await p.locator('.tel').innerText()).trim() === '+1' && (await p.locator('dialog').innerText()).includes('US numbers only') && !(await p.locator('dialog select').count()))
  const f = await p.evaluate(() => { const i = document.querySelector('#phone'), b = i.getBoundingClientRect(), s = document.querySelector('.tel span').getBoundingClientRect(); return { h: b.height, over: b.right > innerWidth, clear: parseFloat(getComputedStyle(i).paddingLeft) + b.left >= s.right + 4, font: parseFloat(getComputedStyle(i).fontSize), t: [i.type, i.inputMode, i.autocomplete, i.required].join() } })
  is('Handy: gut antippbar, Zahlentastatur, Autofill', f.h >= 44 && !f.over && f.clear && f.font >= 16 && f.t === 'tel,tel,tel-national,true', JSON.stringify(f))
  await p.fill('#name', 'Ann'); await p.check('#sure')
  for (const [raw, msg] of [['', 'enter your phone number'], ['408 555 01', '10 digits'], ['108 555 0123', '10 digits'], ['408 155 0123', '10 digits'], ['0171 1234567', '10 digits'], ['+49 171 1234567', 'only text US phone numbers'], ['0049 171 1234567', 'only text US phone numbers'], ['+52 55 1234 5678', 'only text US phone numbers']]) { await p.fill('#phone', raw); await send(p); is(`Abgelehnt mit klarer Meldung: ${raw}`, (await err(p)).includes(msg) && !sent.length && await p.locator('#phone').inputValue() === raw, await err(p)) }
  await p.locator('.tel').scrollIntoViewIfNeeded(); await p.screenshot({ path: 'tests/output/phone-error.png' })
  await p.fill('#phone', '+1 (408) 555-0121'); await p.locator('#name').focus(); is('Mitkopiertes +1 steht nicht doppelt', await p.locator('#phone').inputValue() === '4085550121', await p.locator('#phone').inputValue())
  await shut(p); await buy(p, 'Desk', 'Ann Berg', '1-408-555-0121', '14085550121'); is('Bestätigung nennt die Nummer', (await p.locator('dialog .order').innerText()).includes('We text you at (408) 555-0121'), await p.locator('dialog .order').innerText())
  await shut(p); await add(p, 'Lamp', '30'); await buy(p, 'Lamp', 'Luz Mora', '+1 408 555 0122', '14085550122'); await shut(p)
  const d = await person({ viewport: { width: 1200, height: 820 } }); await buy(d, 'Sofa', 'Sam Lee', '(408) 555-0123', '14085550123')
  const s = await person({ viewport: { width: 1200, height: 820 } }, '#seller'); await s.fill('#email', 'x@example.com'); await s.fill('#pw', 'x'); await s.click('form .btn.main'); await s.waitForSelector('.card')
  for (const [n, t] of [['Ann Berg', '14085550121'], ['Luz Mora', '14085550122'], ['Sam Lee', '14085550123']]) { const c = s.locator('.card', { hasText: n }); is(`Verkäuferseite und SMS-Link: ${n}`, (await c.innerText()).includes(`+${t}`) && (await c.locator('a[href^="tel:"]').getAttribute('href')) === `tel:+${t}` && (await c.locator('a[href^="sms:"]').getAttribute('href')).startsWith(`sms:+${t}?`), await c.innerText()) }
} catch (e) { is('Testlauf', false, e.message) }
is('Keine Skriptfehler', !errs.length, errs.join()); await browser.close(); await server.close(); console.log(`Telefon${before ? ' (vor dem Update)' : ''}: ${ok} von ${ok + bad} bestanden`); process.exit(bad ? 1 : 0)
