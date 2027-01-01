import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { Item } from './types'
import { isSet, type Offered } from './deals'
import { money } from './message'
import { layPack, percent } from './bundles'

/** So weit muss man wischen oder scrollen, damit die Paketansicht wieder aufgeht. Ein versehentlicher Ruck reicht nicht. */
const FAR = 60
interface Props { o: Offered; parts: Item[]; src: (i: Item) => string; open: (id: string) => void; /** Zurück ins normale Rondell. */ leave: () => void; take: (o: Offered) => Promise<string>; on: (id: string) => boolean; toggle: (id: string) => void; star: string[]; collect: (i: Item) => void }

/** Nur die Teile eines Pakets, nebeneinander und ganz zu sehen. Alles andere im Rondell tritt dahinter zurück. */
export function Pack({ o, parts, src, open, leave, take, on, toggle, star, collect }: Props) {
  const box = useRef<HTMLDivElement>(null), root = useRef<HTMLDivElement>(null), [lay, setLay] = useState({ cols: 1, rows: 1, size: 120, slide: false }), [busy, setBusy] = useState(false), [err, setErr] = useState(''), set = isSet(o.deal), need = set ? parts.length : o.deal.count!, off = percent(o.was, o.deal.price), rest = o.have % need, got = !set && o.have > 0 && !rest ? need : rest
  useLayoutEffect(() => {
    const b = box.current!, f = () => setLay(layPack(b.clientWidth, b.clientHeight, parts.length, innerWidth < 640 ? 74 : 96)); f(); const r = new ResizeObserver(f); r.observe(b); return () => r.disconnect()
  }, [parts.length])
  const go = useRef(leave); go.current = leave
  useEffect(() => {
    const r = root.current!, b = box.current!, edge = (d: number) => b.scrollWidth <= b.clientWidth + 2 || (d > 0 ? b.scrollLeft >= b.scrollWidth - b.clientWidth - 2 : b.scrollLeft <= 2)
    let sum = 0, last = 0, x0 = 0, y0 = 0, at = { l: false, r: false }, one = false, mouse = false, moved = false
    const wheel = (e: WheelEvent) => {
      if (e.ctrlKey) return
      const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY, px = d * (e.deltaMode ? 20 : 1); e.preventDefault(); e.stopPropagation()
      if (!edge(px)) { b.scrollLeft += px; sum = 0; return }
      if (e.timeStamp - last > 400 || Math.sign(px) !== Math.sign(sum)) sum = 0
      last = e.timeStamp; sum += px; if (Math.abs(sum) >= FAR) go.current()
    }
    // Lässt sich die Reihe noch schieben, schiebt Wischen nur sie. Erst am Rand führt es hinaus.
    const begin = (x: number, y: number) => { x0 = x; y0 = y; moved = false; at = { l: edge(-1), r: edge(1) } }, far = (x: number, y: number) => { const dx = x - x0; if (Math.hypot(dx, y - y0) > 8) moved = true; return Math.abs(dx) >= FAR && Math.abs(dx) > Math.abs(y - y0) * 1.5 && (dx < 0 ? at.r : at.l) }
    const start = (e: TouchEvent) => { one = e.touches.length === 1; if (one) begin(e.touches[0]!.clientX, e.touches[0]!.clientY) }, move = (e: TouchEvent) => { if (one && e.touches.length === 1 && far(e.touches[0]!.clientX, e.touches[0]!.clientY)) { one = false; go.current() } }
    const down = (e: PointerEvent) => { if (e.pointerType === 'mouse' && !e.button) { mouse = true; begin(e.clientX, e.clientY) } }, drag = (e: PointerEvent) => { if (mouse && far(e.clientX, e.clientY)) { mouse = false; go.current() } }, up = () => { mouse = false }
    const click = (e: MouseEvent) => { if (moved && e.detail) { e.stopPropagation(); e.preventDefault(); moved = false } }
    r.addEventListener('wheel', wheel, { passive: false }); r.addEventListener('touchstart', start, { passive: true }); r.addEventListener('touchmove', move, { passive: true }); r.addEventListener('pointerdown', down); addEventListener('pointermove', drag); addEventListener('pointerup', up); r.addEventListener('click', click, true)
    return () => { r.removeEventListener('wheel', wheel); r.removeEventListener('touchstart', start); r.removeEventListener('touchmove', move); r.removeEventListener('pointerdown', down); removeEventListener('pointermove', drag); removeEventListener('pointerup', up); r.removeEventListener('click', click, true) }
  }, [])
  return <div className="pack" ref={root} role="group" aria-label={`Bundle: ${o.deal.title}`}>
    <div className="packhead"><h3>{o.deal.title}</h3><p>
      {set ? <><s>{money(o.was)}</s> <b>{money(o.deal.price)}</b></> : <><b>{money(o.deal.price)}</b><span role="status">{got} of {need} picked</span></>}{off > 0 && <em>{set ? 'Save' : 'Save up to'} {off}%</em>}
      {set && (o.have === parts.length ? <span className="have2">✓ On your list</span> : <button type="button" className="btn note" disabled={busy} onClick={() => { setBusy(true); setErr(''); void take(o).then(e => { setErr(e); setBusy(false) }) }}>{busy ? 'One moment…' : `Take all ${parts.length}`}</button>)}
      <button type="button" className="link" onClick={leave}>Show all items</button></p>{err && <p role="alert">{err}</p>}</div>
    <div className={`packed ${lay.slide ? 'slide' : ''}`} ref={box} style={{ '--S': `${lay.size}px`, ...(lay.slide ? { gridTemplateRows: `repeat(${lay.rows}, auto)` } : { gridTemplateColumns: `repeat(${lay.cols}, auto)` }) } as unknown as React.CSSProperties}>
      {parts.map(i => <div key={i.id} className="pc" data-id={i.id}><button type="button" className="see" aria-label={`${i.title}, ${money(i.price)}. Show details`} onClick={e => ((e.target as Element).closest('.cstar') ? collect(i) : open(i.id))}><img src={src(i)} alt="" draggable={false} />{star.includes(i.id) && <i className="cstar">★</i>}<small>{i.title}</small></button>
        {set ? <b>{money(i.price)}</b> : <button type="button" className="add" aria-pressed={on(i.id)} aria-label={`${on(i.id) ? 'Remove' : 'Pick'} ${i.title}`} onClick={() => toggle(i.id)}>{on(i.id) ? '✓ ' : '+ '}{money(i.price)}</button>}</div>)}</div>
  </div>
}
