import type { Item, Place } from './types'

export interface Spot { x: number; y: number; z: number; maxW: number; maxH: number; kind: Place }
export interface Placed { item: Item; spot: Spot }
export interface RoomSpots { w: number; d: number; spots: Spot[]; /** Ab hier ist der Boden frei von Einbauten. */ floorFrom: number }

const GAP = .22, SIDE = .3, MAX_ROWS = 4

/** Kleine Dinge etwas größer als real, damit sie im Raum erkennbar bleiben. */
export function displaySize(i: Pick<Item, 'h' | 'ar'>, maxW = 3, maxH = 2.2) {
  let h = Math.min(maxH, i.h * (i.h < .45 ? 1.6 : i.h < 1 ? 1.2 : 1)), w = h * i.ar
  if (w > maxW) { w = maxW; h = w / i.ar }
  return { w, h }
}

/**
 * Verteilt Artikel ohne Handarbeit: Kleines auf Flächen und in den Schrank, Bilder an die Wand, Großes auf den Boden,
 * hohe Stücke hinten. Was nicht passt, kommt auf eine weitere Seite und bleibt so immer erreichbar.
 */
export function arrange(items: readonly Item[], room: RoomSpots): Placed[][] {
  const pages: Placed[][] = []
  let rest = [...items]
  while (rest.length) {
    const [placed, left] = fill(rest, room)
    if (!placed.length) { pages.push(left.map(item => ({ item, spot: { x: room.w / 2, y: 0, z: room.d / 2, maxW: 1, maxH: 1, kind: 'floor' } }))); break }
    pages.push(placed); rest = left
  }
  return pages.length ? pages : [[]]
}

/** Wird es eng, stehen Bodenartikel erst etwas kleiner im Raum, bevor eine zweite Seite nötig wird. */
function fill(items: Item[], room: RoomSpots): [Placed[], Item[]] {
  const tries = [1, .85, .7].map(k => fillAt(items, room, k))
  const fewest = Math.min(...tries.map(t => t[1].length))
  return tries.find(t => t[1].length === fewest)!
}

function fillAt(items: Item[], room: RoomSpots, k: number): [Placed[], Item[]] {
  const out: Placed[] = [], floor: Item[] = [], left: Item[] = [], free = [...room.spots]
  const take = (kind: Place) => { const n = free.findIndex(s => s.kind === kind); return n < 0 ? undefined : free.splice(n, 1)[0] }
  for (const item of items) {
    if (item.place === 'floor') { floor.push(item); continue }
    const spot = take(item.place) ?? (item.place === 'closet' ? take('surface') : undefined)
    if (spot) out.push({ item, spot })
    else if (item.place === 'wall') floor.push(item) // Bilder lehnen notfalls auf dem Boden.
    else left.push(item)
  }
  const cap = room.w - 2 * SIDE
  const size = new Map(floor.map(i => { const s = displaySize(i, cap); return [i, { w: s.w * k, h: s.h * k }] }))
  const depth = Math.max(0, room.d - .35 - room.floorFrom)
  const maxRows = Math.max(1, Math.min(MAX_ROWS, Math.floor(depth / .8) + 1)), side = Math.max(1, Math.min(4, Math.floor(cap / 1.05)))
  // Erst nebeneinander, dann eine weitere Reihe.
  const rows = Math.min(maxRows, Math.max(1, Math.ceil(floor.length / side)))
  const used: { items: Item[]; w: number }[] = Array.from({ length: maxRows }, () => ({ items: [], w: 0 }))
  const per = Math.ceil(floor.length / rows)
  for (const i of [...floor].sort((a, b) => size.get(b)!.h - size.get(a)!.h)) {
    const w = size.get(i)!.w
    const fits = (r: { items: Item[]; w: number }) => r.w + w + (r.items.length ? GAP : 0) <= cap + 1e-6
    const row = used.find(r => r.items.length < per && fits(r)) ?? used.find(fits)
    if (!row) { left.push(i); continue }
    row.w += w + (row.items.length ? GAP : 0); row.items.push(i)
  }
  const real = used.filter(r => r.items.length)
  real.forEach((r, n) => {
    const z = real.length === 1 ? room.floorFrom + depth * .4 : room.floorFrom + depth * (n / (real.length - 1))
    // Gleichmäßige Lücken; jede zweite Reihe leicht versetzt, damit Hinteres sichtbar bleibt.
    const gap = (cap - r.w + GAP * (r.items.length - 1)) / (r.items.length + 1)
    let x = SIDE + gap + (n % 2 ? Math.min(gap * .5, .8) : 0)
    // Größere Stücke in die Mitte, kleinere außen.
    const order = r.items.flatMap((it, k) => (k % 2 ? [] : [it])).reverse().concat(r.items.filter((_, k) => k % 2))
    for (const item of order) {
      const s = size.get(item)!
      out.push({ item, spot: { x: x + s.w / 2, y: 0, z, maxW: s.w, maxH: s.h, kind: 'floor' } })
      x += s.w + gap
    }
  })
  return [out, left]
}
