import { LOGIN } from './keys'
import { Address, Near } from './Way'
import { KIDS_OFF, NOTE_MAX, dueOf, settleHunt, setHunt, totalOf, useHunt, withKids, type Due } from './stars'
import { Stars, pickStar } from './Stars'
import { Next, apart, freeHeight, nextRoom, useNext } from './Next'
import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Item, Plan, Sale } from './types'
import { arrange, ordered, type Placed } from './placement'
import { fixturesOf, spotsOf } from './fixtures'
import { countdown, compose, dayName, daysLeft, dimsText, links, matches, dayParts, money, parseOffer, pickupDays, priceOf, saleDay, saleTime, slotLabel, slotText, type Pick } from './message'
import { HOLD_SECONDS, type Api, type Live, type Mine } from './api'
import { Scene, webgl } from './scene'
import { edited, lastDayOf, removed, upcoming, large, photo, picsOf, type Edit } from './pics'
import { shutSlots } from './times'
import { Bundles } from './Bundles'
import { bundleOf, dealsHere, nudge, type Nudge } from './bundles'
import { RoomBundles } from './RoomBundles'
import { usePack } from './usePack'
import { useStroll } from './stroll'
import type { Stroller } from './crowd'
import { Zoom } from './Zoom'
import { Carousel } from './Carousel'
import { STAY, route, type Group } from './tour'
import type { Playing } from './Guide'
import { parsePhone, showPhone } from './phone'
import { Pop, named, type Toast } from './Pop'
import { Note } from './Note'
import { load, onOther, save, type Own, type Stored } from './memory'
import { bill, dealName, explain, isSet, offered, type Offered } from './deals'

/** Freigehalten bis (Zeit dieses Geräts), eigenes oder fremdes. */
type Carts = Record<string, { until: number; mine: boolean; more: boolean }>
/** Angebote mit Ablaufzeit (Zeit dieses Geräts), null: ohne Frist. */
export interface Shared { timed: boolean; offers: Record<string, { amount: number; until: number | null; mine: boolean }[]>; carts: Carts }
const Seller = lazy(() => import('./Seller'))
const Guide = lazy(() => import('./Guide').then(m => ({ default: m.Guide }))), TourBar = lazy(() => import('./Guide').then(m => ({ default: m.TourBar })))
const main = (i: Item) => photo(picsOf(i)[0]!)
const cut = (id: string) => `./cut/${id}.webp`
// Neu geladen beginnt man wieder vor der ganzen Wohnung, nicht mitten in einem Raum. Links auf Artikel bleiben.
const restart = (rooms: Plan['rooms']) => { const n = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined; if (n?.type === 'reload' && rooms.some(r => r.id === location.hash.slice(1))) history.replaceState(null, '', location.pathname + location.search) }
/** Ein kaputter Link wie #%E0 öffnet einfach die Übersicht. */
const readHash = () => { try { return decodeURIComponent(location.hash.slice(1)) } catch { return '' } }
function useHash() {
  const [h, set] = useState(readHash)
  useEffect(() => { const f = () => set(readHash()); addEventListener('hashchange', f); return () => removeEventListener('hashchange', f) }, [])
  // swap: ohne neuen Schritt für die Zurück-Taste.
  return [h, useCallback((x: string, swap = false) => { if (swap) history.replaceState(null, '', `#${x}`); else location.hash = x; set(x) }, [])] as const
}
const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches

export function App({ sale: given, items: listed, plan, api, first }: { /** Schon geladene Änderungen an Fotos und Artikeln. */ first: Edit[]; sale: Sale; items: Item[]; plan: Plan; api: Api | null }) {
  useState(() => restart(plan.rooms))
  const [hash, go] = useHash()
  const [live, setLive] = useState<Live>({}), [booked, setBooked] = useState<string[]>([]), [online, setOnline] = useState(!!api), [shared, setShared] = useState<Shared | null>(null)
  // Ein einzelner Aussetzer ist normal. Erst nach dreien hintereinander gilt die Datenbank als nicht erreichbar.
  const fails = useRef({ n: 0, at: 0 }), again = useRef<() => void>(() => {})
  const refresh = useCallback(async () => {
    if (!api) return
    try {
      const [l, b, n] = await Promise.all([api.live(), api.slots(), api.notes()]), at = Date.now()
      setShared(o => {
        if (!n) return null
        // Kleine Laufzeitunterschiede lassen den Countdown nicht springen.
        const carts: Carts = Object.fromEntries(Object.entries(n.carts).map(([k, c]) => { const until = at + c.left * 1000, was = o?.carts[k]; return [k, { mine: c.mine, more: !!c.more, until: was && Math.abs(was.until - until) < 2500 ? was.until : until }] }))
        const offers: Shared['offers'] = Object.fromEntries(Object.entries(n.offers).map(([k, a]) => { const old = [...(o?.offers[k] ?? [])]; return [k, a.map(x => {
          if (x.left === null) return { amount: x.amount, mine: x.mine, until: null }
          const until = at + x.left * 1000, w = old.findIndex(p => p.amount === x.amount && p.mine === x.mine && p.until !== null && Math.abs(p.until - until) < 2500), was = w < 0 ? null : old.splice(w, 1)[0]!.until
          return { amount: x.amount, mine: x.mine, until: was ?? until } })] }))
        const next = { timed: n.timed, offers, carts }; return JSON.stringify(o) === JSON.stringify(next) ? o : next
      })
      setLive(o => (JSON.stringify(o) === JSON.stringify(l) ? o : l)); setBooked(o => (o.join() === b.join() ? o : b)); setOnline(true); fails.current.n = 0
    } catch {
      const f = fails.current; if (Date.now() - f.at < 1000) return
      f.at = Date.now(); if (++f.n >= 3) setOnline(false); else setTimeout(() => again.current(), 1500)
    }
  }, [api])
  again.current = () => { if (!document.hidden) void refresh() }
  useEffect(() => {
    const f = () => { if (!document.hidden) void refresh() }; f()
    const t = setInterval(f, 6000); document.addEventListener('visibilitychange', f); addEventListener('focus', f)
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', f); removeEventListener('focus', f) }
  }, [refresh])
  // Gelöschte Artikel, gelöschte und neue Fotos: beim Öffnen, jede Minute und sobald sich ein Status ändert.
  const [edits, setEdits] = useState(first), [today, setToday] = useState(() => saleDay()), marks = Object.entries(live).join()
  useEffect(() => { if (!api || hash === 'seller') return; const f = () => { if (!document.hidden) void api.photos().then(e => { if (e) setEdits(o => (JSON.stringify(o) === JSON.stringify(e) ? o : e)) }, () => { /* dann die ursprünglichen */ }) }; f(); const t = setInterval(f, 60000); return () => clearInterval(t) }, [api, hash === 'seller', marks]) // eslint-disable-line react-hooks/exhaustive-deps
  // Der letzte Tag kann sich ändern, auch bei offener Seite. Ab hier kennt ihn jeder nur noch aus sale.
  const shut = useMemo(() => shutSlots(edits), [edits]), taken = useMemo(() => [...booked, ...shut], [booked, shut]) // Gesperrtes gilt wie vergeben.
  const lastDay = lastDayOf(edits, given.lastDay), sale = useMemo(() => ({ ...given, lastDay }), [given, lastDay])
  const pictured = useMemo(() => { const off = removed(edits); return edited(listed.filter(i => !off.has(i.id)), edits, today) }, [listed, edits, today])
  // Um Mitternacht am Ort des Verkaufs wird von selbst verfügbar, was ab dann zu haben ist.
  useEffect(() => { const f = () => setToday(saleDay()), t = setInterval(f, 20000); document.addEventListener('visibilitychange', f); return () => { clearInterval(t); document.removeEventListener('visibilitychange', f) } }, [])
  /** Kurz vor dem Abschicken frisch nachsehen, was noch nicht zu haben ist. */
  const recheck = async () => { const e = api ? await api.photos() : null; if (e) setEdits(e); return { wait: upcoming(e ?? edits, saleDay()), last: lastDayOf(e ?? edits, given.lastDay), shut: shutSlots(e ?? edits) } }
  const items = useMemo(() => pictured.map(i => { const s = live[i.id]; return !s || i.status === 'sold' ? i : { ...i, status: s === 'sold' ? 'sold' as const : 'pending' as const } }), [pictured, live])
  if (hash === 'seller' && LOGIN) return <div className="seller"><h1>Anmelden</h1><p>Zur Sicherheit geht das nur auf der anderen Adresse des Verkaufs. <a href={LOGIN}>Zur Anmeldung</a></p><p><button className="link" onClick={() => go('')}>Zur Verkaufsseite</button></p></div>
  if (hash === 'seller' && api) return <Suspense fallback={<p className="boot">…</p>}><Seller api={api} sale={sale} items={listed} rooms={plan.rooms} back={() => { void refresh(); go('') }} /></Suspense>
  return <Shop {...{ sale, items, plan, hash, go, refresh, booked: taken, shared, recheck }} api={online ? api : null} down={!!api && !online} />
}

function Shop({ sale, items, plan, api, down, hash, go, refresh, booked, shared, recheck }: { recheck: () => Promise<Fresh>; shared: Shared | null; booked: string[]; sale: Sale; items: Item[]; plan: Plan; /** null: Reservieren gerade nicht möglich, dann Anfrage per Nachricht. */ api: Api | null; down: boolean; hash: string; go: (h: string, swap?: boolean) => void; refresh: () => Promise<void> }) {
  const leaveTo = useRef<string | null>(null)
  const item = hash.startsWith('item-') ? items.find(i => i.id === hash.slice(5)) ?? null : null
  const room = item?.room ?? (plan.rooms.some(r => r.id === hash) ? hash : null)
  const crowd = useStroll(api, room ?? '', item?.id ?? '')
  const [mine, setMine] = useState(load), base = useRef(mine)
  // Vom anderen Tab Übernommenes nicht zurückschreiben, dort kann es schon weitergegangen sein.
  useEffect(() => { if (mine === base.current) return; const s = save(base.current, mine); base.current = s; if (JSON.stringify(s.orders) !== JSON.stringify(mine.orders)) setMine(m => ({ ...m, orders: s.orders })) }, [mine])
  useEffect(() => onOther(s => { base.current = s; setMine(s) }), [])
  /** Sofort sichern, noch vor dem Absenden: Geht die Antwort verloren und die Seite lädt neu, finden wir die Reservierung wieder. */
  const remember = (o: Own) => { const add = (m: Stored): Stored => ({ ...m, orders: [o, ...m.orders.filter(x => x.id !== o.id)] }); base.current = save(base.current, add(mine)); setMine(add) }
  // Ein über Nacht offener Tab soll weder vergangene Zeiten noch den falschen Tag zeigen.
  const [minute, setMinute] = useState(() => saleTime(new Date()))
  useEffect(() => { const f = () => setMinute(saleTime(new Date())), t = setInterval(f, 15000); document.addEventListener('visibilitychange', f); return () => { clearInterval(t); document.removeEventListener('visibilitychange', f) } }, [])
  const picks = useMemo(() => mine.picks.filter(p => items.some(i => i.id === p.id)), [mine.picks, items]), later = (id: string) => items.find(i => i.id === id)?.later
  // Countdown der 15 Minuten: tickt nur, solange etwas freigehalten wird.
  const [now, setNow] = useState(() => Date.now()), ticking = !!shared && (Object.values(shared.carts).some(c => c.until > now) || (shared.timed && (picks.some(p => p.offer) || Object.values(shared.offers).some(a => a.some(x => x.until !== null && x.until > now)))))
  useEffect(() => { if (!ticking) return; const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t) }, [ticking])
  useEffect(() => setNow(Date.now()), [shared])
  const cart = (id: string) => { const c = shared?.carts[id], left = c ? Math.min(2 * HOLD_SECONDS, Math.ceil((c.until - now) / 1000)) : 0; return c && left > 0 ? { mine: c.mine, left, text: countdown(left) } : null }
  /** Bis wann das eigene, nur angeklebte Angebot gilt. null: ohne Frist, weil die Datenbank sie noch nicht kennt oder gerade nicht erreichbar ist. Es zählt die Zeit der Datenbank, vorher die eigene. */
  const endOf = (p: Pick) => {
    if (!api || !shared?.timed || !p.offer || p.firm || later(p.id)) return null
    const known = shared.offers[p.id]?.find(x => x.mine)?.until; if (known) return known
    // Die Datenbank hatte es und führt es nicht mehr: vorbei. Kurz nach dem Ankleben kann ihre Antwort noch älter sein.
    return !p.at || (p.shared === p.offer && now - p.at > 30000) ? 0 : p.at + HOLD_SECONDS * 1000
  }
  const clockOf = (until: number | null) => (until === null ? null : countdown(Math.max(0, Math.min(HOLD_SECONDS, Math.ceil((until - now) / 1000)))))
  /** Alle Angebote unter dem Preis, höchstes zuerst. Das eigene zählt sofort mit. */
  const bidsOn = (i: Item): Bid[] => {
    const p = picks.find(x => x.id === i.id && x.offer && !x.firm && !i.later), a = (shared?.offers[i.id] ?? []).filter(x => x.amount <= i.price && (x.until === null || x.until > now) && !(p && x.mine)).map(x => ({ amount: x.amount, time: clockOf(x.until) }))
    // Ältere Datenbank: Sie sagt nicht, welches das eigene ist.
    return p && !(shared && !shared.timed && a.some(x => x.amount === p.offer)) ? [...a, { amount: p.offer!, time: clockOf(endOf(p)) }].sort((x, y) => y.amount - x.amount) : a
  }
  const [q, setQ] = useState(''), [filter, setFilter] = useState('all'), [hideSold, setHideSold] = useState(false), [onlyFree, setOnlyFree] = useState(false), listTop = useRef<HTMLElement>(null)
  const gifts = items.filter(i => i.price === 0 && i.status !== 'sold'), freeView = onlyFree && gifts.length > 0
  const showFree = () => { setOnlyFree(true); setQ(''); setFilter('all') }
  // Direktlink …/#free, zum Beispiel für eine Anzeige.
  useEffect(() => { if (hash === 'free') { showFree(); listTop.current?.scrollIntoView({ block: 'start' }) } }, [hash])
  const dialog = useRef<HTMLDialogElement>(null), [listOpen, setListOpen] = useState(false), top = useRef<HTMLDivElement>(null)
  const left = daysLeft(sale.lastDay), can = (i?: Item) => !!i && i.status !== 'sold' && !(api && i.status === 'pending') && !(cart(i.id)?.mine === false && !picks.find(p => p.id === i.id)?.offer), open = picks.filter(p => can(items.find(i => i.id === p.id)))
  // Stand der eigenen Reservierungen: Die Verkäufer können sie bestätigen oder freigeben.
  // null: Die Datenbank kennt sie nicht mehr. false: noch nicht, gefragt wurde, während sie unterwegs war. Das heißt nicht „gelöscht“.
  const [states, setStates] = useState<Record<string, Mine | null | false>>({})
  const sync = useCallback(async () => { if (api && mine.orders.length) try { setStates(Object.fromEntries(await Promise.all(mine.orders.map(async o => [o.id, (await api.mine(o.id)) ?? (o.unsure ? false as const : null)] as const)))) } catch { /* letzter Stand bleibt */ } }, [api, mine.orders])
  useEffect(() => { void sync() }, [sync, items])
  const waiting = mine.orders.some(o => o.unsure)
  useEffect(() => { if (!waiting) return; const t = setInterval(() => void sync(), 4000); return () => clearInterval(t) }, [waiting, sync])
  /** Unbekannt heißt erst nach einer Minute: nie angekommen. Vorher kann sie noch unterwegs sein. */
  const lostOrder = (o: Own) => states[o.id] === false && Date.now() - (o.at ?? 0) > 60000
  // Nach einem Funkloch klären, ob die Reservierung doch angekommen ist.
  useEffect(() => {
    if (!mine.orders.some(o => o.unsure && (states[o.id] || lostOrder(o)))) return
    setMine(m => { const hit = m.orders.filter(o => o.unsure && states[o.id]), ids = new Set(hit.flatMap(o => o.lines.map(l => l.id))); return { ...m, slot: hit.some(o => o.slot && o.slot === m.slot) ? '' : m.slot, picks: m.picks.filter(p => !ids.has(p.id)), orders: m.orders.flatMap(o => (!o.unsure ? [o] : states[o.id] ? [{ ...o, unsure: undefined }] : lostOrder(o) ? [] : [o])) } })
  }, [states, mine.orders]) // eslint-disable-line react-hooks/exhaustive-deps
  const own = useMemo(() => new Set(mine.orders.flatMap(o => { const s = states[o.id]; if (o.unsure && !s) return []; return o.lines.filter(l => (s === undefined || s === false ? !l.offer : s?.lines[l.id] === 'held')).map(l => l.id) })), [mine.orders, states])
  const toItems = () => listTop.current?.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth' })
  const openList = () => { void sync(); dialog.current?.showModal(); setListOpen(true) }
  const [toast, say] = useState<Toast | null>(null)
  useEffect(() => { if (!toast) return; const t = setTimeout(() => say(null), toast.ms); return () => clearTimeout(t) }, [toast])
  const held = () => say({ text: 'Reserved for you for 15 minutes', ms: 3000 })
  const show = (id: string) => { go(`item-${id}`); top.current?.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth', block: 'start' }) }
  const put = (id: string, p: Pick | null) => setMine(m => ({ ...m, picks: p ? [...m.picks.filter(x => x.id !== id), p] : m.picks.filter(x => x.id !== id) }))
  const mark = (id: string, n: number) => setMine(m => ({ ...m, picks: m.picks.map(x => (x.id === id && x.offer === n ? { ...x, shared: n } : x)) }))
  // Nehmen und Entfernen, auch bei schlechtem Netz: Was nicht durchkam, wird nachgeholt, solange es noch gilt.
  const cur = useRef(picks), asking = useRef(new Set<string>()), [loose, setLoose] = useState<string[]>([]); cur.current = picks
  const wants = (id: string) => cur.current.some(x => x.id === id && !x.offer) && !later(id)
  const settle = (id: string) => setMine(m => ({ ...m, picks: m.picks.map(x => (x.id === id && x.ask ? { ...x, ask: undefined } : x)) }))
  const free = async (id: string) => { try { await api!.hold(id, false); setLoose(l => (l.includes(id) ? l.filter(x => x !== id) : l)) } catch { setLoose(l => (l.includes(id) ? l : [...l, id])) } }
  const claim = async (id: string, first: boolean) => {
    if (asking.current.has(id)) return
    asking.current.add(id)
    try {
      const r = await api!.hold(id, true)
      if (!wants(id)) { if (r) await free(id); return } // inzwischen wieder entfernt
      if (r === false) { put(id, null); if (!first) taken([id]) } else { settle(id); if (r) held() }
    } finally { asking.current.delete(id) }
  }
  const setPick = (id: string, p: Pick | null) => {
    const firm = !!later(id); if (p && (left < 0 || (firm && !p.offer))) return
    const old = picks.find(x => x.id === id); put(id, p?.offer && firm ? { id, offer: p.offer, firm } : p?.offer ? { ...p, at: old?.offer && old.at ? old.at : Date.now() } : p && (api || down) ? { ...p, ask: Date.now() } : p); setGone(g => g.filter(x => x.id !== id)); setNope(n => n.filter(x => x !== id)); setLate(l => l.filter(x => x !== id))
    if (!api || !shared) { if (old && !old.offer && !(p && !p.offer)) setLoose(l => [...l.filter(x => x !== id), id]); return }
    void (async () => {
      try {
        if (p?.offer && !firm) { if (await api.bid(id, p.offer)) mark(id, p.offer) } else if (old?.offer && !old.firm) await api.bid(id, null)
        if (p && !p.offer) { setLoose(l => l.filter(x => x !== id)); await claim(id, true) } else if (old && !old.offer) await free(id)
      } catch { /* bleibt auf der eigenen Liste */ }
      await refresh()
    })()
  }
  const todo = picks.some(p => p.ask) || loose.length > 0
  useEffect(() => {
    if (!api || !shared || !todo) return
    const f = () => {
      for (const id of loose) if (!wants(id)) void free(id); else setLoose(l => l.filter(x => x !== id))
      for (const p of cur.current) if (p.ask && !asking.current.has(p.id)) { if (later(p.id) || Date.now() - p.ask > HOLD_SECONDS * 1000) settle(p.id); else if (Date.now() - p.ask > 2500) void claim(p.id, false).then(refresh, () => {}) }
    }
    f(); const t = setInterval(f, 3000); return () => clearInterval(t)
  }, [api, !shared, todo, loose]) // eslint-disable-line react-hooks/exhaustive-deps
  const dropAll = (ids: string[]) => {
    setMine(m => ({ ...m, picks: m.picks.filter(x => !ids.includes(x.id)) }))
    if (api && shared) void Promise.all(ids.map(free)).then(refresh); else setLoose(l => [...l.filter(x => !ids.includes(x)), ...ids])
  }
  /** Ganzes Paket nehmen: entweder alle Teile oder keines. Gibt zurück, was dazwischenkam. */
  const takeSet = async (o: Offered): Promise<string> => {
    if (o.ids.some(later)) return 'Some of these are not available yet.'
    const ids = [...o.ids].sort(), before = new Map(picks.map(p => [p.id, p]))
    if (api && shared) {
      const fresh = ids.filter(id => !shared.carts[id]?.mine), got: string[] = []
      const grab = async (id: string) => { const r = await api.hold(id, true); if (r) got.push(id); return r !== false }
      try {
        // Das erste Teil entscheidet, wer schneller war. Sonst könnten sich zwei gegenseitig blockieren.
        const all = !fresh.length || (await grab(fresh[0]!) && (await Promise.all(fresh.slice(1).map(grab))).every(Boolean))
        if (!all) { await Promise.all(got.map(id => api.hold(id, false))); await refresh(); return 'Someone just took one of these. The set is no longer complete.' }
        await Promise.all(ids.filter(id => before.get(id)?.offer).map(id => api.bid(id, null)))
      } catch { await Promise.all(got.map(id => api.hold(id, false))).catch(() => {}); return 'No connection. Please try again.' }
    }
    setMine(m => ({ ...m, picks: [...m.picks.filter(p => !ids.includes(p.id)), ...ids.map(id => ({ id, ...(!shared && (api || down) ? { ask: Date.now() } : {}) }))] })); setNope(n => n.filter(x => !ids.includes(x))); setLate(l => l.filter(x => !ids.includes(x))); if (api && shared) held()
    await refresh(); return ''
  }
  const offers = offered(left < 0 ? [] : sale.deals, items, i => can(i) && !i.later && i.status === 'available' && cart(i.id)?.mine !== false, id => picks.some(p => p.id === id && !p.offer))
  // Nur angeklebte Angebote verschwinden nach 15 Minuten, auch von der eigenen Liste. Sie werden nie von selbst neu angeklebt.
  const [gone, setGone] = useState<{ id: string; offer: number }[]>([])
  useEffect(() => {
    const over = picks.filter(p => { const t = endOf(p); return t !== null && t <= Date.now() }); if (!over.length) return
    const ids = new Set(over.map(p => p.id)); setMine(m => ({ ...m, picks: m.picks.filter(p => !(ids.has(p.id) && p.offer)) })); setGone(g => [...g.filter(x => !ids.has(x.id)), ...over.map(p => ({ id: p.id, offer: p.offer! }))])
  }, [picks, shared, now]) // eslint-disable-line react-hooks/exhaustive-deps
  // Ein Artikel gibt es doch erst später, oder sein Tag ist da: Die eigene Liste zieht mit.
  useEffect(() => {
    const change = new Map(picks.flatMap(p => { const i = items.find(x => x.id === p.id)!
      if (i.later && p.offer && !p.firm) return [[p.id, { id: p.id, offer: p.offer, firm: true }]] as [string, Pick][]
      // Ab jetzt normal zu haben: ein Gebot zum vollen Preis wird zum Nehmen, ein kleineres zum üblichen Angebot.
      if (!i.later && p.firm) return [[p.id, p.offer! >= i.price ? { id: p.id, ...(api || down ? { ask: Date.now() } : {}) } : { id: p.id, offer: p.offer!, at: Date.now() }]] as [string, Pick][]
      return [] })); if (!change.size) return
    for (const p of picks) if (p.shared && change.get(p.id)?.firm) void api?.bid(p.id, null).catch(() => {})
    setMine(m => ({ ...m, picks: m.picks.map(p => change.get(p.id) ?? p) }))
  }, [picks, items]) // eslint-disable-line react-hooks/exhaustive-deps
  // Was hier noch freigehalten wird, aber erst später zu haben ist, gleich zurückgeben.
  const early = picks.filter(p => !p.offer && later(p.id) && shared?.carts[p.id]?.mine).map(p => p.id).join()
  useEffect(() => { if (early && api) void Promise.all(early.split(',').map(free)).then(refresh) }, [early]) // eslint-disable-line react-hooks/exhaustive-deps
  /** Eigenes Gebot, das schon bei den Verkäufern liegt. */
  const sentOffer = (id: string) => mine.orders.flatMap(o => { const s = states[o.id], l = o.lines.find(x => x.id === id && x.offer); return !l || o.unsure || s === null || (s && ((s.state !== 'new' && s.state !== 'confirmed') || s.lines[id] !== 'offer')) ? [] : [l.offer!] })[0]
  // Pakete: eigenes Fenster, auch als Direktlink …/#bundles. at: dieses zuerst.
  const [bundles, setBundles] = useState<{ at?: string } | null>(null), deal = offers.some(o => o.ok), openBundles = deal ? (at?: string) => setBundles({ at }) : null
  useEffect(() => { if (hash === 'bundles') { setBundles(deal ? {} : null); go('', true) } }, [hash]) // eslint-disable-line react-hooks/exhaustive-deps
  const hint = nudge(offers, picks.flatMap(p => { const i = items.find(x => x.id === p.id); return !p.offer && can(i) && !i?.later ? [p.id] : [] }), items, sale.deals)
  const toForm = () => { openList(); setTimeout(() => document.getElementById('name')?.scrollIntoView({ block: 'center' }), 80) }
  // Liegt der gewählte Abholtermin nach dem letzten Tag oder ist er inzwischen weg, gilt er nicht mehr. Das sagen wir, bis ein neuer gewählt ist.
  const [cut, setCut] = useState('')
  useEffect(() => {
    // Ist genau dieser Termin gerade unterwegs, hat ihn die eigene Reservierung belegt.
    const past = mine.slot.slice(0, 10) > sale.lastDay, lost = booked.includes(mine.slot) && !mine.orders.some(o => o.slot === mine.slot)
    if (left < 0 || !mine.slot || !(past || lost)) { if (mine.slot) setCut(''); return }
    const text = !past ? `Your pickup time (${slotLabel(mine.slot)}) is no longer available. Please pick another one.` : `Our last day is now ${dayName(sale.lastDay)}. Your pickup time (${slotLabel(mine.slot)}) is no longer possible. Please pick another one.`
    setMine(m => ({ ...m, slot: '' })); setCut(text); if (!listOpen) say({ text, ms: 8000 }) // Im offenen Fenster steht es schon beim Termin.
  }, [sale.lastDay, mine.slot, left < 0, booked, mine.orders]) // eslint-disable-line react-hooks/exhaustive-deps
  // Einmal um 15 Minuten verlängern: Frage zwei Minuten vor dem Ablauf, eine für alle, die etwa gleichzeitig ablaufen.
  const [nope, setNope] = useState<string[]>([]), [late, setLate] = useState<string[]>([]), [keeping, setKeeping] = useState(false)
  const takes = picks.filter(p => !p.offer && !later(p.id)).map(p => p.id), mineTo = (id: string) => { const c = shared?.carts[id]; return api && c?.mine && c.more && c.until > now ? c.until - now : null }
  const ending = takes.filter(id => !nope.includes(id) && (mineTo(id) ?? Infinity) <= 240000), near = ending.some(id => mineTo(id)! <= 120000)
  // Lief die Zeit ab, während die Seite im Hintergrund war, fragen wir nach der Rückkehr, solange noch niemand anderes dran ist.
  const back = late.filter(id => takes.includes(id) && !cart(id) && items.find(i => i.id === id)?.status === 'available'), asked = near ? ending : back
  const live = useRef<() => { id: string; until: number }[]>(() => []); live.current = () => takes.flatMap(id => (mineTo(id) === null || nope.includes(id) ? [] : [{ id, until: shared!.carts[id]!.until }]))
  useEffect(() => {
    let was: { id: string; until: number }[] = []
    const f = () => { if (document.hidden) was = live.current(); else { const over = was.filter(x => x.until <= Date.now()).map(x => x.id); was = []; if (over.length) setLate(over) } }
    document.addEventListener('visibilitychange', f); return () => document.removeEventListener('visibilitychange', f)
  }, [])
  const taken = (ids: string[]) => say({ text: `${named(ids, items)}: someone else was faster this time. We are sorry.`, ms: 6000 })
  useEffect(() => { const lost = late.filter(id => takes.includes(id) && (cart(id)?.mine === false || (items.find(i => i.id === id)?.status !== 'available' && !own.has(id)))); if (lost.length) { setLate(l => l.filter(x => !lost.includes(x))); taken(lost) } }, [late, shared, items]) // eslint-disable-line react-hooks/exhaustive-deps
  const keep = async (ids: string[]) => {
    if (!api || keeping) return
    setKeeping(true)
    try {
      const kept = await api.extend(ids), lost = ids.filter(id => !kept.includes(id)); setLate([]); setNope(n => [...n, ...ids])
      if (lost.length) taken(lost); else say({ text: 'Reserved for you for 15 more minutes', ms: 3000 })
      await refresh()
    } catch { say({ text: 'No connection. Please try again.', ms: 4000 }) }
    setKeeping(false)
  }
  const pop = (on: boolean) => <Pop toast={on ? toast : null} close={() => say(null)} ask={on && asked.length ? { ids: asked, what: named(asked, items), time: near ? countdown(Math.max(0, Math.ceil(Math.min(...asked.map(id => mineTo(id)!)) / 1000))) : null } : null} busy={keeping} keep={() => void keep(asked)} no={() => { setNope(n => [...n, ...asked]); setLate([]) }} />
  // Angebote, die nur auf diesem Gerät liegen (Funkloch oder ältere Version), nachreichen.
  const tried = useRef(new Set<string>())
  useEffect(() => {
    if (!api || !shared) return
    const late = picks.filter(p => p.offer && !p.firm && !later(p.id) && p.shared !== p.offer && (endOf(p) ?? Infinity) > Date.now() && !tried.current.has(`${p.id}:${p.offer}`)); if (!late.length) return
    const t = setTimeout(() => { for (const p of late) { tried.current.add(`${p.id}:${p.offer}`); void api.bid(p.id, p.offer!).then(ok => { if (ok) { mark(p.id, p.offer!); void refresh() } }).catch(() => {}) } }, 1500)
    return () => clearTimeout(t)
  }, [api, shared, picks, refresh])
  /** Was auf dem Zettel am Artikel steht, für alle gleich. */
  const noteOf = (i: Item) => {
    if (i.status === 'sold' || (api && i.status === 'pending')) return null
    const c = cart(i.id), p = picks.find(x => x.id === i.id), b = bidsOn(i)
    return c ? `Reserved\n${c.text}` : p && !p.offer ? money(i.price) : b.length ? [money(b[0]!.amount), ...(b.length > 1 ? [`${b.length} offers`] : []), ...(b[0]!.time ? [b[0]!.time] : [])].join('\n') : null
  }
  const notes = Object.fromEntries(items.map(i => [i.id, noteOf(i)])), soon = open.flatMap(p => { const c = cart(p.id), t = endOf(p); return p.offer ? (t === null ? [] : [{ left: t - now, text: clockOf(t)! }]) : c?.mine ? [{ left: c.left * 1000, text: c.text }] : [] }).sort((a, b) => a.left - b.left)[0]

  const found = items.filter(i => (!freeView || (i.price === 0 && i.status !== 'sold')) && (filter === 'all' || i.room === filter) && (!hideSold || i.status !== 'sold') && matches(i, q))
    .sort((a, b) => Number(a.status === 'sold') - Number(b.status === 'sold'))
  const names = Object.fromEntries(plan.rooms.map(r => [r.id, r.name])), used = plan.rooms.filter(r => items.some(i => i.room === r.id))

  return <>
    <div className="screen">
    {!items.length ? <p className="sample">Opening soon. We are still adding our items, please come back in a few days.</p> : sale.sample && <p className="sample">Preview with sample items. Nothing shown here is for sale yet.</p>}
    <header>
      <a className="brand" href="https://roombye.com/" aria-label="Roombye, our homepage" title="roombye.com"><svg viewBox="0 0 540 182" fill="none" stroke="currentColor" strokeWidth="10" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><g transform="rotate(-4 270 91)"><path d="M12 87C-1 42 138 -2 123 47C116 70 75 81 52 81M76 33Q55 73 36 124M52 81C94 76 67 155 117 103" /><path d="M144 76C128 55 98 125 125 121C153 117 157 63 144 76Q141 93 174 78C148 102 158 136 182 114C202 95 194 62 182 75Q178 94 216 73L201 119C223 76 250 49 234 96L226 119C246 83 273 49 257 99C242 148 294 98 314 41C329 -5 302 8 284 81C264 169 325 101 319 79C315 62 302 90 342 75C318 139 353 129 379 74C365 134 336 187 318 162C302 139 392 112 408 96C442 59 400 65 394 100C388 141 455 118 513 67" /></g></svg></a>
      <div><h1>{sale.title}</h1><p>{!items.length ? '' : left < 0 ? 'This sale has ended.' : left === 0 ? 'Last day today.' : `${left} ${left === 1 ? 'day' : 'days'} left.`}<span className="wide"> Local pickup, pay when you collect.</span></p>{!!sale.home?.length && <ul className="home">{sale.home.map(h => <li key={h}>{h}</li>)}</ul>}</div>
      <button className="btn all" onClick={toItems}>All items <span>{items.length}</span></button>
      <button className="btn note" onClick={openList}>My list <b>{open.length}</b>{soon && <span className="timer">{soon.text}</span>}</button>
      {(api || down) && <a className="login" href={LOGIN ?? '#seller'} aria-label="Seller login" title="Seller login"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="12" cy="8" r="4" /><path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7" /></svg><span>Seller login</span></a>}
    </header>
    {down && <p className="sample">Reservations are not available right now. You can still send us your list as a message.</p>}
    {gone.some(g => g.id !== item?.id) && <p className="sample" role="status">{ranOut(gone.filter(g => g.id !== item?.id), items)} <button className="link" onClick={() => setGone([])}>OK</button></p>}
    {hash.startsWith('item-') && !item && <p className="sample" role="status">This item is no longer available. Have a look around, there is more to find. <button className="link" onClick={() => go('')}>OK</button></p>}
    <div className={`view ${item ? 'has-item' : ''}`} ref={top}>
      <Stage onList={id => picks.some(p => p.id === id && !p.offer)} toggleItem={id => setPick(id, picks.some(p => p.id === id && !p.offer) ? null : { id })} back={leaveTo} others={crowd.others} lastDay={sale.lastDay} plan={plan} items={items} room={room} item={item} notes={notes} go={go} names={names} offers={offers} takeSet={takeSet} bundles={openBundles} picked={picks.length > 0} openList={openList} showAll={toItems} />
      {item && <Detail key={item.id} item={item} pick={picks.find(p => p.id === item.id)} set={p => setPick(item.id, p)} close={() => (leaveTo.current === BACK ? history.back() : go(leaveTo.current ?? item.room))} still={leaveTo} openList={openList} toForm={toForm} sent={sentOffer(item.id)} roomName={names[item.room] ?? ''} reserve={!!api} mine={own.has(item.id)} sale={sale} cart={cart(item.id)} bids={bidsOn(item)} time={clockOf(endOf(picks.find(p => p.id === item.id) ?? { id: '' }))} gone={gone.find(x => x.id === item.id)?.offer} timed={!!shared?.timed} over={left < 0} shared={!!shared} offers={offers.filter(o => o.ids.includes(item.id))} takeSet={takeSet} bundles={openBundles} />}
    </div>
    </div>
    <main>
      <section aria-labelledby="all" ref={listTop}>
        <div className="tools">
          <h2 id="all">Everything for sale</h2>
          <input id="q" type="search" placeholder="Search, for example desk" aria-label="Search items" value={q} onChange={e => setQ(e.target.value)} />
          <select id="room" aria-label="Room" value={filter} onChange={e => setFilter(e.target.value)}><option value="all">All rooms</option>{used.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}</select>
          <label className="check"><input id="hide" type="checkbox" checked={hideSold} onChange={e => setHideSold(e.target.checked)} /> Hide sold</label>
        </div>
        {offers.some(o => o.ok) && !freeView && !q && filter === 'all' && <ul className="deals" aria-label="Deals">{offers.filter(o => o.ok).slice(0, 2).map(o => <li key={o.deal.id}>
          <span className="pile">{o.ids.slice(0, 3).map(id => <img key={id} src={main(items.find(i => i.id === id)!)} alt="" loading="lazy" />)}</span>
          <span><strong>{dealName(o.deal)}</strong><small>{isSet(o.deal) ? `${money(o.was)} one by one` : 'Comes off by itself on your list'}</small></span>
          <button className="btn" onClick={() => show(o.ids[0]!)}>{isSet(o.deal) ? 'See the set' : 'Browse'}</button></li>)}</ul>}
        {offers.filter(o => o.ok).length > 2 && !freeView && !q && filter === 'all' && <button className="chip" onClick={() => openBundles?.()}>All bundles <span>{offers.filter(o => o.ok).length}</span></button>}
        <div className="countrow"><p className="count" aria-live="polite">{freeView ? `${found.length} free ${found.length === 1 ? 'item' : 'items'}, yours if you pick ${found.length === 1 ? 'it' : 'them'} up` : `${found.length} ${found.length === 1 ? 'item' : 'items'}`}</p>
          {!!gifts.length && <button className="chip" aria-pressed={freeView} onClick={() => { if (freeView) { setOnlyFree(false); if (hash === 'free') go('') } else showFree() }}>{freeView ? 'Show everything' : <>Free stuff <span>{gifts.length}</span></>}</button>}</div>
        {found.length ? <ul className="grid">{found.map(i => { const p = picks.find(x => x.id === i.id); const n = notes[i.id]?.split('\n'); return <li key={i.id} className={i.status}>
          <button onClick={() => show(i.id)}>
            <img src={main(i)} alt="" loading="lazy" />
            {i.status !== 'available' && <span className={`badge ${i.status}`}>{i.status === 'sold' ? 'Sold' : own.has(i.id) ? 'Yours' : 'On hold'}</span>}
            {n && <Note lines={n} />}
            <span className="row"><strong>{i.title}</strong><b>{money(i.price)}</b></span><small>{names[i.room]} · #{i.id}{p && can(i) ? ' · On your list' : ''}</small>{i.later && i.status !== 'sold' && <small className="avail">Available from {dayName(i.later)}</small>}
          </button></li> })}</ul>
          : !items.length ? <p className="empty">No items yet.</p> : <p className="empty">Nothing matches “{q}”. <button className="link" onClick={() => { setQ(''); setFilter('all'); setOnlyFree(false) }}>Show everything</button></p>}
      </section>
      <section className="how" aria-labelledby="how">
        <h2 id="how">How it works</h2>
        <ol>
          <li><h3>Collect</h3><p>{shared ? 'Tap an item. Take it at the listed price and it is held for you for 15 minutes, or stick your offer on it. Everyone sees the amount, never who it is from.' + (shared.timed ? ' An offer comes off by itself after 15 minutes. Send it with your name and it stays until we answer.' : '') : 'Tap an item, take it at the listed price or stick your offer on it. Offers stay private.'}{items.some(i => i.later) && ' Some items are only available from a later date. You can already make a firm offer on them.'}</p></li>
          {api ? <><li><h3>Reserve</h3><p>Enter your name and phone and pick a pickup time{shared ? ' before the 15 minutes are over. After that your items stay yours until pickup.' : '. Your items are on hold for you right away, nobody else can take them.'}</p></li>
          <li><h3>Get our text</h3><p>We text you to confirm. You do not need to do anything until then. You get the exact address after you reserve.</p></li></>
          : <><li><h3>Send your list</h3><p>One message with all your items goes straight to us. Your list alone does not reserve anything.</p></li>
          <li><h3>We confirm</h3><p>We reply with a yes, a pickup time and the address. First confirmed, first served.</p></li></>}
          <li><h3>Look, pay, take</h3><p>Check the item in person, then pay by {sale.payment.length > 1 ? `${sale.payment.slice(0, -1).join(', ')} or ${sale.payment.at(-1)}` : sale.payment[0]}. No deposits, no shipping. Used items, sold as is.</p></li>
        </ol>
      </section>
    </main>
    <footer>{LOGIN && left >= 0 && <p><a href="/1001/items/">Browse the Santa Clara sale by item</a></p>}<p>Private moving sale, {sale.area}. Room layout is simplified and not to scale. Only items listed here are for sale.{api && ' We use your name and phone number only for this sale and delete them afterwards. We count visits anonymously, with a random number stored in your browser.'}</p>{crowd.on && <p>{crowd.hidden ? 'Other visitors cannot see you.' : 'Other visitors see a little figure in the room you are in, never who you are.'} <button className="link" onClick={crowd.toggle}>{crowd.hidden ? 'Show my figure' : 'Hide my figure'}</button></p>}<p className="copy">© 2026{sale.owner ? ` ${sale.owner}` : ''}. All rights reserved. Concept, design and software of this page may not be copied or reused without permission.</p></footer>
    <ListDialog refer={dialog} sale={sale} items={items} picks={picks} mine={mine} setMine={setMine} setPick={setPick} show={id => { dialog.current?.close(); show(id) }} api={api} refresh={refresh} can={can} states={states} booked={booked} cart={cart} dropAll={dropAll} offerTime={p => clockOf(endOf(p))} gone={gone.length ? ranOut(gone, items) : ''} timed={!!api && !!shared?.timed} minute={minute} over={left < 0} remember={remember} recheck={recheck} cut={cut} hint={hint} bundles={at => { dialog.current?.close(); openBundles?.(at) }} pop={pop(listOpen)} closed={() => setListOpen(false)} />
    {bundles && !listOpen && <Bundles offers={offers} items={items} at={bundles.at} pic={main} on={id => picks.some(p => p.id === id && !p.offer)} take={takeSet} toggle={id => setPick(id, picks.some(p => p.id === id && !p.offer) ? null : { id })} show={id => { setBundles(null); show(id) }} list={() => { setBundles(null); openList() }} close={() => setBundles(null)} pop={pop(true)} />}
    {pop(!listOpen && !bundles)}
  </>
}

/** Schließen der Artikelkarte führt einen Schritt zurück in die Paketansicht. */
const BACK = '<back>'
function Stage({ onList, toggleItem, bundles, back, picked, openList, showAll, others, lastDay, plan: given, items, room, item, notes, go, names, offers, takeSet }: { onList: (id: string) => boolean; toggleItem: (id: string) => void; /** Öffnet die Pakete. null: gerade keine. */ bundles: ((at?: string) => void) | null; /** Wohin das Schließen einer Karte führt, solange das Rondell „In view“ offen ist. */ back: React.RefObject<string | null>; picked: boolean; openList: () => void; showAll: () => void; /** Andere Besucher, die gerade da sind. */ others: Stroller[]; lastDay: string; offers: Offered[]; takeSet: (o: Offered) => Promise<string>; plan: Plan; items: Item[]; room: string | null; item: Item | null; notes: Record<string, string | null>; go: (h: string, swap?: boolean) => void; names: Record<string, string> }) {
  const [narrow] = useState(() => window.matchMedia('(max-width: 640px) and (orientation: portrait)').matches), plan = useMemo(() => (narrow ? { rooms: given.rooms.map(r => (r.narrow ? { ...r, ...r.narrow } : r)) } : given), [given, narrow])
  const host = useRef<HTMLDivElement>(null), scene = useRef<Scene | null>(null)
  const [gl] = useState(webgl), [closets, setClosets] = useState<Record<string, boolean>>({}), [zoneAt, setZoneAt] = useState<Record<string, string | undefined>>({}), [pages, setPages] = useState<Record<string, number>>({})
  const [labels, setLabels] = useState<Record<string, { x: number; y: number }>>({})
  const layouts = useMemo(() => Object.fromEntries(plan.rooms.map(r => [r.id, arrange(items.filter(i => i.room === r.id), spotsOf(r))])) as Record<string, Placed[][]>, [plan, items])
  // Sterne nur dort, wo man sie findet: gleich beim Betreten zu sehen oder im Schrank, je leerer, desto lieber.
  const hunt = useHunt()
  useEffect(() => { if (gl && daysLeft(lastDay) >= 0) setHunt(h => settleHunt(h, items, plan.rooms, i => (i.place === 'closet' ? 10 + items.filter(x => x.room === i.room && x.place === 'closet' && x.status !== 'sold').length : layouts[i.room]?.[0]?.some(x => x.item.id === i.id) ? 0 : null))) }, [gl, items, plan, layouts, hunt, lastDay])
  // Im Raum angetippt: Der Artikel kommt ins Rondell nach vorn, dahinter alles, was in diesem Augenblick sonst noch zu sehen ist. Die Kamera bleibt dabei, wo sie ist.
  const [view, setView] = useState<{ ids: string[]; /** Teile eines Pakets, die nicht im Bild waren, aber im Rondell angesehen werden. */ more: string[]; from: string; y: number } | null>(null), pack = usePack(), packs = pack.now, partIds = packs ? offers.find(o => o.deal.id === packs.id)?.ids ?? [] : []
  // Paketansicht offen, auch wenn eine Karte zu einem Teil daneben liegt. Raum und Kamera bleiben, wo sie waren.
  const packing = !!packs && (item ? partIds.includes(item.id) || packs.part === item.id : room === packs.from), rr = packing ? packs!.from : room
  const seeing = !!view && (item ? view.ids.includes(item.id) || view.more.includes(item.id) || packing : packing)
  back.current = packing ? BACK : seeing ? view!.from : null
  const tapped = (id: string) => {
    const s = scene.current, i = items.find(x => x.id === id), ids = s?.info.inside && room && !tour && i && i.place !== 'closet' ? s.inSight(id).filter(x => items.some(y => y.id === x)) : []
    setView(ids.length > 1 ? { ids, more: [], from: room!, y: scrollY } : null); go(`item-${id}`)
  }
  const saw = useRef(view); useEffect(() => { if (seeing) saw.current = view; else if (saw.current) { const y = saw.current.y; saw.current = null; setView(null); if (!item) scrollTo(0, y) } }, [seeing]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!seeing) return; const f = (e: KeyboardEvent) => { if (e.key === 'Escape' && !document.querySelector('dialog[open]') && back.current !== null && back.current !== BACK) go(back.current) }; addEventListener('keydown', f); return () => removeEventListener('keydown', f) }, [seeing]) // eslint-disable-line react-hooks/exhaustive-deps
  const act = useRef({ go, tapped: (_: string) => {}, toggle: (_: string, __?: string): boolean => false })
  /** Alles, was in einem Raum im Schrank oder Regal steckt. */
  const inside = (id: string | null) => ordered(items.filter(i => i.room === id && i.place === 'closet' && (i.status !== 'sold' || i.id === item?.id)))
  const toggle = (id: string, zone?: string) => {
    if (!inside(id).length && !scene.current?.hasCloset(id)) return false
    // Ein anderes Regal desselben Raums wechselt den Bereich, statt das Rondell zu schließen.
    const next = zone && closets[id] && zoneAt[id] !== zone ? true : !closets[id]; setClosets(c => ({ ...c, [id]: next })); setZoneAt(z => ({ ...z, [id]: zone })); if (item || room !== id) go(id); if (next) requestAnimationFrame(() => scene.current?.focusCloset(id, zone))
    return true
  }
  useEffect(() => { act.current = { go, tapped, toggle } })
  useEffect(() => {
    if (!gl || !host.current) return
    const s = new Scene(host.current, plan, { onItem: id => act.current.tapped(id), onRoom: id => act.current.go(id), onCloset: (id, zone) => act.current.toggle(id, zone), onLabels: setLabels }, reducedMotion())
    scene.current = s; (window as unknown as { __scene: Scene }).__scene = s
    return () => { s.dispose(); scene.current = null }
  }, [gl, plan])

  // Direktlink auf einen Artikel: richtige Seite zeigen und Schrank öffnen.
  const itemPage = item ? Math.max(0, layouts[item.room]?.findIndex(p => p.some(x => x.item.id === item.id)) ?? 0) : null
  const inCloset = item?.place === 'closet' && !seeing && !packing
  // Der Schrank bleibt offen, wenn man die Artikelkarte schließt.
  useEffect(() => { if (item && inCloset) setClosets(c => (c[item.room] ? c : { ...c, [item.room]: true })) }, [item?.id]) // eslint-disable-line react-hooks/exhaustive-deps
  const pageOf = (id: string) => (item?.room === id ? itemPage! : Math.min(pages[id] ?? 0, (layouts[id]?.length ?? 1) - 1))
  const page = room ? pageOf(room) : 0
  const isOpen = (id: string) => (item?.room === id && inCloset) || !!closets[id]
  useEffect(() => { scene.current?.setRoom(seeing ? view!.from : rr) }, [seeing ? view!.from : rr, gl])
  useEffect(() => { scene.current?.setCrowd(others) }, [others, room, gl, plan])
  useEffect(() => {
    scene.current?.setItems(plan.rooms.map(r => ({ room: r.id, placed: layouts[r.id]![pageOf(r.id)] ?? [] })), i => ({ item: i, url: i.mode === 'card' ? `./photos/${i.id}.webp` : cut(i.id), note: i.later ? null : notes[i.id] ?? null })) // Was es erst später gibt, behält im Raum seinen Preiszettel.
  }, [layouts, JSON.stringify(notes), page, room, item?.id]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const n: Record<string, number> = {}
    for (const r of plan.rooms) { const zones = new Set(fixturesOf(r).flatMap(f => (f.kind === 'rack' && f.zone ? [f.zone] : []))); for (const i of items) if (i.room === r.id && i.place === 'closet' && i.status === 'available') { const k = `${r.id}|${i.zone && zones.has(i.zone) ? i.zone : ''}`; n[k] = (n[k] ?? 0) + 1 } }
    scene.current?.setStash(n)
  }, [plan, items, gl])
  useEffect(() => { for (const r of plan.rooms) scene.current?.setCloset(r.id, isOpen(r.id)) }, [closets, item?.id, plan]) // eslint-disable-line react-hooks/exhaustive-deps
  const had = useRef(false), shut = useRef<string | null>(null)
  useEffect(() => {
    if (seeing || packing) return
    if (item && inCloset) { if (had.current) scene.current?.focusItem(null); if (shut.current !== item.room) scene.current?.focusCloset(item.room, item.zone); shut.current = item.room; had.current = false; return }
    shut.current = room && closets[room] ? room : null
    if (item) scene.current?.focusItem(item.id); else if (had.current) scene.current?.focusItem(null); had.current = !!item
  }, [item?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  // Geführte Tour: Raum für Raum, Artikel für Artikel. Jede eigene Bedienung im Bild hält sie an.
  const [tour, setTour] = useState<Playing | null>(null), [asking, setAsking] = useState(false), stop = tour?.stops[tour.at], sent = useRef(''), wish = useRef<Group[]>([])
  const pause = () => setTour(t => (t?.on ? { ...t, on: false } : t)), free = (h: string) => { pause(); pack.drop(); setAsking(false); go(h) }
  const lead = (t: Playing | null) => { sent.current = ''; if (!t || t.stops[t.at]!.kind === 'end') { setClosets({}); scene.current?.focusItem(null) } if (item && t?.on) go(item.room); setTour(t) }
  const begin = (want: Group[]) => {
    wish.current = want; const t: Playing = { stops: route(plan.rooms, items, want, ordered, i => { const r = plan.rooms.find(x => x.id === i.room), side = layouts[i.room]?.findIndex(l => l.some(x => x.item.id === i.id)) ?? 0, p = layouts[i.room]?.[side]?.find(x => x.item.id === i.id); return r && p ? { x: r.x + p.spot.x + side * 50, z: r.z + p.spot.z } : null }), at: 0, on: true }; if (!t.stops.length) return
    clearInterval(hopping.current); setClosets({}); sent.current = ''; const s = scene.current; s?.tour(true)
    if (room || !s) return setTour(t)
    setWalking(true); void s.welcome().then(ok => { setWalking(false); if (ok) setTour(t); else s.tour(false) })
  }
  const calm = reducedMotion(), [real, setReal] = useState(false), jump = () => setTour(x => x && { ...x, at: Math.min(x.at + 1, x.stops.length - 1) })
  useEffect(() => { if (tour) scene.current?.tour(tour.on && !item) }, [tour?.on, !item]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!tour) { scene.current?.tour(false); scene.current?.reveal(null) } }, [!tour]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!tour?.on || !stop || item) return
    const to = stop.kind === 'end' ? null : stop.room
    if (room !== to) { if (sent.current === `${tour.at}`) { if (to) pause(); return } sent.current = `${tour.at}`; setClosets({}); go(to ?? ''); return }
    sent.current = `${tour.at}`
    const s = scene.current, inReel = stop.kind === 'open' || stop.kind === 'reel' || stop.kind === 'close'
    if (stop.kind !== 'item') s?.reveal(null)
    setClosets(c => (!!c[to ?? ''] === inReel ? c : inReel ? { [to!]: true } : {}))
    if (stop.kind === 'item') { const p = layouts[to!]?.findIndex(l => l.some(x => x.item.id === stop.id)) ?? 0; if (p >= 0 && p !== page) { setPages(x => ({ ...x, [to!]: p })); return } s?.focusItem(stop.id) }
    else if (stop.kind === 'open') s?.focusCloset(to!)
  }, [tour?.on, tour?.at, room, item?.id, page]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!tour?.on || !stop || stop.kind === 'end' || item || room !== stop.room) return
    if (stop.kind === 'reel' && !calm) return // Das Rondell gleitet selbst weiter.
    if (stop.kind === 'close' || calm) { if (stop.kind === 'item') scene.current?.reveal(scene.current.built(stop.id) ? stop.id : null); const t = setTimeout(jump, STAY[stop.kind]); return () => clearTimeout(t) }
    // Weiter geht es, wenn die Kamera da ist. Räume werden nur durchquert, vor Artikeln bleibt Zeit zum Ansehen.
    const s = scene.current, t0 = performance.now(); let there = 0, shown = false, full = 0; const next = () => { clearInterval(t); jump() }
    if (stop.kind === 'item') s?.reveal(null); setReal(false)
    const t = setInterval(() => {
      const now = performance.now(), rest = s?.rest ?? 0
      if (!there && (now - t0 > 12000 || (now - t0 > 250 && rest < (stop.kind === 'room' ? 1 : .35)))) there = now
      if (!there) return
      if (stop.kind === 'room') { if (now - t0 > 1500) next(); return }
      if (stop.kind === 'open') { if (now - there > 350) next(); return }
      if (stop.kind !== 'item') return
      const photo = !!s?.built(stop.id); if (photo && !shown) { shown = true; s!.reveal(stop.id); setReal(true) }
      if (photo && !full && (s!.revealed || now - there > 6000)) full = now
      if (photo ? full && now - full > 1900 : now - there > 1700) next()
    }, 60)
    return () => clearInterval(t)
  }, [tour?.on, tour?.at, room, item?.id]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (item) { pause(); scene.current?.reveal(null) } }, [item?.id]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const f = () => { if (document.hidden) pause() }; document.addEventListener('visibilitychange', f); return () => document.removeEventListener('visibilitychange', f) }, [])

  const count = (id: string) => items.filter(i => i.room === id && i.status !== 'sold').length
  const reeled = tour && stop && 'room' in stop && stop.room === room && (stop.kind === 'open' || stop.kind === 'reel' || stop.kind === 'close') ? new Set(tour.stops.flatMap(s => (s.kind === 'reel' && s.room === room ? [s.id] : []))) : null
  const whole = inside(rr), stash = reeled && (!item || reeled.has(item.id)) ? [...reeled].flatMap(id => whole.find(i => i.id === id) ?? []) : whole, closet = stash.length, reel = seeing || !!closet && !!rr && isOpen(rr) && (!item || inCloset || packing) && !(tour?.on && stop?.kind === 'open' && !calm)
  useEffect(() => { if (scene.current) scene.current.quiet = reel }, [reel])
  const shown = plan.rooms.filter(r => r.id === room || items.some(i => i.room === r.id))
  // Hinweis zur Bedienung, bis man sich einmal bewegt hat.
  const [moved, setMoved] = useState(false)
  // Tour von der Übersicht aus: erst zur Eingangstür, dann in den ersten Raum.
  const [walking, setWalking] = useState(false)
  // Weiter zum nächsten Raum: dieselbe ruhige Fahrt wie in der Tour. Wer selbst eingreift, übernimmt sofort.
  const onward = useNext(scene, room, !!item || reel || !!tour || walking || asking || !!(room && closets[room])), { all, next } = useMemo(() => nextRoom(plan.rooms, items, room, onward.seen), [plan, items, room, onward.seen]), hopping = useRef(0)
  const land = () => { if (!hopping.current) return; clearInterval(hopping.current); hopping.current = 0; scene.current?.tour(false) }
  const hop = (id: string, byKey: boolean) => {
    const s = scene.current; if (byKey) host.current?.querySelector('canvas')?.focus({ preventScroll: true })
    if (s && !calm) { clearInterval(hopping.current); s.tour(true); const t0 = performance.now(); let off = false; hopping.current = window.setInterval(() => { const t = performance.now() - t0; if (!s.landed) off = true; if (t > 15000 || (s.landed && (off || t > 3000))) land() }, 60) }
    onward.done(); go(id)
  }
  useEffect(() => () => clearInterval(hopping.current), [])
  const pinch = useRef(0), wide = (e: React.TouchEvent) => Math.hypot(e.touches[0]!.clientX - e.touches[1]!.clientX, e.touches[0]!.clientY - e.touches[1]!.clientY)
  const tabs = useRef<HTMLElement>(null)
  useEffect(() => { const t = tabs.current, b = t?.querySelector<HTMLElement>('[aria-pressed=true]'); if (t && b) t.scrollTo({ left: b.offsetLeft - (t.clientWidth - b.offsetWidth) / 2, behavior: calm ? 'auto' : 'smooth' }) }, [room, calm])
  const store = (id: string | null) => {
    const r = plan.rooms.find(x => x.id === id), name = r?.theme === 'kids' ? 'shelves' : r?.type === 'kitchen' ? 'cabinet' : r && spotsOf(r).spots.some(s => s.kind === 'closet') ? 'closet' : 'shelf'
    return { name, doored: name !== 'shelves' && fixturesOf(r ?? plan.rooms[0]!).some(f => f.kind === 'closet' && !f.bare) }
  }
  // Ein Teil aus dem Paket ansehen: Karte auf, das Paket bleibt daneben.
  const part = (id: string) => { go(`item-${id}`); pack.keep(id) }
  const packing1 = { pack: packing ? packs!.id : null, on: onList, toggle: toggleItem, setPack: (id: string | null, last?: string) => {
    if (id && packing) { if (item) pack.back(() => pack.swap(id)); else pack.swap(id) } else if (id) pack.enter(id, rr!, () => go(rr!, true)); else pack.leave(() => {
      // Mit Karte daneben geht es beim letzten Teil weiter. Liegt es in einem anderen Raum, geht die Karte zu.
      const h = location.hash.slice(1); if (!last || !h.startsWith('item-')) return
      if (view) { setView(v => v && { ...v, more: [...v.more, last] }); go(`item-${last}`, true) } else go(whole.some(i => i.id === last) ? `item-${last}` : rr!, true)
    })
  } }
  useEffect(() => { if (!packing) { if (packs) pack.drop(); return } const f = (e: KeyboardEvent) => { if (e.key !== 'Escape' || document.querySelector('dialog[open]')) return; if (item) history.back(); else packing1.setPack(null) }; addEventListener('keydown', f); return () => removeEventListener('keydown', f) })
  const { name: what, doored } = store(rr), near = useMemo(() => dealsHere(offers, new Set(items.filter(i => i.room === room).map(i => i.id))), [offers, items, room])
  return <div className="stage">
    <nav className="rooms" ref={tabs} aria-label="Rooms">
      <button aria-pressed={!room} onClick={() => free('')}>Whole apartment</button>
      {gl && !tour && !walking && !!items.length && <button className="playtour" onClick={() => { if (item) go(item.room); setAsking(true) }}>▶ Tour</button>}
      {bundles && <button className="bun" onClick={() => { pause(); bundles() }}>Bundles</button>}
      {shown.map(r => <button key={r.id} aria-pressed={rr === r.id} onClick={() => free(r.id)}>{r.name}{count(r.id) > 0 && <> <span>{count(r.id)}</span></>}{onward.seen.includes(r.id) && room !== r.id && <i role="img" aria-label="visited">✓</i>}</button>)}
    </nav>
    {gl ? <div className={`canvas guided ${tour?.on && stop?.kind === 'close' ? 'leaving' : ''}`} ref={host} onPointerDownCapture={e => { if ((e.target as Element).closest('.gstar, .cstar')) return; land(); pause(); if (tour) scene.current?.reveal(null) }} onWheelCapture={e => { land(); pause(); if (e.deltaY > 0) onward.early() }} onKeyDownCapture={() => { land(); pause() }}
      onTouchStartCapture={e => { pinch.current = e.touches.length === 2 ? wide(e) : 0 }} onTouchMoveCapture={e => { if (pinch.current && e.touches.length === 2 && pinch.current - wide(e) > 30) { pinch.current = 0; onward.early() } }} onPointerUp={e => { if (room && e.target instanceof HTMLCanvasElement) setMoved(true) }}>
      {room && !item && !moved && !reel && !tour && <p className="tip">Drag to look around. Tap the floor to walk.</p>}
      {!room && !walking && apart(shown.flatMap(r => { const l = labels[r.id], n = `${names[r.id]} ${count(r.id)}`; return l ? [{ ...l, r, w: narrow ? n.length * 6.1 + 26 : n.length * 7.6 + 32 }] : [] }), narrow ? 33 : 37).map(({ r, x, y }) => <button key={r.id} className="label" style={{ transform: `translate(-50%,-50%) translate(${x}px,${y}px)` }} onClick={() => free(r.id)}>{names[r.id]} <span>{count(r.id)}</span></button>)}
      {seeing && <Carousel {...packing1} all={items} view follow={id => { if (!view!.ids.includes(id)) setView(v => v && { ...v, more: [...v.more, id] }); go(`item-${id}`, true) }} star={hunt.on ? hunt.hide : []} collect={pickStar} items={view!.ids.flatMap(id => items.find(i => i.id === id) ?? [])} at={packing ? null : item!.id} note={i => notes[i.id] ?? null} src={i => (i.mode === 'card' ? `./photos/${i.id}.webp` : cut(i.id))} open={id => { if (!view!.ids.includes(id)) setView(v => v && { ...v, more: [...v.more, id] }); if (packing) part(id); else go(`item-${id}`, true) }} close={() => { pack.drop(); go(view!.from); if (packing && !item) setView(null) }} what="view" offers={offers} takeSet={takeSet} />}
      {reel && !seeing && <Carousel {...packing1} all={items} star={hunt.on ? hunt.hide : []} collect={pickStar} key={`${rr}-${zoneAt[rr!] ?? ''}`} zone={zoneAt[rr!]} flow={reeled ? { on: !!tour?.on && !item && stop?.kind === 'reel', at: id => setTour(t => { const k = t ? t.stops.findIndex(x => x.kind === 'reel' && x.id === id) : -1; return t && k >= 0 && t.on ? { ...t, at: k } : t }), end: jump } : null} items={stash} at={packing ? null : item?.id ?? (stop?.kind === 'reel' && stop.room === room ? stop.id : null)} note={i => notes[i.id] ?? null} src={i => (i.mode === 'card' ? `./photos/${i.id}.webp` : cut(i.id))} open={id => (packing ? part(id) : go(`item-${id}`))} close={() => { pack.drop(); setClosets(c => ({ ...c, [rr!]: false })); if (item) go(rr!); scene.current?.focusItem(null) }} what={what} offers={offers} takeSet={takeSet} />}
      <Next to={next ? { name: names[next] ?? '', n: count(next) } : null} show={onward.show && all.length > 1} top={pill => {
        const s = scene.current, h = host.current; if (!s || !h) return 0
        const o = h.getBoundingClientRect(), solid = [...h.querySelectorAll('.over .btn, .zoom, .here, .tip, .gsay:not([hidden]), .roombuns button')].map(e => e.getBoundingClientRect()).filter(r => r.width).map(r => ({ x: r.left - o.left + r.width / 2, y: r.top - o.top + r.height / 2, w: r.width / 2 + 6, h: r.height / 2 + 6 }))
        return freeHeight(h.clientWidth, h.clientHeight, pill, s.boxes(), s.tags(), solid)
      }} go={k => next && hop(next, k)} close={onward.close} picked={picked} list={openList} all={showAll} />
      <div className="over">
        {!!closet && !item && !reel && !tour?.on && <button className="btn" onClick={() => toggle(room!)}>{doored ? `Open ${what} (${closet} inside)` : `Browse ${what} (${closet})`}</button>}
        {room && !item && !tour?.on && layouts[room]!.length > 1 && <button className="btn" onClick={() => setPages(p => ({ ...p, [room]: (page + 1) % layouts[room]!.length }))}>More items ({page + 1} of {layouts[room]!.length})</button>}
      </div>
      <Suspense><Guide more={!!next} scene={scene} rooms={plan.rooms} room={room} open={asking} setOpen={setAsking} play={begin} busy={!!item || reel || !!tour} walking={walking} lastDay={lastDay} items={items} seen={room ? (layouts[room]![page] ?? []).filter(p => p.spot.kind !== 'closet' && p.item.status === 'available').map(p => p.item) : []} closet={{ n: stash.filter(i => i.status === 'available').length, what: doored ? what === 'shelf' ? 'closet' : what : what, doored, open: !!room && isOpen(room) }} go={go} toggle={toggle} /></Suspense>
      {daysLeft(lastDay) >= 0 && <Stars mute={walking || asking} scene={scene} items={items} room={room} reel={reel} />}
      {room && bundles && near.length > 0 && !item && !reel && !tour && !walking && !asking && !(hunt.on && !hunt.won) && <RoomBundles key={room} scene={scene} offers={near} max={narrow ? 1 : 2} open={bundles} />}
      {others.length > 0 && !item && !reel && <p className="here">{others.length === 1 ? '1 other person is' : `${others.length} other people are`} looking around</p>}
      {!reel && !walking && <div className="zoom"><button aria-label={room ? 'Step forward' : 'Zoom in'} onClick={() => scene.current?.zoom(.75)}>+</button><button aria-label={room ? 'Step back' : 'Zoom out'} onClick={() => { scene.current?.zoom(1.33); onward.early() }}>−</button></div>}
    </div> : <p className="nogl">Your browser cannot show the 3D view. All items are in the list below.</p>}
    {tour && !item && <Suspense><TourBar bundles={bundles} real={real} tour={tour} set={lead} rooms={plan.rooms} items={items} what={store} show={id => { scene.current?.tour(false); go(`item-${id}`) }} again={() => { setTour(null); begin(wish.current) }} /></Suspense>}
  </div>
}

/** Ein Angebot am Artikel. time: Countdown, null ohne Frist. */
interface Bid { amount: number; time: string | null }
const ranOut = (gone: { id: string; offer: number }[], items: Item[]) => `${gone.map(g => `Your ${money(g.offer)} offer for ${items.find(i => i.id === g.id)?.title ?? `#${g.id}`} has come off.`).join(' ')} Offers stay up for 15 minutes. Make it again and send it with your name, then it stays until we answer.`

function Detail({ bundles, still, sent, toForm, item: i, pick, set, close, openList, roomName, reserve, mine, sale, cart, bids, time, gone, timed, shared, offers, takeSet, over }: { bundles: ((at?: string) => void) | null; /** Gesetzt: Das Rondell „In view“ ist offen und behält den Fokus. */ still: React.RefObject<string | null>; /** Eigenes Gebot, das schon abgeschickt ist. */ sent?: number; /** Liste öffnen, gleich bei Name und Telefon. */ toForm: () => void; /** Der letzte Verkaufstag ist vorbei. */ over: boolean; /** Restzeit des eigenen Angebots. */ time: string | null; /** Gerade abgelaufenes eigenes Angebot. */ gone?: number; timed: boolean; offers: Offered[]; takeSet: (o: Offered) => Promise<string>; cart: { mine: boolean; left: number; text: string } | null; bids: Bid[]; shared: boolean; reserve: boolean; mine: boolean; sale: Sale; item: Item; pick?: Pick; set: (p: Pick | null) => void; close: () => void; openList: () => void; roomName: string }) {
  const [raw, setRaw] = useState(pick?.offer ? String(pick.offer) : ''), [err, setErr] = useState(''), [img, setImg] = useState(0), [zoom, setZoom] = useState(false)
  const next = links(sale.contact, `Hi! Is #${i.id} ${i.title} still on hold? I would take it if it becomes available.`), ask = next.sms ?? next.whatsapp ?? next.email
  const part = i.status === 'available' && !over ? bundleOf(i.id, offers) : null, all = picsOf(i), haggle = i.offers !== false && i.price > 1
  const send = (e: React.FormEvent) => { e.preventDefault(); const r = parseOffer(raw, i.price); if (!r.ok) { setErr(r.error); return } if (!r.offer && cart?.mine === false) { setErr(`Your offer must be below ${money(i.price)}.`); return } setErr(''); set({ id: i.id, ...(r.offer ? { offer: r.offer } : {}) }) }
  const day = i.later && dayName(i.later), bid = (n: number) => { setErr(''); set({ id: i.id, offer: n }); toForm() }, write = links(sale.contact, `Hi! I would like #${i.id} ${i.title} when it becomes available on ${day}.`)
  const firm = (e: React.FormEvent) => { e.preventDefault(); const r = parseOffer(raw, i.price, true); if (r.ok) bid(r.offer!); else setErr(r.error) }
  const best = !bids.length ? null : pick?.offer ? (pick.offer >= bids[0]!.amount ? (bids.length > 1 ? `Yours is the highest of ${bids.length} offers.` : 'So far yours is the only offer.') : `The highest offer is ${money(bids[0]!.amount)}.`) : `${bids.length === 1 ? '1 offer' : `${bids.length} offers`} so far, highest ${money(bids[0]!.amount)}.${bids[0]!.time ? ` It comes off in ${bids[0]!.time} unless it is sent to us.` : ''}`
  // Wer mit Tastatur oder Vorlesehilfe kommt, landet beim Artikel.
  const head = useRef<HTMLHeadingElement>(null); useEffect(() => { if (still.current === null) head.current?.focus({ preventScroll: true }) }, []) // eslint-disable-line react-hooks/exhaustive-deps
  return <aside className="detail" aria-label={i.title}>
    <button className="x" onClick={close} aria-label="Back to the room">×</button>
    <button className="shot" onClick={() => setZoom(true)} aria-label={`Enlarge photo of ${i.title}`}><img src={photo(all[img]!)} alt={i.title} /><span>Tap to enlarge</span></button>
    {zoom && <Zoom srcs={all.map(p => ({ small: photo(p), big: i.full ? large(p) : photo(p) }))} start={img} title={i.title} close={() => setZoom(false)} />}
    {all.length > 1 && <div className="thumbs">{all.map((p, n) => <button key={p} aria-label={`Photo ${n + 1}`} aria-pressed={n === img} onClick={() => setImg(n)}><img src={photo(p)} alt="" /></button>)}</div>}
    <div className="row"><h2 ref={head} tabIndex={-1}>{i.title}</h2><b className="price">{money(i.price)}</b></div>
    {part && bundles && <button type="button" className="inbun" onClick={() => bundles(part.o.deal.id)}>In a bundle: <b>{dealName(part.o.deal)}</b>{part.off > 0 && ` · save ${isSet(part.o.deal) ? '' : 'up to '}${part.off}%`}<span>See the bundle</span></button>}
    {day && i.status !== 'sold' && <p className="avail">Available from {day}</p>}
    <dl>{i.condition && <><dt>Condition</dt><dd>{i.condition}</dd></>}{i.size && <><dt>Size</dt><dd>{i.size}</dd></>}{i.dims && <><dt>Dimensions</dt><dd>{dimsText(i.dims)[0]} <small>({dimsText(i.dims)[1]})</small></dd></>}{!!sale.home?.length && <><dt>Home</dt><dd>{sale.home.join(', ')}</dd></>}<dt>Where</dt><dd>{roomName}, item #{i.id}</dd>{i.status !== 'sold' && !over && <><dt>Pickup</dt><dd><Near sale={sale} /></dd></>}</dl>
    {i.note && <p>{i.note}</p>}
    {i.model && i.model !== 'box' && i.model !== 'flat' && !i.drawn && <p className="hint">Shown as a simplified 3D model in the room. The photos show the actual item.</p>}
    {i.status === 'sold' ? <p className="info">Sold. This one has found a new home.</p> : reserve && i.status === 'pending' ? (mine ? <><p className="info">Reserved for you.</p><button className="btn main" onClick={openList}>See my reservation</button></>
      : <><p className="info">Someone has reserved this. It becomes available again if they do not pick it up.</p>{ask && <a className="btn" href={ask}>Ask to be next in line</a>}</>) : over ? <p className="info">This sale has ended.</p> : day ? (pick?.offer ? <div className="picked">
      <Note lines={[money(pick.offer), 'not sent']} />
      <p><b>Not sent yet.</b> {reserve ? 'Add your name and phone to send your offer.' : 'Send the list to let us know.'} It is firm: it does not expire and stays until we answer.</p>
      <button className="btn main" onClick={toForm}>{reserve ? 'Send my offer' : 'Go to my list'}</button><button className="link" onClick={() => { set(null); setRaw('') }}>Remove</button>
    </div> : sent !== undefined ? <><p className="info">You offered <b>{money(sent)}</b>. Your offer is firm. It does not expire and stays until we answer. If we accept, you can pick it up from {day}.</p><button className="btn" onClick={openList}>See my offer</button></>
    : i.price === 0 ? <><p className="info">You can’t take this yet. It is free and available from <b>{day}</b>, so there is nothing to offer. Come back then, or send us a message.</p>{(write.sms ?? write.whatsapp ?? write.email) && <a className="btn" href={(write.sms ?? write.whatsapp ?? write.email)!}>Message us about it</a>}</>
    : <><p className="info">You can’t buy this yet. Available from <b>{day}</b>. Make an offer now{haggle ? ', up to the full price' : ' at the listed price'}.</p>
      {best && <p className="best">{best}</p>}
      {haggle && <form onSubmit={firm} noValidate><label htmlFor="offer">Your offer</label><div className="offer"><span>$</span><input id="offer" inputMode="numeric" autoComplete="off" value={raw} onChange={e => setRaw(e.target.value)} aria-invalid={!!err} aria-describedby="oerr" /><button className="btn note">Make an offer</button></div><p id="oerr" className="err" role="alert">{err}</p></form>}
      <button className={`btn ${haggle ? '' : 'main'}`} onClick={() => bid(i.price)}>Offer the full price, {money(i.price)}</button>
      <small className="hint">Your offer is firm and does not expire. Next you add your name and phone. Everyone sees the amount, never who it is from.</small></>)
    : pick && (pick.offer || cart?.mine !== false) ? <div className="picked">
      {cart?.mine && !pick.offer ? <span className="postit two">Reserved<small>{cart.text}</small></span> : <Note lines={[money(priceOf(pick, i)), ...(time ? [time] : [])]} />}
      <p>{cart?.mine && !pick.offer ? 'Held for you. Finish before the time is up, or it becomes free for others.' : <>{pick.offer ? `Your offer is on your list.${best && shared ? ` ${best}` : ''}` : 'On your list.'} {reserve ? (pick.offer ? (time ? 'Send it with your name before the time is up, then it stays until we answer.' : 'Send it with your name so we can answer.') : 'It is not reserved yet.') : 'Send the list to let us know.'}</>}</p>
      <button className="btn main" onClick={openList}>{!reserve ? 'Go to my list' : pick.offer ? 'Send my offer' : 'Reserve now'}</button><button className="link" onClick={() => { set(null); setRaw('') }}>Remove</button>
    </div> : <>
      {i.status === 'pending' && <p className="info">On hold for someone. Add it anyway and we will write to you if it falls through.</p>}
      {cart?.mine === false && <p className="info">Someone is reserving this right now. If they do not finish, it is free again in <b>{cart.text}</b>.</p>}
      {cart?.mine !== false && <button className="btn main" onClick={() => set({ id: i.id })}>{i.price === 0 ? 'I’ll take it' : `I’ll take it for ${money(i.price)}`}</button>}
      {gone !== undefined && <p className="info">Your {money(gone)} offer has come off. Offers stay up for 15 minutes. Make it again and send it with your name, then it stays until we answer.</p>}
      {best && <p className="best">{best}</p>}
      {haggle && <form onSubmit={send} noValidate><label htmlFor="offer">Or make an offer</label><div className="offer"><span>$</span><input id="offer" inputMode="numeric" autoComplete="off" value={raw} onChange={e => setRaw(e.target.value)} aria-invalid={!!err} aria-describedby="oerr" /><button className="btn note">Stick it on</button></div>{shared && <small className="hint">Everyone sees the amount, never who it is from.{timed && ' It comes off after 15 minutes unless you send it with your name.'}</small>}<p id="oerr" className="err" role="alert">{err}</p></form>}
    </>}
    {i.status === 'available' && offers.map(o => <DealBox key={o.deal.id} o={o} take={takeSet} openList={openList} />)}
    {i.credit && <small className="credit">{i.credit}</small>}
  </aside>
}

/** Paket oder Mengenpreis auf der Artikelkarte. */
function DealBox({ o, take, openList }: { o: Offered; take: (o: Offered) => Promise<string>; openList: () => void }) {
  const [busy, setBusy] = useState(false), [err, setErr] = useState(''), set = isSet(o.deal), n = o.deal.count ?? o.ids.length, miss = n - o.have
  if (!o.ok && o.from) return <p className="hint">{o.deal.title} are available as a set from {dayName(o.from)}.</p>
  if (!o.ok) return set ? <p className="hint">{o.deal.title} are no longer available as a set.</p> : null
  return <div className="deal"><p><strong>{dealName(o.deal)}</strong> {set ? (o.have === n ? 'The whole set is on your list.' : `instead of ${money(o.was)} one by one.`) : !o.have ? 'Mix as you like, the price drops on your list.' : o.used ? 'The lower price is on your list.' : miss > 0 ? `${miss} more to go.` : 'Your picks cost less one by one.'}</p>
    {set && (o.have === n ? <button className="btn" onClick={openList}>Go to my list</button> : <button className="btn note" disabled={busy} onClick={() => { setBusy(true); setErr(''); void take(o).then(e => { setErr(e); setBusy(false) }) }}>{busy ? 'One moment…' : `Take all ${n} for ${money(o.deal.price)}`}</button>)}
    <p className="err" role="alert">{err}</p></div>
}

/** Frisch aus der Datenbank: was erst später zu haben ist, und der letzte Verkaufstag. */
interface Fresh { wait: Map<string, string>; last: string; /** Von den Verkäufern gesperrte Abholzeiten. */ shut: string[] }
interface ListProps { /** Nur noch ein Teil bis zu einem Paket. */ hint: Nudge | null; bundles: (at?: string) => void; /** Meldung, wenn der gewählte Termin nach dem letzten Tag lag. */ cut: string; recheck: () => Promise<Fresh>; /** Uhrzeit am Ort des Verkaufs. */ minute: string; over: boolean; remember: (o: Own) => void; /** Meldungen müssen im Fenster selbst stehen, sonst liegen sie dahinter. */ pop: React.ReactNode; closed: () => void; /** Restzeit eines eigenen Angebots. */ offerTime: (p: Pick) => string | null; gone: string; timed: boolean; dropAll: (ids: string[]) => void; refer: React.RefObject<HTMLDialogElement | null>; sale: Sale; items: Item[]; picks: Pick[]; mine: Stored; setMine: React.Dispatch<React.SetStateAction<Stored>>; setPick: (id: string, p: Pick | null) => void; show: (id: string) => void; api: Api | null; refresh: () => Promise<void>; can: (i?: Item) => boolean; states: Record<string, Mine | null | false>; booked: string[]; cart: (id: string) => { mine: boolean; text: string } | null }
const WHY = { slot: 'That pickup time was just taken. Nothing has been reserved yet. Please pick another time.', name: 'Please enter your name.', phone: 'Please enter a US phone number with area code, 10 digits.', items: 'Something is wrong with your list. Please reload the page and try again.', limit: 'You already have three open reservations. Text us if you want to add something.', busy: 'We cannot take more reservations through this page right now. Please send us your list as a message instead, or try again in an hour. Nothing has been reserved yet.' }

function ListDialog({ hint, bundles, cut, recheck, refer, sale, items, picks, mine, setMine, setPick, show, api, refresh, can, states, booked, cart, dropAll, offerTime, gone: expired, timed, pop, closed, minute, remember, over }: ListProps) {
  const [question, setQuestion] = useState(''), [copied, setCopied] = useState(''), [sure, setSure] = useState(false), [busy, setBusy] = useState(false), [err, setErr] = useState(''), [byText, setByText] = useState(false), [said, tell] = useState(''), hunt = useHunt(), [kid, setKid] = useState(false), kids = kid && !!hunt.won
  const rows = picks.map(p => ({ p, i: items.find(x => x.id === p.id)! })), wait = (r: { p: Pick; i: Item }) => !!r.i.later && !r.p.offer, ready = rows.filter(r => can(r.i) && !wait(r)), soon = ready.filter(r => !r.i.later), firm = ready.filter(r => !!r.i.later), settled = mine.orders.filter(o => !o.unsure)
  const sum = bill(ready.map(({ p, i }) => ({ id: i.id, price: i.price, offer: p.offer })), items, sale.deals), dealt = new Map(sum.applied.flatMap((a, k) => a.ids.map(id => [id, k] as const)))
  const due = dueOf(ready.map(({ p, i }) => ({ price: sum.price[i.id]!, offer: p.offer })), kids), could = dueOf(ready.map(({ p, i }) => ({ price: sum.price[i.id]!, offer: p.offer })), true).off
  const days = useMemo(() => pickupDays(sale, booked), [sale, booked, minute]), slot = slotText(days, mine.slot), [day, setDay] = useState(mine.slot.slice(0, 10)), shown = slot ? mine.slot.slice(0, 10) : day
  const setSlot = (s: string) => setMine(m => ({ ...m, slot: s })), sheet = useRef<HTMLDivElement>(null)
  const text = compose(picks, items, { name: mine.name, slot, question, deals: sale.deals, kids }), to = links(sale.contact, text)
  const copy = async (t: string) => { try { await navigator.clipboard.writeText(t); setCopied('Copied.') } catch { setCopied('Copying is blocked here. Select the text instead.') } }
  // Gleicher Inhalt behält seine Nummer, damit ein zweiter Versuch nach Funkloch nichts doppelt reserviert.
  const codes = useRef<string[]>([]), attempt = useRef({ now: { key: '', id: '' }, firm: { key: '', id: '' } })
  type Row = (typeof rows)[number]
  /** Schickt eine Hälfte der Liste ab. null: angekommen, sonst die Meldung. */
  const send = async (part: 'now' | 'firm', some: Row[], phone: string, note: string): Promise<string | null> => {
    const firm = part === 'firm', off = !firm && due.off > 0, nothing = firm ? 'It has not been sent.' : 'Nothing has been reserved yet.'
    // Im Paket trägt jedes Teil seinen Anteil, so stimmt die Summe überall.
    const lines = some.map(({ p, i }) => ({ id: i.id, price: p.offer ? i.price : sum.price[i.id]!, ...(p.offer ? { offer: p.offer } : {}) })), body = { name: mine.name.trim(), phone, slot: slot && !firm ? mine.slot : '', note: withKids(note, off), lines }
    const key = JSON.stringify(body); if (attempt.current[part].key !== key) attempt.current[part] = { key, id: crypto.randomUUID() }
    const id = attempt.current[part].id, order: Own = { id, code: id.replace(/-/g, '').slice(0, 5).toUpperCase(), slot: body.slot, name: body.name, phone: body.phone, ...(off && { kids: true }), lines: lines.map(l => ({ id: l.id, ...(l.offer ? { offer: l.offer } : { price: l.price }) })) }
    remember({ ...order, unsure: true, at: Date.now() })
    try {
      const r = await api!.reserve({ id, ...body })
      if (r.ok) {
        attempt.current[part] = { key: '', id: '' } // Dieselbe Eingabe ist beim nächsten Mal eine neue Reservierung.
        const ids = new Set(lines.map(l => l.id))
        setMine(m => ({ ...m, ...(firm ? {} : { slot: '' }), picks: m.picks.filter(p => !ids.has(p.id)), orders: [{ ...order, code: r.code }, ...m.orders.filter(o => o.id !== id)] }))
        codes.current.push(r.code); return null
      }
      setMine(m => ({ ...m, ...(r.error === 'slot' ? { slot: '' } : {}), orders: m.orders.filter(o => o.id !== id) }))
      if (r.error === 'taken') return `Someone was faster: ${(r.items ?? []).map(x => items.find(i => i.id === x)?.title ?? x).join(', ')}. ${nothing} ${!firm && sum.applied.length ? 'Your deal may no longer apply, so please check the total. Then tap' : 'Tap'} again to ${firm ? 'send' : 'reserve'} the rest.`
      if (r.error === 'busy') setByText(true)
      return firm && r.error !== 'limit' ? WHY[r.error].replace('Nothing has been reserved yet.', nothing) : WHY[r.error]
    } catch { return 'No connection. Please try again.' }
  }
  const reserve = async (e: React.FormEvent) => {
    e.preventDefault(); if (busy || !api || over) return
    if (!mine.name.trim()) return setErr(WHY.name)
    const tel = parsePhone(mine.phone); if (!tel.ok) return setErr(tel.error)
    if (soon.length && mine.slot && !slot) { setSlot(''); return setErr('That pickup time is no longer available. Nothing has been reserved yet. Please pick another time.') }
    if (soon.length && days.some(d => d.date === shown) && !slot) return setErr('Please pick a time for your day, or choose “Other time”.')
    if (!sure) return setErr(soon.length ? 'Please confirm that you will pick up the items.' : 'Please confirm that your offer is firm.')
    if (soon.length > 30 || firm.length > 30) return setErr('You can send up to 30 items at once. Please remove a few and send them afterwards.')
    setErr(''); setByText(false); tell(''); setBusy(true)
    // Haben die Verkäufer inzwischen einen Tag gesetzt oder geändert, gilt der neue. Erst zeigen, dann abschicken.
    try {
      const { wait, last, shut } = await recheck()
      if (daysLeft(last) < 0) { setErr('This sale has ended. Nothing has been sent.'); setBusy(false); return }
      if (soon.length && slot && (mine.slot.slice(0, 10) > last || shut.includes(mine.slot))) { setBusy(false); return } // Die Meldung dazu kommt mit dem neuen Stand von selbst.
      const moved = rows.filter(r => can(r.i) && wait.get(r.i.id) !== r.i.later)
      if (moved.length) { setErr(`${moved.map(({ i }) => { const d = wait.get(i.id); return `${i.title} is ${d ? `only available from ${dayName(d)}` : 'available now'}` }).join('. ')}. This has just changed and nothing has been sent. Please check your list and try again.`); setSure(false); setBusy(false); return }
    } catch { setErr('No connection. Please try again.'); setBusy(false); return }
    // Zwei Vorgänge: Was es sofort gibt, wird abgeholt und abgeschlossen. Die festen Gebote bleiben davon unberührt.
    codes.current = []
    const note = question.trim(), a = soon.length ? await send('now', soon, tel.full, note) : null, b = firm.length ? await send('firm', firm, tel.full, soon.length ? '' : note) : null
    const gave = firm.length === 1 ? 'Your offer' : 'Your offers', were = firm.length === 1 ? 'was' : 'were', only = !soon.some(r => !r.p.offer)
    if (!a && !b) { tell(`${only ? 'Offer sent.' : 'Reserved for you.'} Code ${codes.current[0]}.${codes.current[1] ? ` ${gave} ${were} sent. Code ${codes.current[1]}.` : ''}`); setSure(false); setKid(false) }
    if ((soon.length && !a) || (!soon.length && !b)) setQuestion('')
    if (soon.length && !a) setDay('')
    if (!a || (firm.length && !b)) sheet.current?.parentElement?.scrollTo({ top: 0 })
    setErr(a && b && a === b ? a : [a && firm.length && !b ? `${gave} ${were} sent.` : '', a ?? '', b ? `${soon.length && !a ? `${only ? 'The rest was sent' : 'Your items are reserved'}. ` : ''}${gave} ${were} not sent: ${b}` : ''].filter(Boolean).join(' '))
    await refresh(); setBusy(false)
  }
  return <dialog ref={refer} aria-labelledby="mylist" onClick={e => { if (e.target === refer.current) refer.current.close() }} onClose={() => { setCopied(''); setErr(''); setByText(false); closed() }}>
    <div className="sheet" ref={sheet}>
      {pop}
      <p className="sr" role="status">{said}</p>
      <div className="row"><h2 id="mylist">My list</h2><button className="x" onClick={() => refer.current?.close()} aria-label="Close">×</button></div>
      {settled.map(o => <Reserved key={o.id} o={o} now={states[o.id] === false ? undefined : states[o.id] as Mine | null | undefined} api={api} sale={sale} items={items} refresh={refresh} drop={() => setMine(m => ({ ...m, orders: m.orders.filter(x => x.id !== o.id) }))} />)}
      {expired && <p className="info">{expired}</p>}
      {!rows.length ? (!settled.length && <p>Your list is empty. Tap an item and choose “I’ll take it” or make an offer.</p>) : <>
        {!!settled.length && <h3>Not reserved yet</h3>}
        {sum.applied.map((a, k) => <section key={k} className="deal onlist"><div className="row"><strong>{a.deal.title}</strong><b>{money(a.deal.price)}</b></div>
          <ul>{a.ids.map(id => { const i = items.find(x => x.id === id)!; return <li key={id}><button className="link" onClick={() => show(id)}>{i.title}</button><s>{money(i.price)}</s><button className="x" aria-label={`Remove ${i.title}`} onClick={() => setPick(id, null)}>×</button></li> })}</ul>
          {a.ids.every(id => cart(id)?.mine) && <small>Held for you, {a.ids.map(id => cart(id)!.text).sort()[0]} left</small>}
          <button className="link" onClick={() => dropAll(a.ids)}>Remove all {a.ids.length}</button></section>)}
        <ul className="mine">{rows.filter(r => !dealt.has(r.i.id)).map(({ p, i }) => { const gone = !can(i), c = cart(i.id), no = wait({ p, i }); return <li key={i.id} className={gone ? 'sold' : i.status}>
          <button onClick={() => show(i.id)}><img src={main(i)} alt="" /><span><strong>{i.title}</strong><small>{i.status === 'sold' ? 'Sold in the meantime' : gone ? 'Reserved by someone else' : no ? `You can’t buy this yet.${i.price ? ' Tap it to make an offer.' : ''}` : i.later ? `Your firm offer, listed ${money(i.price)}. Not sent yet` : p.offer ? `Your offer, listed ${money(i.price)}${offerTime(p) ? `, ${offerTime(p)} left` : ''}` : c?.mine ? `Held for you, ${c.text} left` : 'Listed price'}{i.status === 'pending' && !gone ? ', currently on hold' : ''}</small>{i.later && !gone && <small className="avail">Available from {dayName(i.later)}</small>}</span></button>
          <b>{gone || no ? '–' : money(priceOf(p, i))}</b><button className="x" aria-label={`Remove ${i.title}`} onClick={() => setPick(i.id, null)}>×</button></li> })}</ul>
        {sum.saves > 0 && <p className="saves"><span>You save</span><b>{money(sum.saves)}</b></p>}
        {hint && !over && <p className="nudge"><span>{isSet(hint.o.deal) ? <>Add <b>{hint.item.title}</b> and save {money(hint.saves)} with “{hint.o.deal.title}”.</> : <>Pick one more for “{dealName(hint.o.deal)}” and save up to {money(hint.saves)}.</>}</span>{isSet(hint.o.deal) ? <button type="button" className="link" onClick={() => setPick(hint.item.id, { id: hint.item.id })}>Add it</button> : <button type="button" className="link" onClick={() => bundles(hint.o.deal.id)}>Choose one</button>}</p>}
        <Total due={due} />
        {!over && !!hunt.won && (could > 0 ? <div className="kidsoff"><label className="check"><input id="kidstars" type="checkbox" checked={kid} onChange={e => setKid(e.target.checked)} /> <span>★ A kid really found all the stars (pinky promise): {KIDS_OFF}% off</span></label><small>Fixed prices only, not offers. Whole dollars, once per reservation.</small></div> : !!ready.length && <p className="hint">★ Your star tour {KIDS_OFF}% works on fixed prices from $5, not on offers.</p>)}
        {!over && !!hunt.on && !hunt.won && !!totalOf(hunt) && <p className="hint">★ {hunt.found.length} of {totalOf(hunt)} stars found. Find them all for {KIDS_OFF}% off.</p>}
        {over && <p className="info">This sale has ended. New reservations are no longer possible.</p>}
        {!!ready.length && !over && <form className="form" onSubmit={e => void reserve(e)} noValidate>
          <p className="place"><b>Where to pick up</b><span><Near sale={sale} /></span><small>{firm.length && !soon.length ? 'You get the exact address once we accept your offer.' : 'You get the exact address after you reserve.'}</small></p>
          {!!soon.length && <fieldset><legend>{firm.length ? 'When can you pick up what is available now?' : 'When can you pick up?'}</legend>
            {cut && !mine.slot && <p className="info" role="status">{cut}</p>}
            <div className="days">{days.map(d => <button key={d.date} type="button" aria-pressed={shown === d.date} onClick={() => { setDay(d.date); if (!mine.slot.startsWith(d.date)) setSlot('') }}><small>{d.weekday}</small><b>{d.day}</b></button>)}
              <button type="button" aria-pressed={!days.some(d => d.date === shown)} onClick={() => { setDay(''); setSlot('') }}><small>{api ? 'None of these' : 'Any day'}</small><b>{api ? 'Other time' : 'I’m flexible'}</b></button></div>
            {days.filter(d => d.date === shown).map(d => dayParts(d).map(p => <div key={d.date + p.name} role="group" aria-label={`${p.name}, ${d.weekday}, ${d.day}`}><small className="part">{p.name}</small><div className="times">{p.times.map(t => <button key={t.id} type="button" aria-pressed={mine.slot === t.id} onClick={() => setSlot(t.id)}>{t.label}</button>)}</div></div>))}
            <p className="hint">{slot ? (api ? `Your pickup: ${slot}.` : `You suggest ${slot}. We confirm it by message.`) : days.some(d => d.date === shown) ? 'Pick a time.' : api ? 'We will text you to find a time.' : 'We will suggest a time.'}</p>
          </fieldset>}
          {!!firm.length && <p className="info"><b>Not sent yet.</b> {firm.length === 1 ? 'Your offer is firm: it does not expire and stays until we answer. We agree on a pickup time after we accept it' : 'Your offers are firm: they do not expire and stay until we answer. We agree on a pickup time after we accept them'}, never before the item is available.</p>}
          <label htmlFor="name">{api ? 'Your name' : 'Your first name'}</label>
          <input id="name" autoComplete={api ? 'name' : 'given-name'} maxLength={60} value={mine.name} onChange={e => setMine(m => ({ ...m, name: e.target.value }))} />
          {api && <><label htmlFor="phone">Mobile number</label><div className="tel"><span aria-hidden="true">+1</span><input id="phone" type="tel" inputMode="tel" autoComplete="tel-national" required maxLength={24} aria-describedby="us" value={mine.phone} onChange={e => setMine(m => ({ ...m, phone: e.target.value }))}
            onBlur={() => setMine(m => { const p = parsePhone(m.phone); return p.ok && m.phone.replace(/\D/g, '') !== p.national ? { ...m, phone: p.national } : m })} /></div><small id="us" className="hint">US numbers only. We text you there.</small></>}
          <label htmlFor="ask">Question (optional)</label>
          <textarea id="ask" rows={2} maxLength={NOTE_MAX} value={question} onChange={e => setQuestion(e.target.value)} />
          {api ? <>
            <label className="check commit"><input id="sure" type="checkbox" checked={sure} onChange={e => setSure(e.target.checked)} /> {!firm.length ? 'I will pick up these items and pay when I collect them.' : !soon.length ? (firm.length === 1 ? 'My offer is firm. If you accept it, I will pick up the item and pay when I collect it.' : 'My offers are firm. If you accept them, I will pick up the items and pay when I collect them.') : `I will pick up these items and pay when I collect them. My ${firm.length === 1 ? 'offer is' : 'offers are'} firm.`}</label>
            {soon.some(r => r.p.offer) && <p className="hint">Items with your own offer are not held. We answer your offer by text.{timed && ' Once you send it, it has no time limit.'}</p>}
            <p className="err" role="alert">{err}</p>
            {byText && <Send sale={sale} to={to} copy={() => void copy(text)} copied={copied} />}
            <button className={`btn ${byText ? '' : 'main'}`} disabled={busy}>{busy ? (soon.length ? 'Reserving…' : 'Sending…') : ready.every(r => r.p.offer) ? (firm.length && ready.length > 1 ? `Send my ${ready.length} offers` : 'Send my offer') : `Reserve ${ready.filter(r => !r.p.offer).length === 1 ? '1 item' : `${ready.filter(r => !r.p.offer).length} items`}${ready.some(r => r.p.offer) ? ' and send offers' : ''}`}</button>
          </> : <>
            <details><summary>Your message</summary><pre>{text}</pre></details>
            <Send sale={sale} to={to} copy={() => void copy(text)} copied={copied} />
          </>}
        </form>}
      </>}
    </div>
  </dialog>
}

/** Summe, bei der Sternsuche mit Rabatt und neuer Summe. */
function Total({ due }: { due: Due }) {
  const usd = (n: number) => money(n).replace('Free', '$0')
  return <><p className="total"><span>Total</span><b>{due.off ? <s>{usd(due.full)}</s> : usd(due.full)}</b></p>{due.off > 0 && <><p className="saves"><span>Kids’ star tour −{KIDS_OFF}%</span><b>−{usd(due.off)}</b></p><p className="total"><span>New total</span><b>{usd(due.pay)}</b></p></>}</>
}

function Send({ sale, to, copy, copied }: { sale: Sale; to: ReturnType<typeof links>; copy: () => void; copied: string }) {
  return <><div className="send">
    {to.sms && <a className="btn main" href={to.sms}>Send as text message</a>}
    {to.whatsapp && <a className={`btn ${to.sms ? '' : 'main'}`} href={to.whatsapp} target="_blank" rel="noopener">Send on WhatsApp</a>}
    {to.email && <a className={`btn ${to.sms || to.whatsapp ? '' : 'main'}`} href={to.email}>Send by email</a>}
    <button type="button" className="btn" onClick={copy}>Copy message</button>
  </div>
  <p className="hint" role="status">{copied || (to.sms || to.whatsapp || to.email ? <>Your app opens with the message filled in. Press send there. On a computer, copy it and send it to {[sale.contact.sms, sale.contact.email].filter(Boolean).join(' or ')}.</> : 'Contact buttons appear here once the sale is live.')}</p></>
}

function Reserved({ o, now, api, sale, items, refresh, drop }: { o: Own; now: Mine | null | undefined; api: Api | null; sale: Sale; items: Item[]; refresh: () => Promise<void>; drop: () => void }) {
  const [ask, setAsk] = useState(false), [err, setErr] = useState(''), [known, setKnown] = useState<string | null>(null)
  // Die volle Adresse kommt erst nach der Zusage und bleibt nur in dieser Ansicht, nie im Speicher des Geräts. Ohne sie gilt der Text mit der SMS.
  const due = !!now && (now.state === 'new' || now.state === 'confirmed') && Object.values(now.lines).includes('held'), address = due ? known : null
  useEffect(() => { if (!api || !due) return setKnown(null); let on = true; api.address(o.id).then(a => { if (on) setKnown(a) }, () => { /* beim nächsten Abgleich */ }); return () => { on = false } }, [api, o.id, now, due])
  const state = now === null ? 'closed' : now?.state ?? 'new', active = state === 'new' || state === 'confirmed'
  const when = now?.slot ?? o.slot, offers = o.lines.every(l => l.offer), pay = sale.payment.length > 1 ? `${sale.payment.slice(0, -1).join(', ')} or ${sale.payment.at(-1)}` : sale.payment[0]
  const phone = o.phone && showPhone(o.phone)
  const paid = o.lines.map(l => ({ id: l.id, price: l.price ?? items.find(i => i.id === l.id)?.price ?? 0, offer: l.offer })), on = (id: string) => now?.lines[id] !== 'released'
  const groups = explain(paid, items, sale.deals, on).filter(e => e.deal), grouped = new Set(groups.flatMap(g => g.ids))
  const fixed = paid.filter(l => on(l.id)).flatMap(l => (l.offer === undefined ? [l] : now?.lines[l.id] === 'held' || now?.lines[l.id] === 'sold' ? [{ ...l, price: l.offer }] : []))
  // Feste Gebote auf etwas, das es erst später gibt.
  const wait = !active ? [] : o.lines.flatMap(l => { const i = items.find(x => x.id === l.id), s = now?.lines[l.id]; return l.offer && i?.later && s !== 'released' ? [{ day: dayName(i.later), yes: s === 'held' }] : [] }), asks = wait.filter(w => !w.yes)
  const cancel = async () => { try { await api!.cancel(o.id); await refresh(); drop() } catch { setErr('No connection. Please try again.') } }
  return <section className={`order ${state}`} aria-label={`Reservation ${o.code}`}>
    <div className="row"><h3>{state === 'new' ? (offers ? 'Offer sent' : 'Reserved for you') : state === 'confirmed' ? 'Confirmed' : state === 'done' ? 'Completed' : state === 'closed' ? 'Closed' : 'Released'}</h3><small>Code {o.code}</small></div>
    <ul>{groups.map((g, k) => <li key={k}><span>{g.deal!.title}<small>{g.ids.map(id => items.find(x => x.id === id)?.title).join(', ')}</small></span><b>{money(g.amount)}</b></li>)}{o.lines.filter(l => !grouped.has(l.id)).map(l => { const i = items.find(x => x.id === l.id), s = now?.lines[l.id]; return <li key={l.id}><span>{i?.title ?? `Item #${l.id}`}{active && (l.offer ? (s === 'held' ? ' (offer accepted)' : s === 'released' ? ' (offer declined)' : ' (waiting for our answer)') : s === 'released' ? ' (released)' : '')}{active && i?.later && <small className="avail">Available from {dayName(i.later)}</small>}</span><b>{money(i ? priceOf(l, i) : l.offer ?? l.price ?? 0)}</b></li> })}</ul>
    {(fixed.length > 1 || (o.kids && fixed.length > 0)) && <Total due={dueOf(fixed, !!o.kids)} />}
    <p>{state === 'cancelled' ? 'This reservation has been released. The items may be available again.' : state === 'closed' ? 'This reservation is closed. We have deleted its details.' : when ? `Pickup: ${slotLabel(when)}` : 'Pickup: we will text you to find a time.'}</p>
    {address && <Address address={address} />}
    {!!asks.length && <p>{asks.length === 1 ? `Your offer is firm. It does not expire and stays until we answer. If we accept, you can pick it up from ${asks[0]!.day}.` : 'Your offers are firm. They do not expire and stay until we answer. If we accept, you can pick the items up from the dates shown.'}</p>}
    {state === 'new' && <div className="next"><p><strong>You’re all set. Nothing to send.</strong></p><ol>
      <li>We text you{phone ? <> at <b>{phone}</b></> : ''} {address ? 'to confirm.' : offers ? 'to answer your offer. If we say yes, you also get the address.' : 'to confirm and send you the address.'}</li>
      <li>{when ? 'Come by at your pickup time and check the items.' : 'We agree on a pickup time, you come by and check the items.'}</li>
      <li>Pay at pickup with {pay}.</li></ol>
      {phone && <small>Wrong number? Cancel below and reserve again, or we cannot reach you.</small>}</div>}
    {state === 'confirmed' && <p>We have confirmed your pickup. {!address && 'The address comes by text message. '}Pay at pickup with {pay}.</p>}
    {active ? (ask ? <div className="row"><span>Give the items back?</span><span><button type="button" className="btn" onClick={() => void cancel()}>Yes, cancel</button> <button type="button" className="link" onClick={() => setAsk(false)}>No</button></span></div> : api && <button type="button" className="link" onClick={() => setAsk(true)}>Cancel reservation</button>)
      : <button type="button" className="link" onClick={drop}>Remove from this list</button>}
    <p className="err" role="alert">{err}</p>
  </section>
}
