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

/** room: hineingehen, item: davorstellen, open: Schrank öffnen, reel: im Rondell weiterblättern, end: fertig. */
export type Stop = { kind: 'room' | 'open'; room: string; n: number } | { kind: 'item' | 'reel'; room: string; id: string; /** Letztes Teil im Schrank: So viele zeigt die Führung nicht. */ rest?: number } | { kind: 'end' }
/** So lange bleibt die Führung stehen, in Millisekunden. */
export const STAY = { room: 3200, item: 3800, open: 1900, reel: 1700, end: 0 }
/** Höchstens so viele Teile je Schrank und Bereich, damit niemand minutenlang vor einem Regal steht. */
export const PER_SHELF = 8

/** Rundgang: von der Wohnungstür aus immer in den nächsten Raum, die Garage zuletzt. */
export function route(rooms: Plan['rooms'], items: Item[], want: Group[], sorted: (i: Item[]) => Item[] = i => i): Stop[] {
  const mine = items.filter(i => i.status === 'available' && (!want.length || want.includes(groupOf(i)))), stops: Stop[] = []
  const mid = (r: Plan['rooms'][number]) => [r.x + r.w / 2, r.z + r.d / 2] as const, left = rooms.filter(r => r.name && mine.some(i => i.room === r.id)), start = rooms.find(r => r.id === 'entry') ?? rooms[0]
  let at = start ? mid(start) : ([0, 0] as const)
  while (left.length) {
    const far = (r: Plan['rooms'][number]) => (r.type === 'garage' ? 1000 : 0) + Math.hypot(mid(r)[0] - at[0], mid(r)[1] - at[1])
    left.sort((a, b) => far(a) - far(b)); const r = left.shift()!; at = mid(r)
    const here = mine.filter(i => i.room === r.id), out = here.filter(i => i.place !== 'closet'), shelf = sorted(here.filter(i => i.place === 'closet'))
    stops.push({ kind: 'room', room: r.id, n: here.length }, ...out.map(i => ({ kind: 'item' as const, room: r.id, id: i.id })))
    if (!shelf.length) continue
    stops.push({ kind: 'open', room: r.id, n: shelf.length })
    const zones = [...Object.keys(ZONES), ''].map(z => shelf.filter(i => (i.zone && i.zone in ZONES ? i.zone : '') === z)).filter(z => z.length)
    for (const z of zones) z.slice(0, PER_SHELF).forEach((i, k, a) => stops.push({ kind: 'reel', room: r.id, id: i.id, ...(k === a.length - 1 && z.length > a.length && { rest: z.length - a.length }) }))
  }
  return stops.length ? [...stops, { kind: 'end' }] : []
}
export const minutes = (stops: Stop[]) => Math.max(1, Math.round(stops.reduce((t, s) => t + STAY[s.kind], 0) / 60000))
