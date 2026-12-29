import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { storeKey } from './keys'
import type { Item, Plan } from './types'
import type { Scene } from './scene'
import { route } from './tour'

const KEY = storeKey('moving-sale-rooms-v1')
const load = (): string[] => { try { const v = JSON.parse(sessionStorage.getItem(KEY) ?? '') as unknown; return Array.isArray(v) ? v.map(String) : [] } catch { return [] } }
/** Nächster Raum mit freien Artikeln, den man noch nicht gesehen hat, in der Reihenfolge der Tour und vom jetzigen aus weiter. all: Räume mit freien Artikeln. */
export function nextRoom(rooms: Plan['rooms'], items: Item[], room: string | null, seen: string[]) {
  const all = route(rooms, items, []).flatMap(s => (s.kind === 'room' ? [s.room] : [])), at = all.indexOf(room ?? '')
  return { all, next: [...all.slice(at + 1), ...all.slice(0, at + 1)].find(r => r !== room && !seen.includes(r)) ?? null }
}

/** Merkt sich besuchte Räume für diesen Besuch und wann der Hinweis kommen darf: vier Sekunden nach dem Ankommen, beim Herauszoomen gleich. */
export function useNext(scene: RefObject<Scene | null>, room: string | null, busy: boolean) {
  const [seen, setSeen] = useState(load), [ready, setReady] = useState(''), [closed, setClosed] = useState('')
  useEffect(() => { try { sessionStorage.setItem(KEY, JSON.stringify(seen)) } catch { /* gilt dann nur bis zum Neuladen */ } }, [seen])
  useEffect(() => {
    setReady(''); setClosed(''); if (!room) return
    let there = 0
    const t = setInterval(() => {
      const now = performance.now(); if (!there) { if (!scene.current?.flying) there = now; return }
      if (now - there > 2000) setSeen(s => (s.includes(room) ? s : [...s, room]))
      if (now - there > 4000) { setReady(room); clearInterval(t) }
    }, 200)
    return () => clearInterval(t)
  }, [room, scene])
  /** Wer weitergeht, hat den Raum gesehen, auch nach kurzer Zeit. */
  const done = () => { if (room) setSeen(s => (s.includes(room) ? s : [...s, room])) }
  return { seen, done, show: !!room && !busy && ready === room && closed !== room, early: () => { if (room && !busy) setReady(room) }, close: () => setClosed(room ?? '') }
}

export interface Box { x: number; y: number; w: number; h: number }
/** Freieste Höhe am rechten Rand in Bildpunkten, möglichst in der Mitte. pill und Rechtecke: w und h sind halbe Größen, x und y die Mitte. solid: Knöpfe und Texte, dort nie. */
export function freeHeight(W: number, H: number, pill: { w: number; h: number }, items: Box[], tags: { x: number; y: number }[], solid: Box[] = []) {
  const x = W - pill.w, at = (y: number, b: Box) => [Math.max(0, pill.w + b.w - Math.max(Math.abs(b.x - x), Math.abs(pill.w - b.w))), Math.max(0, pill.h + b.h - Math.max(Math.abs(b.y - y), Math.abs(pill.h - b.h)))] as const
  const cost = (y: number) => {
    if (solid.some(b => { const [a, c] = at(y, b); return a > 0 && c > 0 })) return Infinity
    const cover = items.reduce((n, b) => { const [a, c] = at(y, b); return n + a * c / (4 * pill.w * pill.h) }, 0)
    return Math.min(1.5, cover) * 3 + tags.filter(p => Math.abs(p.x - x) < pill.w + 28 && Math.abs(p.y - y) < pill.h + 16).length + Math.abs(y / H - .5)
  }
  let best = H / 2, low = cost(best)
  for (let y = pill.h + 10; y <= H * .76; y += 8) { const c = cost(y); if (c < low - 1e-9) { low = c; best = y } }
  return best
}

/** Raumschilder in der Übersicht, die sich überdecken, rücken etwas nach oben oder unten, damit man jedes antippen kann. w: geschätzte Breite, h: Höhe, beides in Bildpunkten. */
export function apart<T extends { x: number; y: number; w: number }>(labels: T[], h: number): T[] {
  const out: T[] = []
  for (const l of [...labels].sort((a, b) => a.y - b.y)) {
    const clear = (y: number) => !out.some(o => Math.abs(o.x - l.x) < (o.w + l.w) / 2 && Math.abs(o.y - y) < h - .5)
    const y = [l.y, ...out.flatMap(o => [o.y - h, o.y + h])].filter(y => clear(y) && Math.abs(y - l.y) < h * 1.3).sort((a, b) => Math.abs(a - l.y) - Math.abs(b - l.y))[0] ?? l.y
    out.push({ ...l, y })
  }
  return out
}

/** Kleine Pille am rechten Rand: weiter in den nächsten Raum, am Ende zur Liste. */
export function Next({ to, show, top, go, close, picked, list, all }: { to: { name: string; n: number } | null; show: boolean; /** Höhe der Mitte in Bildpunkten, passend zur halben Größe der Pille. */ top: (pill: { w: number; h: number }) => number; go: (byKey: boolean) => void; close: () => void; /** Etwas auf der eigenen Liste. */ picked: boolean; list: () => void; all: () => void }) {
  const [y, setY] = useState<number | null>(null), box = useRef<HTMLDivElement>(null); useLayoutEffect(() => { const b = box.current; if (show && b) setY(top({ w: b.offsetWidth / 2, h: b.offsetHeight / 2 })) }, [show, to?.name]) // eslint-disable-line react-hooks/exhaustive-deps
  return <div className="ahead" role="status" style={y === null ? undefined : { top: y }}>{show && <div className="pill" ref={box}>
    {to ? <button type="button" className="on" onClick={e => go(e.detail === 0)}><b>Next: {to.name} <span aria-hidden="true">→</span></b><small>{to.n} {to.n === 1 ? 'item' : 'items'}</small></button>
      : <div className="on"><b>You’ve seen every room</b><button type="button" className="link" onClick={picked ? list : all}>{picked ? 'See my list' : 'All items'}</button></div>}
    <button type="button" className="nx" aria-label="Hide this hint" onClick={close}>×</button></div>}</div>
}
