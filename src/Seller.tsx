import { useCallback, useEffect, useMemo, useState } from 'react'
import type { Item, RoomDef, Sale } from './types'
import { ApiError, type Api, type Notes, type Order } from './api'
import { dealLine, money, pickupDays, slotLabel } from './message'
import { dealName, explain } from './deals'

const SAY: Record<string, string> = { network: 'Keine Verbindung. Bitte noch einmal versuchen.', login: 'E-Mail oder Passwort stimmt nicht.', denied: 'Dieses Konto darf hier nichts ändern.', taken: 'Der Artikel ist schon an jemand anderen vergeben.', slot: 'Dieser Termin ist schon vergeben.', in_order: 'Der Artikel gehört zu einer offenen Reservierung. Bitte dort freigeben.', date: 'Diese Uhrzeit geht nicht. Bitte eine kommende Zeit in den nächsten 45 Tagen wählen.', state: 'Das hat sich inzwischen geändert. Die Ansicht ist jetzt aktuell.' }
const ADDR = 'moving-sale-address-v1'
const HOLD_MIN = 120

/** Zweiter Klick bestätigt, damit nichts aus Versehen passiert. */
function Sure({ label, sure, run, disabled }: { label: string; sure: string; run: () => void; disabled?: boolean }) {
  const [on, set] = useState(false)
  useEffect(() => { if (!on) return; const t = setTimeout(() => set(false), 5000); return () => clearTimeout(t) }, [on])
  return <button className="btn" disabled={disabled} onClick={() => { if (on) { set(false); run() } else set(true) }}>{on ? sure : label}</button>
}

export default function Seller({ api, sale, items, rooms, back }: { api: Api; sale: Sale; items: Item[]; rooms: RoomDef[]; back: () => void }) {
  const [auth, setAuth] = useState(() => api.signedIn()), [orders, setOrders] = useState<Order[] | null>(null), [live, setLive] = useState<Record<string, 'held' | 'sold'>>({}), [notes, setNotes] = useState<Notes | null>(null)
  const [err, setErr] = useState(''), [busy, setBusy] = useState(false), [move, setMove] = useState<string | null>(null), [tab, setTab] = useState<'orders' | 'items'>('orders'), [now, setNow] = useState(() => Date.now())
  const [addr, setAddr] = useState(() => { try { return localStorage.getItem(ADDR) ?? '' } catch { return '' } })
  const fail = useCallback((e: unknown) => { const c = e instanceof ApiError ? e.code : 'network'; setErr(SAY[c] ?? `Fehler: ${c}`); if (c === 'login') setAuth(false) }, [])
  const load = useCallback(async () => { try { const [o, l, n] = await Promise.all([api.orders(), api.live(), api.notes()]); setNotes(n); setOrders(o); setLive(l); setNow(Date.now()); return true } catch (e) { fail(e); return false } }, [api, fail])
  useEffect(() => {
    if (!auth) return
    const f = () => { if (!document.hidden) void load() }; f()
    const t = setInterval(f, 15000); document.addEventListener('visibilitychange', f); return () => { clearInterval(t); document.removeEventListener('visibilitychange', f) }
  }, [auth, load])
  const run = async (f: () => Promise<unknown>) => { setBusy(true); setErr(''); try { await f() } catch (e) { fail(e) } await load(); setBusy(false) }
  const byId = useMemo(() => new Map(items.map(i => [i.id, i])), [items]), roomName = useMemo(() => new Map(rooms.map(r => [r.id, r.name])), [rooms])

  if (!auth) return <Login api={api} done={() => { setErr(''); setAuth(true) }} back={back} />
  const list = orders ?? [], age = (o: Order) => Math.floor((now - Date.parse(o.created_at)) / 6e4), lineSum = (o: Order, s: string) => o.order_lines.filter(l => l.state === s).reduce((n, l) => n + (l.offer ?? l.price), 0)
  const groups = [
    { t: 'Neu', o: list.filter(o => o.state === 'new').sort((a, b) => a.created_at.localeCompare(b.created_at)) },
    { t: 'Bestätigt', o: list.filter(o => o.state === 'confirmed').sort((a, b) => (a.slot || '9').localeCompare(b.slot || '9')) },
    { t: 'Erledigt', o: list.filter(o => o.state === 'done' || o.state === 'cancelled') },
  ]
  const free = move ? pickupDays({ ...sale, notice: 0 }, list.filter(o => o.state !== 'cancelled').map(o => o.slot)) : []
  const rowsOf = (o: Order) => o.order_lines.map(l => ({ id: l.item_id, price: l.price, ...(l.offer === null ? {} : { offer: l.offer }) }))
  /** Den Preis schickt der Browser der Person mit. Es gilt nur, was zur Seite passt: Einzelpreis, Paketanteil oder ein Angebot, das ihr selbst annehmt. */
  const pageSum = (o: Order) => {
    const packed = new Set(explain(rowsOf(o), items, sale.deals).filter(e => e.deal).flatMap(e => e.ids)), price = new Map(o.order_lines.map(l => [l.item_id, l.offer ?? (packed.has(l.item_id) ? l.price : byId.get(l.item_id)?.price ?? l.price)]))
    return { price, odd: o.order_lines.some(l => l.state !== 'released' && l.offer === null && price.get(l.item_id) !== l.price), held: o.order_lines.filter(l => l.state === 'held').reduce((n, l) => n + price.get(l.item_id)!, 0) }
  }
  const reply = (o: Order) => {
    const fair = pageSum(o)
    const got = o.order_lines.filter(l => l.state === 'held'), first = o.name.split(' ')[0]
    return got.length ? [`Hi ${first}, your reservation ${o.code} is confirmed:`, ...explain(rowsOf(o), items, sale.deals, id => got.some(l => l.item_id === id)).map(e => (e.deal ? dealLine(e.deal, e.ids, items) : `- ${byId.get(e.ids[0]!)?.title ?? `#${e.ids[0]}`}: ${money(fair.price.get(e.ids[0]!) ?? e.amount)}`)), `Total: ${money(fair.held).replace('Free', '$0')}`, o.slot ? `Pickup: ${slotLabel(o.slot)}` : 'When would you like to pick up?', ...(addr.trim() ? [`Address: ${addr.trim()}`] : []), `Pay when you collect: ${sale.payment.join(', ')}.`, ...(o.state === 'new' ? ['Please reply OK so we know you got this.'] : [])].join('\n') : `Hi ${first}, thanks for your message about our moving sale.`
  }
  return <div className="seller">
    <div className="top"><h1>Unser Verkauf</h1><span><button className="link" onClick={back}>Zur Verkaufsseite</button>{!api.demo && <> · <button className="link" onClick={() => { api.logout(); setOrders(null); setAuth(false) }}>Abmelden</button></>}</span></div>
    {api.demo && <p className="info">Testmodus: Reservierungen liegen nur auf diesem Gerät. Andere sehen sie nicht.</p>}
    <p className="err" role="alert">{err}</p>
    <p className="stats"><span>Neu: <b>{groups[0]!.o.length}</b></span><span>Reserviert: <b>{money(list.reduce((s, o) => s + lineSum(o, 'held'), 0)).replace('Free', '$0')}</b></span><span>Verkauft: <b>{money(list.reduce((s, o) => s + lineSum(o, 'sold'), 0)).replace('Free', '$0')}</b></span></p>
    <div className="tabs"><button aria-pressed={tab === 'orders'} onClick={() => setTab('orders')}>Reservierungen</button><button aria-pressed={tab === 'items'} onClick={() => setTab('items')}>Artikel</button></div>
    {tab === 'orders' ? <>
      <div><label htmlFor="addr">Adresse für die Antwort-SMS</label><input id="addr" value={addr} autoComplete="off" onChange={e => { setAddr(e.target.value); try { localStorage.setItem(ADDR, e.target.value) } catch { /* nur Komfort */ } }} /><small>Bleibt nur auf diesem Gerät und steht nie auf der Verkaufsseite.</small></div>
      {orders === null ? <p>Lädt…</p> : !list.length && <p className="empty">Noch keine Reservierungen.</p>}
      {groups.filter(g => g.o.length).map(g => <section key={g.t} className="group" aria-label={g.t}><h2>{g.t} ({g.o.length})</h2>
        {g.o.map(o => { const active = o.state === 'new' || o.state === 'confirmed', late = o.state === 'new' && age(o) >= HOLD_MIN, packs = explain(rowsOf(o), items, sale.deals).filter(e => e.deal), pack = (id: string) => packs.find(e => e.ids.includes(id)); return <article key={o.id} className={`card ${late ? 'late' : ''}`}>
          <div className="row"><h3>{o.name}</h3><small>{o.code}</small></div>
          <p>{o.slot ? <>Abholung <b>{slotLabel(o.slot, 'de-DE')}</b></> : 'Abholung noch offen'} · <a href={`tel:+${o.phone}`}>+{o.phone}</a> · {age(o) < 60 ? `vor ${Math.max(0, age(o))} Min.` : age(o) < 2880 ? `vor ${Math.floor(age(o) / 60)} Std.` : `vor ${Math.floor(age(o) / 1440)} Tagen`}</p>
          {active && (move === o.id ? <div className="acts"><select aria-label="Neuer Termin" disabled={busy} value="" onChange={e => { const s = e.target.value; setMove(null); void run(() => api.move(o.id, s === '-' ? '' : s)) }}><option value="">Neuen Termin wählen</option><option value="-">Noch offen lassen</option>{free.map(d => <optgroup key={d.date} label={slotLabel(d.times[0]!.id, 'de-DE').split(', ').slice(0, 2).join(', ')}>{d.times.map(t => <option key={t.id} value={t.id}>{slotLabel(t.id, 'de-DE')}</option>)}</optgroup>)}</select><button className="link" onClick={() => setMove(null)}>Abbrechen</button></div> : <button className="link" onClick={() => setMove(o.id)}>Termin ändern</button>)}
          {late && <p className="warn">Wartet seit über zwei Stunden auf eure SMS.</p>}
          {o.note && <p><small>Nachricht der Person:</small> „{o.note}“</p>}
          <ul className="lines">{o.order_lines.map(l => { const i = byId.get(l.item_id); return <li key={l.item_id}><span className={l.state === 'released' ? 'off' : ''}>#{l.item_id} {i?.title ?? 'Unbekannter Artikel'}{pack(l.item_id) ? <small> · Teil von „{dealName(pack(l.item_id)!.deal!)}“{i && i.price !== l.price && `, einzeln ${money(i.price)}`}</small> : i && i.price !== l.price && <em className="warn"> Achtung: Preis auf der Seite ist {money(i.price)}</em>}</span>
            <b>{l.offer !== null ? `Angebot ${money(l.offer)} (Preis ${money(l.price)})` : money(l.price)}</b>
            {active && l.state === 'offer' && <>{notes?.carts[l.item_id] ? <Sure label="Annehmen" sure="Hält gerade jemand frei. Trotzdem?" disabled={busy} run={() => void run(() => api.line(o.id, l.item_id, 'accept'))} /> : <button className="btn" disabled={busy} onClick={() => void run(() => api.line(o.id, l.item_id, 'accept'))}>Annehmen</button>}<button className="btn" disabled={busy} onClick={() => void run(() => api.line(o.id, l.item_id, 'drop'))}>Ablehnen</button></>}
            {active && l.state === 'held' && o.order_lines.length > 1 && <Sure label="Freigeben" sure="Wirklich?" disabled={busy} run={() => void run(() => api.line(o.id, l.item_id, 'drop'))} />}</li> })}</ul>
          {active && packs.some(e => e.ids.some(id => o.order_lines.some(l => l.item_id === id && l.state === 'released'))) && <p className="warn">Paket nicht mehr vollständig. Für den Rest gilt weiter der Paketanteil, bitte sprecht den Preis bei Bedarf ab.</p>}
          <p>{o.state === 'done' ? `Abgeholt, ${money(lineSum(o, 'sold')).replace('Free', '$0')}` : o.state === 'cancelled' ? 'Freigegeben' : <>Summe: <b>{money(lineSum(o, 'held')).replace('Free', '$0')}</b></>}</p>
          {active && pageSum(o).odd && <p className="warn">Vorsicht: Mindestens ein Preis weicht von eurer Seite ab. Im SMS-Entwurf stehen die Preise der Seite, zusammen {money(pageSum(o).held).replace('Free', '$0')}. Bitte vor dem Absenden prüfen.</p>}
          {o.state === 'new' && !addr.trim() && <p className="warn">Eure Adresse fehlt noch in der SMS. Tragt sie oben einmal ein.</p>}
          <div className="acts">
            {active && <a className={`btn ${o.state === 'new' && o.order_lines.some(l => l.state === 'held') ? 'main' : ''}`} href={`sms:+${o.phone}?&body=${encodeURIComponent(reply(o))}`} onClick={() => { if (o.state === 'new' && o.order_lines.some(l => l.state === 'held')) void run(() => api.order(o.id, 'confirm')) }}>{o.state === 'new' && o.order_lines.some(l => l.state === 'held') ? 'Per SMS bestätigen' : 'SMS schreiben'}</a>}
            {o.state === 'new' && <button className="btn" disabled={busy} onClick={() => void run(() => api.order(o.id, 'confirm'))}>Ohne SMS bestätigen</button>}
            {active && o.order_lines.some(l => l.state === 'held') && <Sure label="Abgeholt und bezahlt" sure="Als verkauft eintragen?" disabled={busy} run={() => void run(() => api.order(o.id, 'done'))} />}
            {active && <Sure label="Alles freigeben" sure="Wirklich alles freigeben?" disabled={busy} run={() => void run(() => api.order(o.id, 'release'))} />}
            {o.state === 'done' && <Sure label="Doch nicht verkauft" sure="Zurück auf reserviert?" disabled={busy} run={() => void run(() => api.order(o.id, 'undo'))} />}
          </div>
        </article> })}</section>)}
      {!!groups[2]!.o.length && <div><Sure label="Käuferdaten der erledigten löschen" sure="Namen und Nummern endgültig löschen?" disabled={busy} run={() => void run(() => api.purge())} /></div>}
    </> : <>
      <p>Hier seht ihr alle Angebote an den Artikeln. Von wem ein Angebot ist, erfahrt ihr, sobald die Person es mit Name und Nummer abschickt.{notes?.timed && ' Nur angeklebte Angebote verschwinden nach 15 Minuten, abgeschickte bleiben, bis ihr entscheidet.'}</p>
      <p>Hier tragt ihr ein, was ihr außerhalb der Seite verkauft, zum Beispiel über Marketplace.</p>
      <ul className="stock">{items.map(i => { const s = live[i.id] ?? 'available', o = list.find(x => (x.state === 'new' || x.state === 'confirmed') && x.order_lines.some(l => l.item_id === i.id && l.state === 'held')); return <li key={i.id}><img src={`./photos/${i.id}.webp`} alt="" loading="lazy" /><span><strong>{i.title}</strong><br /><small>#{i.id} · {roomName.get(i.room)} · {money(i.price)}</small>{!!notes?.offers[i.id]?.length && <><br /><small>Angebote: <b>{notes.offers[i.id]!.map(x => money(x.amount) + (!notes.timed ? '' : x.left === null ? ' (abgeschickt)' : ` (noch ${Math.ceil(x.left / 60)} Min.)`)).join(', ')}</b></small></>}{notes?.carts[i.id] && <><br /><small>Wird gerade reserviert, noch {Math.ceil(notes.carts[i.id]!.left / 60)} Min.</small></>}{(notes?.offers[i.id]?.some(x => !notes.timed || x.left !== null) || notes?.carts[i.id]) && <><br /><Sure label="Zettel abnehmen" sure="Alle Zettel abnehmen?" disabled={busy} run={() => void run(() => api.clear(i.id))} /></>}</span>
        {o ? <small>Reserviert für {o.name}</small> : !live[i.id] && i.status !== 'available' ? <small>{i.status === 'sold' ? 'Verkauft' : 'Reserviert'}, fest eingetragen</small> : <select aria-label={`Status von ${i.title}`} disabled={busy} value={s} onChange={e => void run(() => api.item(i.id, e.target.value as 'available' | 'held' | 'sold'))}><option value="available">Frei</option><option value="held">Reserviert</option><option value="sold">Verkauft</option></select>}</li> })}</ul>
    </>}
  </div>
}

function Login({ api, done, back }: { api: Api; done: () => void; back: () => void }) {
  const [email, setEmail] = useState(''), [pw, setPw] = useState(''), [err, setErr] = useState(''), [busy, setBusy] = useState(false)
  const go = async (e: React.FormEvent) => { e.preventDefault(); setBusy(true); setErr(''); try { await api.login(email.trim(), pw); done() } catch (x) { setErr(SAY[x instanceof ApiError ? x.code : 'network'] ?? 'Anmelden hat nicht geklappt.'); setBusy(false) } }
  return <div className="seller"><h1>Anmelden</h1><form className="login" onSubmit={e => void go(e)}>
    <label htmlFor="email">E-Mail</label><input id="email" type="email" autoComplete="username" required value={email} onChange={e => setEmail(e.target.value)} />
    <label htmlFor="pw">Passwort</label><input id="pw" type="password" autoComplete="current-password" required value={pw} onChange={e => setPw(e.target.value)} />
    <p className="err" role="alert">{err}</p><button className="btn main" disabled={busy}>Anmelden</button><button type="button" className="link" onClick={back}>Zur Verkaufsseite</button></form></div>
}
