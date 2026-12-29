import type { Item, Plan } from './types'
import { ZONES } from './types'

/** Was Besucher suchen. Jeder Artikel gehört zu genau einer Gruppe, die erste passende gewinnt. */
export const GROUPS = [
  { id: 'baby', name: 'Baby & toddler', icon: '🍼', has: (i: Item) => i.zone === 'baby' || !!i.tags?.includes('baby') },
  { id: 'kidbooks', name: 'Kids’ books', icon: '📚', has: (i: Item) => i.zone === 'books' },
  { id: 'toys', name: 'Toys & games', icon: '🧸', has: (i: Item) => !!i.tags?.includes('toy') || (!!i.zone && i.zone in ZONES && i.kind !== 'clothes') },
  { id: 'books', name: 'Books for grown-ups', icon: '📖', has: (i: Item) => i.kind === 'book' },
  { id: 'clothes', name: 'Clothes & shoes', icon: '👟', has: (i: Item) => i.kind === 'clothes' },
  { id: 'kitchen', name: 'Kitchen', icon: '🍳', has: (i: Item) => !!i.tags?.includes('kitchen') },
  { id: 'sport', name: 'Bikes & sports', icon: '🚲', has: (i: Item) => !!i.tags?.some(t => ['sport', 'bicycle', 'bike trailer'].includes(t)) },
  { id: 'home', name: 'Furniture & decor', icon: '🛋️', has: (i: Item) => !!i.tags?.some(t => ['furniture', 'decor', 'xmas'].includes(t)) },
  { id: 'rest', name: 'Tech, office & more', icon: '🔌', has: () => true },
] as const
export type Group = (typeof GROUPS)[number]['id']
export const groupOf = (i: Item): Group => GROUPS.find(g => g.has(i))!.id

/** room: hineingehen, item: davorstellen, open: Schrank öffnen, reel: im Rondell weiterblättern, close: Rondell blendet aus, end: fertig. */
export type Stop = { kind: 'room' | 'open' | 'close'; room: string; n: number } | { kind: 'item' | 'reel'; room: string; id: string; /** Letztes Teil im Schrank: So viele zeigt die Führung nicht. */ rest?: number } | { kind: 'end' }
/** So lange dauert ein Schritt ungefähr, in Millisekunden. */
export const STAY = { room: 2600, item: 4600, open: 2300, reel: 1700, close: 500, end: 0 }
/** Höchstens so viele Teile je Schrank und Bereich, damit niemand minutenlang vor einem Regal steht. */
export const PER_SHELF = 8

/** Rundgang: von der Wohnungstür aus immer in den nächsten Raum, die Garage zuletzt. */
export function route(rooms: Plan['rooms'], items: Item[], want: Group[], sorted: (i: Item[]) => Item[] = i => i, /** Wo ein Artikel steht, in Metern. */ spot?: (i: Item) => { x: number; z: number } | null): Stop[] {
  const mine = items.filter(i => i.status === 'available' && (!want.length || want.includes(groupOf(i)))), stops: Stop[] = []
  const mid = (r: Plan['rooms'][number]) => [r.x + r.w / 2, r.z + r.d / 2] as const, left = rooms.filter(r => r.name && mine.some(i => i.room === r.id)), start = rooms.find(r => r.id === 'entry') ?? rooms[0]
  let at = start ? mid(start) : ([0, 0] as const)
  while (left.length) {
    const far = (r: Plan['rooms'][number]) => (r.type === 'garage' ? 1000 : 0) + Math.hypot(mid(r)[0] - at[0], mid(r)[1] - at[1])
    left.sort((a, b) => far(a) - far(b)); const r = left.shift()!; at = mid(r)
    const here = mine.filter(i => i.room === r.id), out = nearest(here.filter(i => i.place !== 'closet'), at, spot), shelf = sorted(here.filter(i => i.place === 'closet'))
    stops.push({ kind: 'room', room: r.id, n: here.length }, ...out.map(i => ({ kind: 'item' as const, room: r.id, id: i.id })))
    if (!shelf.length) continue
    stops.push({ kind: 'open', room: r.id, n: shelf.length })
    const zones = [...Object.keys(ZONES), ''].map(z => shelf.filter(i => (i.zone && i.zone in ZONES ? i.zone : '') === z)).filter(z => z.length)
    for (const z of zones) z.slice(0, PER_SHELF).forEach((i, k, a) => stops.push({ kind: 'reel', room: r.id, id: i.id, ...(k === a.length - 1 && z.length > a.length && { rest: z.length - a.length }) }))
    stops.push({ kind: 'close', room: r.id, n: 0 })
  }
  return stops.length ? [...stops, { kind: 'end' }] : []
}
/** Von einem Artikel immer zum nächstgelegenen, damit es ohne Hin und Her durch den Raum geht. */
function nearest(items: Item[], from: readonly [number, number], spot?: (i: Item) => { x: number; z: number } | null) {
  if (!spot) return items
  const left = [...items], out: Item[] = []; let at = { x: from[0], z: from[1] }
  while (left.length) { const far = (i: Item) => { const p = spot(i); return p ? Math.hypot(p.x - at.x, p.z - at.z) : 99 }; left.sort((a, b) => far(a) - far(b)); const i = left.shift()!; at = spot(i) ?? at; out.push(i) }
  return out
}
export const minutes = (stops: Stop[]) => Math.max(1, Math.round(stops.reduce((t, s) => t + STAY[s.kind], 0) / 60000))

/** Der Plan, wie Besucher ihn sehen: nur der Name eines Raums ist anders, alles andere bleibt, auch die festen Plätze der Artikel. */
export const shown = (plan: Plan): Plan => ({ ...plan, rooms: plan.rooms.map(r => (r.id === 'bedroom2' ? { ...r, name: 'Kids’ room' } : r)) })
