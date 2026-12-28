import type { Item, Place } from './types'

/** Artikel an einer Halterung: Höhe der Mitte, größte Vergrößerung, Rand der Holzwand. */
export const MOUNT_Y = 1.32, MOUNT_GROW = 1.25, MOUNT_EDGE = .1
/** So niedrig muss sein, was unter der Halterung steht. */
const UNDER = 1

export interface Spot { x: number; y: number; z: number; maxW: number; maxH: number; kind: Place; /** Hängt von dieser Höhe herunter. */ top?: number; /** Steht an einer Wand und schaut in diese Richtung (Drehung um die Hochachse). */ n?: number }
/** Freies Stück Wand: Anfang, Länge, Blickrichtung in den Raum. Vor Fenstern nur Niedriges. */
export interface Run { side: 'back' | 'left' | 'right'; from: number; len: number; maxH: number }
export interface Placed { item: Item; spot: Spot }
export interface RoomSpots { w: number; d: number; spots: Spot[]; /** Ab hier ist der Boden frei von Einbauten. */ floorFrom: number; /** Vorn steht ein Sofa: hier endet der freie Boden. */ floorTo?: number; /** Rechts steht ein Bett. */ floorRight?: number; runs?: Run[] }

const GAP = .22, SIDE = .3, MAX_ROWS = 4

/** Kleine Dinge etwas größer als real, damit sie im Raum erkennbar bleiben. */
export function displaySize(i: Pick<Item, 'h' | 'ar'>, maxW = 3, maxH = 2.2) {
  let h = Math.min(maxH, i.h * (i.h < .45 ? 1.6 : i.h < .7 ? 1.2 : 1)), w = h * i.ar
  if (w > maxW) { w = maxW; h = w / i.ar }
  return { w, h }
}

/**
 * Verteilt Artikel ohne Handarbeit: Kleines auf Flächen und in den Schrank, Bilder an die Wand, Großes auf den Boden,
 * hohe Stücke hinten. Was nicht passt, kommt auf eine weitere Seite und bleibt so immer erreichbar.
 * Schränke zeigen nur, was hineinpasst: Alles darin sieht man im Rondell.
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
  const take = (kind: Place, hang?: boolean) => { const n = free.findIndex(s => s.kind === kind && (hang === undefined || (s.top !== undefined) === hang)); return n < 0 ? undefined : free.splice(n, 1)[0] }
  for (const item of items.filter(i => i.place !== 'closet')) {
    if (item.place === 'floor' || item.mount) { floor.push(item); continue }
    const spot = take(item.place)
    if (spot) out.push({ item, spot })
    else if (item.place === 'wall') floor.push(item) // Bilder lehnen notfalls auf dem Boden.
    else left.push(item)
  }
  for (const item of items) if (item.place === 'closet' && item.status !== 'sold') {
    const hang = item.kind === 'clothes' && item.type !== 'shoes', spot = take('closet', hang) ?? (hang ? undefined : take('surface'))
    if (spot) out.push({ item, spot: spot.top === undefined ? spot : { ...spot, y: spot.top - displaySize(item, spot.maxW, spot.maxH).h } })
  }
  const lined = line(floor, room, out), margin = Math.max(SIDE, lined.left), cap = Math.max(.9, (room.floorRight ?? room.w - Math.max(SIDE, lined.right)) - margin)
  const size = new Map(floor.map(i => { const s = displaySize(i, cap); return [i, { w: s.w * k, h: s.h * k }] }))
  const depth = Math.max(0, Math.min(room.d - .35, room.floorTo ?? 9) - room.floorFrom)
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
    let x = margin + gap + (n % 2 ? Math.min(gap * .5, .8) : 0)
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

/** Drehwinkel, um den sich ein Foto an der Wand höchstens zum Betrachter dreht. */
export const TURN = .55
const NORMAL = { back: 0, left: Math.PI / 2, right: -Math.PI / 2 }

/** Sitzmöbel dürfen frei auf dem Teppich stehen, alles andere bekommt zuerst einen Platz an der Wand. */
const seat = (i: Item) => /\b(arm)?chair|sofa|couch|recliner|ottoman|stool/i.test([i.title, ...(i.tags ?? [])].join(' '))
/** Stellt Bodenartikel zuerst an freie Wände, Großes zuerst. Entfernt sie aus der Liste und meldet, wie weit sie seitlich in den Raum ragen. */
function line(floor: Item[], room: RoomSpots, out: Placed[]): { left: number; right: number } {
  const runs = (room.runs ?? []).map(r => ({ ...r, left: r.len, items: [] as { item: Item; w: number; h: number; /** Steht darunter. */ under?: { item: Item; w: number; h: number } }[] })), deep = { left: 0, right: 0 }
  const wide = (r: { side: string; left: number }) => r.left * (r.side === 'back' ? 2 : 1)
  // Was an einer Halterung hängt, bekommt zuerst die beste Wand. Passt es nirgends, steht es wie alles andere auf dem Boden.
  for (const item of floor.filter(i => i.mount)) {
    const s = displaySize(item), r = runs.filter(r => r.maxH > 2 && r.left >= s.w + MOUNT_EDGE * 2).sort((a, b) => wide(b) - wide(a))[0]
    if (!r) continue
    const k = Math.min(MOUNT_GROW, (r.left - MOUNT_EDGE * 2) / s.w, 1.5 / s.h)
    floor.splice(floor.indexOf(item), 1); r.left -= s.w * k + GAP
    // Das größte niedrige Stück steht direkt darunter. So sieht man beides auf einen Blick.
    const under = floor.filter(i => !i.mount).map(i => ({ item: i, ...displaySize(i) })).filter(u => u.h <= UNDER && u.w - s.w * k <= r.left).sort((a, b) => b.w * b.h - a.w * a.h)[0]
    if (under) { floor.splice(floor.indexOf(under.item), 1); r.left -= Math.max(0, under.w - s.w * k) }
    r.items.push({ item, w: s.w * k, h: s.h * k, under })
  }
  for (const item of [...floor].sort((a, b) => Number(seat(a)) - Number(seat(b)) || displaySize(b).w * displaySize(b).h - displaySize(a).w * displaySize(a).h)) {
    const s = displaySize(item), fit = runs.filter(r => s.h <= r.maxH && r.left >= s.w + .04)
    // Die Rückwand sieht man als Erstes, sonst dorthin, wo am meisten Platz ist.
    const r = fit.sort((a, b) => wide(b) - wide(a))[0]
    if (!r) continue
    r.items.push({ item, ...s }); r.left -= s.w + GAP; floor.splice(floor.indexOf(item), 1)
  }
  for (const r of runs) {
    const slot = (i: { w: number; under?: { w: number } }) => Math.max(i.w, i.under?.w ?? 0), gap = (r.len - r.items.reduce((s, i) => s + slot(i), 0)) / (r.items.length + 1); let a = r.from + gap
    for (const i of r.items) {
      const at = a, whole = slot(i); a += whole + gap
      for (const { item, w, h } of i.under ? [i, i.under] : [i]) {
        // Darunter linksbündig: Rechts unten liegen am Handy die Knöpfe zum Vor- und Zurückgehen.
        const m = at + (item === i.under?.item ? w : whole) / 2, off = item.mount ? .2 : w / 2 * Math.sin(TURN) + .1, [x, z] = r.side === 'back' ? [m, off] : r.side === 'left' ? [off, m] : [room.w - off, m]
        if (r.side !== 'back' && !item.mount) deep[r.side] = Math.max(deep[r.side], off * 2 + .2)
        out.push({ item, spot: { x, z, maxW: w, maxH: h, n: NORMAL[r.side], ...(item.mount ? { y: i.under ? Math.max(MOUNT_Y, i.under.h + .05 + h / 2) : MOUNT_Y, kind: 'wall' } : { y: 0, kind: 'floor' }) } })
      }
    }
  }
  return deep
}
