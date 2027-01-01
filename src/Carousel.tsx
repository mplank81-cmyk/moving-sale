import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { ZONES, type Item, type Wear } from './types'
import { dayName, money } from './message'
import { Note } from './Note'
import { dealName, isSet, type Offered } from './deals'
import { bundleOf, dealsHere, gather } from './bundles'
import { Pack } from './Pack'
import { circleTurn, mod, near } from './spin'

type Kind = 'clothes' | 'book' | 'other'
const kindOf = (i: Item): Kind => i.kind ?? 'other', NAMES: Record<Kind, string> = { clothes: 'Clothes', book: 'Books', other: 'More' }
const WEAR: Record<Wear, string> = { top: 'Tops', pants: 'Pants', dress: 'Dresses', skirt: 'Skirts', jacket: 'Jackets', shoes: 'Shoes', accessory: 'Accessories' }
/** Ab so vielen Teilen lohnt sich ein Filter. */
const MANY = 8, LETTERS = ['XXS', 'XS', 'S', 'M', 'L', 'XL', 'XXL']
const sizeOf = (i: Item) => (i.size ?? '').replace(/^size\s+/i, '').trim(), rank = (s: string) => { const k = LETTERS.indexOf(s.toUpperCase()); return k < 0 ? 99 : k }
const SIDE = 6, PER_TURN = 6

/** Inhalt eines Schranks als Rondell: scrollen, wischen, Leiste ziehen oder mit der Maus Kreise drehen. */
export function Carousel({ pack, setPack, on, toggle, all, view, follow, star, collect, items, at, note, src, open, close, what, offers, takeSet, zone, flow }: { /** Paketansicht: nur die Teile dieses Pakets. null: normales Rondell. */ pack: string | null; /** last: Dort geht es im normalen Rondell weiter. */ setPack: (id: string | null, last?: string) => void; /** Liegt zum Festpreis auf der Liste. */ on: (id: string) => boolean; toggle: (id: string) => void; /** Alle Artikel: Zu einem gewählten Paket gehören auch Teile, die woanders liegen. */ all: Item[]; /** Was im Raum gerade zu sehen ist, statt eines Schranks: eine Reihe ohne Reiter. */ view?: boolean; /** Ein anderer Artikel liegt ruhig vorn: Die Karte daneben zieht mit. */ follow?: (id: string) => void; /** Artikel, an denen ein Stern der Sternsuche hängt. */ star: string[]; collect: (i: Item) => void; /** Geführte Tour: Alles gleitet in einer Reihe gleichmäßig vorbei. null: normales Rondell. */ flow?: { on: boolean; at: (id: string) => void; end: () => void } | null; /** Bereich, der zuerst gezeigt wird. */ zone?: string; offers: Offered[]; takeSet: (o: Offered) => Promise<string>; items: Item[]; at: string | null; note: (i: Item) => string | null; src: (i: Item) => string; open: (id: string) => void; close: () => void; what: string }) {
  const one = (!!flow || !!view) && new Set(items.map(kindOf)).size > 1, kinds = useMemo(() => (one ? (['other'] as const) : (['clothes', 'book', 'other'] as const).filter(k => items.some(i => kindOf(i) === k))), [items, one])
  // Gibt es Bereiche (Kinderzimmer), sind sie die Reiter, sonst die Art: Kleidung, Bücher, Übriges.
  const flowing = !!flow || !!view, zoned = useMemo(() => { if (flowing) return null; const z = Object.keys(ZONES).filter(k => items.some(i => i.zone === k)); return z.length > 1 ? [...z, ...(items.some(i => !i.zone || !ZONES[i.zone]) ? ['more'] : [])] : null }, [items, flowing])
  const groupOf = (i: Item): string => (zoned ? (i.zone && ZONES[i.zone] ? i.zone : 'more') : one ? 'other' : kindOf(i)), groups: readonly string[] = zoned ?? kinds, label = (g: string) => (zoned ? ZONES[g]?.name ?? 'More' : NAMES[g as Kind])
  const picked = items.find(i => i.id === at), [tab, setTab] = useState<string>(picked ? groupOf(picked) : zone && groups.includes(zone) ? zone : groups[0]!), group = groups.includes(tab) ? tab : groups[0]!
  const [type, setType] = useState(''), [sized, setSized] = useState(''), every = useMemo(() => items.filter(i => groupOf(i) === group), [items, group, zoned, one]) // eslint-disable-line react-hooks/exhaustive-deps
  // Gewähltes Paket: Seine Teile liegen beieinander, order ist die Reihenfolge dazu.
  const [chosen, setChosen] = useState<{ id: string; order: string[]; from: number; to: number } | null>(null)
  const basic: Kind = !zoned ? group as Kind : every.every(i => i.kind === 'book') ? 'book' : every.every(i => i.kind === 'clothes') ? 'clothes' : 'other', many = !flow && basic === 'clothes' && every.length >= MANY
  const types = many ? (Object.keys(WEAR) as Wear[]).filter(t => every.some(i => i.type === t)) : [], ofType = every.filter(i => !type || i.type === type)
  const sizes = many ? [...new Set(ofType.map(sizeOf).filter(Boolean))].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b, 'en', { numeric: true })) : []
  const plain = useMemo(() => { const f = many ? every.filter(i => (!type || i.type === type) && (!sized || sizeOf(i) === sized)) : every; return f.length ? f : every }, [every, many, type, sized]), list = useMemo(() => { if (!chosen) return plain; const by = new Map(all.map(i => [i.id, i])); return chosen.order.flatMap(id => by.get(id) ?? []) }, [plain, chosen, all]), kind: Kind = chosen && list.some(i => kindOf(i) !== basic) ? 'other' : basic, n = list.length, loop = !flow && n > SIDE
  const start = Math.max(0, list.findIndex(i => i.id === at))
  const box = useRef<HTMLDivElement>(null), cards = useRef(new Map<number, HTMLElement>())
  const s = useRef({ pos: start, to: start, v: 0, raf: 0, idle: 0, H: 260, free: false }), [mid, setMid] = useState(start), [size, setSize] = useState(260)
  const calm = useMemo(() => matchMedia('(prefers-reduced-motion: reduce)').matches, [])
  const [turned, setTurned] = useState(false)

  const paint = () => {
    const { pos, H, v } = s.current, R = kind === 'clothes' ? 64 : kind === 'book' ? 58 : 42
    for (const [k, el] of cards.current) {
      const d = k - pos, a = Math.abs(d), one = Math.min(a, 1), more = Math.max(0, a - 1), sg = Math.sign(d)
      el.style.transform = `translate(-50%, 0) translateX(${sg * H * (.66 * one + (kind === 'other' ? .5 : .27) * more)}px) translateZ(${-H * (.42 * one + .1 * more)}px) rotateY(${-sg * one * R}deg)${kind === 'clothes' ? ` rotateZ(${Math.max(-7, Math.min(7, v * -26))}deg)` : ''}`
      el.style.opacity = String(Math.max(0, Math.min(1, SIDE - a))); el.style.zIndex = String(100 - Math.round(a * 10))
    }
  }
  // Gleiten: läuft immer weiter, vor jedem Artikel nur etwas langsamer. Bleibt nie stehen.
  const go = useRef(flow); go.current = flow; const run = useRef({ t: 0, last: 0, told: -1, ended: false })
  const tick = (now: number) => {
    const c = s.current; c.raf = 0
    if (go.current?.on && !calm) {
      const r = run.current, dt = r.last ? Math.min(.05, (now - r.last) / 1000) : 0; r.last = now; r.t += dt
      const base = Math.min(1, r.t / .9) / 1.65, ease = 1 - .5 * Math.cos(2 * Math.PI * c.pos), was = c.pos; c.pos = Math.min(n - .5, c.pos + base * ease * dt); c.to = c.pos
      c.v = c.v * .8 + (c.pos - was) * .2; const k = Math.max(0, Math.min(n - 1, Math.round(c.pos))); setMid(k); paint()
      if (k !== r.told) { r.told = k; go.current.at(list[k]!.id) }
      if (c.pos >= n - .55) { if (!r.ended) { r.ended = true; go.current.end() } return }
      return wake()
    }
    if (!loop) c.to = Math.max(0, Math.min(n - 1, c.to))
    if (Math.abs(c.to - c.pos) > SIDE + 2) c.pos = c.to - Math.sign(c.to - c.pos) * (SIDE + 2)
    const was = c.pos; c.pos = calm ? c.to : c.pos + (c.to - c.pos) * .19; if (Math.abs(c.to - c.pos) < .002) c.pos = c.to
    c.v = c.v * .8 + (c.pos - was) * .2; if (Math.abs(c.v) < .0005) c.v = 0
    setMid(Math.round(c.pos)); paint(); if (c.pos !== c.to || c.v) wake()
  }
  const wake = () => { const c = s.current; if (!c.raf) c.raf = requestAnimationFrame(tick) }
  useEffect(() => { if (!flow) return; if (flow.on) { run.current = { t: 0, last: 0, told: run.current.told, ended: false }; wake() } else settle() }, [flow?.on]) // eslint-disable-line react-hooks/exhaustive-deps
  /** Frei drehen; kurz danach rastet der nächste Artikel ein. */
  const spin = (d: number, hold = false) => { const c = s.current; c.to += d; clearTimeout(c.idle); if (!hold) c.idle = window.setTimeout(settle, 160); wake() }
  const settle = () => { const c = s.current; clearTimeout(c.idle); c.to = Math.round(c.to); wake() }
  const step = (d: number) => { const c = s.current; clearTimeout(c.idle); c.to = Math.round(c.to) + d; wake() }

  useEffect(() => { paint() }) // Neue Karten bekommen sofort ihren Platz.
  useEffect(() => {
    const b = box.current!, f = () => { const h = Math.max(96, Math.min((b.clientHeight - 8) * .86, b.clientWidth * .56, 430)); s.current.H = h; setSize(h); paint() }
    f(); const o = new ResizeObserver(f); o.observe(b); return () => o.disconnect()
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const c = s.current; return () => { cancelAnimationFrame(c.raf); clearTimeout(c.idle); c.raf = 0 } }, [])
  // Von außen gewählter Artikel (Liste, Link) kommt nach vorn.
  // ids statt list: Der Countdown der Einkaufsliste zeichnet jede Sekunde neu. Dabei darf das Rondell nicht zurückspringen.
  const ids = list.map(i => i.id).join()
  useEffect(() => { if (picked && groupOf(picked) !== group) setTab(groupOf(picked)); if (picked && !list.includes(picked)) { setType(''); setSized('') } }, [at]) // eslint-disable-line react-hooks/exhaustive-deps
  // Zieht nur die Karte zum vorderen Artikel nach, bleibt das Rondell, wo es ist: Sonst ginge beim schnellen Blättern ein Schritt verloren.
  const told = useRef<string | null>(null)
  useEffect(() => { const i = list.findIndex(x => x.id === at), c = s.current, own = told.current !== null && told.current === at; told.current = null; if (own || (go.current?.on && !calm)) return; if (i >= 0) { c.to = near(c.to, i, n, loop); wake() } else if (c.to > n - 1 && !loop) { c.to = n - 1; wake() } }, [at, ids]) // eslint-disable-line react-hooks/exhaustive-deps

  const root = useRef<HTMLDivElement>(null)
  useEffect(() => { if (!at || view) root.current?.focus({ preventScroll: true }) }, []) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const b = root.current!, f = (e: WheelEvent) => { if (e.ctrlKey || (e.target as Element).closest('.pack')) return; e.preventDefault(); const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY; spin(Math.max(-1.5, Math.min(1.5, d * (e.deltaMode ? .5 : .009)))) }
    b.addEventListener('wheel', f, { passive: false }); return () => b.removeEventListener('wheel', f)
  }) // jedes Mal neu, damit Länge und Art stimmen

  const g = useRef({ on: false, id: 0, x: 0, x0: 0, y0: 0, vx: 0, t: 0, moved: false, circle: circleTurn() })
  const down = (e: React.PointerEvent) => { const q = g.current; q.on = true; q.id = e.pointerId; q.x = q.x0 = e.clientX; q.y0 = e.clientY; q.moved = false; q.vx = 0; q.t = e.timeStamp; q.circle = circleTurn() }
  const move = (e: React.PointerEvent) => {
    const q = g.current, turn = q.circle(e.clientX, e.clientY, e.timeStamp)
    if (turn) { spin(turn / (2 * Math.PI) * PER_TURN, q.on); if (q.on) q.moved = true; q.x = e.clientX; q.vx = 0; setTurned(true); return }
    if (!q.on || e.pointerId !== q.id) return
    if (!q.moved && Math.hypot(e.clientX - q.x0, e.clientY - q.y0) > 7) { q.moved = true; try { box.current!.setPointerCapture(e.pointerId) } catch { /* schon losgelassen */ } }
    if (!q.moved) return
    const d = -(e.clientX - q.x) / (s.current.H * .5), dt = Math.max(1, e.timeStamp - q.t); q.vx = q.vx * .6 + d / dt * .4; q.x = e.clientX; q.t = e.timeStamp; spin(d, true)
  }
  // Schwung nach dem Loslassen: bei wenigen Artikeln kürzer, sonst dreht ein Wisch ganz herum und landet wieder am Anfang.
  const up = (e: React.PointerEvent) => { const q = g.current, far = Math.min(5, n / 3); if (!q.on || e.pointerId !== q.id) return; q.on = false; if (q.moved) { s.current.to += Math.max(-far, Math.min(far, e.timeStamp - q.t < 80 ? q.vx * 190 : 0)); settle(); setTimeout(() => { q.moved = false }) } }
  const click = (e: React.MouseEvent, k: number, i: Item) => { if (g.current.moved) return; if ((e.target as Element).closest('.cstar')) return collect(i); if (Math.round(s.current.to) === k) open(i.id); else { s.current.to = k; settle() } }
  const key = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') { if (!packed) { e.stopPropagation(); close() } return } // In der Paketansicht entscheidet die Seite, was zuerst zugeht.
    if ((e.target as HTMLElement).tagName.match(/^(INPUT|SELECT)$/)) return
    if (packed && e.key.startsWith('Arrow')) { e.preventDefault(); return leave() }
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); step(e.key === 'ArrowRight' ? 1 : -1) } else if (e.key === 'Enter' && e.target === root.current && front) open(front.id)
  }

  const first = () => { setChosen(null); s.current.pos = s.current.to = 0; setMid(0) }
  const [busy, setBusy] = useState(false), [said, setSaid] = useState('')
  const front = list[mod(mid, n)], mine = offers.find(o => o.ok && o.deal.id === chosen?.id && front && o.ids.includes(front.id)), part = mine ? { o: mine } : front?.status === 'available' ? bundleOf(front.id, offers) : null, text = front ? note(front)?.split('\n') : undefined
  // Gelbe Knöpfe: zuerst das Paket des vorderen Artikels, daneben weitere, von denen hier Teile liegen, am liebsten aus dem offenen Reiter.
  const here = part?.o, near1 = useMemo(() => [...new Set([...dealsHere(offers, new Set(every.map(i => i.id))), ...dealsHere(offers, new Set(items.map(i => i.id)))])], [offers, items, every]), others = near1.filter(o => o !== here).slice(0, 3), need = here ? here.ids.length : 0
  // Paketansicht: nur solange jedes Teil zu haben ist.
  const packed = pack ? offers.find(o => o.ok && o.deal.id === pack) ?? null : null, by = new Map(all.map(i => [i.id, i])), parts = packed ? (isSet(packed.deal) ? packed.deal.items : packed.ids).flatMap(id => by.get(id) ?? []) : [], was = useRef<string[]>([]); if (packed) was.current = parts.map(i => i.id)
  const leave = () => setPack(null, was.current.at(-1))
  useEffect(() => { if (pack && !packed) { setSaid('Someone just took part of this bundle. Here are all items again.'); leave() } }, [pack, !packed]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!said) return; const t = setTimeout(() => setSaid(''), 7000); return () => clearTimeout(t) }, [said])
  // Zurück im normalen Rondell liegen die Teile beieinander, das letzte vorn.
  const before = useRef<string | null>(null)
  useLayoutEffect(() => {
    const old = before.current; before.current = pack; if (!old || pack || !front || !was.current.length) return
    const g = gather(list.map(i => i.id), front.id, was.current), last = g.ids.indexOf(was.current.at(-1)!); setChosen({ id: old, order: g.ids, from: last, to: last })
  }, [pack]) // eslint-disable-line react-hooks/exhaustive-deps
  useLayoutEffect(() => { if (!chosen) return; const c = s.current; clearTimeout(c.idle); c.v = 0; c.pos = chosen.from; c.to = chosen.to; setMid(chosen.from); paint(); wake() }, [chosen]) // eslint-disable-line react-hooks/exhaustive-deps
  useLayoutEffect(() => { root.current?.querySelector('.bunrow')?.scrollTo({ left: 0 }); if (pack) root.current?.focus({ preventScroll: true }) }, [pack])
  const tell = useRef(follow); tell.current = follow
  useEffect(() => { if (!view || pack || !front || front.id === at) return; const t = setTimeout(() => { told.current = front.id; tell.current?.(front.id) }, 280); return () => clearTimeout(t) }, [view, pack, front?.id, at])
  const shown: number[] = []; for (let k = mid - SIDE; k <= mid + SIDE; k++) if (loop || (k >= 0 && k < n)) shown.push(k)
  return <div className={`reel ${kind} ${flow ? 'flow' : ''} ${packed ? 'packing' : ''}`} ref={root} tabIndex={-1} role="group" aria-roledescription="carousel" aria-label={view ? `In view, ${n} items` : `Inside the ${what}`} onKeyDown={key}>
    <div className="reeltop"><div className="reelbar">
      {groups.length > 1 ? <div className="kinds">{groups.map(k => <button key={k} aria-pressed={k === group} onClick={() => { if (packed) setPack(null); setTab(k); first() }}>{label(k)} <span>{items.filter(i => groupOf(i) === k).length}</span></button>)}</div> : <strong>{view ? `In view (${n})` : `${n} ${n === 1 ? 'item' : 'items'}`}</strong>}
      <button className="btn" onClick={close}>{view ? 'Close' : `Close ${what}`}</button>
    </div>
    {(types.length > 1 || sizes.length > 1) && !packed && <div className="sift">
      {types.length > 1 && <select aria-label="Type of clothing" value={type} onChange={e => { const t = e.target.value; setType(t); if (sized && !every.some(i => (!t || i.type === t) && sizeOf(i) === sized)) setSized(''); first() }}><option value="">All types</option>{types.map(t => <option key={t} value={t}>{WEAR[t]} ({every.filter(i => i.type === t).length})</option>)}</select>}
      {(sizes.length > 1 || sized) && <select aria-label="Size" value={sized} onChange={e => { setSized(e.target.value); first() }}><option value="">All sizes</option>{sizes.map(z => <option key={z} value={z}>{z} ({ofType.filter(i => sizeOf(i) === z).length})</option>)}</select>}
      {(type || sized) && <span role="status">{n} of {every.length}</span>}</div>}
    {zoned && !packed && ZONES[group]?.sub && <div className="sift"><span>Sorted by {ZONES[group]!.sub}, not a maker’s rating.</span></div>}
    {packed ? <div className="bunrow">{[packed, ...near1.filter(o => o !== packed).slice(0, 3)].map(o => <button key={o.deal.id} type="button" className={`also ${o === packed ? 'now' : ''}`} aria-pressed={o === packed} onClick={() => { if (o !== packed) setPack(o.deal.id) }}>{o === packed && '✓ '}{dealName(o.deal)}</button>)}</div> : !flow && near1.length > 0 && <div className="bunrow">{here && <p className="dealbar"><button className="name" aria-label={`Show only the bundle ${dealName(here.deal)}`} onClick={() => setPack(here.deal.id)}>{dealName(here.deal)}</button>{isSet(here.deal) ? (here.have === need ? <span>On your list</span> : <button disabled={busy} onClick={() => { setBusy(true); setSaid(''); void takeSet(here).then(e => { setSaid(e); setBusy(false) }) }}>{busy ? 'One moment…' : `Take all ${need}`}</button>) : <button onClick={() => setPack(here.deal.id)}>{here.have > 0 ? `${here.have} on your list` : 'Choose'}</button>}</p>}
      {others.map(o => <button key={o.deal.id} type="button" className="also" aria-label={`Show only the bundle ${dealName(o.deal)}`} onClick={() => setPack(o.deal.id)}>{dealName(o.deal)}</button>)}</div>}
    {said && <p className="dealbar" role="alert">{said}</p>}
    </div>
    {packed && <Pack key={packed.deal.id} o={packed} parts={parts} src={src} open={open} leave={leave} take={takeSet} on={on} toggle={toggle} star={star} collect={collect} />}
    <div className="ring" inert={!!packed} style={{ '--H': `${size}px` } as React.CSSProperties} ref={box} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
      {kind === 'clothes' && <i className="rail" />}
      <div className="cards" style={{ height: size }}>{shown.map(k => { const i = list[mod(k, n)]!, no = note(i)?.split('\n'), w = Math.min(size * i.ar, size * .95); return <button key={k} ref={el => { if (el) cards.current.set(k, el); else cards.current.delete(k) }} className={`card3 ${i.mode}`} tabIndex={k === mid ? 0 : -1} aria-hidden={k !== mid} aria-label={`${i.title}, ${money(i.price)}. Show details`} onClick={e => click(e, k, i)}
        style={{ width: w }}><span className="pop" style={{ animationDelay: `${calm ? 0 : 500 + Math.abs(k - start) * 55}ms` }}>
        {kind === 'clothes' && <svg className="hanger" viewBox="0 0 100 34" aria-hidden="true"><path d="M50 14c0-4 5-4 5-8a5 5 0 0 0-10 0M50 14 8 31h84Z" fill="none" stroke="currentColor" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" /></svg>}
        {kind === 'book' && <><i className="spine" style={{ backgroundImage: `url(${src(i)})` }} /><i className="pages" /></>}
        <img src={src(i)} alt="" draggable={false} />
        {k === mid && no && <Note lines={no} />}{star.includes(i.id) && <i className="cstar">★</i>}
      </span></button> })}</div>
      {kind !== 'clothes' && <i className="board" />}
    </div>
    {front && !packed && <div className="caption"><p><strong>{front.title}</strong><span>{[money(front.price), front.size, front.status === 'pending' ? 'On hold' : '', front.later ? `Available from ${dayName(front.later)}` : '', part ? 'In a bundle' : ''].filter(Boolean).join(' · ')}</span></p>{star.includes(front.id) && <button className="btn note" onClick={() => collect(front)}>★ Collect<span className="wide"> the star</span></button>}<button className="btn main" onClick={() => open(front.id)}>See details</button></div>}
    {n > 1 && <input className="time" type="range" min={0} max={n - 1} step={1} value={mod(mid, n)} aria-label="Browse" aria-valuetext={`${mod(mid, n) + 1} of ${n}: ${front?.title ?? ''}${text ? `, ${text.join(' ')}` : ''}`} onChange={e => { if (packed) return leave(); const c = s.current; c.to = near(c.to, Number(e.target.value), n, false, mod(Math.round(c.to), n)); settle() }} />}
    {n > 2 && !turned && !packed && <p className="turnhint"><span className="fine">Scroll, or draw circles with the mouse</span><span className="coarse">Swipe to browse</span></p>}
  </div>
}
