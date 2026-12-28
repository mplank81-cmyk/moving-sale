import { describe, expect, it } from 'vitest'
import { Leader, clear, free, place, route, type World } from './leader'

/** Leerer Raum 6 × 6 m, Kamera vorn in der Mitte, Blick nach hinten. */
const room = (o: Partial<World> = {}): World => { const w: World = { x: 3, z: 5.8, yaw: 0, th: .6, W: 600, H: 600, walls: [], low: [], things: [], inside: (x, z) => x > 0 && x < 6 && z > 0 && z < 6, dot: (x, y, z) => { const d = w.z - z, s = 500 / Math.max(.3, d); return { x: 300 + (x - w.x) * s, y: 300 + (1.5 - y) * s, ahead: d > .3, scale: s } }, ...o }; return w }
const table = { x0: 2, x1: 4, z0: 2.6, z1: 3.4 }
describe('Figur im Raum', () => {
  it('steht frei, im Bild und nicht hinter Möbeln', () => { const w = room({ low: [table] }), p = place(w, null, null, 560)!; expect(p).toBeTruthy(); expect(free(w, p.x, p.z)).toBe(true); expect(clear(w, p)).toBe(true); const d = w.dot(p.x, 0, p.z); expect(d.x).toBeGreaterThan(0); expect(d.x).toBeLessThan(600) })
  it('stellt sich neben den Artikel, nicht davor', () => { const aim = { x: 4, y: 1, z: 3 }, w = room({ things: [{ ...aim, w: .6, h: .6, floor: true }] }), p = place(w, null, aim, 560)!, a = w.dot(aim.x, 1, aim.z), f = w.dot(p.x, 0, p.z); expect(Math.hypot(p.x - 4, p.z - 3)).toBeLessThan(1.8); expect(Math.abs(f.x - a.x)).toBeGreaterThan(f.scale * .4) })
  it('geht um den Tisch herum', () => { const w = room({ low: [table] }), way = route(w, { x: 3, z: 4.4 }, { x: 3, z: 1.4 })!; expect(way.length).toBeGreaterThan(1); expect(way.every(p => free(w, p.x, p.z))).toBe(true); expect(way.at(-1)).toEqual({ x: 3, z: 1.4 }) })
  it('kein Weg durch eine Wand', () => expect(route(room({ walls: [{ x0: 0, x1: 6, z0: 2.9, z1: 3.1 }] }), { x: 3, z: 4.4 }, { x: 3, z: 1.4 })).toBeNull())
  it('direkt vor der Wand gibt es keinen Platz', () => expect(place(room({ walls: [{ x0: 0, x1: 6, z0: 5, z1: 5.1 }] }), null, null, 560)).toBeNull())
  it('läuft hin und bleibt stehen', () => { const L = new Leader(), w = room(); let t = 0, moved = false; for (let i = 0; i < 200; i++) { L.step(.05, t += 50, { busy: false, aim: null, key: 'a', foot: 560, still: false, fixed: null }, () => w); moved ||= L.walking } expect(moved).toBe(true); expect(L.walking).toBe(false); expect(free(w, L.at!.x, L.at!.z)).toBe(true) })
})
