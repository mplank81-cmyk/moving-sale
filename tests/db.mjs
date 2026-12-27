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
r = await rpc('my_order', { p_id: id }); is('Eigener Stand ohne Kontaktdaten', JSON.stringify(r.j) === JSON.stringify({ slot: '', lines: { '05': 'held' }, state: 'new' }), r); r = await rpc('my_order', { p_id: randomUUID() }); is('Unbekannte Nummer liefert nichts', r.j === null, r)
r = await rpc('cancel_order', { p_id: randomUUID() }); is('Fremde Nummer storniert nichts', r.j === false && await state('05') === 'held', r); r = await rpc('cancel_order', { p_id: id }); is('Eigene Reservierung stornieren', r.j === true && await state('05') === 'available', r)
const S1 = '2099-01-03 10:15', S2 = '2099-01-03 10:30', ids = Array.from({ length: 12 }, () => randomUUID())
r = await Promise.all(ids.map((x, k) => res([L(`s${k}`)], { p_id: x, p_slot: S1 }))); const wi = r.findIndex(x => x.j.ok); is('12 wollen dieselbe Uhrzeit: genau einer bekommt sie', r.filter(x => x.j.ok).length === 1 && r.filter(x => x.j.error === 'slot').length === 11, r.map(x => x.j))
const lost = wi ? 0 : 1; is('Kein Termin, dann auch kein Artikel gesperrt', await state(`s${lost}`) === 'available'); r = await call('slots?select=slot'); is('Vergebene Zeiten sind öffentlich, ohne Namen', r.j.length === 1 && r.j[0].slot === S1 && (await call('slots?select=order_id')).s >= 400, r)
r = await res([L('05')], { p_slot: 'morgen' }); is('Abgelehnt: ungültige Zeit', r.j.error === 'slot', r)
r = await rpc('seller_slot', { p_id: ids[wi], p_slot: S2 }, seller); is('Termin verschieben', r.s < 300 && (await call('slots?select=slot')).j[0].slot === S2 && (await rpc('my_order', { p_id: ids[wi] })).j.slot === S2, r)
const o2 = randomUUID(); await res([L('t1')], { p_id: o2, p_slot: S1 }); r = await rpc('seller_slot', { p_id: o2, p_slot: S2 }, seller); is('Auf vergebenen Termin verschieben geht nicht, alter bleibt', r.j.message === 'slot' && (await call('slots?select=slot')).j.length === 2, r)
r = await rpc('calendar_feed', { p_key: 'kalender-test' }); is('Kalender bekommt Termine', r.j.length === 2 && r.j.every(x => x.name && x.lines.length === 1 && x.slot), r)
r = [await rpc('calendar_feed', { p_key: 'falsch' }), await rpc('calendar_feed', { p_key: null }), await call('calendar_keys?select=*')]; is('Kalender ohne Schlüssel gesperrt', r.every(x => x.s >= 400), r)
{ const o = randomUUID(); await res([L('mm', 12)], { p_id: o }); r = await rpc('order_feed', { p_key: 'kalender-test' }); is('Mailliste enthält auch Angebote ohne Termin', r.j.some(x => x.id === o && x.lines[0].offer === 12 && x.slot === ''), r); r = [await rpc('order_feed', { p_key: 'falsch' }), await rpc('order_feed', { p_key: null })]; is('Mailliste ohne Schlüssel gesperrt', r.every(x => x.s >= 400), r); await rpc('cancel_order', { p_id: o }) }
await rpc('cancel_order', { p_id: o2 }); is('Storniert: Termin wieder frei', (await call('slots?select=slot')).j.length === 1); await rpc('cancel_order', { p_id: ids[wi] })
for (const [who, t] of [['ohne Login', undefined], ['fremder Login', stranger]]) {
  for (const q of ['orders?select=*', 'order_lines?select=*', 'sellers?select=*']) { r = await call(q, null, t); is(`${who}: ${q} verborgen`, r.s >= 400 || r.j.length === 0, r) }
  for (const q of ['holds?select=order_id', 'holds?select=*', 'holds?select=item_id&order_id=not.is.null']) { r = await call(q, null, t); is(`${who}: ${q} verborgen`, r.s >= 400, r) }
  for (const [f, a] of [['seller_order', { p_id: id, p_action: 'done' }], ['seller_line', { p_id: id, p_item: '01', p_action: 'drop' }], ['seller_item', { p_item: '09', p_state: 'sold' }], ['seller_slot', { p_id: id, p_slot: '' }], ['seller_purge', {}], ['release_order', { p_id: id }]]) { r = await rpc(f, a, t); is(`${who}: ${f} gesperrt`, r.s >= 400, r) }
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
{ // Zettel: 15 Minuten und Angebote. Eigener Lauf, weil das Stundenlimit oben schon erreicht ist.
  const A = randomUUID(), B = randomUUID(), feed = async w => (await rpc('notes_feed', w ? { p_bidder: w } : {})).j, hold = (w, i, on = true) => rpc('hold_item', { p_bidder: w, p_item: i, p_on: on }), bid = (w, i, n) => rpc('place_bid', { p_bidder: w, p_item: i, p_amount: n })
  const { execFileSync } = await import('node:child_process'), sql = q => execFileSync('psql', ['-q', '-h', '127.0.0.1', '-p', '54329', '-U', 'postgres', '-c', q]); sql("update public.orders set created_at = now() - interval '2 hours'")
  r = await Promise.all(Array.from({ length: 15 }, () => hold(randomUUID(), 'c1'))); is('15 tippen gleichzeitig: genau einer hält frei', r.filter(x => x.j === true).length === 1 && r.filter(x => x.j === false).length === 14, r.map(x => x.j))
  is('Freihalten klappt', (await hold(A, 'c2')).j === true && (await hold(B, 'c2')).j === false); r = [await feed(A), await feed(B), await feed()]
  is('Countdown für alle, eigen nur für das eigene Gerät', r[0].carts.c2.mine && !r[1].carts.c2.mine && !r[2].carts.c2.mine && r.every(x => x.carts.c2.left > 890 && x.carts.c2.left <= 900), r); is('Gerätenummer bleibt geheim', !JSON.stringify(r).includes(A))
  sql("update public.carts set until = now() + interval '5 minutes' where item_id = 'c2'"); await hold(A, 'c2'); is('Nochmal tippen verlängert nicht', (await feed(A)).carts.c2.left <= 300)
  r = await res([L('c2')], { p_bidder: B }); is('Andere können Freigehaltenes nicht reservieren', r.j.error === 'taken' && r.j.items[0] === 'c2', r.j); r = await res([L('c2')]); is('Auch die ältere Seite nicht', r.j.error === 'taken', r.j)
  r = await res([L('c2', 9)], { p_bidder: B }); is('Angebot auf Freigehaltenes geht', r.j.ok && !!(await feed(A)).carts.c2, r.j)
  r = await res([L('c2')], { p_bidder: A }); is('Wer freihält, reserviert', r.j.ok && !(await feed(A)).carts.c2 && await state('c2') === 'held', r.j); is('Reserviertes lässt sich nicht freihalten', (await hold(B, 'c2')).j === false)
  await hold(A, 'c3'); sql("update public.carts set until = now() - interval '1 second' where item_id = 'c3'"); is('Nach Ablauf für alle frei', !(await feed(A)).carts.c3 && (await hold(B, 'c3')).j === true && (await feed(B)).carts.c3.mine)
  is('Fremdes Freihalten lässt sich nicht lösen', (await hold(A, 'c3', false)).s === 200 && !!(await feed(B)).carts.c3); await hold(B, 'c3', false); is('Eigenes schon', !(await feed(B)).carts.c3)
  r = []; for (let k = 0; k < 31; k++) r.push((await hold(A, `d${k}`)).j); is('Höchstens dreißig gleichzeitig', r[29] === true && r[30] === null, r)
  r = await Promise.all(Array.from({ length: 10 }, async (_, k) => { const w = randomUUID(); await hold(w, `e${k}`); return Promise.all([res([L(`e${k}`)], { p_bidder: randomUUID() }), res([L(`e${k}`)], { p_bidder: w })]) })); is('Freihalten gewinnt gegen Schnellreservieren', r.every(([x, y]) => !x.j.ok && y.j.ok), r.map(x => x.map(y => y.j.error ?? 'ok')))
  await bid(A, 'f1', 30); await bid(B, 'f1', 25); is('Beide Angebote sichtbar, höchstes zuerst', (await feed()).bids.f1.join() === '30,25', await feed()); await bid(B, 'f1', 35); is('Ändern statt doppelt', (await feed()).bids.f1.join() === '35,30')
  r = await res([L('f1', 35)], { p_bidder: B }); is('Abgeschicktes Angebot zählt einmal weiter', r.j.ok && (await feed()).bids.f1.join() === '35,30', await feed()); await bid(A, 'f1', null); is('Abnehmen', (await feed()).bids.f1.join() === '35')
  for (const [w, i, n] of [[A, 'f2', 0], [A, 'f2', -5], [A, 'f2', 9999999], [null, 'f2', 5], [A, "x'; drop", 5]]) is(`Abgelehnt: Angebot ${i} ${n}`, (await bid(w, i, n)).j === false)
  for (const q of ['bids?select=*', 'carts?select=*', 'bids?select=bidder']) for (const t of [undefined, stranger, seller]) { r = await call(q, null, t); is(`${q} nicht direkt lesbar`, r.s >= 400, r) }
  for (const t of [undefined, stranger]) for (const [f, a] of [['seller_clear', { p_item: 'f1' }], ['lock_items', { p_items: ['a'] }]]) { r = await rpc(f, a, t); is(`${f} gesperrt`, r.s >= 400, r) }
  await bid(A, 'f3', 5); await hold(A, 'f3'); await rpc('seller_clear', { p_item: 'f3' }, seller); r = await feed(); is('Verkäufer nimmt Zettel ab', !r.bids.f3 && !r.carts.f3, r)
}
console.log(`${ok} von ${ok + bad} Datenbankprüfungen bestanden`); process.exit(bad ? 1 : 0)
