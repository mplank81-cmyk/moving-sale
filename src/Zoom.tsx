import { useEffect, useRef, useState } from 'react'

const MAX = 6
/** Foto im Vollbild: mit zwei Fingern, Mausrad, Doppeltipp oder Knöpfen vergrößern, mit einem Finger verschieben. */
export function Zoom({ srcs, start, title, close }: { srcs: { small: string; big: string }[]; start: number; title: string; close: () => void }) {
  const dlg = useRef<HTMLDialogElement>(null), box = useRef<HTMLDivElement>(null), img = useRef<HTMLImageElement>(null)
  const [n, setN] = useState(start), [big, setBig] = useState(false), [zoomed, setZoomed] = useState(false)
  const v = useRef({ k: 1, x: 0, y: 0 }), pts = useRef(new Map<number, { x: number; y: number }>()), tap = useRef({ t: 0, x: 0, y: 0, moved: false })
  useEffect(() => { const d = dlg.current!; if (!d.open) d.showModal(); return () => d.close() }, [])
  const src = srcs[n]!
  useEffect(() => {
    v.current = { k: 1, x: 0, y: 0 }; paint(); setBig(false)
    let on = true; const i = new Image(); i.onload = () => { if (on) setBig(true) }; i.src = src.big; return () => { on = false }
  }, [src.big]) // eslint-disable-line react-hooks/exhaustive-deps
  function paint() {
    const b = box.current, i = img.current, s = v.current; if (!b || !i) return
    // Nicht über den Bildrand hinausschieben.
    const mx = Math.max(0, (i.offsetWidth * s.k - b.clientWidth) / 2), my = Math.max(0, (i.offsetHeight * s.k - b.clientHeight) / 2)
    s.x = Math.min(mx, Math.max(-mx, s.x)); s.y = Math.min(my, Math.max(-my, s.y))
    i.style.transform = `translate(${s.x}px,${s.y}px) scale(${s.k})`; setZoomed(s.k > 1.01)
  }
  /** Um einen Punkt vergrößern, gemessen ab Bildmitte. */
  const scale = (f: number, cx = 0, cy = 0) => { const s = v.current, k = Math.min(MAX, Math.max(1, s.k * f)), r = k / s.k; s.x = cx - (cx - s.x) * r; s.y = cy - (cy - s.y) * r; s.k = k; paint() }
  const mid = (x: number, y: number) => { const b = box.current!.getBoundingClientRect(); return [x - b.left - b.width / 2, y - b.top - b.height / 2] as const }
  useEffect(() => {
    const b = box.current!, f = (e: WheelEvent) => { e.preventDefault(); scale(Math.exp(-e.deltaY * .002), ...mid(e.clientX, e.clientY)) }
    b.addEventListener('wheel', f, { passive: false }); return () => b.removeEventListener('wheel', f)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const down = (e: React.PointerEvent) => { box.current!.setPointerCapture(e.pointerId); pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY }); tap.current.moved = pts.current.size > 1 }
  const move = (e: React.PointerEvent) => {
    const m = pts.current, was = m.get(e.pointerId); if (!was) return
    const now = { x: e.clientX, y: e.clientY }, other = [...m].find(([id]) => id !== e.pointerId)?.[1]
    if (Math.hypot(now.x - was.x, now.y - was.y) > 3) tap.current.moved = true
    if (other) {
      const d = (p: { x: number; y: number }) => Math.max(1, Math.hypot(p.x - other.x, p.y - other.y)), s = v.current
      s.x += (now.x - was.x) / 2; s.y += (now.y - was.y) / 2; scale(d(now) / d(was), ...mid((now.x + other.x) / 2, (now.y + other.y) / 2))
    } else { v.current.x += now.x - was.x; v.current.y += now.y - was.y; paint() }
    m.set(e.pointerId, now)
  }
  const up = (e: React.PointerEvent) => {
    if (!pts.current.delete(e.pointerId) || e.type !== 'pointerup' || tap.current.moved) return
    const t = tap.current, twice = e.timeStamp - t.t < 320 && Math.hypot(e.clientX - t.x, e.clientY - t.y) < 30
    if (twice) { if (v.current.k > 1.01) { v.current = { k: 1, x: 0, y: 0 }; paint() } else scale(3, ...mid(e.clientX, e.clientY)) }
    tap.current = { t: twice ? 0 : e.timeStamp, x: e.clientX, y: e.clientY, moved: false }
  }
  const key = (e: React.KeyboardEvent) => { const f = ({ '+': () => scale(1.5), '=': () => scale(1.5), '-': () => scale(1 / 1.5), ArrowRight: () => step(1), ArrowLeft: () => step(-1) } as Record<string, () => void>)[e.key]; if (f) { e.preventDefault(); f() } }
  const step = (d: number) => setN(x => (x + d + srcs.length) % srcs.length)
  return <dialog className="zoomer" ref={dlg} aria-label={`Photo of ${title}`} onClose={e => { if (e.target === dlg.current) close() }} onKeyDown={key}>
    <div className={`pan ${zoomed ? 'in' : ''}`} ref={box} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}><img ref={img} src={big ? src.big : src.small} alt={title} draggable={false} onLoad={paint} /></div>
    <button className="x" onClick={() => dlg.current?.close()} aria-label="Close photo">×</button>
    <div className="zbar">{srcs.length > 1 && <button aria-label="Previous photo" onClick={() => step(-1)}>‹</button>}<button aria-label="Zoom photo out" onClick={() => scale(1 / 1.6)}>−</button><button aria-label="Zoom photo in" onClick={() => scale(1.6)}>+</button>{srcs.length > 1 && <button aria-label="Next photo" onClick={() => step(1)}>›</button>}</div>
  </dialog>
}
