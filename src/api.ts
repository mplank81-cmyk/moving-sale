import { storeKey } from './keys'
import { GONE, endDay, fromDay, setPhotoBase, type Edit } from './pics'
import { shutBlock } from './times'
import type { Stroller } from './crowd'
import type { Sale } from './types'
import { parsePhone } from './phone'

export type Live = Record<string, 'held' | 'sold'>
export type LineState = 'held' | 'offer' | 'released' | 'sold'
export type OrderState = 'new' | 'confirmed' | 'done' | 'cancelled'
export interface ReqLine { id: string; price: number; offer?: number }
export interface Request { id: string; name: string; phone: string; slot: string; note: string; lines: ReqLine[] }
export type Result = { ok: true; code: string } | { ok: false; error: 'name' | 'phone' | 'items' | 'limit' | 'busy' | 'taken' | 'slot'; items?: string[] }
export interface Order { id: string; code: string; name: string; phone: string; slot: string; note: string; state: OrderState; created_at: string; order_lines: { item_id: string; price: number; offer: number | null; state: LineState }[] }
export interface Mine { state: OrderState; slot?: string; lines: Record<string, LineState> }
/** Ein Angebot ohne Namen. left: Restzeit in Sekunden, null heißt abgeschickt (oder ältere Datenbank) und ohne Frist. */
export interface Offer { amount: number; left: number | null; mine: boolean }
/** Zettel an den Artikeln, höchstes Angebot zuerst. timed: Die Datenbank kennt schon die 15 Minuten für Angebote. carts: wie viele Sekunden der Artikel noch freigehalten wird. */
export interface Notes { timed: boolean; offers: Record<string, Offer[]>; carts: Record<string, { left: number; mine: boolean; /** Lässt sich noch einmal verlängern. Fehlt bei älterer Datenbank. */ more?: boolean }> }
/** Hinweis der Verkäufer an Claude. done_at: erledigt, answer ist die kurze Antwort. */
export interface Hint { id: string; item_id: string; body: string; created_at: string; done_at: string | null; answer: string }
/** Frage von Claude zu einem Foto. replied_at: von euch beantwortet, done_at: von Claude erledigt. */
export interface Card { id: string; item_id: string | null; question: string; has_photo: boolean; created_at: string; reply: string; choice: '' | 'sell' | 'keep'; replied_at: string | null; done_at: string | null; answer: string }
/** Alles zwischen Verkäufern und Claude. request: letzte Bitte um ein Update. */
export interface Board { hints: Hint[]; cards: Card[]; request: { requested_at: string; handled_at: string | null; message: string } | null }
/** Besucher: people sind verschiedene Geräte. days neueste zuerst, höchstens 14, Tage ohne Besuch fehlen. */
export interface Visits { today: string; since: string | null; people: number; visits: number; days: { day: string; people: number; visits: number }[] }
export const PHOTOS = 'sale-photos'
export const HOLD_SECONDS = 900
export type OrderAction = 'confirm' | 'release' | 'done' | 'undo'

export interface Api {
  demo: boolean
  live(): Promise<Live>
  /** Abholzeiten, die nicht mehr gehen: vergeben oder laut Kalender der Verkäufer belegt. */
  slots(): Promise<string[]>
  /** null: Die Datenbank kennt noch keine gemeinsamen Zettel. */
  notes(): Promise<Notes | null>
  /** Angebot anheften, null nimmt es ab. */
  bid(item: string, amount: number | null): Promise<boolean>
  /** 15 Minuten freihalten. false: Jemand war schneller. null: Schon zehn Artikel gleichzeitig. */
  hold(item: string, on: boolean): Promise<boolean | null>
  /** Eigenes Freihalten einmal um 15 Minuten verlängern. Gibt zurück, was jetzt freigehalten wird. */
  extend(items: string[]): Promise<string[]>
  reserve(r: Request): Promise<Result>
  cancel(id: string): Promise<boolean>
  mine(id: string): Promise<Mine | null>
  /** Volle Abholadresse zu einer eigenen offenen Reservierung. null: noch nichts zugesagt, keine hinterlegt oder update-5.sql fehlt. */
  address(id: string): Promise<string | null>
  /** Hinterlegte Abholadresse der Verkäufer, '' heißt keine. next speichert sie vorher, '' löscht sie. null: update-5.sql fehlt. */
  place(next?: string): Promise<string | null>
  /** Belegte Zeiten aus dem Kalender. age: Sekunden seit dem letzten Abgleich, null heißt noch nie. unread: Termine oder Serien, die sich nicht lesen ließen. Insgesamt null: update-6.sql fehlt. */
  busy(): Promise<{ age: number | null; busy: string[]; unread?: number } | null>
  signedIn(): boolean
  login(email: string, password: string): Promise<void>
  logout(): void
  orders(): Promise<Order[]>
  order(id: string, a: OrderAction): Promise<void>
  line(id: string, item: string, a: 'accept' | 'drop'): Promise<void>
  move(id: string, slot: string): Promise<void>
  item(id: string, s: 'available' | 'held' | 'sold'): Promise<void>
  /** Alle Zettel eines Artikels abnehmen. */
  clear(item: string): Promise<void>
  /** Hinweise neueste zuerst, Karten älteste zuerst. null: Die Datenbank kennt das noch nicht (update-2.sql fehlt). */
  board(): Promise<Board | null>
  /** Gleiche Nummer noch einmal: ersetzt den Text, statt doppelt zu speichern. */
  hint(id: string, item: string, text: string): Promise<void>
  dropHint(id: string): Promise<void>
  /** Karte beantworten. */
  answer(id: string, reply: string, choice: Card['choice']): Promise<void>
  /** Vorschaubild einer Karte, Base64. */
  photo(id: string): Promise<string>
  /** Diesen Besuch anonym zählen. Eigene Geräte und automatische Prüfungen zählen nicht. */
  visit(): void
  /** Meldet, wo man gerade ist, und gibt die anderen zurück. here null: nur zuschauen. null: geht (noch) nicht. */
  stroll(here: { figure: string; room: string; item: string } | null): Promise<Stroller[] | null>
  /** Fotoänderungen der Verkäufer. null: Die Datenbank kennt das noch nicht (update-3.sql fehlt). */
  photos(): Promise<Edit[] | null>
  editPhoto(item: string, photo: string, a: 'hide' | 'show' | 'drop'): Promise<void>
  addPhoto(item: string, file: Blob): Promise<void>
  /** false: update-4.sql fehlt noch. Steht nach photos() fest. */
  canSort(): boolean
  sortPhotos(item: string, photos: string[]): Promise<void>
  /** null: Die Datenbank zählt noch nicht (update-2.sql fehlt). */
  visits(): Promise<Visits | null>
  /** Um ein Update bitten. */
  request(): Promise<void>
  /** Eigenes Passwort ändern. old nur, wenn der Server es verlangt (Meldung pw_old). */
  password(next: string, old?: string): Promise<void>
  purge(): Promise<number>
}
/** code: network, login, denied oder die Meldung der Datenbank (taken, in_order, state). */
export class ApiError extends Error { constructor(readonly code: string) { super(code) } }

export function connect(b: Sale['backend']): Api | null { return !b ? null : 'demo' in b ? demo() : rest(b.url.replace(/\/$/, ''), b.key) }

const store = { get: (k: string) => { try { return localStorage.getItem(k) } catch { return null } }, set: (k: string, v: string | null) => { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v) } catch { /* gesperrt */ } } }

/** Geheime Zufallsnummer dieses Geräts. Damit erkennt die Datenbank die eigenen Zettel. */
let device = ''
const who = () => { if (!device) { device = store.get(storeKey('moving-sale-device-v1')) ?? ''; if (!/^[0-9a-f-]{36}$/.test(device)) { device = crypto.randomUUID(); store.set(storeKey('moving-sale-device-v1'), device) } } return device }

/** Eigene Zufallsnummer nur zum Zählen, getrennt von Zetteln und Reservierungen. 'own': Hier hat sich einmal jemand als Verkäufer angemeldet. */
const VISIT = storeKey('moving-sale-visit-v1')

/* ---------- Supabase ---------- */
interface Session { access: string; refresh: string; until: number }
function rest(url: string, key: string): Api {
  const K = storeKey('moving-sale-seller-v1')
  let s: Session | null = null; try { s = JSON.parse(store.get(K) ?? 'null') as Session | null } catch { /* neu anmelden */ }
  const keep = (x: Session | null) => { s = x; store.set(K, x && JSON.stringify(x)) }
  const http = async (path: string, body?: unknown, token?: string, method = body ? 'POST' : 'GET') => {
    // AbortSignal.timeout fehlt in älteren Browsern.
    let r: Response, t: string; const stop = new AbortController(), clock = setTimeout(() => stop.abort(), 15000)
    try { r = await fetch(url + path, { method, cache: 'no-store', signal: stop.signal, headers: { apikey: key, ...(body ? { 'content-type': 'application/json' } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined }); t = await r.text() } catch { throw new ApiError('network') } finally { clearTimeout(clock) }
    let j: unknown = null; try { j = t ? JSON.parse(t) : null } catch { /* kein JSON */ }
    return { status: r.status, ok: r.ok, j }
  }
  const call = async <T,>(path: string, body?: unknown, token?: string): Promise<T> => {
    const r = await http(path, body, token)
    if (r.ok) return r.j as T
    throw new ApiError(r.status === 401 || r.status === 403 ? 'denied' : r.status >= 500 ? 'network' : (r.j as { message?: string } | null)?.message ?? 'network')
  }
  const auth = async (grant: string, body: unknown) => {
    const r = await http(`/auth/v1/token?grant_type=${grant}`, body), j = r.j as { access_token?: string; refresh_token?: string; expires_in?: number } | null
    if (r.status >= 500 || r.status === 429) throw new ApiError('network')
    if (!r.ok || !j?.access_token) { keep(null); throw new ApiError('login') }
    keep({ access: j.access_token, refresh: j.refresh_token ?? '', until: Date.now() + (j.expires_in ?? 3600) * 1000 })
  }
  let renewing: Promise<void> | null = null
  // Verkäuferaufrufe tragen das Login; kurz vor Ablauf wird es einmal erneuert.
  const fresh = async () => {
    if (!s) throw new ApiError('login')
    if (s.until < Date.now() + 60000) await (renewing ??= auth('refresh_token', { refresh_token: s.refresh }).finally(() => { renewing = null }))
    return s!.access
  }
  const seller = async <T,>(path: string, body?: unknown): Promise<T> => {
    return call<T>(path, body, await fresh())
  }
  const rpc = (f: string) => `/rest/v1/rpc/${f}`
  let shared: boolean | null = null, walks = !navigator.webdriver, walker = '', pics: boolean | null = null, sorts: boolean | null = null, tells = true, blocks = true, busy = { at: 0, slots: [] as string[] }
  // Der Kalender wird nur alle fünf Minuten abgeglichen, einmal je Minute nachsehen reicht. Nach einer Absage sofort wieder.
  const taken = async () => {
    if (blocks && Date.now() - busy.at > 55000) try { busy = { slots: await call<string[]>(rpc('busy_feed'), {}), at: Date.now() } } catch (e) { if (!(e instanceof ApiError)) throw e; if (e.code.includes('busy_feed')) blocks = false /* sonst gilt der letzte Stand */ }
    return busy.slots
  }
  setPhotoBase(`${url}/storage/v1/object/public/${PHOTOS}/`)
  return {
    demo: false,
    live: async () => Object.fromEntries((await call<{ item_id: string; state: 'held' | 'sold' }[]>('/rest/v1/holds?select=item_id,state')).map(h => [h.item_id, h.state])),
    slots: async () => { const [a, b] = await Promise.all([call<{ slot: string }[]>('/rest/v1/slots?select=slot'), taken()]); return [...a.map(s => s.slot), ...b] },
    busy: async () => { try { return await seller<{ age: number | null; busy: string[]; unread?: number }>(rpc('seller_busy'), {}) } catch (e) { if (e instanceof ApiError && e.code.includes('seller_busy')) return null; throw e } },
    notes: async () => {
      if (shared === false) return null
      try { const n = await call<{ bids: Record<string, number[]>; offers?: Notes['offers']; carts: Notes['carts'] }>(rpc('notes_feed'), { p_bidder: who() }); shared = true
        return { timed: !!n.offers, carts: n.carts, offers: n.offers ?? Object.fromEntries(Object.entries(n.bids).map(([k, a]) => [k, a.map(amount => ({ amount, left: null, mine: false }))])) } } catch (e) { if (e instanceof ApiError && e.code !== 'network' && shared === null) { shared = false; return null } throw e }
    },
    bid: (item, amount) => call<boolean>(rpc('place_bid'), { p_bidder: who(), p_item: item, p_amount: amount }),
    hold: (item, on) => call<boolean | null>(rpc('hold_item'), { p_bidder: who(), p_item: item, p_on: on }),
    extend: ids => call<string[]>(rpc('extend_items'), { p_bidder: who(), p_items: ids }),
    reserve: async r => { const x = await call<Result>(rpc('reserve'), { p_id: r.id, p_name: r.name, p_phone: r.phone, p_slot: r.slot, p_note: r.note, p_lines: r.lines, ...(shared === false ? {} : { p_bidder: who() }) }); if (!x.ok && x.error === 'slot') busy.at = 0; return x },
    cancel: id => call<boolean>(rpc('cancel_order'), { p_id: id }),
    mine: id => call<Mine | null>(rpc('my_order'), { p_id: id }),
    address: async id => { if (!tells) return null; try { return await call<string | null>(rpc('order_address'), { p_id: id }) } catch (e) { if (e instanceof ApiError && e.code.includes('order_address')) { tells = false; return null } throw e } },
    place: async next => { try { return await seller<string>(rpc('seller_address'), next === undefined ? {} : { p_address: next }) } catch (e) { if (e instanceof ApiError && e.code.includes('seller_address')) return null; throw e } },
    signedIn: () => !!s, login: async (email, password) => { await auth('password', { email, password }); store.set(VISIT, 'own') }, logout: () => {
      const old = s; keep(null); if (!old) return
      // Auch auf dem Server beenden, nur für dieses Gerät. Ist der Zugang schon abgelaufen, wird er dafür einmal erneuert. Ohne Netz bleibt es beim Abmelden hier.
      void (async () => {
        let token = old.access
        if (old.until < Date.now() + 5000) token = ((await http('/auth/v1/token?grant_type=refresh_token', { refresh_token: old.refresh })).j as { access_token?: string } | null)?.access_token ?? token
        await http('/auth/v1/logout?scope=local', {}, token)
      })().catch(() => {})
    },
    orders: () => seller<Order[]>('/rest/v1/orders?select=*,order_lines(item_id,price,offer,state)&order=created_at.desc&limit=500'),
    order: (id, a) => seller<void>(rpc('seller_order'), { p_id: id, p_action: a }),
    line: (id, item, a) => seller<void>(rpc('seller_line'), { p_id: id, p_item: item, p_action: a }),
    move: (id, slot) => seller<void>(rpc('seller_slot'), { p_id: id, p_slot: slot }),
    item: (id, st) => seller<void>(rpc('seller_item'), { p_item: id, p_state: st }),
    clear: id => seller<void>(rpc('seller_clear'), { p_item: id }),
    board: async () => {
      try {
        const [hints, cards, request] = await Promise.all([seller<Hint[]>('/rest/v1/seller_notes?select=*&order=done_at.desc.nullsfirst,created_at.desc&limit=1000'), seller<Card[]>('/rest/v1/review_cards?select=id,item_id,question,has_photo,created_at,reply,choice,replied_at,done_at,answer&order=created_at,id&limit=1000'), seller<NonNullable<Board['request']>[]>('/rest/v1/claude_request?select=requested_at,handled_at,message')])
        return { hints, cards, request: request[0] ?? null }
      } catch (e) { if (e instanceof ApiError && /seller_notes|review_cards|claude_request/.test(e.code)) return null; throw e }
    },
    answer: (id, reply, choice) => seller<void>(rpc('seller_card'), { p_id: id, p_reply: reply, p_choice: choice }),
    photo: id => seller<string>(rpc('card_photo'), { p_id: id }),
    visit: () => {
      let v = store.get(VISIT); if (s && v !== 'own') store.set(VISIT, v = 'own')
      if (v === 'own' || navigator.webdriver) return
      if (!v || !/^[0-9a-f-]{36}$/.test(v)) store.set(VISIT, v = crypto.randomUUID())
      call(rpc('count_visit'), { p_visitor: v }).catch(() => { /* Zählen darf nie stören */ })
    },
    stroll: async here => {
      if (!walks) return null
      // Verkäufer schauen nur zu. Die Nummer gilt nur für diesen Tab und übersteht neu Laden, damit man sich nicht selbst begegnet.
      const own = !!s || store.get(VISIT) === 'own', K2 = storeKey('moving-sale-walk-v1')
      if (!walker) { try { walker = sessionStorage.getItem(K2) ?? '' } catch { /* gesperrt */ } if (!/^[0-9a-f-]{36}$/.test(walker)) { walker = crypto.randomUUID(); try { sessionStorage.setItem(K2, walker) } catch { /* gesperrt */ } } }
      try { return await call<Stroller[]>(rpc('stroll'), { p_id: walker, p_figure: here && !own ? here.figure : '', p_room: here?.room ?? '', p_item: here?.item ?? '' }) } catch (e) { if (e instanceof ApiError && e.code.includes('stroll')) walks = false; return null }
    },
    photos: async () => {
      if (pics === false) return null
      const order = sorts === false ? [] : call<{ item_id: string; photos: string[] }[]>('/rest/v1/item_order?select=item_id,photos&limit=1000').then(r => { sorts = true; return r.map((x): Edit => ({ item_id: x.item_id, photo: x.photos.join(), state: 'order' })) }, e => { if (e instanceof ApiError && e.code.includes('item_order')) { sorts = false; return [] } throw e })
      // Die Datenbank gibt höchstens 1000 Zeilen auf einmal heraus. Fehlten die letzten, wären gerade gelöschte Artikel wieder da.
      const rows = async (from = 0): Promise<Edit[]> => { const r = await call<Edit[]>(`/rest/v1/item_photos?select=item_id,photo,state&order=at,item_id,photo&limit=1000&offset=${from}`); return r.length < 1000 ? r : [...r, ...await rows(from + 1000)] }
      try { const [r, o] = await Promise.all([rows(), order]); pics = true; return [...r, ...o] } catch (e) { if (e instanceof ApiError && e.code.includes('item_photos')) { pics = false; return null } throw e }
    },
    canSort: () => sorts === true,
    sortPhotos: (item, photos) => seller<void>(rpc('seller_order'), { p_item: item, p_photos: photos }),
    editPhoto: async (item, photo, a) => {
      await seller<void>(rpc('seller_photo'), { p_item: item, p_photo: photo, p_action: a })
      // Der Eintrag ist weg, das zählt. Bleibt die Datei liegen, sieht sie niemand mehr auf der Seite.
      if (a === 'drop') await http(`/storage/v1/object/${PHOTOS}/${photo}.jpg`, undefined, await fresh(), 'DELETE').catch(() => {})
    },
    addPhoto: async (item, file) => {
      const id = `u-${crypto.randomUUID()}`, token = await fresh(), stop = new AbortController(), clock = setTimeout(() => stop.abort(), 60000); let r: Response
      try { r = await fetch(`${url}/storage/v1/object/${PHOTOS}/${id}.jpg`, { method: 'POST', signal: stop.signal, headers: { apikey: key, authorization: `Bearer ${token}`, 'content-type': 'image/jpeg', 'cache-control': 'max-age=31536000' }, body: file }) } catch { throw new ApiError('network') } finally { clearTimeout(clock) }
      if (!r.ok) throw new ApiError(r.status >= 500 ? 'network' : 'upload')
      try { await seller<void>(rpc('seller_photo'), { p_item: item, p_photo: id, p_action: 'add' }) } catch (e) { await http(`/storage/v1/object/${PHOTOS}/${id}.jpg`, undefined, token, 'DELETE').catch(() => {}); throw e }
    },
    visits: async () => { try { return await seller<Visits>(rpc('seller_visits'), {}) } catch (e) { if (e instanceof ApiError && e.code.includes('seller_visits')) return null; throw e } },
    request: () => seller<void>(rpc('seller_request'), {}),
    password: async (next, old) => {
      const r = await http('/auth/v1/user', { password: next, ...(old ? { current_password: old } : {}) }, await fresh(), 'PUT'); if (r.ok) return
      const j = r.j as { error_code?: string; code?: unknown; msg?: string; message?: string } | null, why = `${j?.error_code ?? j?.code ?? ''} ${j?.msg ?? j?.message ?? ''}`.toLowerCase()
      if (r.status >= 500 || r.status === 429) throw new ApiError('network')
      throw new ApiError(/current.?password/.test(why) ? 'pw_old' : /reauth|session/.test(why) ? 'pw_fresh' : /same_password|different from/.test(why) ? 'pw_same' : /weak|pwned|should (be|contain)/.test(why) ? 'pw_weak' : r.status === 401 || r.status === 403 ? 'pw_fresh' : 'pw_other')
    },
    hint: (id, item, text) => seller<void>(rpc('seller_note'), { p_id: id, p_item: item, p_text: text }),
    dropHint: id => seller<void>(rpc('seller_note_drop'), { p_id: id }),
    purge: () => seller<number>(rpc('seller_purge'), {}),
  }
}

/* ---------- Testmodus: gleiche Regeln, aber nur auf diesem Gerät ---------- */
export function demo(): Api {
  const K = storeKey('moving-sale-demo-v1')
  interface Db { orders: Order[]; holds: Record<string, { state: 'held' | 'sold'; order: string | null }>; notes?: Record<string, { n: number; until: number }>; carts?: Record<string, number>; /** Schon verlängert. */ longer?: Record<string, boolean>; marks?: { id: string; p: string }[]; hints?: Hint[]; request?: Board['request']; address?: string }
  let mem: Db = { orders: [], holds: {} }
  const read = (): Db => { try { const v = JSON.parse(store.get(K) ?? '') as Db; if (Array.isArray(v.orders)) mem = v } catch { /* Speicher leer oder gesperrt */ } return mem }
  const write = (d: Db) => { mem = d; store.set(K, JSON.stringify(d)) }
  const act = async (f: (d: Db) => void) => { const d = structuredClone(read()); f(d); write(d) }
  const isOpen = (o?: Order) => o?.state === 'new' || o?.state === 'confirmed'
  const get = (d: Db, id: string, need = true) => { const o = d.orders.find(x => x.id === id); if (!o || (need && !isOpen(o))) throw new ApiError('state'); return o }
  const booked = (d: Db, but = '') => d.orders.filter(o => o.slot && o.id !== but && o.state !== 'cancelled').map(o => o.slot)
  const release = (d: Db, o: Order) => { for (const [k, h] of Object.entries(d.holds)) if (h.order === o.id && h.state === 'held') delete d.holds[k]; for (const l of o.order_lines) if (l.state === 'held' || l.state === 'offer') l.state = 'released'; o.state = 'cancelled' }
  const tidy = (d: Db, o: Order) => { if (isOpen(o) && !o.order_lines.some(l => l.state === 'held' || l.state === 'offer')) release(d, o) }
  /** Verkauftes ist für andere Angebote vorbei. */
  const sold = (d: Db, ids: string[]) => { for (const o of d.orders) if (isOpen(o)) { let hit = false; for (const l of o.order_lines) if (l.state === 'offer' && ids.includes(l.item_id)) { l.state = 'released'; hit = true } if (hit) tidy(d, o) } }
  return {
    demo: true, signedIn: () => true, login: async () => {}, logout: () => {},
    live: async () => Object.fromEntries(Object.entries(read().holds).map(([k, h]) => [k, h.state])),
    slots: async () => booked(read()),
    notes: async () => {
      const d = read(), offers: Notes['offers'] = {}, add = (k: string, o: Offer) => { (offers[k] ??= []).push(o) }
      for (const [k, x] of Object.entries(d.notes ?? {})) if (x.until > Date.now()) add(k, { amount: x.n, left: Math.ceil((x.until - Date.now()) / 1000), mine: true })
      for (const o of d.orders) if (isOpen(o)) for (const l of o.order_lines) if (l.state === 'offer' && l.offer) add(l.item_id, { amount: l.offer, left: null, mine: false })
      for (const a of Object.values(offers)) a.sort((x, y) => y.amount - x.amount)
      return { timed: true, offers, carts: Object.fromEntries(Object.entries(d.carts ?? {}).filter(([, t]) => t > Date.now()).map(([k, t]) => [k, { left: Math.ceil((t - Date.now()) / 1000), mine: true, more: !d.longer?.[k] }])) }
    },
    bid: async (item, n) => { await act(d => { d.notes ??= {}; const was = d.notes[item]; if (n === null) delete d.notes[item]; else d.notes[item] = { n, until: was && was.until > Date.now() ? was.until : Date.now() + HOLD_SECONDS * 1000 } }); return true },
    hold: async (item, on) => { let ok = true; await act(d => { d.carts ??= {}; if (!on) delete d.carts[item]; else if (d.holds[item]) ok = false; else if (!(d.carts[item]! > Date.now())) { d.carts[item] = Date.now() + HOLD_SECONDS * 1000; delete d.longer?.[item] } }); return ok },
    extend: async ids => { const kept: string[] = []; await act(d => { d.carts ??= {}; d.longer ??= {}; for (const k of ids) { const t = d.carts[k] ?? 0, on = t > Date.now(); if (d.holds[k] || (!on && d.longer[k])) continue; if (!d.longer[k]) d.carts[k] = (on ? t : Date.now()) + HOLD_SECONDS * 1000; d.longer[k] = true; kept.push(k) } }); return kept },
    clear: id => act(d => { delete d.notes?.[id]; delete d.carts?.[id] }),
    reserve: async r => {
      const d = structuredClone(read()), tel = parsePhone(r.phone), phone = tel.ok ? tel.full.slice(1) : '', code = r.id.replace(/-/g, '').slice(0, 5).toUpperCase()
      { const o = d.orders.find(o => o.id === r.id); if (o) return isOpen(o) ? { ok: true, code } : { ok: false, error: 'items' } }
      if (!r.name.trim()) return { ok: false, error: 'name' }
      if (!phone) return { ok: false, error: 'phone' }
      if (!r.lines.length || r.lines.length > 30) return { ok: false, error: 'items' }
      if (d.orders.filter(o => o.phone === phone && isOpen(o)).length >= 3) return { ok: false, error: 'limit' }
      const taken = r.lines.filter(l => d.holds[l.id]).map(l => l.id)
      if (taken.length) return { ok: false, error: 'taken', items: taken }
      if (r.slot && booked(d).includes(r.slot)) return { ok: false, error: 'slot' }
      for (const l of r.lines) { delete d.notes?.[l.id]; delete d.carts?.[l.id] }
      for (const l of r.lines) if (l.offer === undefined) d.holds[l.id] = { state: 'held', order: r.id }
      d.orders.unshift({ id: r.id, code, name: r.name.trim(), phone, slot: r.slot, note: r.note, state: 'new', created_at: new Date().toISOString(), order_lines: r.lines.map(l => ({ item_id: l.id, price: l.price, offer: l.offer ?? null, state: l.offer === undefined ? 'held' : 'offer' })) })
      write(d); return { ok: true, code }
    },
    cancel: async id => { const d = structuredClone(read()), o = d.orders.find(x => x.id === id); if (!isOpen(o)) return false; release(d, o!); write(d); return true },
    mine: async id => { const o = read().orders.find(x => x.id === id); return o ? { state: o.state, slot: o.slot, lines: Object.fromEntries(o.order_lines.map(l => [l.item_id, l.state])) } : null },
    address: async id => { const d = read(), o = d.orders.find(x => x.id === id); return isOpen(o) && o!.order_lines.some(l => l.state === 'held') ? d.address || null : null },
    place: async next => { if (next !== undefined) await act(d => { d.address = next.trim() }); return read().address ?? '' },
    busy: async () => null,
    orders: async () => read().orders,
    order: (id, a) => act(d => {
      const o = get(d, id, a !== 'undo'), mine = Object.values(d.holds).filter(h => h.order === id)
      if (a === 'confirm') { if (o.state !== 'new') throw new ApiError('state'); o.state = 'confirmed' } else if (a === 'release') release(d, o)
      else if (a === 'done') { for (const h of mine) h.state = 'sold'; for (const l of o.order_lines) l.state = l.state === 'held' ? 'sold' : l.state === 'offer' ? 'released' : l.state; o.state = 'done'; sold(d, o.order_lines.filter(l => l.state === 'sold').map(l => l.item_id)) }
      else { if (o.state !== 'done') throw new ApiError('state'); const ids = o.order_lines.filter(l => l.state === 'sold').map(l => l.item_id); if (ids.some(k => (d.holds[k] && d.holds[k].order !== id) || (d.carts?.[k] ?? 0) > Date.now())) throw new ApiError('taken'); for (const k of ids) d.holds[k] = { state: 'held', order: id }; for (const l of o.order_lines) if (l.state === 'sold') l.state = 'held'; o.state = 'confirmed' }
    }),
    line: (id, item, a) => act(d => {
      const o = get(d, id), l = o.order_lines.find(x => x.item_id === item)
      if (a === 'accept' && l?.state === 'offer') { if (d.holds[item]) throw new ApiError('taken'); d.holds[item] = { state: 'held', order: id }; l.state = 'held' }
      else if (a === 'drop' && (l?.state === 'held' || l?.state === 'offer')) { if (d.holds[item]?.order === id) delete d.holds[item]; l.state = 'released'; tidy(d, o) } else throw new ApiError('state')
    }),
    move: (id, slot) => act(d => { const o = get(d, id); if (slot && booked(d, id).includes(slot)) throw new ApiError('slot'); o.slot = slot }),
    item: (id, st) => act(d => { const h = d.holds[id]; if (h?.order && isOpen(d.orders.find(o => o.id === h.order))) throw new ApiError('in_order'); if (st === 'available') delete d.holds[id]; else d.holds[id] = { state: st, order: null }; if (st === 'sold') sold(d, [id]) }),
    board: async () => ({ hints: read().hints ?? [], cards: [], request: read().request ?? null }),
    visit: () => {}, visits: async () => null, stroll: async () => null, photos: async () => (read().marks ?? []).map((m): Edit => ({ item_id: m.id, photo: m.p, state: 'hidden' })), editPhoto: (id, p, a) => act(d => { if (p !== GONE && !fromDay(p) && !endDay(p) && !shutBlock(p)) throw new ApiError('state'); d.marks = [...(d.marks ?? []).filter(x => x.id !== id || x.p !== p), ...(a === 'hide' ? [{ id, p }] : [])] }), addPhoto: async () => { throw new ApiError('state') }, canSort: () => false, sortPhotos: async () => { throw new ApiError('state') },
    answer: async () => { throw new ApiError('state') }, photo: async () => { throw new ApiError('state') }, password: async () => { throw new ApiError('state') },
    request: () => act(d => { d.request = { requested_at: new Date().toISOString(), handled_at: null, message: '' } }),
    hint: (id, item, text) => act(d => { d.hints = [{ id, item_id: item, body: text, created_at: new Date().toISOString(), done_at: null, answer: '' }, ...(d.hints ?? []).filter(h => h.id !== id)] }),
    dropHint: id => act(d => { d.hints = (d.hints ?? []).filter(h => h.id !== id) }),
    purge: async () => { let n = 0; await act(d => { const k = d.orders.filter(isOpen); n = d.orders.length - k.length; d.orders = k; for (const h of Object.values(d.holds)) if (h.order && !k.some(o => o.id === h.order)) h.order = null }); return n },
  }
}
