/** Läuft als Figur durch die Räume: sucht freie, gut sichtbare Plätze, geht um Möbel herum und bleibt im Bild, wenn man sich dreht. */
import { crosses, type Solid } from './scene'

export interface Dot { x: number; y: number; ahead: boolean; /** Bildpunkte je Meter an dieser Stelle. */ scale: number }
export interface World {
  x: number; z: number; yaw: number; th: number; W: number; H: number
  walls: Solid[]; low: Solid[]
  /** Artikel im Bild. floor: steht im Weg. */
  things: { x: number; y: number; z: number; w: number; h: number; floor: boolean }[]
  dot(x: number, y: number, z: number): Dot; inside(x: number, z: number): boolean
}
interface P { x: number; z: number }
/** Größe der Zeichnung in Metern. */
const TALL = 1.05, STEP = .25
const near = (s: Solid, x: number, z: number) => Math.hypot(x - Math.min(s.x1, Math.max(s.x0, x)), z - Math.min(s.z1, Math.max(s.z0, z)))
const aside = (a: P, b: P, t: P) => { const dx = b.x - a.x, dz = b.z - a.z, k = Math.max(0, Math.min(1, ((t.x - a.x) * dx + (t.z - a.z) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(a.x + dx * k - t.x, a.z + dz * k - t.z) }

export const free = (w: World, x: number, z: number) => w.inside(x, z) && !w.walls.some(s => near(s, x, z) < .28) && !w.low.some(s => near(s, x, z) < .22) && !w.things.some(t => t.floor && Math.hypot(t.x - x, t.z - z) < .38)
/** Nichts zwischen Kamera und Figur: Sie wird über das Bild gezeichnet und darf nicht vor einem Sofa stehen, hinter dem sie sein müsste. */
export const clear = (w: World, p: P) => ![...w.walls, ...w.low].some(s => crosses(s, w.x, w.z, p.x, p.z)) && !w.things.some(t => t.floor && Math.hypot(t.x - w.x, t.z - w.z) < Math.hypot(p.x - w.x, p.z - w.z) && aside(w, p, t) < .3)
const across = (w: World, p: P) => { const dx = p.x - w.x, dz = p.z - w.z, d = -dx * Math.sin(w.yaw) - dz * Math.cos(w.yaw); return { d, u: d > .1 ? (dx * Math.cos(w.yaw) - dz * Math.sin(w.yaw)) / d / w.th : 9 } }

/** Bester Platz im Bild, neben dem Ziel, ohne etwas zu verdecken. foot: So tief dürfen die Füße im Bild stehen. */
export function place(w: World, from: P | null, aim: { x: number; y: number; z: number } | null, foot: number): P | null {
  let best: { p: P; c: number } | null = null
  const a = aim && w.dot(aim.x, aim.y, aim.z), T = a?.ahead ? a : null
  for (const d of [1.7, 2, 2.3, 2.6, 3, 3.4, 3.9, 4.5]) for (let i = -7; i <= 7; i++) {
    const u = i / 10, r = u * w.th * d, p = { x: w.x - Math.sin(w.yaw) * d + Math.cos(w.yaw) * r, z: w.z - Math.cos(w.yaw) * d - Math.sin(w.yaw) * r }
    if (!free(w, p.x, p.z) || !clear(w, p)) continue
    const f = w.dot(p.x, 0, p.z), half = f.scale * .42, top = f.y - f.scale * TALL
    if (f.x < half * .8 || f.x > w.W - half * .8) continue
    let c = Math.abs(d - 2.7) * .35 + Math.max(0, f.y - foot) / w.H * 7 + (from ? Math.hypot(p.x - from.x, p.z - from.z) * .08 : 0)
    c += aim && T ? Math.abs(Math.hypot(p.x - aim.x, p.z - aim.z) - .9) * .8 + (Math.abs(f.x - T.x) < half + 26 ? 2.5 : 0) : Math.abs(u + .35) * .8
    for (const t of w.things) { const q = w.dot(t.x, t.y, t.z); if (q.ahead && Math.abs(q.x - f.x) < half + q.scale * t.w / 2 && q.y + q.scale * t.h / 2 > top && q.y - q.scale * t.h / 2 < f.y) c += .7 }
    if (!best || c < best.c) best = { p, c }
  }
  return best?.p ?? null
}
/** Weg um Möbel herum. null: nicht zu Fuß erreichbar. */
export function route(w: World, a: P, b: P): P[] | null {
  const open = (p: P, q: P) => { const n = Math.ceil(Math.hypot(q.x - p.x, q.z - p.z) / .12); for (let i = 1; i <= n; i++) if (!free(w, p.x + (q.x - p.x) * i / n, p.z + (q.z - p.z) * i / n)) return false; return true }
  if (open(a, b)) return [b]
  const key = (i: number, j: number) => `${i},${j}`, at = (i: number, j: number) => ({ x: a.x + i * STEP, z: a.z + j * STEP }), came = new Map<string, string | null>([[key(0, 0), null]]), q: [number, number][] = [[0, 0]]
  for (let n = 0; n < q.length && n < 1500; n++) {
    const [i, j] = q[n]!, here = at(i, j)
    if (Math.hypot(here.x - b.x, here.z - b.z) < STEP) {
      const way: P[] = [b]; let k: string | null = key(i, j); while (k) { const [x, y] = k.split(',').map(Number); way.unshift(at(x!, y!)); k = came.get(k) ?? null }
      const out: P[] = []; let s = 0; while (s < way.length - 1) { let e = way.length - 1; while (e > s + 1 && !open(way[s]!, way[e]!)) e--; out.push(way[e]!); s = e }
      return out
    }
    for (const [x, y] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]] as const) { const k = key(i + x, j + y), p = at(i + x, j + y); if (!came.has(k) && free(w, p.x, p.z)) { came.set(k, key(i, j)); q.push([i + x, j + y]) } }
  }
  return null
}

export interface Want { /** Kamera fliegt gerade. */ busy: boolean; aim: { x: number; y: number; z: number } | null; /** Neuer Wert: neuer Platz. */ key: string; foot: number; still: boolean; /** Fester Platz, zum Beispiel an der Haustür. */ fixed: P | null }
/** Stand der Figur im Raum. at null: Sie steht unten links in der Ecke. */
export class Leader {
  at: P | null = null; walking = false; face = 1
  private way: P[] = []; private key = ''; private check = 0; private lost = 0; private yaw = 0
  step(dt: number, now: number, want: Want, world: () => World) {
    let w: World | null = null
    if (want.fixed) { if (this.key !== want.key) { this.key = want.key; if (!this.at || want.still) this.at = want.fixed; else this.way = [want.fixed] } }
    else if (!want.busy && (this.key !== want.key || now > this.check)) {
      this.check = now + 200; w = world()
      const good = (q: P) => { const a = across(w!, q); return a.d > 1.2 && a.d < 6 && Math.abs(a.u) < .8 && free(w!, q.x, q.z) && clear(w!, q) }
      // Unterwegs zählt, ob das Ziel noch taugt. Sonst liefe sie zwischen zwei gleich guten Plätzen hin und her.
      const p = this.at, v = p && across(w, p), end = this.way.at(-1), ok = end ? good(end) : !!p && good(p), here = !!p && good(p)
      this.lost = ok ? 0 : this.lost + 1
      if (this.key !== want.key || (!ok && !this.way.length) || this.lost > 7) {
        this.key = want.key; this.lost = 0
        const to = place(w, here ? p : null, want.aim, want.foot)
        if (!to) { this.at = null; this.way = [] }
        else if (want.still) { this.at = to; this.way = [] }
        else {
          const seen = p && v!.d > .8 && Math.abs(v!.u) < 1.6 && Math.hypot(p.x - to.x, p.z - to.z) < 7, way = seen ? route(w, p, to) : null
          if (way) this.way = way
          // Von außerhalb des Bildes hereinlaufen, auf der näheren Seite.
          else { const t = across(w, to), side = p && v!.u !== 9 ? Math.sign(v!.u) : t.u <= 0 ? -1 : 1, r = (side * 1.35 - t.u) * w.th * t.d; this.at = { x: to.x + Math.cos(w.yaw) * r, z: to.z - Math.sin(w.yaw) * r }; this.way = [to] }
        }
      }
    }
    this.walking = !!this.at && this.way.length > 0
    if (this.walking) {
      let left = dt * (want.fixed ? 3.8 : this.way.reduce((n, p, i) => n + Math.hypot(p.x - (i ? this.way[i - 1]! : this.at!).x, p.z - (i ? this.way[i - 1]! : this.at!).z), 0) > 2.5 ? 2.3 : 1.5)
      while (left > 0 && this.way.length) { const t = this.way[0]!, p = this.at!, d = Math.hypot(t.x - p.x, t.z - p.z); if (d <= left) { this.at = t; this.way.shift(); left -= d } else { this.at = { x: p.x + (t.x - p.x) * left / d, z: p.z + (t.z - p.z) * left / d }; left = 0 } }
    }
  }
  /** Blickrichtung im Bild: beim Laufen nach vorn, sonst zum Ziel, beim Umschauen mit der Drehung. */
  turn(yaw: number, dt: number, next: number | null, aim: number | null) {
    const rate = Math.atan2(Math.sin(yaw - this.yaw), Math.cos(yaw - this.yaw)) / (dt || 1); this.yaw = yaw
    if (this.walking && next !== null) { if (Math.abs(next) > 2) this.face = Math.sign(next) } else if (Math.abs(rate) > .25) this.face = rate > 0 ? -1 : 1; else if (aim !== null && Math.abs(aim) > 12) this.face = Math.sign(aim)
  }
  get goal() { return this.way[0] ?? null }
  corner() { this.at = null; this.way = []; this.key = '' }
}
export { TALL }
