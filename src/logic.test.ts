import { keyAt, loginAt } from './keys'
import { GONE, MOVE, edited, endMark, lastDayOf, fromDay, fromMark, hiddenPics, picsOf, removed, upcoming } from './pics'
import { badDay, badEnd } from './From'
import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, test } from 'vitest'
import { compose, dayName, dayParts, daysLeft, links, matches, parseOffer, pickupDays, saleDay, slotText } from './message'
import { offered } from './deals'
import { arrange, displaySize, type RoomSpots } from './placement'
import { WALL_T, spotsOf, type Fixture } from './fixtures'
import { mergeOrders, type Own } from './memory'
import type { Item } from './types'
import type { Edit } from './pics'
import { DAY_END, SHUT, changeOf, changed, clockAt, isShut, shutBlock, shutMark, shutSlots, type Block } from './times'

/** Uhrzeit in Kalifornien. */
const la = (s: string) => new Date(`${s}:00-08:00`)
const it = (id: string, o: Partial<Item> = {}): Item => ({ id, title: `Item ${id}`, room: 'r', place: 'floor', price: 20, status: 'available', h: .8, ar: 1, mode: 'cutout', ...o })
const room: RoomSpots = { w: 4, d: 4, floorFrom: 1, spots: [{ x: 1, y: 1, z: .3, maxW: .5, maxH: .5, kind: 'surface' }, { x: 2, y: 1.6, z: .1, maxW: .8, maxH: .8, kind: 'wall' }] }

describe('Angebot', () => {
  test('gültig', () => { expect(parseOffer('$15', 20)).toEqual({ ok: true, offer: 15 }); expect(parseOffer('1,200', 2000)).toEqual({ ok: true, offer: 1200 }) })
  test('gleich oder höher wird zum Listenpreis', () => expect(parseOffer('25', 20)).toEqual({ ok: true }))
  test('ungültig', () => { for (const x of ['', '0', '-5', '12.50', 'abc', '1e9']) expect(parseOffer(x, 20).ok, x).toBe(false) })
})
describe('Nachricht', () => {
  const items = [it('01', { title: 'Lamp & shade' }), it('02', { price: 40 }), it('03', { status: 'sold' })]
  const text = compose([{ id: '01' }, { id: '02', offer: 30 }, { id: '03' }, { id: 'weg' }], items, { name: 'Sam', slot: 'Sat 10 am' })
  test('Inhalt und Summe ohne Verkauftes', () => {
    expect(text).toContain('#01 Lamp & shade: $20'); expect(text).toContain('my offer $30 (listed $40)'); expect(text).toContain('Total: $50')
    expect(text).not.toContain('#03'); expect(text).toContain('Name: Sam')
  })
  test('Links sind vollständig kodiert', () => {
    const l = links({ sms: '+1 (555) 010-0123', whatsapp: '+1 555 010 0123', email: 'a@example.com' }, text)
    expect(l.sms).toMatch(/^sms:\+15550100123\?&body=/); expect(l.whatsapp).toMatch(/^https:\/\/wa\.me\/15550100123\?text=/)
    expect(decodeURIComponent(l.whatsapp!.split('text=')[1]!)).toBe(text); expect(l.email).toContain('%26')
    expect(links({}, text)).toEqual({ sms: null, whatsapp: null, email: null })
  })
  test('Tage', () => { expect(daysLeft('2027-01-10', la('2026-12-27T23:59'))).toBe(14); expect(daysLeft('2027-01-10', la('2027-01-11T00:00'))).toBe(-1) })
})
test('Abholzeiten: einzelne Tage, ohne Vergangenes und Volles', () => {
  const d = pickupDays({ lastDay: '2027-01-10', pickup: [{ date: '2027-01-03', from: '11:30', to: '13:00', full: ['12:00'] }, { date: '2027-01-02', from: '10:00', to: '11:00' }, { date: '2027-01-01', from: '10:00', to: '11:00' }] }, [], la('2027-01-02T10:00'))
  expect(d.map(x => [x.weekday, x.day, x.times.map(t => t.label)])).toEqual([['Sat', 'Jan 2', ['10:30 am']], ['Sun', 'Jan 3', ['11:30 am', '12:30 pm']]])
  expect(slotText(d, '2027-01-03 12:30')).toBe('Sun, Jan 3, 12:30 pm'); expect(slotText(d, '2027-01-03 12:00')).toBe('')
})
test('Abholzeiten: täglich 9–12 und 14–20 Uhr im Viertelstundentakt', () => {
  expect(pickupDays({ lastDay: '2027-01-02', pickup: [{ date: '2027-01-02', from: '10:00', to: '11:00' }, { date: '2027-01-03', from: '10:00', to: '11:00' }] }, [], la('2027-01-01T10:00')).map(x => x.date)).toEqual(['2027-01-02'])
  const s = { lastDay: '2027-01-02', daily: [{ from: '09:00', to: '12:00' }, { from: '14:00', to: '20:00' }], step: 15, notice: 60 }
  const d = pickupDays(s, ['2027-01-01 09:15'], la('2026-12-31T18:20'))
  expect(d.map(x => x.date)).toEqual(['2026-12-31', '2027-01-01', '2027-01-02']) // über den Jahreswechsel
  expect(d[0]!.times.map(t => t.label)).toEqual(['7:30 pm', '7:45 pm']) // eine Stunde Vorlauf
  expect(d[1]!.times).toHaveLength(35); expect(d[2]!.times).toHaveLength(36); expect(d[2]!.times.map(t => t.id.slice(11))).not.toContain('12:00'); expect(d[2]!.times.at(-1)!.id).toBe('2027-01-02 19:45')
  expect(dayParts(d[2]!).map(p => [p.name, p.times.length])).toEqual([['Morning', 12], ['Afternoon', 12], ['Evening', 12]])
  expect(pickupDays({ ...s, closed: ['2027-01-01'] }, [], la('2027-01-01T00:00')).map(x => x.date)).toEqual(['2027-01-02']); expect(pickupDays(s, [], la('2027-01-05T00:00'))).toEqual([])
})
test('Es zählt die Uhr in Kalifornien, nicht die des Geräts', () => {
  const s = { lastDay: '2027-01-02', daily: [{ from: '09:00', to: '10:00' }] }, now = new Date('2027-01-02T07:30:00Z') // dort noch der 1. Januar, 23:30 Uhr
  expect(daysLeft('2027-01-02', now)).toBe(1); expect(pickupDays(s, [], now).map(d => d.date)).toEqual(['2027-01-02']); expect(pickupDays(s, [], new Date('2027-01-02T17:10:00Z'))[0]!.times.map(t => t.id)).toEqual(['2027-01-02 09:30'])
})
test('Zwei Tabs: Reservierungen gehen nicht verloren', () => {
  const o = (id: string, x: Partial<Own> = {}): Own => ({ id, code: id, slot: '', name: '', lines: [], ...x }), ids = (a: Own[]) => a.map(x => x.id).join()
  expect(ids(mergeOrders([], [o('b')], [o('a')]))).toBe('a,b'); expect(ids(mergeOrders([o('a')], [], [o('a'), o('c')]))).toBe('c'); expect(ids(mergeOrders([o('a')], [o('a'), o('b')], []))).toBe('b')
  expect(mergeOrders([o('a', { unsure: true })], [o('a', { unsure: true })], [o('a')])[0]!.unsure).toBeUndefined()
})
test('update.sql enthält genau die Funktionen aus setup.sql', () => {
  const read = (f: string) => readFileSync(new URL(`../supabase/${f}`, import.meta.url), 'utf8'), all = read('setup.sql').split('\n').filter(l => !/^ .*busy_slots where slot = v_slot/.test(l)).join('\n') /* kommt erst mit update-6.sql */, parts = read('update.sql').match(/create or replace function[\s\S]*?\n(end )?\$\$;/g)!
  expect(parts).toHaveLength(16); for (const p of parts) expect(all).toContain(p); expect(read('update.sql')).not.toMatch(/drop |truncate|(into|update|from|table) public\.sellers\s*(\(|set|;)|alter table (?!public\.\w+ (add column if not exists|enable row level security))/i)
})
test('update-2.sql steht genauso in setup.sql und ändert nichts Bestehendes', () => {
  const read = (f: string) => readFileSync(new URL(`../supabase/${f}`, import.meta.url), 'utf8'), two = read('update-2.sql'), block = two.slice(two.indexOf('-- Zusammenarbeit der Verkäufer'), two.indexOf('notify pgrst'))
  expect(block.length).toBeGreaterThan(4000); expect(read('setup.sql')).toContain(block)
  expect(two.replace(/drop policy if exists \w+_read on public\.(seller_notes|review_cards|claude_request);/g, '')).not.toMatch(/\bdrop (?!.*zurücknehmen)|truncate|public\.(sellers|orders|order_lines|holds|slots|carts|bids|calendar_keys)\b/i)
})
test('update-3.sql steht genauso in setup.sql und ändert nichts Bestehendes', () => {
  const read = (f: string) => readFileSync(new URL(`../supabase/${f}`, import.meta.url), 'utf8'), three = read('update-3.sql'), block = three.slice(three.indexOf('-- Andere Besucher als'), three.indexOf('notify pgrst'))
  expect(block.length).toBeGreaterThan(3000); expect(read('setup.sql')).toContain(block)
  expect(three).not.toMatch(/\bdrop table|truncate|public\.(sellers|orders|order_lines|holds|slots|carts|bids|calendar_keys)\b/i)
})
test('update-4.sql steht genauso in setup.sql und ändert nichts Bestehendes', () => {
  const read = (f: string) => readFileSync(new URL(`../supabase/${f}`, import.meta.url), 'utf8'), four = read('update-4.sql'), block = four.slice(four.indexOf('-- Reihenfolge der Fotos'), four.indexOf('notify pgrst'))
  expect(block.length).toBeGreaterThan(1200); expect(read('setup.sql')).toContain(block); expect(four).not.toMatch(/\bdrop table|truncate|public\.(sellers|orders|order_lines|holds|slots|carts|bids|calendar_keys|item_photos)\b/i)
})
test('update-5.sql steht genauso in setup.sql, ändert nichts Bestehendes und enthält keine Adresse', () => {
  const read = (f: string) => readFileSync(new URL(`../supabase/${f}`, import.meta.url), 'utf8'), five = read('update-5.sql'), block = five.slice(five.indexOf('-- Abholadresse, höchstens'), five.indexOf('notify pgrst'))
  expect(block.length).toBeGreaterThan(1500); expect(read('setup.sql')).toContain(block); expect(five).not.toMatch(/\bdrop |truncate|(insert into|update|delete from|alter table) public\.(sellers|orders|order_lines|holds|slots|carts|bids|calendar_keys|item_photos|item_order)\b/i)
})
test('update-6.sql steht genauso in setup.sql und ändert nichts Bestehendes', () => {
  const read = (f: string) => readFileSync(new URL(`../supabase/${f}`, import.meta.url), 'utf8'), six = read('update-6.sql'), at = six.indexOf('create or replace function public.reserve('), block = six.slice(six.indexOf('-- Zeiten, zu denen'), six.indexOf('-- Wie bisher, neu ist nur')), fn = six.slice(at, six.indexOf('notify pgrst')).trim()
  expect(block.length).toBeGreaterThan(2000); expect(read('setup.sql')).toContain(block); expect(fn.length).toBeGreaterThan(4000); expect(read('setup.sql')).toContain(fn)
  // reserve() unterscheidet sich von der bisherigen Fassung nur in der einen Prüfung.
  expect(read('update.sql')).toContain(fn.split('\n').filter(l => !l.includes('busy_slots')).join('\n'))
  expect(six.replace(fn, '').replace('drop function if exists public.busy_set(text, text[]);', '')).not.toMatch(/\bdrop |truncate|(insert into|update|delete from|alter table) public\.(sellers|orders|order_lines|holds|slots|carts|bids|calendar_keys|item_photos|item_order|pickup_address)\b/i)
})
describe('Gesperrte Abholzeiten', () => {
  const B = (from: number, to: number, day = '2027-01-05') => ({ day, from, to }), marks = (b: Block[]) => b.map(shutMark).sort(), rows = (...b: Block[]): Edit[] => b.map(x => ({ item_id: SHUT, photo: shutMark(x), state: 'hidden' }))
  test('Markierung passt in die Datenbank und liest sich zurück', () => {
    expect(shutMark(B(600, 720))).toBe('zu27010510001200'); expect(shutMark(B(0, DAY_END))).toBe('zu27010500002400'); for (const b of [B(0, DAY_END), B(615, 630)]) { expect(shutMark(b)).toMatch(/^[a-z0-9]{1,16}$/); expect(shutBlock(shutMark(b))).toEqual(b) }
    for (const x of ['zu27010512001000', 'zu27023110001200', 'zu27010500002415', 'zu2701051000', 'ab20270105', 'zu27010510601200']) expect(shutBlock(x)).toBeNull()
  })
  test('gesperrte Zeiten im Viertelstundentakt, fremde Zeilen zählen nicht', () => { expect(shutSlots(rows(B(600, 645), B(630, 660)))).toEqual(['2027-01-05 10:00', '2027-01-05 10:15', '2027-01-05 10:30', '2027-01-05 10:45']); expect(shutSlots([{ item_id: 'a1', photo: 'zu27010510001200', state: 'hidden' }])).toEqual([]); expect(shutSlots(null)).toEqual([]) })
  test('sperren und freigeben', () => {
    expect(changeOf([B(600, 615), B(700, 715, '2027-01-06')], B(0, DAY_END), true)).toEqual({ add: [B(0, DAY_END)], drop: [B(600, 615)] }); expect(changeOf([B(0, DAY_END)], B(600, 615), true)).toEqual({ add: [], drop: [] })
    expect(marks(changed([B(0, DAY_END)], B(600, 615), false))).toEqual(marks([B(0, 600), B(615, DAY_END)])); expect(changed(changed([], B(600, 720), true), B(0, DAY_END), false)).toEqual([]); expect(changed([B(600, 720), B(600, 660)], B(630, 720), false)).toEqual([B(600, 630)])
  })
  test('zufällig viele Tipps: immer genau das Gewünschte', () => { let seed = 5; const r = (n: number) => (seed = seed * 48271 % 2147483647) % n; for (let k = 0; k < 60; k++) { let b: Block[] = []; const want = new Set<number>(); for (let j = 0; j < 25; j++) { const from = r(90) * 15, to = from + (1 + r(6)) * 15, on = r(2) === 0; b = changed(b, B(from, to), on); for (let m = from; m < to; m += 15) if (on) want.add(m); else want.delete(m) } for (let m = 0; m < 1440; m += 15) expect(isShut(b, `2027-01-05 ${clockAt(m)}`)).toBe(want.has(m)) } })
  test('stört Fotos, Artikel und den letzten Tag nicht', () => { const e = rows(B(600, 720)), i = [{ id: 'a1', title: 'A', room: 'r', place: 'floor', price: 1, status: 'available', h: 1, ar: 1, mode: 'cutout' }] as Item[]; expect(edited(i, e, '2027-01-02')).toEqual(i); expect(removed(e).size).toBe(0); expect(upcoming(e, '2027-01-02').size).toBe(0); expect(lastDayOf(e, '2027-01-10')).toBe('2027-01-10'); expect(hiddenPics(e, SHUT)).toEqual([]) })
})
const TODAY = '2027-01-02'
describe('Letzter Verkaufstag', () => {
  const m = (photo: string, item_id = 'umzug') => ({ item_id, photo, state: 'hidden' as const }), cases = [[], [m('ende20270115')], [m('ende20270115'), m('ende20270108')], [m('ende20270108'), m('ende20270231'), m('ende2027011'), m('ab20270120')], [m('ende20270115', '105')], [{ ...m('ende20270115'), state: 'added' as const }]]
  test('zuletzt gesetzt gilt, Unsinn zählt nicht, sonst sale.json', () => { expect(cases.map(c => lastDayOf(c, '2027-01-10'))).toEqual(['2027-01-10', '2027-01-15', '2027-01-08', '2027-01-08', '2027-01-10', '2027-01-10']); expect(lastDayOf(null, '2027-01-10')).toBe('2027-01-10') })
  test('Seite und Worker rechnen gleich', async () => { const f = new URL('../live/end.mjs', import.meta.url); if (!existsSync(f)) return // fehlt in der öffentlichen Kopie
    const { lastDay: workerDay } = await import(/* @vite-ignore */ f.href) as { lastDay: typeof lastDayOf }; for (const c of cases) expect(workerDay(c, '2027-01-10')).toBe(lastDayOf(c, '2027-01-10')) })
  test('nie Foto, Artikel oder „verfügbar ab“', () => { const i = it('7'), e = [m('ende20270115'), m('ende20270115', '7')]; expect(edited([i], e, TODAY)[0]).toBe(i); expect(upcoming(e, TODAY).size).toBe(0); expect(hiddenPics(e, '7')).toEqual([]); expect(/^[a-z0-9]{1,16}$/.test(endMark('2027-01-15')) && /^[a-z0-9]{1,12}$/.test(MOVE)).toBe(true) })
  test('erlaubt: heute bis 44 Tage voraus', () => { for (const d of ['2027-01-02', '2027-02-15']) expect(badEnd(d, TODAY)).toBeNull(); for (const d of ['2027-01-01', '2027-02-16', '', '2027-02-30']) expect(badEnd(d, TODAY)).toBeTruthy() })
})
describe('Verfügbar ab', () => {
  const m = (item_id: string, photo: string) => ({ item_id, photo, state: 'hidden' as const })
  test('Markierung: hin und zurück, Unsinn zählt nicht', () => {
    expect(fromMark('2027-01-05')).toBe('ab20270105'); expect(fromDay('ab20270105')).toBe('2027-01-05'); expect(/^[a-z0-9]{1,16}$/.test(fromMark('2027-01-05'))).toBe(true); for (const p of ['ab20270231', 'ab20271301', 'ab2027010', 'geloescht', '105', 'xab20270105', 'ab20270105b']) expect(fromDay(p)).toBeNull()
  })
  test('gilt bis zum Vortag, am Tag selbst ist alles normal, der spätere Tag gewinnt', () => {
    const e = [m('7', 'ab20270105'), m('8', 'ab20270104'), m('8', 'ab20270106')]; expect([...upcoming(e, '2027-01-04')]).toEqual([['7', '2027-01-05'], ['8', '2027-01-06']]); expect([...upcoming(e, '2027-01-05')]).toEqual([['8', '2027-01-06']]); expect(upcoming(e, '2027-01-06').size).toBe(0); expect(upcoming(null, TODAY).size).toBe(0)
  })
  test('Der Tag wechselt um Mitternacht in Kalifornien', () => {
    expect(saleDay(new Date('2027-01-05T07:59:59Z'))).toBe('2027-01-04'); expect(saleDay(new Date('2027-01-05T08:00:00Z'))).toBe('2027-01-05'); expect(dayName('2027-01-05')).toBe('Jan 5')
  })
  test('ist kein Foto, lässt sich nicht zurückholen und ändert die Fotos nicht', () => {
    const i = it('7', { more: ['7b'] }), e = [m('7', 'ab20270105'), m('7', '7b')], x = edited([i], e, TODAY)[0]!; expect(x.later).toBe('2027-01-05'); expect(picsOf(x)).toEqual(['7']); expect(hiddenPics(e, '7').map(p => p.photo)).toEqual(['7b'])
    expect(picsOf(edited([i], [m('7', 'ab20270105')], TODAY)[0]!)).toEqual(['7', '7b']); expect(edited([i], [m('7', 'ab20270102')], TODAY)[0]).toBe(i); expect(removed(e).size).toBe(0)
  })
  test('Gebot: voller Preis bleibt ein Gebot, mehr geht nicht', () => {
    expect(parseOffer('45', 45, true)).toEqual({ ok: true, offer: 45 }); expect(parseOffer('45', 45)).toEqual({ ok: true }); expect(parseOffer('1', 1, true)).toEqual({ ok: true, offer: 1 }); expect(parseOffer('46', 45, true).ok).toBe(false); expect(parseOffer('0', 45, true).ok).toBe(false)
  })
  test('Verkäufer: nur kommende Tage bis zum letzten Verkaufstag', () => {
    expect(badDay('2027-01-03', '2027-01-10', TODAY)).toBeNull(); expect(badDay('2027-01-10', '2027-01-10', TODAY)).toBeNull(); for (const d of ['2027-01-02', '2027-01-11', '', '2027-02-31']) expect(badDay(d, '2027-01-10', TODAY)).toBeTruthy()
  })
  test('Paket: noch nicht verfügbar ist nicht dasselbe wie vergriffen', () => {
    const deal = { id: 'd', title: 'Both', price: 10, items: ['1', '2'] }, a = it('1', { price: 9 }), b = it('2', { price: 9 }), of = (...i: Item[]) => offered([deal], i, x => !x.later && x.status === 'available', () => false)[0]!
    expect(of(a, { ...b, later: '2027-01-05' })).toMatchObject({ ok: false, from: '2027-01-05' }); expect(of(a, { ...b, status: 'sold' }).from).toBeUndefined(); expect(of(a, b)).toMatchObject({ ok: true })
  })
})
test('Fotos: gelegte Reihenfolge, Neues hinten', () => {
  const i = it('7', { more: ['7b', '7c'] }), u = 'u-00000000-0000-4000-8000-000000000001', of = (order: string, ...e: [string, 'hidden' | 'added'][]) => picsOf(edited([i], [...e.map(([photo, state]) => ({ item_id: '7', photo, state })), { item_id: '7', photo: order, state: 'order' as const }], TODAY)[0]!)
  expect(of('7c,7,7b')).toEqual(['7c', '7', '7b']); expect(of('7c,7,7b', [u, 'added'], ['7', 'hidden'])).toEqual(['7c', '7b', u]); expect(of('weg,7b')).toEqual(['7b', '7', '7c'])
})
test('Fotos: gelöschte weg, neue hinten, nie ganz ohne', () => {
  const u = 'u-00000000-0000-4000-8000-000000000001', i = it('7', { more: ['7b', '7c'] }), of = (...e: [string, 'hidden' | 'added'][]) => picsOf(edited([i], e.map(([photo, state]) => ({ item_id: '7', photo, state })), TODAY)[0]!)
  expect(of()).toEqual(['7', '7b', '7c']); expect(of(['7', 'hidden'], [u, 'added'])).toEqual(['7b', '7c', u]); expect(of(['7', 'hidden'], ['7b', 'hidden'], ['7c', 'hidden'])).toEqual(['7']); expect(of(['../x', 'added'])).toEqual(['7', '7b', '7c'])
})
test('Schlüssel im Browser: unter /1001/ mit Nummer, sonst wie bisher', () => {
  expect(keyAt('/1001/', 'x')).toBe('1001:x'); expect(keyAt('/1001/index.html', 'x')).toBe('1001:x'); for (const p of ['', '/', '/bidhouse/', '/1001', '/model/1001/', '/10a/']) expect(keyAt(p, 'x')).toBe('x')
})
test('Anmeldung nur auf der eigenen Adresse', () => {
  for (const h of ['roombye.com', 'www.roombye.com']) expect(loginAt(h)).toBe('https://moving-sale.snipandgo.workers.dev/#seller'); for (const h of ['', 'localhost', 'moving-sale.snipandgo.workers.dev', 'falschroombye.com', 'roombye.com.example']) expect(loginAt(h)).toBeNull()
})
test('Die Markierung für gelöschte Artikel gilt nie als Foto', () => {
  const i = it('7', { more: ['7b'] }), m = { item_id: '7', photo: GONE, state: 'hidden' as const }
  expect([...removed([m, { item_id: '8', photo: '8', state: 'hidden' }])]).toEqual(['7']); expect(removed(null).size).toBe(0)
  expect(edited([i], [m], TODAY)[0]).toBe(i); expect(picsOf(edited([i], [m, { item_id: '7', photo: `${GONE},7b,7`, state: 'order' }], TODAY)[0]!)).toEqual(['7b', '7'])
  const hints = new URL('../tools/hints.sh', import.meta.url) // fehlt in der öffentlichen Kopie
  if (existsSync(hints)) expect(readFileSync(hints, 'utf8')).toContain(`photo=eq.${GONE}'`)
})
test('Suche', () => { const i = it('07', { title: 'Oak desk', tags: ['table', 'office'] }); expect(matches(i, 'desk office')).toBe(true); expect(matches(i, 'desks')).toBe(true); expect(matches(i, 'sofa')).toBe(false); expect(matches(i, '')).toBe(true) })
describe('Anordnung', () => {
  test('kein Artikel geht verloren, auch bei Überfüllung', () => {
    const items = Array.from({ length: 70 }, (_, n) => it(String(n), { place: (['floor', 'surface', 'wall'] as const)[n % 3], h: .2 + (n % 7) * .3, ar: .5 + (n % 5) * .6 }))
    const pages = arrange(items, room)
    expect(pages.length).toBeGreaterThan(1); expect(pages.flat().map(p => p.item.id).sort()).toEqual(items.map(i => i.id).sort())
  })
  test('Schrank: viele Bücher brauchen keine zweite Seite, Kleidung hängt an der Stange', () => {
    const w = spotsOf({ id: 'c', name: 'C', type: 'hall', x: 0, z: 0, w: 1.7, d: 2.2, fixtures: [{ kind: 'closet', rail: true, x: .1, z: .05, w: 1.5, d: .5, h: 2.05, y: 0, levels: [.07] }] })
    const p = arrange([...Array.from({ length: 40 }, (_, k) => it(`b${k}`, { place: 'closet', kind: 'book', h: .24, ar: .7 })), ...Array.from({ length: 20 }, (_, k) => it(`c${k}`, { place: 'closet', kind: 'clothes', h: .8, ar: .8 }))], w)
    expect(p).toHaveLength(1); const hang = p[0]!.filter(x => x.item.kind === 'clothes'); expect(hang.length).toBeGreaterThan(4); for (const x of hang) expect(x.spot.y + displaySize(x.item, x.spot.maxW, x.spot.maxH).h).toBeCloseTo(1.82)
    expect(p[0]!.some(x => x.item.kind === 'book')).toBe(true)
  })
  test('Bodenartikel bleiben im Raum und überlappen in einer Reihe nicht', () => {
    for (const n of [1, 2, 5, 9, 14]) for (const page of arrange(Array.from({ length: n }, (_, k) => it(String(k), { h: .4 + (k % 4) * .4, ar: 1 + (k % 3) * .5 })), room)) {
      const b = page.map(p => { const s = displaySize(p.item, p.spot.maxW, p.spot.maxH); return { l: p.spot.x - s.w / 2, r: p.spot.x + s.w / 2, z: p.spot.z } })
      for (const x of b) { expect(x.l).toBeGreaterThan(0); expect(x.r).toBeLessThan(4); expect(x.z).toBeLessThanOrEqual(3.66) }
      for (const x of b) for (const y of b) if (x !== y && x.z === y.z) expect(x.r <= y.l || y.r <= x.l).toBe(true)
    }
  })
  test('kleiner Balkon: Leiter und Fahrrad stehen zusammen auf einer Seite', () => {
    const b = spotsOf({ id: 'b', name: 'B', type: 'balcony', x: 0, z: 0, w: 2.5, d: 2 })
    expect(arrange([it('1', { h: 1.75, ar: .4 }), it('2', { h: 1, ar: 1.6 })], b)).toHaveLength(1)
  })
  test('Halterung: hängt groß an der freien Rückwand, Niedriges steht darunter, ohne Platz auf dem Boden', () => {
    const g = spotsOf({ id: 'g', name: 'G', type: 'garage', x: 0, z: 0, w: 5.6, d: 3.9 }), trailer = it('t', { h: .95, ar: 1.6 })
    for (const ar of [1.07, 1.7]) {
      const p = arrange([trailer, it('b', { place: 'wall', mount: true, h: 1.02, ar })], g)[0]!, b = p.find(x => x.item.id === 'b')!.spot, t = p.find(x => x.item.id === 't')!.spot
      expect(b).toMatchObject({ kind: 'wall', n: 0 }); expect(b.maxW).toBeGreaterThan(1.02 * ar); expect(b.maxW / b.maxH).toBeCloseTo(ar); expect(b.x + b.maxW / 2).toBeLessThan(5.6); expect(b.y - b.maxH / 2).toBeGreaterThan(.4)
      expect(t).toMatchObject({ kind: 'floor', n: 0 }); expect(Math.abs(t.x - b.x)).toBeLessThanOrEqual(Math.abs(t.maxW - b.maxW) / 2 + 1e-6); expect(b.y - b.maxH / 2).toBeGreaterThan(t.maxH); expect(b.y + b.maxH / 2).toBeLessThan(2.5)
    }
    expect(arrange([it('b', { place: 'wall', mount: true })], { ...room, spots: [], runs: [] })[0]![0]!.spot.kind).toBe('floor')
  })
  test('Mit Bett und Sofa: Bodenartikel stehen weder darauf noch dahinter', () => {
    const at = (type: 'bedroom' | 'living', f: Fixture) => spotsOf({ id: 'q', name: 'Q', type, x: 0, z: 0, w: 4.4, d: 3.8, fixtures: [f] }), many = Array.from({ length: 6 }, (_, k) => it(String(k), { h: .7, ar: 1.1 }))
    const bed = { kind: 'bed' as const, x: 2.3, z: 1.1, w: 1.95, d: 1.5, h: .5 }, sofa = { kind: 'sofa' as const, x: 1, z: 2.85, w: 2.1, d: .88, h: .8 }
    for (const page of arrange(many, at('bedroom', bed))) for (const { spot: s } of page) expect(s.x + s.maxW / 2 > bed.x && s.z > bed.z && s.z < bed.z + bed.d).toBe(false)
    for (const page of arrange(many, at('living', sofa))) for (const { spot: s } of page) expect(s.x + s.maxW / 2 > sofa.x && s.x - s.maxW / 2 < sofa.x + sofa.w && s.z > sofa.z - .1).toBe(false)
  })
  test('Wandbilder hängen vor der Wand, nicht darin', () => {
    for (const type of ['living', 'bedroom'] as const) for (const s of spotsOf({ id: 'b', name: 'B', type, x: 0, z: 0, w: 4, d: 4 }).spots.filter(x => x.kind === 'wall')) expect(s.z).toBeGreaterThan(WALL_T)
  })
  test('Schuhe stehen auf den Brettern, Kleider brauchen eine Stange', () => {
    const w = spotsOf({ id: 's', name: 'S', type: 'hall', x: 0, z: 0, w: 2, d: 2.3, fixtures: [{ kind: 'closet', bare: true, x: .1, z: .05, w: 1.2, d: .34, h: 1.8, y: 0, levels: [.88, 1.3, .47, .07] }] })
    const p = arrange([it('a', { place: 'closet', kind: 'clothes', type: 'shoes', h: .2 }), it('b', { place: 'closet', kind: 'clothes', type: 'top' })], w)[0]!
    expect(p.map(x => x.item.id)).toEqual(['a']); expect(p[0]!.spot.top).toBeUndefined()
  })
  test('leerer Raum', () => expect(arrange([], room)).toEqual([[]]))
})
