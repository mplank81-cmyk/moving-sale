import type { RoomDef } from './types'
import type { RoomSpots, Run, Spot, Top } from './placement'

/** Neutrale Einbauten. Alles mit Foto ist zu verkaufen, alles Graue und Weiße nur Kulisse. */
export type Fixture =
  | { kind: 'console' | 'dresser' | 'vanity' | 'table' | 'sink' | 'island'; x: number; z: number; w: number; d: number; h: number }
  /** Nur Kulisse zum Wohnlichmachen, darauf steht nichts zum Verkauf. Bett mit Kopfende rechts, Sofa mit Rücken nach vorn, niedriges Spielzeugregal. */
  | { kind: 'bed' | 'sofa' | 'toys'; x: number; z: number; w: number; d: number; h: number }
  | { kind: 'shelf'; /** Plätze je Boden, sonst zwei. */ cols?: number; x: number; z: number; w: number; d: number; h: number; levels: number[] }
  /**
   * Offenes niedriges Regal oder Tisch für einen Bereich. x, z, w, d sind die Standfläche im Raum.
   * turn: wohin die Vorderseite zeigt, 0 nach vorn, 90 nach rechts (steht an der linken Wand), -90 nach links, 180 nach hinten.
   * top: false, wenn obenauf nichts steht. sign: Schild mit dem Namen des Bereichs auf zwei Stäben.
   */
  | { kind: 'rack'; turn?: 0 | 90 | -90 | 180; zone?: string; cols: number; top?: boolean; sign?: boolean; x: number; z: number; w: number; d: number; h: number; levels: number[] }
  | { kind: 'counter'; /** Keine Artikel darauf, weil verdeckt. */ bare?: boolean; x: number; z: number; w: number; d: number; h: number }
  | { kind: 'fridge' | 'tub' | 'box'; x: number; z: number; w: number; d: number; h: number }
  | { kind: 'closet'; /** Kleiderstange oben. */ rail?: boolean; /** Ohne Türen, immer offen. */ bare?: boolean; x: number; z: number; w: number; d: number; h: number; y: number; levels: number[] }

/** Das Becken sitzt vorn auf dem Waschtisch, hinten ist Platz für Artikel. */
export const BASIN = .68
/** Höhe der Kleiderstange im Schrank. */
const HANG = .125
export const RAIL = (h: number) => h - .2
export const isCosy = (f: Fixture) => f.kind === 'bed' || f.kind === 'sofa' || f.kind === 'toys'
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
    case 'balcony': return [{ kind: 'table', x: .06, z: .12, w: .72, d: .5, h: .7 }]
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
    if (f.kind === 'shelf') { const n = f.cols ?? 2; for (const y of f.levels) for (const x of row(n, f.w - .06)) spots.push({ x: f.x + .03 + x, y: y + .02, z, maxW: (f.w - .06) / n - .04, maxH: .4, kind: 'surface' }) }
    else if (f.kind === 'rack') {
      // Von oben nach unten, damit Großes obenauf steht. Die Plätze schauen in den Raum.
      const side = !!((f.turn ?? 0) % 180), L = side ? f.d : f.w, T = side ? f.w : f.d, a = (f.turn ?? 0) * Math.PI / 180, cx = f.x + f.w / 2, cz = f.z + f.d / 2
      const ys = [...f.levels].sort((p, q) => q - p), rows = [...(f.top === false ? [] : [{ y: f.h, max: .6 }]), ...ys.map((y, k) => ({ y: y + .02, max: (k ? ys[k - 1]! : f.h - .03) - y - .05 }))]
      for (const r of rows) for (const u of row(f.cols, L - .06)) { const lx = u - (L - .06) / 2, lz = T * .08; spots.push({ x: cx + lx * Math.cos(a) + lz * Math.sin(a), y: r.y, z: cz - lx * Math.sin(a) + lz * Math.cos(a), maxW: (L - .06) / f.cols - .03, maxH: r.max, kind: 'surface', ...(a ? { n: a } : {}), ...(f.zone ? { zone: f.zone } : {}) }) }
    }
    else if (f.kind === 'closet') {
      // Kleidung hängt dicht an dicht, jede ein Stück vor der nächsten.
      if (f.rail) { const n = Math.floor((f.w - .5) / HANG) + 1; for (let k = 0; k < n; k++) spots.push({ x: f.x + f.w / 2 + (k - (n - 1) / 2) * HANG, y: 0, top: f.y + RAIL(f.h) - .03, z: f.z + f.d * .45 + k * .012, maxW: .56, maxH: 1.15, kind: 'closet' }) }
      for (const y of f.levels) for (const x of row(Math.round(f.w / .5), f.w - .08)) spots.push({ x: f.x + .04 + x, y: f.y + y + .02, z: f.z + f.d * .5, maxW: .44, maxH: f.levels.length > 2 ? .42 : .36, kind: 'closet' })
    }
    else if (!isCosy(f) && f.kind !== 'fridge' && !(f.kind === 'counter' && f.bare) && f.kind !== 'tub' && f.kind !== 'box') {
      for (const x of row(Math.max(1, Math.floor(f.w / .52)), f.w)) spots.push({ x: f.x + x, y: f.h, z: f.kind === 'sink' ? f.z + f.d * .24 : z, maxW: .5, maxH: f.kind === 'counter' ? .46 : .62, kind: 'surface' })
      if ((f.kind === 'console' || f.kind === 'dresser') && !r.open?.includes('back')) for (const x of row(Math.max(1, Math.floor(f.w / .95)), f.w)) spots.push({ x: f.x + x, y: 1.72, z: WALL_T + .03, maxW: .9, maxH: .8, kind: 'wall' })
    }
  }
  // Reihum über alle Möbel verteilen, damit kein Regal leer bleibt. In der Küche erst die Arbeitsplatte, dann die Insel.
  const isle = by.filter((_, n) => fx[n]!.kind === 'island').flat(); if (isle.length) fx.forEach((f, n) => { if (f.kind === 'island') by[n] = [] })
  const spots = Array.from({ length: Math.max(0, ...by.map(b => b.length)) }, (_, n) => by.flatMap(b => b[n] ?? [])).flat().concat(isle)
  const bed = fx.find(f => f.kind === 'bed'), sofa = fx.find(f => f.kind === 'sofa')
  return { w: r.w, d: r.d, spots, tops: topsOf(fx), ...(bed ? { floorRight: bed.x - .1 } : {}), ...(sofa ? { floorTo: sofa.z - .3 } : {}), runs: runsOf(r, fx), floorFrom: r.floorFrom ?? Math.min(r.d * .5, Math.max(.3, ...fx.filter(f => !isCosy(f)).map(f => (f.kind === 'closet' && f.y > 1 ? 0 : f.z + f.d))) + .45) }
}

/** Worauf etwas stehen kann: Platten und Regalböden, von unten nach oben. */
export function topsOf(fx: Fixture[]): Top[] {
  return fx.flatMap(f => {
    // Auf der Bettdecke darf ein Kissen liegen.
    if (f.kind === 'bed') return [{ x0: f.x, x1: f.x + f.w, z0: f.z, z1: f.z + f.d, ys: [f.h + .02] }]
    if (isCosy(f) || f.kind === 'fridge' || f.kind === 'tub' || f.kind === 'box' || (f.kind === 'counter' && f.bare)) return []
    const ys = f.kind === 'shelf' || f.kind === 'rack' ? [...f.levels.map(y => y + .02), f.h] : f.kind === 'closet' ? f.levels.map(y => f.y + y + .02) : [f.h]
    return [{ x0: f.x, x1: f.x + f.w, z0: f.z, z1: f.z + f.d, ys: ys.sort((a, b) => a - b) }]
  })
}

/** Freie Wandstücke für große Artikel: ohne Türen, Tor und Möbel. An der vorderen Wand steht nichts, dort sähe man es von oben nicht. */
function runsOf(r: RoomDef, fx: Fixture[]): Run[] {
  if (r.type === 'bath' || r.type === 'hall') return []
  const out: Run[] = []
  for (const side of r.type === 'balcony' ? ['back'] as const : ['back', 'left', 'right'] as const) {
    if (r.open?.includes(side)) continue
    const back = side === 'back', len = back ? r.w : r.d
    const taken: [number, number][] = (r.doors ?? []).filter(d => d.side === side).map(d => [d.at - (d.w ?? .9) / 2 - .1, d.at + (d.w ?? .9) / 2 + .1])
    for (const g of [r.gate, r.front]) if (g?.side === side) taken.push([g.from - .1, g.to + .1])
    // Möbel, die in den ersten 70 cm vor der Wand stehen
    for (const f of fx) if (f.kind !== 'closet' || f.y < 1) { if (back ? f.z < .7 : side === 'left' ? f.x < .7 && f.x + f.w > 0 : f.x + f.w > r.w - .7) taken.push(back ? [f.x - .08, f.x + f.w + .08] : [f.z - .08, f.z + f.d + .25]) }
    // Ecken gehören der Rückwand, die Zimmerpflanze braucht dort auch Platz.
    if (!back) taken.push([0, .55]); else if (r.type !== 'garage' && r.type !== 'balcony') taken.push([r.w - .55, r.w])
    const win = (r.window ?? []).filter(w => w.side === side)
    let a = .08
    const add = (x: number, y: number) => {
      let p = x
      for (const w of [...win].sort((m, n) => m.from - n.from)) { if (w.to <= p || w.from >= y) continue; if (w.from - p > .4) out.push({ side, from: p, len: w.from - p, maxH: 2.4 }); const s = Math.max(p, w.from), e = Math.min(y, w.to); if (e - s > .4) out.push({ side, from: s, len: e - s, maxH: 1.08 }); p = e }
      if (y - p > .4) out.push({ side, from: p, len: y - p, maxH: 2.4 })
    }
    for (const [x, y] of taken.sort((m, n) => m[0] - n[0])) { if (x > a) add(a, x); a = Math.max(a, y) }
    if (len - .08 > a) add(a, len - .08)
  }
  return out
}
