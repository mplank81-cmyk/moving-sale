import { storeKey } from './keys'
import { useCallback, useEffect, useMemo, useState } from 'react'
import type { Item, RoomDef, Sale } from './types'
import { ApiError, type Api, type Board, type Notes, type Order, type Visits } from './api'
import { Stock, Sure, type Data, type Drafts } from './Stock'
import { Review, Update } from './Review'
import { edited, lastDayOf, type Edit } from './pics'
import { dayName, dealLine, kidsLine, money, pickupDays, saleDay, slotLabel } from './message'
import { EndDay, tag } from './From'
import { Times } from './Times'
import { blocksOf, isShut } from './times'
import { AddressBox } from './AddressBox'
import { KIDS_OFF, dueOf, kidsNote } from './stars'
import { dealName, explain } from './deals'

const SAY: Record<string, string> = { network: 'Keine Verbindung. Bitte noch einmal versuchen.', upload: 'Das Foto wurde nicht angenommen. Bitte abmelden, neu anmelden und noch einmal versuchen.', image: 'Dieses Bild kann der Browser nicht öffnen. Am besten als JPEG speichern oder vom iPhone hochladen.', full: 'Dieser Artikel hat schon 20 hochgeladene Fotos.', login: 'E-Mail oder Passwort stimmt nicht.', denied: 'Dieses Konto darf hier nichts ändern.', taken: 'Der Artikel ist schon an jemand anderen vergeben.', slot: 'Dieser Termin ist schon vergeben.', in_order: 'Der Artikel gehört zu einer offenen Reservierung. Bitte zuerst dort erledigen oder freigeben.', from_half: 'Der neue Tag ist gespeichert, der alte ließ sich noch nicht entfernen. Es gilt der spätere. Bitte noch einmal speichern.', del_half: 'Noch nicht gelöscht: Der Artikel steht jetzt als verkauft da. Bitte noch einmal auf „Ja, löschen“ tippen.', del_back: 'Der Artikel ist wieder da, steht aber noch als verkauft. Bitte bei ihm auf „Doch nicht verkauft“ tippen.', date: 'Diese Uhrzeit geht nicht. Bitte eine kommende Zeit in den nächsten 45 Tagen wählen.', note: 'Der Hinweis ist leer oder zu lang (höchstens 1000 Zeichen).', state: 'Das hat sich inzwischen geändert. Die Ansicht ist jetzt aktuell.' }
const ADDR = storeKey('moving-sale-address-v1'), local = (v?: string) => { try { if (v === '') localStorage.removeItem(ADDR); else if (v !== undefined) localStorage.setItem(ADDR, v); return localStorage.getItem(ADDR) ?? '' } catch { return v ?? '' } }
const HOLD_MIN = 120

export default function Seller({ api, sale: given, items: listed, rooms, back }: { api: Api; sale: Sale; items: Item[]; rooms: RoomDef[]; back: () => void }) {
  const [auth, setAuth] = useState(() => api.signedIn()), [orders, setOrders] = useState<Order[] | null>(null), [live, setLive] = useState<Record<string, 'held' | 'sold'>>({}), [notes, setNotes] = useState<Notes | null>(null), [board, setBoard] = useState<Board | null>(null), [jump, setJump] = useState(''), [edits, setEdits] = useState<Edit[] | null>(null), lastDay = lastDayOf(edits, given.lastDay), sale = useMemo(() => ({ ...given, lastDay }), [given, lastDay]), today = saleDay(), items = useMemo(() => edited(listed, edits ?? [], today), [listed, edits, today]), [visits, setVisits] = useState<Visits | null | undefined>(undefined)
  const [err, setErr] = useState(''), [busy, setBusy] = useState(false), [move, setMove] = useState<string | null>(null), [tab, setTab] = useState<'review' | 'orders' | 'items'>('orders'), [now, setNow] = useState(() => Date.now())
  // null: update-6.sql fehlt. undefined: noch nicht gelesen.
  const [cal, setCal] = useState<Awaited<ReturnType<Api['busy']>> | undefined>(undefined)
  const [draft, setDraft] = useState<Drafts>({}), [replies, setReplies] = useState<Record<string, string>>({}), [pw, setPw] = useState(false)
  // place: in der Datenbank. undefined: noch nicht gelesen, null: update-5.sql fehlt. own: nur auf diesem Gerät, von früher.
  const [place, setPlace] = useState<string | null | undefined>(undefined), [own, setOwn] = useState(() => local()), addr = place || own
  const fail = useCallback((e: unknown) => { const c = e instanceof ApiError ? e.code : 'network'; setErr(SAY[c] ?? `Fehler: ${c}`); if (c === 'login') setAuth(false) }, [])
  const load = useCallback(async (): Promise<Data | null> => { try { const [o, l, n, h] = await Promise.all([api.orders(), api.live(), api.notes(), api.board(), api.photos().then(setEdits, () => { /* beim nächsten Laden */ })]); setNotes(n); setOrders(o); setLive(l); setBoard(h); setNow(Date.now()); void api.visits().then(setVisits, () => { /* beim nächsten Laden */ }); void api.place().then(setPlace, () => { /* beim nächsten Laden */ }); void api.busy().then(setCal, () => { /* beim nächsten Laden */ }); return { orders: o, live: l, notes: n, board: h } } catch (e) { fail(e); return null } }, [api, fail])
  useEffect(() => { if (jump && tab === 'orders') { document.getElementById(`o-${jump}`)?.scrollIntoView({ block: 'center' }); setJump('') } }, [jump, tab])
  useEffect(() => {
    if (!auth) return
    const f = () => { if (!document.hidden) void load() }; f()
    const t = setInterval(f, 15000); document.addEventListener('visibilitychange', f); return () => { clearInterval(t); document.removeEventListener('visibilitychange', f) }
  }, [auth, load])
  const run = async (f: () => Promise<unknown>) => { setBusy(true); setErr(''); try { await f() } catch (e) { fail(e) } await load(); setBusy(false) }
  const byId = useMemo(() => new Map(items.map(i => [i.id, i])), [items])

  if (!auth) return <Login api={api} done={() => { setErr(''); setAuth(true) }} back={back} />
  const waits = board?.cards.filter(c => !c.done_at && !c.replied_at).length ?? 0
  const list = orders ?? [], age = (o: Order) => Math.floor((now - Date.parse(o.created_at)) / 6e4), dueIn = (o: Order, s: string) => dueOf(o.order_lines.filter(l => l.state === s), kidsNote(o.note).kids), lineSum = (o: Order, s: string) => dueIn(o, s).pay
  const groups = [
    { t: 'Neu', o: list.filter(o => o.state === 'new').sort((a, b) => a.created_at.localeCompare(b.created_at)) },
    { t: 'Bestätigt', o: list.filter(o => o.state === 'confirmed').sort((a, b) => (a.slot || '9').localeCompare(b.slot || '9')) },
    { t: 'Erledigt', o: list.filter(o => o.state === 'done' || o.state === 'cancelled') },
  ]
  /** Ab wann es alles gibt, was dieser Person zugesagt ist. */
  const readyOn = (o: Order) => o.order_lines.flatMap(l => (l.state === 'held' && byId.get(l.item_id)?.later ? [byId.get(l.item_id)!.later!] : [])).sort().at(-1) ?? ''
  const free = move ? pickupDays({ ...sale, notice: 0 }, list.filter(o => o.state !== 'cancelled').map(o => o.slot)).filter(d => d.date >= readyOn(list.find(o => o.id === move)!)) : []
  const rowsOf = (o: Order) => o.order_lines.map(l => ({ id: l.item_id, price: l.price, ...(l.offer === null ? {} : { offer: l.offer }) }))
  /** Den Preis schickt der Browser der Person mit. Es gilt nur, was zur Seite passt: Einzelpreis, Paketanteil oder ein Angebot, das ihr selbst annehmt. */
  const pageSum = (o: Order) => {
    const packed = new Set(explain(rowsOf(o), items, sale.deals).filter(e => e.deal).flatMap(e => e.ids)), price = new Map(o.order_lines.map(l => [l.item_id, l.offer ?? (packed.has(l.item_id) ? l.price : byId.get(l.item_id)?.price ?? l.price)]))
    return { price, odd: o.order_lines.some(l => l.state !== 'released' && l.offer === null && price.get(l.item_id) !== l.price), ...dueOf(o.order_lines.filter(l => l.state === 'held').map(l => ({ price: price.get(l.item_id)!, offer: l.offer })), kidsNote(o.note).kids) }
  }
  const reply = (o: Order) => {
    const fair = pageSum(o)
    const got = o.order_lines.filter(l => l.state === 'held'), first = o.name.split(' ')[0]
    return got.length ? [`Hi ${first}, your reservation ${o.code} is confirmed:`, ...explain(rowsOf(o), items, sale.deals, id => got.some(l => l.item_id === id)).map(e => (e.deal ? dealLine(e.deal, e.ids, items) : `- ${byId.get(e.ids[0]!)?.title ?? `#${e.ids[0]}`}: ${money(fair.price.get(e.ids[0]!) ?? e.amount)}${byId.get(e.ids[0]!)?.later ? ` (available from ${dayName(byId.get(e.ids[0]!)!.later!)})` : ''}`)), `Total: ${money(fair.full).replace('Free', '$0')}`, ...(fair.off ? [kidsLine(fair.off), `To pay: ${money(fair.pay)}`] : []), o.slot ? `Pickup: ${slotLabel(o.slot)}` : readyOn(o) ? `When would you like to pick up, from ${dayName(readyOn(o))} on?` : 'When would you like to pick up?', ...(addr.trim() ? [`Address: ${addr.trim()}`] : []), `Pay when you collect: ${sale.payment.join(', ')}.`, ...(o.state === 'new' ? ['Please reply OK so we know you got this.'] : [])].join('\n') : `Hi ${first}, thanks for your message about our moving sale.`
  }
  return <div className="seller">
    <div className="top"><h1>Unser Verkauf</h1><span><button className="link" onClick={back}>Zur Verkaufsseite</button>{!api.demo && <> · <button className="link" onClick={() => { api.logout(); setOrders(null); setBoard(null); setPlace(undefined); setAuth(false); setPw(false) }}>Abmelden</button></>}</span></div>
    {api.demo && <p className="info">Testmodus: Reservierungen liegen nur auf diesem Gerät. Andere sehen sie nicht.</p>}
    {(tab === 'orders' || !orders) && <p className="err" role="alert">{err}</p>}
    <p className="stats"><span>Neu: <b>{groups[0]!.o.length}</b></span><span>Reserviert: <b>{money(list.reduce((s, o) => s + lineSum(o, 'held'), 0)).replace('Free', '$0')}</b></span><span>Verkauft über die Seite: <b>{money(list.reduce((s, o) => s + lineSum(o, 'sold'), 0)).replace('Free', '$0')}</b></span></p>
    {orders && edits && <EndDay api={api} last={sale.lastDay} items={items} sold={id => live[id] === 'sold'} busy={busy} load={load} />}
    {orders && cal && <Synced age={cal.age} unread={cal.unread ?? 0} />}
    {orders && edits && <Times api={api} sale={sale} orders={orders} busy={cal?.busy ?? []} edits={edits} setEdits={setEdits} />}
    {!api.demo && orders && visits !== undefined && <Visitors v={visits} />}
    {tab === 'review' && err && <div className="pops low" role="status"><div className="pop" onClick={() => setErr('')}>{err}</div></div>}
    <div className="tabs">{board && <button aria-pressed={tab === 'review'} onClick={() => setTab('review')}>Zu klären{waits > 0 && <b className="dot">{waits}</b>}</button>}<button aria-pressed={tab === 'orders'} onClick={() => setTab('orders')}>Reservierungen</button><button aria-pressed={tab === 'items'} onClick={() => setTab('items')}>Artikel</button></div>
    {tab === 'review' && board ? <Review api={api} items={items} board={board} busy={busy} run={run} drafts={replies} setDrafts={setReplies} /> : tab !== 'items' ? <>
      {orders && place !== undefined && <AddressBox place={place} own={own} keep={v => setOwn(local(v))} save={async v => { const r = await api.place(v); if (r === null) throw new ApiError('state'); setPlace(r); setOwn(local('')) }} />}
      {orders === null ? <p>Lädt…</p> : !list.length && <p className="empty">Noch keine Reservierungen.</p>}
      {groups.filter(g => g.o.length).map(g => <section key={g.t} className="group" aria-label={g.t}><h2>{g.t} ({g.o.length})</h2>
        {g.o.map(o => { const active = o.state === 'new' || o.state === 'confirmed', late = o.state === 'new' && age(o) >= HOLD_MIN, packs = explain(rowsOf(o), items, sale.deals).filter(e => e.deal), pack = (id: string) => packs.find(e => e.ids.includes(id)); return <article key={o.id} id={`o-${o.id}`} className={`card ${late ? 'late' : ''}`}>
          <div className="row"><h3>{o.name}</h3><small>{o.code}</small></div>
          <p>{o.slot ? <>Abholung <b>{slotLabel(o.slot, 'de-DE')}</b></> : 'Abholung noch offen'} · <a href={`tel:+${o.phone}`}>+{o.phone}</a> · {age(o) < 60 ? `vor ${Math.max(0, age(o))} Min.` : age(o) < 2880 ? `vor ${Math.floor(age(o) / 60)} Std.` : `vor ${Math.floor(age(o) / 1440)} Tagen`}</p>
          {active && (move === o.id ? <div className="acts"><select aria-label="Neuer Termin" disabled={busy} value="" onChange={e => { const s = e.target.value; setMove(null); void run(() => api.move(o.id, s === '-' ? '' : s)) }}><option value="">Neuen Termin wählen</option><option value="-">Noch offen lassen</option>{free.map(d => <optgroup key={d.date} label={slotLabel(d.times[0]!.id, 'de-DE').split(', ').slice(0, 2).join(', ')}>{d.times.map(t => <option key={t.id} value={t.id}>{slotLabel(t.id, 'de-DE')}{isShut(blocksOf(edits), t.id) ? ' (von euch gesperrt)' : cal?.busy.includes(t.id) && ' (im Kalender belegt)'}</option>)}</optgroup>)}</select><button className="link" onClick={() => setMove(null)}>Abbrechen</button></div> : <button className="link" onClick={() => setMove(o.id)}>Termin ändern</button>)}
          {active && o.slot && o.slot.slice(0, 10) < readyOn(o) && <p className="warn">Achtung: Der Termin liegt vor dem {tag(readyOn(o))}. Erst dann ist alles verfügbar. Bitte den Termin ändern.</p>}
          {late && <p className="warn">Wartet seit über zwei Stunden auf eure SMS.</p>}
          {kidsNote(o.note).note && <p><small>Nachricht der Person:</small> „{kidsNote(o.note).note}“</p>}
          <ul className="lines">{o.order_lines.map(l => { const i = byId.get(l.item_id); return <li key={l.item_id}><span className={l.state === 'released' ? 'off' : ''}>#{l.item_id} {i?.title ?? 'Unbekannter Artikel'}{pack(l.item_id) ? <small> · Teil von „{dealName(pack(l.item_id)!.deal!)}“{i && i.price !== l.price && `, einzeln ${money(i.price)}`}</small> : i && i.price !== l.price && <em className="warn"> Achtung: Preis auf der Seite ist {money(i.price)}</em>}{active && i?.later && l.state !== 'released' && <small className="avail">Verfügbar ab {tag(i.later)}</small>}</span>
            <b>{l.offer !== null ? `Angebot ${money(l.offer)} (Preis ${money(l.price)})` : money(l.price)}</b>
            {active && l.state === 'offer' && <>{notes?.carts[l.item_id] ? <Sure label="Annehmen" sure="Hält gerade jemand frei. Trotzdem?" disabled={busy} run={() => void run(() => api.line(o.id, l.item_id, 'accept'))} /> : <button className="btn" disabled={busy} onClick={() => void run(() => api.line(o.id, l.item_id, 'accept'))}>Annehmen</button>}<button className="btn" disabled={busy} onClick={() => void run(() => api.line(o.id, l.item_id, 'drop'))}>Ablehnen</button></>}
            {active && l.state === 'held' && o.order_lines.length > 1 && <Sure label="Freigeben" sure="Wirklich?" disabled={busy} run={() => void run(() => api.line(o.id, l.item_id, 'drop'))} />}</li> })}</ul>
          {active && packs.some(e => e.ids.some(id => o.order_lines.some(l => l.item_id === id && l.state === 'released'))) && <p className="warn">Paket nicht mehr vollständig. Für den Rest gilt weiter der Paketanteil, bitte sprecht den Preis bei Bedarf ab.</p>}
          <p>{o.state === 'done' ? `Abgeholt, ${money(lineSum(o, 'sold')).replace('Free', '$0')}` : o.state === 'cancelled' ? 'Freigegeben' : <>Summe: <b>{money(dueIn(o, 'held').full).replace('Free', '$0')}</b></>}</p>
          {(active || o.state === 'done') && kidsNote(o.note).kids && (d => <p className="kidstars">★ Sternsuche: {KIDS_OFF} % Rabatt{d.off ? <>, {active ? <>bitte <b>{money(d.pay)}</b> kassieren</> : 'schon abgezogen'} <small>(statt {money(d.full)}, nur Festpreise)</small></> : <> <small>(gilt nur für Festpreise, hier nichts abzuziehen)</small></>}</p>)(dueIn(o, active ? 'held' : 'sold'))}
          {active && pageSum(o).odd && <p className="warn">Vorsicht: Mindestens ein Preis weicht von eurer Seite ab. Im SMS-Entwurf stehen die Preise der Seite, zusammen {money(pageSum(o).pay).replace('Free', '$0')}. Bitte vor dem Absenden prüfen.</p>}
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
    </> : !orders ? <p>Lädt…</p> : <>
      {!!Object.keys(notes?.offers ?? {}).length && <p><small>Von wem ein Angebot ist, erfahrt ihr, sobald die Person es mit Name und Nummer abschickt.{notes?.timed && ' Nur angeklebte Angebote verschwinden nach 15 Minuten, abgeschickte bleiben, bis ihr entscheidet.'}</small></p>}
      {board && <Update api={api} board={board} busy={busy} run={run} />}
      <Stock last={sale.lastDay} api={api} items={items} rooms={rooms} data={{ orders, live, notes, board }} busy={busy} err={err} clearErr={() => setErr('')} run={run} load={load} open={id => { setTab('orders'); setJump(id) }} draft={draft} setDraft={setDraft} edits={edits} />
    </>}
    {!api.demo && (pw ? <Password api={api} close={() => setPw(false)} /> : <p className="quiet"><button className="link" onClick={() => setPw(true)}>Passwort ändern</button></p>)}
  </div>
}

/** Wann die belegten Zeiten zuletzt aus dem Kalender kamen. age in Sekunden, null: noch nie. */
function Synced({ age, unread }: { age: number | null; unread: number }) {
  if (age === null) return <p className="stats"><small>Familienkalender: noch nicht abgeglichen. Es gelten nur die Zeiten, die ihr hier selbst sperrt.</small></p>
  const min = Math.floor(age / 60), when = min < 1 ? 'gerade eben' : min < 120 ? `vor ${min} Min.` : min < 2880 ? `vor ${Math.floor(min / 60)} Stunden` : `vor ${Math.floor(min / 1440)} Tagen`
  return <div className="synced"><p className="stats"><small>Kalender zuletzt abgeglichen: {when}</small></p>{age > 7200 && <p className="warn">Der Abgleich hängt. Es gilt der letzte Stand. Was ihr seitdem eingetragen habt, sperrt noch keine Abholzeiten.</p>}{unread > 0 && <p className="warn">{unread === 1 ? '1 Termin oder eine Serie aus eurem Kalender konnte' : `${unread} Termine oder Serien aus eurem Kalender konnten`} nicht gelesen werden und {unread === 1 ? 'sperrt' : 'sperren'} keine Abholzeiten.</p>}</div>
}

/** Wie oft die Seite besucht wurde. Ein Gerät ist eine Person, eigene Geräte zählen nicht mit. */
function Visitors({ v }: { v: Visits | null }) {
  if (!v) return <p className="stats"><small>Besucherzähler: startet, sobald update-2.sql in Supabase ausgeführt ist.</small></p>
  const t = v.days.find(d => d.day === v.today), day = (s: string) => new Date(`${s}T12:00`).toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric', month: 'numeric' }), n = (p: number, k: number) => `${p} ${p === 1 ? 'Person' : 'Personen'}, ${k} ${k === 1 ? 'Besuch' : 'Besuche'}`
  return <details className="visits"><summary><span>Besucher heute: <b>{t?.people ?? 0}</b> · insgesamt: <b>{v.people}</b></span></summary>
    {v.since ? <><p>Insgesamt {n(v.people, v.visits)} seit {day(v.since)}</p><ul className="lines">{v.days.map(d => <li key={d.day}><span>{d.day === v.today ? 'Heute' : day(d.day)}</span><b>{n(d.people, d.visits)}</b></li>)}</ul></> : <p>Noch keine Besuche gezählt.</p>}
    <small>Gezählt werden Geräte: Wer mit Handy und Computer schaut, zählt zweimal. Wer nach 30 Minuten Pause wiederkommt, macht einen neuen Besuch. Geräte, auf denen ihr angemeldet wart, zählen nicht.</small></details>
}

const PW: Record<string, string> = { network: SAY.network!, login: 'Eure Anmeldung ist abgelaufen. Bitte neu anmelden und dann noch einmal versuchen.', pw_fresh: 'Zur Sicherheit braucht es dafür eine frische Anmeldung. Bitte oben auf „Abmelden“ tippen, neu anmelden und gleich noch einmal versuchen.', pw_same: 'Das ist schon euer jetziges Passwort. Bitte ein anderes wählen.', pw_weak: 'Dieses Passwort ist zu leicht zu erraten. Bitte ein anderes wählen.', pw_old: 'Bitte auch das bisherige Passwort eingeben. Ist es schon eingetragen, stimmt es nicht.', pw_other: 'Das hat nicht geklappt. Bitte abmelden, neu anmelden und noch einmal versuchen.' }
/** Das Passwort steht nur im Eingabefeld und geht direkt an die Anmeldung. */
function Password({ api, close }: { api: Api; close: () => void }) {
  const [a, setA] = useState(''), [b, setB] = useState(''), [old, setOld] = useState(''), [askOld, setAskOld] = useState(false), [err, setErr] = useState(''), [busy, setBusy] = useState(false), [ok, setOk] = useState(false)
  const go = async (e: React.FormEvent) => {
    e.preventDefault(); setErr('')
    if (a.length < 12) return setErr('Das neue Passwort braucht mindestens 12 Zeichen.')
    if (new TextEncoder().encode(a).length > 72) return setErr('Das Passwort ist zu lang, höchstens 72 Zeichen.')
    if (a !== b) return setErr('Die beiden neuen Passwörter sind nicht gleich.')
    setBusy(true); try { await api.password(a, old || undefined); setA(''); setB(''); setOld(''); setOk(true) } catch (x) { const c = x instanceof ApiError ? x.code : 'network'; if (c === 'pw_old') setAskOld(true); setErr(PW[c] ?? PW.pw_other!) }
    setBusy(false)
  }
  if (ok) return <p className="info" role="status">Das Passwort ist geändert. <button className="link" onClick={close}>Schließen</button></p>
  return <form className="login card" onSubmit={e => void go(e)} noValidate><h2>Passwort ändern</h2>
    {askOld && <><label htmlFor="pw0">Bisheriges Passwort</label><input id="pw0" type="password" autoComplete="current-password" value={old} onChange={e => setOld(e.target.value)} /></>}
    <label htmlFor="pw1">Neues Passwort, mindestens 12 Zeichen</label><input id="pw1" type="password" autoComplete="new-password" value={a} onChange={e => setA(e.target.value)} />
    <label htmlFor="pw2">Neues Passwort noch einmal</label><input id="pw2" type="password" autoComplete="new-password" value={b} onChange={e => setB(e.target.value)} />
    <p className="err" role="alert">{err}</p><button className="btn main" disabled={busy}>Passwort speichern</button><button type="button" className="link" onClick={close}>Abbrechen</button></form>
}

function Login({ api, done, back }: { api: Api; done: () => void; back: () => void }) {
  const [email, setEmail] = useState(''), [pw, setPw] = useState(''), [err, setErr] = useState(''), [busy, setBusy] = useState(false)
  const go = async (e: React.FormEvent) => { e.preventDefault(); setBusy(true); setErr(''); try { await api.login(email.trim(), pw); done() } catch (x) { setErr(SAY[x instanceof ApiError ? x.code : 'network'] ?? 'Anmelden hat nicht geklappt.'); setBusy(false) } }
  return <div className="seller"><h1>Anmelden</h1><form className="login" onSubmit={e => void go(e)}>
    <label htmlFor="email">E-Mail</label><input id="email" type="email" autoComplete="username" required value={email} onChange={e => setEmail(e.target.value)} />
    <label htmlFor="pw">Passwort</label><input id="pw" type="password" autoComplete="current-password" required value={pw} onChange={e => setPw(e.target.value)} />
    <p className="err" role="alert">{err}</p><button className="btn main" disabled={busy}>Anmelden</button><button type="button" className="link" onClick={back}>Zur Verkaufsseite</button></form></div>
}
