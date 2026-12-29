import { useEffect, useLayoutEffect, useState, type RefObject } from 'react'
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
  return { seen, show: !!room && !busy && ready === room && closed !== room, early: () => { if (room && !busy) setReady(room) }, close: () => setClosed(room ?? '') }
}

/** Freieste Höhe am rechten Rand, möglichst in der Mitte. spots: Mitten der Preis- und „Open“-Schilder im Bild. */
export function freeHeight(spots: { x: number; y: number }[], w: number, h: number) {
  const cost = (k: number) => Math.abs(k - .5) * 2 + spots.filter(p => p.x > w - 245 && p.x < w + 30 && Math.abs(p.y - h * k) < 50).length
  return [.5, .42, .58, .34, .66, .26].reduce((a, b) => (cost(b) < cost(a) - 1e-9 ? b : a))
}

/** Kleine Pille am rechten Rand: weiter in den nächsten Raum, am Ende zur Liste. */
export function Next({ to, show, top, go, close, picked, list, all }: { to: { name: string; n: number } | null; show: boolean; /** Höhe im Bild, 0 bis 1. */ top: () => number; go: (byKey: boolean) => void; close: () => void; /** Etwas auf der eigenen Liste. */ picked: boolean; list: () => void; all: () => void }) {
  const [y, setY] = useState(.5); useLayoutEffect(() => { if (show) setY(top()) }, [show]) // eslint-disable-line react-hooks/exhaustive-deps
  return <div className="next" role="status" style={{ top: `${y * 100}%` }}>{show && <div className="pill">
    {to ? <button type="button" className="on" onClick={e => go(e.detail === 0)}><b>Next: {to.name} <span aria-hidden="true">→</span></b><small>{to.n} {to.n === 1 ? 'item' : 'items'}</small></button>
      : <div className="on"><b>You’ve seen every room</b><button type="button" className="link" onClick={picked ? list : all}>{picked ? 'See my list' : 'All items'}</button></div>}
    <button type="button" className="nx" aria-label="Hide this hint" onClick={close}>×</button></div>}</div>
}
