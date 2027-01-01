import { useEffect, useRef, useState, type RefObject } from 'react'
import type { Scene } from './scene'
import { dealName, type Offered } from './deals'
import { freeSpot } from './bundles'

/** Ein, zwei Pakete aus diesem Raum am Bildrand. Sucht sich einen freien Platz und verschwindet, wenn gerade keiner da ist. */
export function RoomBundles({ scene, offers, max, open }: { scene: RefObject<Scene | null>; /** Pakete mit Teilen in diesem Raum. */ offers: Offered[]; max: number; open: (at?: string) => void }) {
  const box = useRef<HTMLDivElement>(null), [at, setAt] = useState<{ x: number; y: number } | null>(null), seen = offers.slice(0, max), ids = seen.map(o => o.deal.id).join()
  useEffect(() => {
    let spot: { x: number; y: number } | null = null
    const look = () => {
      const s = scene.current, b = box.current, h = b?.parentElement; if (!s || !b || !h) return
      const o = h.getBoundingClientRect(), solid = [...h.querySelectorAll('.over .btn, .zoom, .here, .tip, .gsay:not([hidden]), .gme, .getguide, .ahead .pill, .gcount, .ghand')].map(e => e.getBoundingClientRect()).filter(r => r.width).map(r => ({ x: r.left - o.left + r.width / 2, y: r.top - o.top + r.height / 2, w: r.width / 2 + 4, h: r.height / 2 + 4 }))
      const next = s.flying ? null : freeSpot(h.clientWidth, h.clientHeight, { w: b.offsetWidth / 2, h: b.offsetHeight / 2 }, s.boxes(), s.tags(), solid, spot)
      if (next !== spot) { spot = next; setAt(next) }
    }
    const t = setInterval(look, 250); return () => clearInterval(t)
  }, [scene, ids, offers.length > max])
  return <div className="roombuns" ref={box} style={at ? { left: at.x, top: at.y } : { visibility: 'hidden' }}>
    {seen.map(o => <button key={o.deal.id} type="button" onClick={() => open(o.deal.id)}>{dealName(o.deal)}</button>)}
    {offers.length > max && <button type="button" className="more" aria-label="More bundles" onClick={() => open(offers[max]!.deal.id)}>more</button>}</div>
}
