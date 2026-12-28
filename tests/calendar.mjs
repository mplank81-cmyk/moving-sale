// Kalenderprogramm mit nachgebauten Google-Diensten gegen echtes PostgreSQL + PostgREST (vorher tests/db.sh ORDNER).
import { createHash, createHmac, randomUUID } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
const B = 'http://127.0.0.1:54330', b64 = x => Buffer.from(JSON.stringify(x)).toString('base64url')
const h0 = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: '00000000-0000-4000-8000-000000000001', role: 'authenticated', exp: 4e9 })}`, seller = `${h0}.${createHmac('sha256', 'test-secret-only-for-local-tests-0123456789').update(h0).digest('base64url')}`
const rpc = async (f, a, t) => { const r = await fetch(`${B}/rpc/${f}`, { method: 'POST', headers: { 'content-type': 'application/json', ...(t ? { authorization: `Bearer ${t}` } : {}) }, body: JSON.stringify(a) }); const x = await r.text(); return x ? JSON.parse(x) : null }
let ok = 0, bad = 0; const is = (t, v, i = '') => { v ? ok++ : bad++; if (!v) console.log('FEHL', t, i) }
class Ev { constructor(c, t, s, e, o) { Object.assign(this, { c, t, s, e, d: o?.description ?? '', tags: {}, writes: 0 }) } getTag(k) { return this.tags[k] ?? null } setTag(k, v) { this.tags[k] = v } deleteEvent() { this.c.ev = this.c.ev.filter(x => x !== this) } getStartTime() { return this.s } getEndTime() { return this.e } setTime(s, e) { this.s = s; this.e = e; this.writes++ } getTitle() { return this.t } setTitle(t) { this.t = t; this.writes++ } setDescription(d) { this.d = d; this.writes++ } addPopupReminder(m) { this.rem = m } }
class Cal { constructor(n) { this.n = n; this.ev = [] } getId() { return this.n } getEvents(a, b) { return this.ev.filter(e => e.e > a && e.s < b) } createEvent(t, s, e, o) { const x = new Ev(this, t, s, e, o); this.ev.push(x); return x } }
const cals = [], props = {}, trig = [], mails = []; let down = false, quota = 100, mailBad = false, noFeed = false
const G = {
  Logger: { log() {} }, LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) },
  CalendarApp: { Color: { ORANGE: 1 }, getCalendarById: i => cals.find(c => c.n === i) ?? null, getOwnedCalendarsByName: n => cals.filter(c => c.n === n), createCalendar: n => { const c = new Cal(n); cals.push(c); return c } },
  PropertiesService: { getScriptProperties: () => ({ getProperty: k => props[k] ?? null, setProperty: (k, v) => { props[k] = v }, getProperties: () => ({ ...props }), setProperties: o => { Object.assign(props, o) }, deleteProperty: k => { delete props[k] } }) },
  Session: { getEffectiveUser: () => ({ getEmail: () => 'konto@example.com' }) }, MailApp: { getRemainingDailyQuota: () => quota, sendEmail: (to, s, t) => { if (mailBad) throw new Error('Mail kaputt'); mails.push({ to, s, t }) } },
  ScriptApp: { getProjectTriggers: () => [...trig], deleteTrigger: t => trig.splice(trig.indexOf(t), 1), newTrigger: f => ({ timeBased: () => ({ everyMinutes: m => ({ create: () => trig.push({ m, getHandlerFunction: () => f }) }) }) }) },
  Utilities: { DigestAlgorithm: { MD5: 1 }, Charset: { UTF_8: 1 }, computeDigest: (_, t) => createHash('md5').update(t).digest(), base64Encode: b => b.toString('base64'), formatDate: (d, z) => { const [a, b] = d.toLocaleString('sv', { timeZone: z }).split(' '); return `${a.split('-').reverse().join('.')}, ${b.slice(0, 5)}` }, parseDate: (s, z) => { const u = new Date(s.replace(' ', 'T') + 'Z'), l = new Date(u.toLocaleString('en-US', { timeZone: z }) + ' UTC'); return new Date(2 * u - l) } },
  UrlFetchApp: { fetch: (u, o) => { if (u.endsWith('items.json')) return { getResponseCode: () => 200, getContentText: () => JSON.stringify([{ id: 'c1', title: 'Oak desk', price: 100 }, { id: 'p1', title: 'Book A', price: 5 }, { id: 'p2', title: 'Book B', price: 4 }]) }; const out = execFileSync('curl', ['-s', '-w', '\n%{http_code}', down || (noFeed && u.endsWith('order_feed')) ? `${B}/rpc/weg` : u.replace('https://x.supabase.co/rest/v1', B), '-H', 'content-type: application/json', '-d', o.payload]).toString(), i = out.lastIndexOf('\n'); return { getResponseCode: () => Number(out.slice(i + 1)), getContentText: () => out.slice(0, i) } } },
}
const code = readFileSync(new URL('../calendar/kalender.gs', import.meta.url), 'utf8').replace('__URL__', 'https://x.supabase.co').replace('__KEY__', 'k').replace('__SECRET__', 'kalender-test').replace('__SITE__', 'https://seite/')
const ctx = vm.createContext({ ...G, Date, JSON, Object, Error, String }); vm.runInContext(code, ctx); const run = f => vm.runInContext(`${f}()`, ctx)
const day = n => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10), a = randomUUID(), b = randomUUID(), S1 = `${day(3)} 09:15`
await rpc('reserve', { p_id: a, p_name: 'Sam Lee', p_phone: '4085550101', p_slot: S1, p_note: 'Bringe Van', p_lines: [{ id: 'c1', price: 100 }, { id: 'c2', price: 30, offer: 20 }] }); await rpc('reserve', { p_id: b, p_name: 'Jo Kim', p_phone: '4085550102', p_slot: '', p_note: '', p_lines: [{ id: 'c3', price: 5 }] })
run('einrichten'); run('einrichten'); const c = cals[0], e = c.ev[0]
is('Ein Kalender, ein Auslöser, auch nach doppeltem Einrichten', cals.length === 1 && trig.length === 1 && trig[0].m === 5); is('Termin ohne Uhrzeit wird nicht eingetragen, kein Doppel', c.ev.length === 1, c.ev.length)
is('Uhrzeit in Kalifornien, 15 Minuten, Erinnerung', e.s.toLocaleString('sv', { timeZone: 'America/Los_Angeles' }).startsWith(S1) && e.e - e.s === 9e5 && e.rem === 30, e.s.toISOString())
is('Titel und Inhalt', e.t === 'Unbestätigt: Sam Lee ($100)' && ['Oak desk (#c1): $100', 'Angebote, noch offen', '#c2): $20', '+14085550101', 'Bringe Van', '#seller'].every(x => e.d.includes(x)), e.t + e.d)
run('abgleichen'); const w = e.writes; run('abgleichen'); is('Ohne Änderung wird nichts neu geschrieben', e.writes === w, e.writes)
c.createEvent('Eigener Termin', new Date(Date.now() + 864e5), new Date(Date.now() + 9e7))
await rpc('seller_order', { p_id: a, p_action: 'confirm' }, seller); await rpc('seller_line', { p_id: a, p_item: 'c2', p_action: 'accept' }, seller); await rpc('seller_slot', { p_id: a, p_slot: `${day(4)} 19:45` }, seller); run('abgleichen')
is('Bestätigt, Angebot angenommen, verschoben', c.ev.length === 2 && e.t === 'Abholung: Sam Lee ($120)' && !e.d.includes('noch offen') && e.s.toLocaleString('sv', { timeZone: 'America/Los_Angeles' }).startsWith(`${day(4)} 19:45`), e.t)
down = true; let err = ''; try { run('abgleichen') } catch (x) { err = x.message } down = false; is('Datenbank weg: Kalender bleibt unverändert', c.ev.length === 2 && err.includes('fehlgeschlagen'), err)
await rpc('cancel_order', { p_id: a }); run('abgleichen'); is('Storniert: Termin gelöscht, eigener bleibt', c.ev.length === 1 && c.ev[0].t === 'Eigener Termin')
// E-Mails
is('Erster Lauf: nur die Testmail, nichts Altes', mails.length === 1 && mails[0].to === 'konto@example.com' && mails[0].s.includes('eingerichtet'), JSON.stringify(mails)); mails.length = 0
const m1 = randomUUID(), m2 = randomUUID(), m3 = randomUUID(), m4 = randomUUID(), R = (id, name, phone, lines, slot = '') => rpc('reserve', { p_id: id, p_name: name, p_phone: phone, p_slot: slot, p_note: '', p_lines: lines })
await R(m1, 'Ann Ray', '4085550111', [{ id: 'p1', price: 4 }, { id: 'p2', price: 3 }], `${day(5)} 10:00`); await R(m2, 'Bo Fox', '+1 (408) 555-0112', [{ id: 'c1', price: 100, offer: 70 }]); run('abgleichen'); run('abgleichen'); run('einrichten')
is('Je Reservierung und Angebot genau eine Mail', mails.length === 2, JSON.stringify(mails)); is('Mail zur Reservierung mit Paketpreis, Summe, Termin', mails[0]?.s === 'Neue Reservierung: Ann Ray, $7' && ['Book A (#p1): $4 (Paketpreis, einzeln $5)', 'Summe: $7', '10:00 Uhr', '+14085550111', '#seller'].every(x => mails[0].t.includes(x)), JSON.stringify(mails[0]))
is('Mail zum Angebot, auch ohne Termin', mails[1]?.s === 'Neues Angebot: Bo Fox, $70' && mails[1].t.includes('$70 statt $100') && mails[1].t.includes('noch offen') && mails[1].t.includes('Telefon: +14085550112') && !mails[1].t.includes('Summe'), JSON.stringify(mails[1])); const ev = c.ev.find(x => x.t.includes('Ann')); is('Kalender zeigt dieselbe Summe', ev?.t === 'Unbestätigt: Ann Ray ($7)', ev?.t)
await rpc('seller_order', { p_id: m1, p_action: 'confirm' }, seller); run('abgleichen'); is('Bestätigen löst keine Mail aus', mails.length === 2); mails.length = 0
await R(m3, 'Cy Low', '4085550113', [{ id: 'q1', price: 9 }]); mailBad = true; let me = ''; try { run('abgleichen') } catch (x) { me = x.message } mailBad = false; run('abgleichen'); is('Senden gescheitert: Fehler sichtbar, nächster Lauf holt nach', me.includes('kaputt') && mails.length === 1, me); mails.length = 0
await R(m4, 'Di Moe', '4085550114', [{ id: 'q2', price: 9 }], `${day(6)} 09:00`); quota = 0; run('abgleichen'); is('Tagesgrenze: wartet', !mails.length); quota = 100; noFeed = true; let nf = ''; try { run('abgleichen') } catch (x) { nf = x.message } noFeed = false
is('Ohne Datenbank-Update: Kalender läuft weiter', nf.includes('fehlgeschlagen') && c.ev.some(x => x.t.includes('Di Moe')), nf); run('abgleichen'); is('Danach kommt die Mail', mails.length === 1); mails.length = 0
const m5 = randomUUID(); await R(m5, 'Ed Zoo', '4085550115', [{ id: 'q3', price: 9 }]); await rpc('cancel_order', { p_id: m5 }); run('abgleichen'); is('Gleich wieder storniert: keine Mail', !mails.length)
run('beenden'); is('Beenden entfernt den Auslöser', !trig.length)
console.log(`${ok} von ${ok + bad} Kalenderprüfungen bestanden`); process.exit(bad ? 1 : 0)
