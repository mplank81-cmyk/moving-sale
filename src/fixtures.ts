import type { RoomDef } from './types'
import type { RoomSpots, Spot } from './placement'

/** Neutrale Einbauten. Alles mit Foto ist zu verkaufen, alles Graue und Weiße nur Kulisse. */
export type Fixture =
  | { kind: 'console' | 'dresser' | 'vanity' | 'table' | 'sink' | 'island'; x: number; z: number; w: number; d: number; h: number }
  | { kind: 'shelf'; x: number; z: number; w: number; d: number; h: number; levels: number[] }
  | { kind: 'counter'; /** Keine Artikel darauf, weil verdeckt. */ bare?: boolean; x: number; z: number; w: number; d: number; h: number }
  | { kind: 'fridge' | 'tub' | 'box'; x: number; z: number; w: number; d: number; h: number }
  | { kind: 'closet'; x: number; z: number; w: number; d: number; h: number; y: number; levels: number[] }

export const WALL_H = 2.6, WALL_T = .06
const row = (n: number, w: number) => Array.from({ length: n }, (_, i) => (i + .5) / n * w)

export function fixturesOf(r: RoomDef): Fixture[] {
  if (r.fixtures) return r.fixtures
  const w = r.w
  switch (r.type) {
    case 'living': return [
      { kind: 'console', x: .3, z: .05, w: Math.min(2.3, w * .5), d: .42, h: .5 },
      ...(w > 3 ? [{ kind: 'shelf' as const, x: w - 1.45, z: .05, w: 1.15, d: .36, h: 1.95, levels: [1.05, 1.5, .6, .14] }] : []),
    ]
    case 'kitchen': { const cw = Math.min(3.2, w - 1.25); return [
      { kind: 'counter', x: .12, z: .04, w: cw, d: .6, h: .92 }, { kind: 'fridge', x: cw + .2, z: .04, w: .76, d: .66, h: 1.85 },
      { kind: 'closet', x: .16, z: .04, w: Math.min(1.5, cw), d: .36, h: .86, y: 1.5, levels: [.44, .05] },
    ] }
    case 'bedroom': { const dw = Math.min(1.5, w - 2.2); return [
      { kind: 'closet', x: .2, z: .05, w: 1.25, d: .52, h: 2.05, y: .02, levels: [1.5, 1.02, .54, .07] },
      ...(dw > .6 ? [{ kind: 'dresser' as const, x: w - dw - .3, z: .05, w: dw, d: .45, h: .78 }] : []),
    ] }
    case 'bath': return [{ kind: 'vanity', x: .2, z: .04, w: Math.min(1.3, w - .5), d: .5, h: .85 }]
    case 'balcony': return [{ kind: 'table', x: w / 2 - .4, z: .12, w: .8, d: .5, h: .7 }]
    case 'garage': return [{ kind: 'shelf', x: .15, z: .1, w: 1.3, d: .42, h: 1.95, levels: [1.05, 1.5, .6, .14] }]
    case 'hall': return [
      ...(w > 1.5 ? [{ kind: 'closet' as const, x: .15, z: .05, w: 1.1, d: .5, h: 2.05, y: .02, levels: [1.5, 1.02, .54, .07] }] : []),
      ...(w > 2.6 ? [{ kind: 'shelf' as const, x: w - 1.2, z: .05, w: 1, d: .34, h: 1.8, levels: [1.05, 1.5, .6, .14] }] : []),
    ]
  }
}

export function spotsOf(r: RoomDef): RoomSpots {
  const by: Spot[][] = [], fx = fixturesOf(r)
  for (const f of fx) {
    const spots: Spot[] = []; by.push(spots)
    const z = f.z + f.d * .62
    if (f.kind === 'shelf') for (const y of f.levels) for (const x of row(2, f.w)) spots.push({ x: f.x + x, y: y + .02, z, maxW: f.w / 2 - .06, maxH: .4, kind: 'surface' })
    else if (f.kind === 'closet') for (const y of f.levels) for (const x of row(Math.round(f.w / .5), f.w - .08)) spots.push({ x: f.x + .04 + x, y: f.y + y + .02, z: f.z + f.d * .5, maxW: .44, maxH: f.levels.length > 2 ? .42 : .36, kind: 'closet' })
    else if (f.kind !== 'fridge' && !(f.kind === 'counter' && f.bare) && f.kind !== 'tub' && f.kind !== 'box') {
      for (const x of row(Math.max(1, Math.floor(f.w / .52)), f.w)) spots.push({ x: f.x + x, y: f.h, z, maxW: .5, maxH: f.kind === 'counter' ? .46 : .62, kind: 'surface' })
      if ((f.kind === 'console' || f.kind === 'dresser') && !r.open?.includes('back')) for (const x of row(Math.max(1, Math.floor(f.w / .95)), f.w)) spots.push({ x: f.x + x, y: 1.72, z: WALL_T + .03, maxW: .9, maxH: .8, kind: 'wall' })
    }
  }
  // Reihum über alle Möbel verteilen, damit kein Regal leer bleibt.
  const spots = Array.from({ length: Math.max(0, ...by.map(b => b.length)) }, (_, n) => by.flatMap(b => b[n] ?? [])).flat()
  return { w: r.w, d: r.d, spots, floorFrom: r.floorFrom ?? Math.min(r.d * .5, Math.max(.3, ...fx.map(f => (f.kind === 'closet' && f.y > 1 ? 0 : f.z + f.d))) + .45) }
}
