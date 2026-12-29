import { useCallback, useEffect, useRef, useState, type DragEvent, type ReactNode } from 'react'
import type { Item, RoomDef } from './types'
import type { Api, Board, Live, Notes, Order } from './api'
import { matches, money, slotLabel } from './message'
import { GONE, hiddenPics, photo, picsOf, removed, shrink, type Edit } from './pics'
import { Bulk, From, setFrom, tag, type Risk } from './From'
import { ApiError } from './api'
import { Camera, isNew } from './Camera'

export interface Data { orders: Order[]; live: Live; notes: Notes | null; board: Board | null }
export type Drafts = Record<string, { id: string; text: string }>
type State = 'available' | 'held' | 'sold'
const NAMES: Record<State, string> = { available: 'Frei', held: 'Reserviert', sold: 'Verkauft' }
export const when = (s: string) => new Date(s).toLocaleString('de-DE', { timeZone: 'America/Los_Angeles', day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' })

/** Was mit einem Artikel gerade ist. order: die Reservierung, zu der er gehört. */
function look(i: Item, d: Data) {
  const st: State = d.live[i.id] ?? (i.status === 'pending' ? 'held' : i.status), fixed = i.status === 'sold'
  const order = fixed || !d.live[i.id] ? undefined : d.orders.find(o => (st === 'held' ? o.state === 'new' || o.state === 'confirmed' : o.state === 'done') && o.order_lines.some(l => l.item_id === i.id && l.state === st))
  const cart = d.notes?.carts[i.id], sent = d.orders.filter(o => (o.state === 'new' || o.state === 'confirmed') && o.order_lines.some(l => l.item_id === i.id && l.state === 'offer')).length
  return { st: fixed ? 'sold' as State : st, fixed, order, cart: cart && !cart.mine ? cart : undefined, sent }
}
/** Ändert sich davon etwas, während die Rückfrage offen ist, wird neu gefragt. */
const risk = (i: Item, d: Data) => { const x = look(i, d); return [x.st, x.order?.id, !!x.cart, x.sent].join() }

/** Alle Artikel für die Verkäufer: Fotos, Verkauft-Knopf, Hinweise an Claude. */
export function Stock({ last, api, items: all, rooms, data, busy, err, clearErr, run, load, open, draft, setDraft, edits: marks }: { /** Letzter Verkaufstag. */ last: string; /** null: Fotos und Artikel lassen sich noch nicht löschen. */ edits: Edit[] | null; api: Api; /** Ohne den Stand der Datenbank, der steht in data. */ items: Item[]; rooms: RoomDef[]; data: Data; busy: boolean; err: string; clearErr: () => void; run: (f: () => Promise<unknown>) => Promise<void>; load: () => Promise<Data | null>; /** Zur Reservierung springen. */ open: (order: string) => void; /** Angefangene Hinweise. Sie bleiben auch beim Filtern und Wechseln stehen. */ draft: Drafts; setDraft: React.Dispatch<React.SetStateAction<Drafts>> }) {
  // Im Testmodus lassen sich Artikel löschen, aber keine Fotos ändern.
  const off = removed(marks), items = all.filter(i => !off.has(i.id)), edits = api.demo ? null : marks
  const [q, setQ] = useState(''), [room, setRoom] = useState(''), [show, setShow] = useState<'' | State | 'hint' | 'later'>(''), [many, setMany] = useState<string[] | null>(null)
  const [ask, setAsk] = useState<string | null>(null), [note, setNote] = useState(''), [undo, setUndo] = useState<{ title: string; what: string; run: () => Promise<unknown> } | null>(null), [del, setDel] = useState<string | null>(null)
  const [cam, setCam] = useState<{ item?: Item; files?: File[] } | null>(null), shut = useCallback(() => { setCam(null); void load() }, [load]), taken = new Set(all.map(i => i.from)), shot = [...new Set((edits ?? []).filter(e => e.state === 'added' && isNew(e.item_id) && !taken.has(e.item_id)).map(e => e.item_id))].reverse(), fresh = shot.filter(id => !off.has(id))
  // Daneben losgelassen: Sonst öffnet der Browser das Bild und die Seite ist weg.
  useEffect(() => { const f = (e: Event) => e.preventDefault(); addEventListener('dragover', f); addEventListener('drop', f); return () => { removeEventListener('dragover', f); removeEventListener('drop', f) } }, [])
  useEffect(() => { if (!undo) return; const t = setTimeout(() => setUndo(null), 15000); return () => clearTimeout(t) }, [undo])
  const roomName = new Map(rooms.map(r => [r.id, r.name])), hintsOf = (id: string) => (data.board?.hints ?? []).filter(h => h.item_id === id), waiting = (id: string) => hintsOf(id).some(h => !h.done_at)
  const fits = (i: Item, f: typeof show) => !f || (f === 'hint' ? waiting(i.id) : f === 'later' ? !!i.later && look(i, data).st !== 'sold' : look(i, data).st === f), base = items.filter(i => (!room || i.room === room) && matches(i, q.replace('#', ''))), seen = base.filter(i => fits(i, show))
  const put = (id: string, d: { id: string; text: string } | null) => setDraft(o => { const n = { ...o }; if (d) n[id] = d; else delete n[id]; return n })
  // Vor der Rückfrage und direkt vor dem Eintragen neu nachsehen, damit keine Reservierung übersehen wird.
  const start = async (i: Item) => { setNote(''); clearErr(); setUndo(null); setDel(null); if (await load()) setAsk(i.id) }
  const sell = async (i: Item) => {
    const before = risk(i, data), d = await load(); if (!d) return
    if (risk(i, d) !== before) { setNote('Hier hat sich gerade etwas geändert. Bitte noch einmal ansehen.'); return }
    const { st, order } = look(i, d)
    await run(async () => { if (order) await api.line(order.id, i.id, 'drop'); await api.item(i.id, 'sold'); setAsk(null); setUndo({ title: i.title, what: 'als verkauft eingetragen', run: () => api.item(i.id, st === 'held' && !order && d.live[i.id] ? 'held' : 'available') }) })
  }
  const askDel = async (id: string) => { setNote(''); clearErr(); setUndo(null); setAsk(null); if (await load()) setDel(id) }
  /** Markieren. Ging nur die Antwort verloren, ist es trotzdem geschafft. */
  const mark = async (id: string) => { try { await api.editPhoto(id, GONE, 'hide') } catch (e) { if (!removed(await api.photos().catch(() => null)).has(id)) throw e } }
  /** Zuerst sperren, damit niemand mehr reserviert, dann markieren. Neu Fotografiertes ist noch nicht im Verkauf und wird nur markiert. */
  const half = useRef<Record<string, State>>({}) // Stand vor einem Versuch, der nur bis „verkauft“ kam
  const wipe = async (id: string, i?: Item) => {
    let was: State = 'available', now: State = was
    if (i) {
      const before = risk(i, data), d = await load(); if (!d) return
      if (risk(i, d) !== before) { setNote('Hier hat sich gerade etwas geändert. Bitte noch einmal ansehen.'); return }
      const x = look(i, d); now = x.st; was = half.current[id] ?? now; if (x.order && x.st === 'held') return
    }
    await run(async () => {
      if (i && now !== 'sold') await api.item(id, 'sold')
      // Auch die Fotos, aus denen er entstand: Sonst tauchten sie wieder als „Neu fotografiert“ auf, sobald Claude ihn aus der Liste nimmt.
      try { if (i?.from) await mark(i.from); await mark(id) } catch (e) { if (!i) throw e; half.current[id] = was; throw new ApiError('del_half') }
      delete half.current[id]
      setDel(null); setUndo({ title: i?.title ?? 'Neuer Artikel', what: 'gelöscht', run: () => bring(id, i, was) })
    })
  }
  const bring = async (id: string, i?: Item, to: State = 'available') => { await api.editPhoto(id, GONE, 'show'); if (i?.from) await api.editPhoto(i.from, GONE, 'show'); if (i && to !== 'sold') try { await api.item(id, to) } catch { throw new ApiError('del_back') } }
  const gone = [...all.filter(i => off.has(i.id)).map(i => ({ id: i.id, i, title: i.title, pic: picsOf(i)[0]! })), ...shot.filter(id => off.has(id)).map(id => ({ id, i: undefined, title: 'Neu fotografiert', pic: marks!.find(e => e.item_id === id && e.state === 'added')!.photo }))]
  /** Der Löschknopf und seine Rückfrage, ganz unten in der Karte, weit weg von „Verkauft“. */
  const bin = (id: string, i?: Item) => {
    if (!marks) return null
    if (del !== id) return <div className="bin"><button className="link" disabled={busy} onClick={() => void askDel(id)}>Artikel löschen</button></div>
    const x = i && look(i, data), held = x?.st === 'held' ? x.order : undefined
    return <div className="asking" role="group" aria-label="Artikel löschen">{note && <p className="warn">{note}</p>}
      {held ? <><p className="warn">„{i!.title}“ lässt sich gerade nicht löschen.</p><p>{held.name} hat ihn reserviert. Bitte zuerst die Reservierung erledigen oder freigeben, danach könnt ihr ihn löschen.</p></>
        : <><p><b>„{i?.title ?? 'Neuer Artikel'}“ wirklich löschen?</b></p>{x?.cart && <p className="warn">Achtung: Jemand hält diesen Artikel gerade frei, noch {Math.ceil(x.cart.left / 60)} Min.</p>}{!!x?.sent && <p className="warn">{x.sent === 1 ? 'Ein abgeschicktes Angebot wird' : `${x.sent} abgeschickte Angebote werden`} damit abgelehnt.</p>}<p><small>{i ? 'Käufer sehen ihn dann nirgends mehr. ' : ''}Ihr könnt ihn oben unter „Gelöscht“ wiederherstellen.</small></p></>}
      <div className="acts">{held ? <button className="btn main" onClick={() => open(held.id)}>Zur Reservierung</button> : <button className="btn danger" disabled={busy} onClick={() => void wipe(id, i)}>Ja, löschen</button>}<button className="btn" onClick={() => setDel(null)}>Abbrechen</button></div></div>
  }
  const riskOf = (i: Item): Risk => { const x = look(i, data); return { held: x.st === 'held' ? x.order?.name ?? 'Jemand' : undefined, cart: !!x.cart, bids: x.sent } }
  const save = async (id: string, day: string | null) => { let ok = false; await run(async () => { await setFrom(api, id, day, await api.photos() ?? []); ok = true }); return ok }
  return <>
    {cam && <Camera api={api} item={cam.item} files={cam.files} hints={!!data.board} close={shut} />}
    {edits && <Drop className="newitem" text="Loslassen: neuer Artikel" take={files => setCam({ files })}><button className="btn main shoot" onClick={() => setCam({})}>Neuen Artikel fotografieren</button><p className="mouse"><small>Oder Fotos eines neuen Artikels hierher ziehen.</small></p></Drop>}
    {fresh.length > 0 && <section className="fresh"><h2>Neu fotografiert ({fresh.length})</h2><small>Noch nicht im Verkauf. Claude sieht sich die Fotos an und trägt den Artikel ein.</small>
      <ul className="stock">{fresh.map(id => { const own = (edits ?? []).filter(e => e.item_id === id && e.state === 'added').map(e => e.photo); return <li key={id}>
        <Photos ids={own} title="Neuer Artikel" />{hintsOf(id).map(h => <p key={h.id}>{h.body}</p>)}<small>{own.length === 1 ? '1 Foto' : `${own.length} Fotos`} · {id}</small>
        {bin(id)}</li> })}</ul></section>}
    <div className="find"><input type="search" aria-label="Artikel suchen" placeholder="Suchen: Titel oder Nummer" value={q} onChange={e => setQ(e.target.value)} />
      <select aria-label="Raum" value={room} onChange={e => setRoom(e.target.value)}><option value="">Alle Räume</option>{rooms.filter(r => items.some(i => i.room === r.id)).map(r => <option key={r.id} value={r.id}>{r.name}</option>)}</select></div>
    <div className="tabs chips">{([['', 'Alle'], ['available', 'Frei'], ['held', 'Reserviert'], ['sold', 'Verkauft'], ...(marks ? [['later', 'Noch nicht verfügbar']] : []), ...(data.board ? [['hint', 'Offener Hinweis']] : [])] as [typeof show, string][]).map(([k, t]) => <button key={k} aria-pressed={show === k} onClick={() => setShow(k)}>{t} {base.filter(i => fits(i, k)).length}</button>)}</div>
    {gone.length > 0 && <details className="gone"><summary>Gelöscht ({gone.length})</summary><p><small>Nach dem Wiederherstellen ist ein Artikel wieder zu haben, auch wenn er vorher verkauft war.</small></p>
      <ul>{gone.map(g => <li key={g.id}><img src={photo(g.pic)} alt="" loading="lazy" /><span>{g.title}<br /><small>{g.i ? `#${g.id} · ${money(g.i.price)}` : g.id}</small></span><button className="btn" disabled={busy} onClick={() => { setUndo(null); void run(() => bring(g.id, g.i)) }}>Wiederherstellen</button></li>)}</ul></details>}
    {!data.board && <p className="info">Hinweise und Fragen von Claude sind noch nicht eingeschaltet. Dafür fehlt das Datenbank-Update „update-2.sql“. Alles andere geht schon.</p>}
    {!edits && !api.demo && <p className="info">Fotos löschen und hochladen: startet, sobald „update-3.sql“ in Supabase ausgeführt ist.</p>}
    {edits && !api.canSort() && !api.demo && <p className="info">Fotos sortieren: startet, sobald „update-4.sql“ in Supabase ausgeführt ist.</p>}
    {marks && !many && <div><button className="btn" onClick={() => setMany([])}>„Verfügbar ab“ für mehrere setzen</button></div>}
    {!seen.length && <p className="empty">Kein Artikel passt dazu.</p>}
    <ul className="stock">{seen.map(i => {
      const { st, fixed, order, cart, sent } = look(i, data), offers = data.notes?.offers[i.id] ?? [], timed = data.notes?.timed, d = draft[i.id], mine = hintsOf(i.id)
      return <li key={i.id} className={many?.includes(i.id) ? 'on' : ''}>
        {many && (st === 'sold' ? <small>Verkauft</small> : <label className="check tick"><input type="checkbox" checked={many.includes(i.id)} onChange={() => setMany(many.includes(i.id) ? many.filter(x => x !== i.id) : [...many, i.id])} /> Ankreuzen</label>)}
        <Shots api={api} i={i} edits={edits} busy={busy} run={run} shoot={() => setCam({ item: i })} />
        <div className="row"><h3>{i.title}</h3><b className="price">{money(i.price)}</b></div>
        <p><small>#{i.id} · {roomName.get(i.room)}</small> <span className={`state ${st}`}>{NAMES[st]}{order && ` ${st === 'sold' ? 'an' : 'für'} ${order.name}`}</span>{i.later && st !== 'sold' && <span className="state later">ab {tag(i.later)}</span>}</p>
        {!!offers.length && <p><small>Angebote: <b>{offers.map(x => money(x.amount) + (!timed ? '' : x.left === null ? ' (abgeschickt)' : ` (noch ${Math.ceil(x.left / 60)} Min.)`)).join(', ')}</b></small></p>}
        {cart && ask !== i.id && <p><small>Wird gerade reserviert, noch {Math.ceil(cart.left / 60)} Min.</small></p>}
        {ask === i.id && st !== 'sold' ? <div className="asking" role="group" aria-label="Verkauft eintragen">
          {note && <p className="warn">{note}</p>}
          {order ? <><p className="warn">Achtung: {order.name} hat diesen Artikel reserviert{order.slot && `, Abholung ${slotLabel(order.slot, 'de-DE')}`}.</p>
            <p>Hat {order.name} ihn abgeholt? Dann tragt es bei der Reservierung ein. Habt ihr ihn an jemand anderen verkauft, fällt er aus dieser Reservierung heraus. Bitte sagt {order.name} dann selbst Bescheid.</p></>
            : <p><b>Als verkauft eintragen?</b></p>}
          {cart && <p className="warn">Achtung: Jemand hält diesen Artikel gerade frei, noch {Math.ceil(cart.left / 60)} Min.</p>}
          {sent > 0 && <p className="warn">{sent === 1 ? 'Ein abgeschicktes Angebot wird' : `${sent} abgeschickte Angebote werden`} damit abgelehnt.</p>}
          {(order || cart || sent > 0) && <p><small>Rückgängig macht den Artikel später nur wieder frei. Reservierung, Freihalten und Angebote kommen dadurch nicht zurück.</small></p>}
          <div className="acts">{order && <button className="btn main" onClick={() => open(order.id)}>Zur Reservierung</button>}<button className={`btn ${order ? '' : 'main'}`} disabled={busy} onClick={() => void sell(i)}>{order ? 'An jemand anderen verkauft' : cart || sent > 0 ? 'Trotzdem verkauft' : 'Ja, verkauft'}</button><button className="btn" onClick={() => setAsk(null)}>Abbrechen</button></div>
        </div> : <div className="acts">
          {st !== 'sold' && <button className="btn sell" disabled={busy} onClick={() => void start(i)}>Verkauft</button>}
          {fixed ? <small>Fest eingetragen</small> : order ? <button className="btn" onClick={() => open(order.id)}>Zur Reservierung</button>
            : st === 'sold' ? <Sure label="Doch nicht verkauft" sure="Wieder frei machen?" disabled={busy} run={() => void run(() => api.item(i.id, 'available'))} />
            : data.live[i.id] ? <Sure label="Wieder frei machen" sure="Wirklich freigeben?" disabled={busy} run={() => void run(() => api.item(i.id, 'available'))} />
            : st === 'available' && <Sure label="Reservieren" sure={cart ? 'Hält gerade jemand frei. Trotzdem?' : 'Als reserviert eintragen?'} disabled={busy} run={() => void run(() => api.item(i.id, 'held'))} />}
          {(offers.some(x => !timed || x.left !== null) || data.notes?.carts[i.id]) && <Sure label="Zettel abnehmen" sure="Alle Zettel abnehmen?" disabled={busy} run={() => void run(() => api.clear(i.id))} />}
        </div>}
        {marks && st !== 'sold' && !many && <From item={i} last={last} risk={riskOf(i)} busy={busy} ask={async () => { clearErr(); return !!await load() }} save={d => save(i.id, d)} />}
        {data.board && <div className="hints">
          {mine.map(h => <div key={h.id} className={h.done_at ? 'done' : ''}><p>{h.body}</p><small>{when(h.created_at)} · {h.done_at ? 'erledigt' : <>offen <Sure link label="Löschen" sure="Wirklich löschen?" disabled={busy} run={() => void run(() => api.dropHint(h.id))} /></>}</small>{h.done_at && h.answer && <p className="answer"><b>Claude:</b> {h.answer}</p>}</div>)}
          {d ? <form onSubmit={e => { e.preventDefault(); if (d.text.trim()) void run(async () => { await api.hint(d.id, i.id, d.text.trim()); put(i.id, null) }) }}>
            <label htmlFor={`h-${i.id}`}>Hinweis an Claude</label><textarea id={`h-${i.id}`} rows={3} maxLength={1000} autoFocus placeholder="Zum Beispiel: Preis 40, oder: Kratzer links" value={d.text} onChange={e => put(i.id, { ...d, text: e.target.value })} />
            <div className="acts"><button className="btn main" disabled={busy || !d.text.trim()}>Hinweis speichern</button><button type="button" className="btn" onClick={() => put(i.id, null)}>Abbrechen</button></div></form>
            : <button className="link" onClick={() => put(i.id, { id: crypto.randomUUID(), text: '' })}>Hinweis an Claude schreiben</button>}
        </div>}
        {bin(i.id, i)}
      </li> })}</ul>
    {many && <Bulk chosen={items.filter(i => many.includes(i.id) && look(i, data).st !== 'sold')} seen={seen.filter(i => look(i, data).st !== 'sold')} set={setMany} last={last} riskOf={riskOf} api={api} load={load} done={() => setMany(null)} />}
    {(err || undo) && <div className="pops low" role="status">{err ? <div className="pop" onClick={clearErr}>{err}</div> : undo && <div className="pop ask"><p><b>{undo.title}</b> ist {undo.what}.</p><div><button className="btn note" disabled={busy} onClick={() => { const u = undo; setUndo(null); void run(u.run) }}>Rückgängig</button><button className="link" onClick={() => setUndo(null)}>Schließen</button></div></div>}</div>}
  </>
}

/** Fotos eines Artikels ansehen, löschen und hochladen. */
function Shots({ api, i, edits, busy, run, shoot }: { shoot: () => void; api: Api; i: Item; edits: Edit[] | null; busy: boolean; run: (f: () => Promise<unknown>) => Promise<void> }) {
  const ids = picsOf(i), [n, set] = useState(0), [work, setWork] = useState(''), now = ids[Math.min(n, ids.length - 1)]!, gone = hiddenPics(edits, i.id)
  const add = async (files: File[]) => {
    await run(async () => { try { for (const [k, f] of files.entries()) { setWork(`Lädt Foto ${k + 1} von ${files.length}…`); let b: Blob; try { b = await shrink(f) } catch { throw new ApiError('image') } await api.addPhoto(i.id, b) } } finally { setWork('') } })
  }
  const [order, setOrder] = useState(false), inner = <><Photos ids={ids} title={i.title} at={set} />
    {edits && order && ids.length > 1 && <Sort key={ids.join()} ids={ids} title={i.title} busy={busy} save={o => void run(() => api.sortPhotos(i.id, o))} />}
    {edits && <div className="shots">
      {ids.length > 1 && api.canSort() && <button className="link" aria-expanded={order} onClick={() => setOrder(!order)}>{order ? 'Sortieren beenden' : 'Fotos sortieren'}</button>}
      {ids.length > 1 ? <Sure key={now} link label="Dieses Foto löschen" sure="Wirklich löschen?" disabled={busy} run={() => void run(() => api.editPhoto(i.id, now, now.startsWith('u-') ? 'drop' : 'hide'))} /> : <small>Letztes Foto, es muss bleiben.</small>}
      <button className="link" onClick={shoot}>Mit Kamera aufnehmen</button>
      <label className={`link ${busy ? 'off' : ''}`}>Fotos hochladen<input type="file" accept="image/jpeg,image/png,image/webp" multiple disabled={busy} aria-label={`Fotos hochladen für ${i.title}`} onChange={e => { const f = [...(e.target.files ?? [])]; e.target.value = ''; if (f.length) void add(f) }} /></label>
      {gone.length > 0 && <button className="link" disabled={busy} onClick={() => void run(async () => { for (const e of gone) await api.editPhoto(i.id, e.photo, 'show') })}>{gone.length === 1 ? 'Gelöschtes Foto' : `${gone.length} gelöschte Fotos`} zurückholen</button>}
      {work && <small role="status">{work}</small>}
      {gone.some(e => e.photo === i.id) && <small>Das Hauptbild ist gelöscht. Im 3D-Raum bleibt der Artikel gleich, bis Claude ihn mit einem neuen Bild austauscht.</small>}
    </div>}</>
  return edits ? <Drop text={`Loslassen: Fotos zu „${i.title}“`} off={busy} take={f => void add(f)}>{inner}</Drop> : inner
}

/** Nimmt Bilder an, die vom Computer hineingezogen werden. */
function Drop({ children, text, take, off, className = '' }: { children: ReactNode; text: string; take: (f: File[]) => void; off?: boolean; className?: string }) {
  const [over, set] = useState(false), [note, setNote] = useState(''), has = (e: DragEvent) => !off && e.dataTransfer.types.includes('Files')
  return <div className={`drop ${className} ${over ? 'over' : ''}`} onDragOver={e => { if (has(e)) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; set(true) } }} onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) set(false) }}
    onDrop={e => { set(false); if (!has(e)) return; e.preventDefault(); const f = [...e.dataTransfer.files], ok = f.filter(x => /^image\//.test(x.type) || /\.hei[cf]$/i.test(x.name)); setNote(ok.length === f.length ? '' : ok.length ? 'Nur Bilder wurden übernommen.' : 'Das war kein Bild. Bitte Fotos hineinziehen.'); if (ok.length) take(ok) }}>
    {children}{over && <b className="here2">{text}</b>}{note && <small role="status">{note}</small>}</div>
}

/** Fotos in eine neue Reihenfolge ziehen, mit Maus oder Finger. Mit Tastatur: Pfeiltasten. Gespeichert wird beim Loslassen. */
function Sort({ ids, title, busy, save }: { ids: string[]; title: string; busy: boolean; save: (ids: string[]) => void }) {
  const [now, set] = useState(ids), [drag, setDrag] = useState(''), move = (p: string, to: number) => { const o = now.filter(x => x !== p); o.splice(to, 0, p); set(o); return o }, done = (o: string[]) => { if (o.join() !== ids.join()) save(o) }
  return <div className="sortbox"><small>Fotos an die richtige Stelle ziehen. Das erste ist das Hauptbild.</small>
    <div className="sort" onPointerDown={e => { const p = (e.target as Element).closest<HTMLElement>('[data-p]')?.dataset.p; if (!p || busy || e.button) return; e.currentTarget.setPointerCapture(e.pointerId); setDrag(p) }}
      onPointerMove={e => { if (!drag) return; const over = document.elementsFromPoint(e.clientX, e.clientY).map(x => x.closest<HTMLElement>('[data-p]')).find(x => x && e.currentTarget.contains(x))?.dataset.p; if (over && over !== drag) move(drag, now.indexOf(over)) }}
      onPointerUp={() => { if (drag) { setDrag(''); done(now) } }} onPointerCancel={() => { setDrag(''); set(ids) }}>
      {now.map((p, k) => <button key={p} type="button" data-p={p} className={drag === p ? 'drag' : ''} aria-label={`${title}, Foto ${k + 1} von ${now.length}, mit Pfeiltasten verschieben`} onKeyDown={e => { const d = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0, to = k + d; if (!d || busy || to < 0 || to >= now.length) return; e.preventDefault(); done(move(p, to)) }}><img src={photo(p)} alt="" draggable={false} /><span>{k ? k + 1 : 'Hauptbild'}</span></button>)}</div></div>
}

/** Fotos zum Wischen, am Computer mit Pfeilen. Geladen wird erst, was in die Nähe des Bildschirms kommt. */
export function Photos({ ids, title, at }: { ids: string[]; title: string; /** Welches Foto gerade zu sehen ist. */ at?: (n: number) => void }) {
  const [n, set] = useState(0), [strip, setStrip] = useState<HTMLDivElement | null>(null), go = (k: number) => strip?.scrollTo({ left: k * strip.clientWidth, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
  return <div className="photos"><div className="strip" ref={setStrip} onScroll={e => { const k = Math.round(e.currentTarget.scrollLeft / e.currentTarget.clientWidth); set(k); at?.(k) }}>{ids.map((p, k) => <img key={p} src={photo(p)} alt={ids.length > 1 ? `${title}, Foto ${k + 1}` : title} loading="lazy" decoding="async" />)}</div>
    {ids.length > 1 && <><button aria-label="Voriges Foto" disabled={!n} onClick={() => go(n - 1)}>‹</button><button aria-label="Nächstes Foto" disabled={n === ids.length - 1} onClick={() => go(n + 1)}>›</button><span>{n + 1} von {ids.length}</span></>}</div>
}

/** Zweiter Klick bestätigt, damit nichts aus Versehen passiert. */
export function Sure({ label, sure, run, disabled, link }: { label: string; sure: string; run: () => void; disabled?: boolean; link?: boolean }) {
  const [on, set] = useState(false)
  useEffect(() => { if (!on) return; const t = setTimeout(() => set(false), 5000); return () => clearTimeout(t) }, [on])
  return <button className={link ? 'link' : 'btn'} disabled={disabled} onClick={() => { if (on) { set(false); run() } else set(true) }}>{on ? sure : label}</button>
}
