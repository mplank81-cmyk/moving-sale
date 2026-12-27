// Prüft Datenbankregeln über die echte REST-Schnittstelle (PostgREST), so wie sie auch Supabase anbietet.
import { createHmac, randomUUID } from 'node:crypto'
const B = 'http://127.0.0.1:54330', b64 = x => Buffer.from(JSON.stringify(x)).toString('base64url')
const jwt = (sub, role = 'authenticated') => { const h = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub, role, exp: 4e9 })}`; return `${h}.${createHmac('sha256', 'test-secret-only-for-local-tests-0123456789').update(h).digest('base64url')}` }
const seller = jwt('00000000-0000-4000-8000-000000000001'), stranger = jwt('00000000-0000-4000-8000-000000000002')
const call = async (path, body, token) => { const r = await fetch(`${B}/${path}`, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body && JSON.stringify(body) }); const t = await r.text(); return { s: r.status, j: t ? JSON.parse(t) : null } }
const rpc = (f, a = {}, t) => call(`rpc/${f}`, a, t)
let n = 0; const phone = () => `40855501${String(++n).padStart(2, '0')}`
const res = (lines, o = {}) => rpc('reserve', { p_id: randomUUID(), p_name: 'Sam', p_phone: phone(), p_slot: '', p_note: '', p_lines: lines, ...o })
const L = (id, offer) => ({ id, price: 20, ...(offer ? { offer } : {}) })
let ok = 0, bad = 0; const is = (t, v, i) => { v ? ok++ : bad++; if (!v) console.log('FEHL', t, JSON.stringify(i)) }
const state = async id => (await call(`holds?select=item_id,state&item_id=eq.${id}`)).j[0]?.state ?? 'available'
let r
r = await Promise.all(Array.from({ length: 20 }, () => res([L('01')]))); is('20 gleichzeitig: genau einer bekommt den Artikel', r.filter(x => x.j.ok).length === 1 && r.filter(x => x.j.error === 'taken' && x.j.items[0] === '01').length === 19, r.map(x => x.j))
r = await Promise.all(Array.from({ length: 10 }, (_, k) => res(k % 2 ? [L('02'), L('03')] : [L('03'), L('02')]))); is('Überkreuz: keine Blockade, einer gewinnt', r.filter(x => x.j.ok).length === 1 && r.every(x => x.s === 200), r.map(x => x.j))
r = await res([L('04'), L('01')]); is('Alles oder nichts', r.j.error === 'taken' && await state('04') === 'available', r.j)
for (const [t, a, e] of [['Name', { p_name: ' ' }, 'name'], ['Telefon', { p_phone: '123' }, 'phone'], ['leer', { p_lines: [] }, 'items'], ['doppelt', { p_lines: [L('05'), L('05')] }, 'items'], ['Injektion', { p_lines: [{ id: "x'; drop", price: 1 }] }, 'items'], ['negativ', { p_lines: [{ id: '05', price: -1 }] }, 'items'], ['Angebot 0', { p_lines: [{ id: '05', price: 5, offer: 0 }] }, 'items'], ['kein Array', { p_lines: { a: 1 } }, 'items']]) { r = await res([L('05')], a); is(`Abgelehnt: ${t}`, r.j.ok === false && r.j.error === e, r) }
const id = randomUUID(), ph = phone(); r = await Promise.all([res([L('05')], { p_id: id, p_phone: ph }), res([L('05')], { p_id: id, p_phone: ph })]); is('Doppelt gesendet zählt einmal', r[0].j.ok && r[1].j.ok && r[0].j.code === r[1].j.code, r)
r = await rpc('my_order', { p_id: id }); is('Eigener Stand ohne Kontaktdaten', JSON.stringify(r.j) === JSON.stringify({ lines: { '05': 'held' }, state: 'new' }), r); r = await rpc('my_order', { p_id: randomUUID() }); is('Unbekannte Nummer liefert nichts', r.j === null, r)
r = await rpc('cancel_order', { p_id: randomUUID() }); is('Fremde Nummer storniert nichts', r.j === false && await state('05') === 'held', r); r = await rpc('cancel_order', { p_id: id }); is('Eigene Reservierung stornieren', r.j === true && await state('05') === 'available', r)
for (const [who, t] of [['ohne Login', undefined], ['fremder Login', stranger]]) {
  for (const q of ['orders?select=*', 'order_lines?select=*', 'sellers?select=*']) { r = await call(q, null, t); is(`${who}: ${q} verborgen`, r.s >= 400 || r.j.length === 0, r) }
  for (const q of ['holds?select=order_id', 'holds?select=*', 'holds?select=item_id&order_id=not.is.null']) { r = await call(q, null, t); is(`${who}: ${q} verborgen`, r.s >= 400, r) }
  for (const [f, a] of [['seller_order', { p_id: id, p_action: 'done' }], ['seller_line', { p_id: id, p_item: '01', p_action: 'drop' }], ['seller_item', { p_item: '09', p_state: 'sold' }], ['seller_purge', {}], ['release_order', { p_id: id }]]) { r = await rpc(f, a, t); is(`${who}: ${f} gesperrt`, r.s >= 400, r) }
  for (const q of ['orders', 'holds', 'sellers']) { r = await call(q, q === 'holds' ? { item_id: '77', state: 'sold' } : { id: randomUUID() }, t); is(`${who}: direktes Schreiben in ${q} gesperrt`, r.s >= 400, r) }
}
const a = randomUUID(), b = randomUUID(); await res([L('10', 15)], { p_id: a }); await res([L('10', 18), L('11')], { p_id: b })
is('Angebote sperren nicht', await state('10') === 'available'); r = await call('orders?select=*,order_lines(*)', null, seller); is('Verkäufer sieht alles', r.j.length >= 4 && r.j.some(o => o.id === b && o.order_lines.length === 2), r)
r = await rpc('seller_line', { p_id: b, p_item: '10', p_action: 'accept' }, seller); is('Angebot annehmen sperrt', r.s < 300 && await state('10') === 'held', r); r = await rpc('seller_line', { p_id: a, p_item: '10', p_action: 'accept' }, seller); is('Zweites Angebot geht nicht mehr', r.j.message === 'taken', r)
r = await rpc('seller_item', { p_item: '10', p_state: 'available' }, seller); is('Artikel in Reservierung nicht aus Versehen freigeben', r.j.message === 'in_order', r)
await rpc('seller_order', { p_id: b, p_action: 'confirm' }, seller); await rpc('seller_line', { p_id: b, p_item: '11', p_action: 'drop' }, seller); is('Einzelnen Artikel freigeben', await state('11') === 'available')
await rpc('seller_order', { p_id: b, p_action: 'done' }, seller); is('Abgeholt = verkauft', await state('10') === 'sold'); await rpc('seller_order', { p_id: b, p_action: 'undo' }, seller); is('Rückgängig', await state('10') === 'held'); await rpc('seller_order', { p_id: b, p_action: 'done' }, seller)
r = await rpc('cancel_order', { p_id: b }); is('Verkauftes kann Käufer nicht stornieren', r.j === false && await state('10') === 'sold', r)
await rpc('seller_order', { p_id: a, p_action: 'release' }, seller); r = await rpc('seller_purge', {}, seller); is('Käuferdaten löschen, verkauft bleibt', r.j >= 2 && await state('10') === 'sold' && !(await call(`orders?id=eq.${b}`, null, seller)).j.length, r)
await rpc('seller_item', { p_item: '12', p_state: 'sold' }, seller); is('Verkauf außerhalb der Seite', await state('12') === 'sold'); await rpc('seller_item', { p_item: '12', p_state: 'available' }, seller); is('und zurück', await state('12') === 'available')
const p3 = phone(); r = []; for (const x of ['20', '21', '22', '23']) r.push((await res([L(x)], { p_phone: p3 })).j); is('Höchstens drei offene Reservierungen je Nummer', r[2].ok && r[3].error === 'limit', r)
r = []; for (let k = 0; k < 45; k++) r.push((await res([L(`z${k}`)], { p_phone: `40866600${String(k).padStart(2, '0')}` })).j); is('Stundenlimit greift', r.at(-1).error === 'busy', r.at(-1))
console.log(`${ok} von ${ok + bad} Datenbankprüfungen bestanden`); process.exit(bad ? 1 : 0)
