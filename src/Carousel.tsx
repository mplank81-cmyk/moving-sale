import { useEffect, useMemo, useRef, useState } from 'react'
import type { Item } from './types'
import { money } from './message'
import { circleTurn, mod, near } from './spin'

type Kind = 'clothes' | 'book' | 'other'
const kindOf = (i: Item): Kind => i.kind ?? 'other', NAMES: Record<Kind, string> = { clothes: 'Clothes', book: 'Books', other: 'More' }
const SIDE = 6, PER_TURN = 6

/** Inhalt eines Schranks als Rondell: scrollen, wischen, Leiste ziehen oder mit der Maus Kreise drehen. */
export function Carousel({ items, at, note, src, open, close, what }: { items: Item[]; at: string | null; note: (i: Item) => string | null; src: (i: Item) => string; open: (id: string) => void; close: () => void; what: string }) {
  const kinds = useMemo(() => (['clothes', 'book', 'other'] as const).filter(k => items.some(i => kindOf(i) === k)), [items])
  const picked = items.find(i => i.id === at), [tab, setTab] = useState<Kind>(picked ? kindOf(picked) : kinds[0]!), kind = kinds.includes(tab) ? tab : kinds[0]!
  const list = useMemo(() => items.filter(i => kindOf(i) === kind), [items, kind]), n = list.length, loop = n > SIDE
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
  const tick = () => {
    const c = s.current; c.raf = 0
    if (!loop) c.to = Math.max(0, Math.min(n - 1, c.to))
    if (Math.abs(c.to - c.pos) > SIDE + 2) c.pos = c.to - Math.sign(c.to - c.pos) * (SIDE + 2)
    const was = c.pos; c.pos = calm ? c.to : c.pos + (c.to - c.pos) * .19; if (Math.abs(c.to - c.pos) < .002) c.pos = c.to
    c.v = c.v * .8 + (c.pos - was) * .2; if (Math.abs(c.v) < .0005) c.v = 0
    setMid(Math.round(c.pos)); paint(); if (c.pos !== c.to || c.v) wake()
  }
  const wake = () => { const c = s.current; if (!c.raf) c.raf = requestAnimationFrame(tick) }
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
  useEffect(() => { if (picked && kindOf(picked) !== kind) setTab(kindOf(picked)) }, [at]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const i = list.findIndex(x => x.id === at), c = s.current; if (i >= 0) { c.to = near(c.to, i, n, loop); wake() } else if (c.to > n - 1 && !loop) { c.to = n - 1; wake() } }, [at, list]) // eslint-disable-line react-hooks/exhaustive-deps

  const root = useRef<HTMLDivElement>(null)
  useEffect(() => { if (!at) root.current?.focus({ preventScroll: true }) }, []) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const b = root.current!, f = (e: WheelEvent) => { if (e.ctrlKey) return; e.preventDefault(); const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY; spin(Math.max(-1.5, Math.min(1.5, d * (e.deltaMode ? .5 : .009)))) }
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
  const up = (e: React.PointerEvent) => { const q = g.current; if (!q.on || e.pointerId !== q.id) return; q.on = false; if (q.moved) { s.current.to += Math.max(-5, Math.min(5, e.timeStamp - q.t < 80 ? q.vx * 190 : 0)); settle(); setTimeout(() => { q.moved = false }) } }
  const click = (k: number, i: Item) => { if (g.current.moved) return; if (Math.round(s.current.to) === k) open(i.id); else { s.current.to = k; settle() } }
  const key = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') { e.stopPropagation(); close(); return }
    if ((e.target as HTMLElement).tagName === 'INPUT') return
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); step(e.key === 'ArrowRight' ? 1 : -1) } else if (e.key === 'Enter' && e.target === root.current && front) open(front.id)
  }

  const front = list[mod(mid, n)], text = front ? note(front)?.split('\n') : undefined
  const shown: number[] = []; for (let k = mid - SIDE; k <= mid + SIDE; k++) if (loop || (k >= 0 && k < n)) shown.push(k)
  return <div className={`reel ${kind}`} ref={root} tabIndex={-1} role="group" aria-roledescription="carousel" aria-label={`Inside the ${what}`} onKeyDown={key}>
    <div className="reelbar">
      {kinds.length > 1 ? <div className="kinds">{kinds.map(k => <button key={k} aria-pressed={k === kind} onClick={() => { setTab(k); s.current.pos = s.current.to = 0; setMid(0) }}>{NAMES[k]} <span>{items.filter(i => kindOf(i) === k).length}</span></button>)}</div> : <strong>{n} {n === 1 ? 'item' : 'items'}</strong>}
      <button className="btn" onClick={close}>Close {what}</button>
    </div>
    <div className="ring" style={{ '--H': `${size}px` } as React.CSSProperties} ref={box} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
      {kind === 'clothes' && <i className="rail" />}
      <div className="cards" style={{ height: size }}>{shown.map(k => { const i = list[mod(k, n)]!, no = note(i)?.split('\n'), w = Math.min(size * i.ar, size * .95); return <button key={k} ref={el => { if (el) cards.current.set(k, el); else cards.current.delete(k) }} className={`card3 ${i.mode}`} tabIndex={k === mid ? 0 : -1} aria-hidden={k !== mid} aria-label={`${i.title}, ${money(i.price)}. Show details`} onClick={() => click(k, i)}
        style={{ width: w }}><span className="pop" style={{ animationDelay: `${calm ? 0 : 500 + Math.abs(k - start) * 55}ms` }}>
        {kind === 'clothes' && <svg className="hanger" viewBox="0 0 100 34" aria-hidden="true"><path d="M50 14c0-4 5-4 5-8a5 5 0 0 0-10 0M50 14 8 31h84Z" fill="none" stroke="currentColor" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" /></svg>}
        {kind === 'book' && <><i className="spine" style={{ backgroundImage: `url(${src(i)})` }} /><i className="pages" /></>}
        <img src={src(i)} alt="" draggable={false} />
        {k === mid && no && <span className={`postit ${no[1] ? 'two' : ''}`}>{no[0]}{no[1] && <small>{no[1]}</small>}</span>}
      </span></button> })}</div>
      {kind !== 'clothes' && <i className="board" />}
    </div>
    {front && <div className="caption"><p><strong>{front.title}</strong><span>{[money(front.price), front.size, front.status === 'pending' ? 'On hold' : ''].filter(Boolean).join(' · ')}</span></p><button className="btn main" onClick={() => open(front.id)}>See details</button></div>}
    {n > 1 && <input className="time" type="range" min={0} max={n - 1} step={1} value={mod(mid, n)} aria-label="Browse" aria-valuetext={`${mod(mid, n) + 1} of ${n}: ${front?.title ?? ''}${text ? `, ${text.join(' ')}` : ''}`} onChange={e => { const c = s.current; c.to = near(c.to, Number(e.target.value), n, false, mod(Math.round(c.to), n)); settle() }} />}
    {n > 2 && !turned && <p className="turnhint"><span className="fine">Scroll, or draw circles with the mouse</span><span className="coarse">Swipe to browse</span></p>}
  </div>
}
