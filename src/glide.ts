import * as THREE from 'three'

/** Begehbares Raster des Grundrisses, einmal berechnet. */
export interface Grid { x: number; z: number; nx: number; nz: number; g: number; cost: Float32Array }
export function gridOf(x0: number, w: number, d: number, free: (x: number, z: number) => boolean, g = .15): Grid {
  const nx = Math.ceil((w - x0) / g) + 1, nz = Math.ceil(d / g) + 1, ok = new Uint8Array(nx * nz), cost = new Float32Array(nx * nz)
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) ok[i + j * nx] = free(x0 + i * g, j * g) ? 1 : 0
  // Dicht an Wänden ist es teurer, damit der Weg mittig durch Türen führt.
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    if (!ok[i + j * nx]) { cost[i + j * nx] = Infinity; continue }
    let near = 0; for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) { const u = i + a, v = j + b; if (u < 0 || v < 0 || u >= nx || v >= nz || !ok[u + v * nx]) near++ }
    cost[i + j * nx] = 1 + near * .12
  }
  return { x: x0, z: 0, nx, nz, g, cost }
}
type P2 = { x: number; z: number }
/** Kürzester Weg um Wände und hohe Möbel herum. null: Man kommt zu Fuß nicht hin. */
export function wayTo(m: Grid, a: P2, b: P2): P2[] | null {
  const { nx, nz, g, cost } = m, at = (k: number): P2 => ({ x: m.x + k % nx * g, z: m.z + Math.floor(k / nx) * g })
  const cell = (p: P2) => { const i = Math.round((p.x - m.x) / g), j = Math.round((p.z - m.z) / g); let best = -1, far = Infinity
    for (let v = j - 6; v <= j + 6; v++) for (let u = i - 6; u <= i + 6; u++) { if (u < 0 || v < 0 || u >= nx || v >= nz || cost[u + v * nx] === Infinity) continue; const d = (u - i) ** 2 + (v - j) ** 2; if (d < far) { far = d; best = u + v * nx } } return best }
  const s = cell(a), e = cell(b); if (s < 0 || e < 0) return null
  const dist = new Float32Array(nx * nz).fill(Infinity), from = new Int32Array(nx * nz).fill(-1), open: [number, number][] = []; dist[s] = 0
  const push = (f: number, k: number) => { let i = open.push([f, k]) - 1; while (i) { const p = (i - 1) >> 1; if (open[p]![0] <= open[i]![0]) break; [open[p], open[i]] = [open[i]!, open[p]!]; i = p } }
  const pop = () => { const t = open[0]!, l = open.pop()!; if (open.length) { open[0] = l; let i = 0; for (;;) { let c = 2 * i + 1; if (c >= open.length) break; if (c + 1 < open.length && open[c + 1]![0] < open[c]![0]) c++; if (open[i]![0] <= open[c]![0]) break; [open[c], open[i]] = [open[i]!, open[c]!]; i = c } } return t[1] }
  const left = (k: number) => Math.hypot(k % nx - e % nx, Math.floor(k / nx) - Math.floor(e / nx)); push(left(s), s)
  const done = new Uint8Array(nx * nz)
  while (open.length) {
    const k = pop(); if (k === e) break; if (done[k]) continue; done[k] = 1
    const i = k % nx, j = Math.floor(k / nx)
    for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) {
      if ((!u && !v) || i + u < 0 || j + v < 0 || i + u >= nx || j + v >= nz) continue
      const n = i + u + (j + v) * nx; if (cost[n] === Infinity || (u && v && (cost[i + u + j * nx] === Infinity || cost[i + (j + v) * nx] === Infinity))) continue
      const d = dist[k]! + Math.hypot(u, v) * cost[n]!; if (d < dist[n]!) { dist[n] = d; from[n] = k; push(d + left(n), n) }
    }
  }
  if (dist[e] === Infinity) return null
  const cells: P2[] = []; for (let k = e; k >= 0; k = from[k]!) cells.unshift(at(k))
  const pts = [a, ...cells.slice(1, -1), b]
  // Gerade Stücke abkürzen, solange nichts im Weg ist und es nicht eng wird.
  const clear = (p: P2, q: P2) => { const n = Math.ceil(Math.hypot(q.x - p.x, q.z - p.z) / (g / 2)); for (let t = 1; t < n; t++) { const i = Math.round((p.x + (q.x - p.x) * t / n - m.x) / g), j = Math.round((p.z + (q.z - p.z) * t / n - m.z) / g); if (!(cost[i + j * nx]! < 2.2)) return false } return true }
  const out = [a]; for (let i = 0; i < pts.length - 1;) { let j = pts.length - 1; while (j > i + 1 && !clear(pts[i]!, pts[j]!)) j--; out.push(pts[j]!); i = j }
  return out
}

/** Kritisch gedämpfte Feder: folgt dem Ziel weich und behält beim Zielwechsel ihren Schwung. */
export class Spring {
  v = 0
  constructor(public x: number, private w: number, private max = Infinity) {}
  to(goal: number, dt: number) { const e = Math.exp(-this.w * dt), d = this.x - goal, t = (this.v + this.w * d) * dt, x = goal + (d + t) * e; this.v = (this.v - this.w * t) * e
    if (Math.abs(x - this.x) > this.max * dt) { this.v = Math.sign(x - this.x) * this.max; this.x += this.v * dt } else this.x = x; return this.x }
}
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a)), smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
const angles = (d: THREE.Vector3) => ({ yaw: Math.atan2(-d.x, -d.z), pitch: Math.atan2(d.y, Math.hypot(d.x, d.z)) })

/** Eine Kamerafahrt ohne Halt: Ein Punkt läuft gleichmäßig den Weg entlang, die Kamera folgt ihm weich. Ein neues Ziel übernimmt das Tempo. */
export class Glide {
  /** Geglätteter Punkt auf dem Weg, damit auch die Beschleunigung nie springt. */ private q: [Spring, Spring, Spring]
  private px: Spring; private py: Spring; private pz: Spring; private yaw: Spring; private pitch: Spring; private fov: Spring
  private curve: THREE.CatmullRomCurve3 | null = null; private len = 0; private s = 0; private pace = 0; private goal = new THREE.Vector3(); private look = new THREE.Vector3(); private f = 60; private side = new THREE.Vector3(); private t = 0; private sway = 1
  constructor(p: THREE.Vector3, yaw: number, pitch: number, fov: number) {
    this.q = [new Spring(p.x, 4), new Spring(p.y, 4), new Spring(p.z, 4)]; this.px = new Spring(p.x, 4); this.py = new Spring(p.y, 4); this.pz = new Spring(p.z, 4); this.yaw = new Spring(yaw, 2.7, 1.7); this.pitch = new Spring(pitch, 2.6, 1.2); this.fov = new Spring(fov, 2.2); this.goal.copy(p)
  }
  get at() { return new THREE.Vector3(this.px.x, this.py.x, this.pz.x) }
  get end() { return this.goal }
  /** Strecke bis zum Ziel in Metern. */
  get rest() { return Math.max(this.len - this.s, 0) + (this.len - this.s < .6 ? this.at.distanceTo(this.goal) : 0) }
  /** Angekommen und ruhig. Das langsame Vorbeiziehen am Ziel zählt nicht mehr als Fahrt, deshalb taugt rest dafür nicht: Es bleibt über null. */
  get done() { return this.len - this.s < .01 && Math.hypot(this.px.v, this.pz.v) < .12 && Math.abs(this.yaw.v) < .04 }
  /** dist: So weit vor der Kamera liegt das, was man am Ende ansieht. */
  go(way: { x: number; z: number }[], to: { p: THREE.Vector3; q: THREE.Quaternion; f: number }, dist: number, lift = 0) {
    const from = this.at, n = way.length - 1, dir = new THREE.Vector3(0, 0, -1).applyQuaternion(to.q)
    const pts = lift ? [from, from.clone().lerp(to.p, .3).setY(lift), from.clone().lerp(to.p, .7).setY(lift), to.p.clone()]
      : way.map((q, i) => new THREE.Vector3(q.x, !i ? from.y : i === n ? to.p.y : 1.42, q.z))
    if (pts.length === 2) pts.splice(1, 0, pts[0]!.clone().lerp(pts[1]!, .5))
    this.curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal'); this.len = this.curve.getLength(); this.s = Math.min(this.len * .5, Math.hypot(this.px.v, this.pz.v)); this.goal.copy(to.p); this.f = to.f; this.look.copy(to.p).addScaledVector(dir, dist)
    this.side.set(-dir.z, 0, dir.x).normalize().multiplyScalar(Math.min(.16, dist * .11)); this.t = 0; this.sway = -this.sway
  }
  step(dt: number): { p: THREE.Vector3; yaw: number; pitch: number; f: number } {
    if (!this.curve) return { p: this.at, yaw: this.yaw.x, pitch: this.pitch.x, f: this.fov.x }
    const rest = this.len - this.s, top = Math.min(2.1, .75 + this.len * .3), want = Math.min(top, Math.sqrt(2 * 1.1 * Math.max(0, rest)) + .05)
    this.pace += Math.max(-3 * dt, Math.min(1.7 * dt, want - this.pace)); this.s = Math.min(this.len, this.s + this.pace * dt)
    const on = (s: number) => this.curve!.getPointAt(Math.min(1, s / Math.max(this.len, 1e-4))), c = on(this.s)
    // Am Ziel bleibt die Kamera nicht stehen, sondern zieht langsam vorbei.
    const near = 1 - smooth(0, .9, rest); this.t += dt * near; c.addScaledVector(this.side, near * this.sway * Math.sin(Math.min(this.t * .42, Math.PI / 2)))
    const p = new THREE.Vector3(this.px.to(this.q[0].to(c.x, dt), dt), this.py.to(this.q[1].to(c.y, dt), dt), this.pz.to(this.q[2].to(c.z, dt), dt))
    const a = angles(this.look.clone().sub(p)), ahead = on(this.s + 1.3).sub(p); let yaw = a.yaw, pitch = a.pitch
    if (this.len > 2.6 && rest > .9 && Math.hypot(ahead.x, ahead.z) > .25) { const w = smooth(.9, 2.6, rest), g = angles(ahead); yaw = g.yaw + wrap(a.yaw - g.yaw) * (1 - w); pitch = Math.max(-.7, g.pitch) * .5 * w + a.pitch * (1 - w) }
    this.yaw.to(this.yaw.x + wrap(yaw - this.yaw.x), dt); this.pitch.to(pitch, dt); this.fov.to(this.f, dt)
    return { p, yaw: this.yaw.x, pitch: this.pitch.x, f: this.fov.x }
  }
}
