import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import type { RoomDef, Side } from './types'
import { BASIN, RAIL, fixturesOf, spotsOf, type Fixture } from './fixtures'
import type { Spot } from './placement'

/** Reine Kulisse in ruhigen Farben: nicht anklickbar, nicht zu verkaufen. Nur Einbauten, Pflanzen, Vorhänge, Lampen und Teppiche, keine losen Dinge: Die könnte man für Verkaufsartikel halten. */
const C = { card: '#d9c4a3', tape: '#c7ae88', leaf: '#9db89a', leaf2: '#86a686', pot: '#e6ddd2', steel: '#a9b3ba', dark: '#7f8a92', wood: '#cdb592', white: '#ffffff', cloth: '#edf0f0', slate: '#93a3ae', clay: '#c9a08e' }

/** Sammelt viele kleine Teile und macht daraus ein einziges Netz pro Raum. Das bleibt auch auf dem Handy schnell. */
export class Kit {
  private parts: THREE.BufferGeometry[] = []
  private put(g: THREE.BufferGeometry, m: THREE.Matrix4, c: string) {
    const n = g.index ? g.toNonIndexed() : g; n.deleteAttribute('uv'); n.applyMatrix4(m)
    const k = new THREE.Color(c), a = new Float32Array(n.getAttribute('position').count * 3); for (let i = 0; i < a.length; i += 3) k.toArray(a, i)
    n.setAttribute('color', new THREE.BufferAttribute(a, 3)); this.parts.push(n)
  }
  private at(x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) { return new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)).setPosition(x, y, z) }
  /** y ist die Unterkante. */
  box(w: number, h: number, d: number, x: number, y: number, z: number, c: string, r = .008, ry = 0, rz = 0, rx = 0) { const q = Math.min(r, w / 2.1, h / 2.1, d / 2.1); this.put(q > .004 ? new RoundedBoxGeometry(w, h, d, 1, q) : new THREE.BoxGeometry(w, h, d), this.at(x, y + h / 2, z, rx, ry, rz), c) }
  /** Mittelpunkt bei x, y, z. */
  cyl(r0: number, r1: number, h: number, x: number, y: number, z: number, c: string, rx = 0, rz = 0, n = 18) { this.put(new THREE.CylinderGeometry(r0, r1, h, n), this.at(x, y, z, rx, 0, rz), c) }
  ball(r: number, x: number, y: number, z: number, c: string, sy = 1, sx = 1, sz = 1, detail = 2) { const m = this.at(x, y, z); m.scale(new THREE.Vector3(sx, sy, sz)); this.put(new THREE.IcosahedronGeometry(r, detail), m, c) }
  /** Stab von a nach b. */
  rod(a: readonly [number, number, number], b: readonly [number, number, number], r: number, c: string, n = 8) {
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A), m = new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize())).setPosition(A.add(B).multiplyScalar(.5))
    this.put(new THREE.CylinderGeometry(r, r, d.length(), n), m, c)
  }
  /** Gebogenes Rohr durch die Punkte. */
  tube(pts: readonly (readonly [number, number, number])[], r: number, c: string, closed = false, tension = .5) { this.put(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p)), closed, 'catmullrom', tension), pts.length * 6, r, 6, closed), new THREE.Matrix4(), c) }
  /** Ring, liegt ohne Drehung flach in der x-y-Ebene (Achse z). */
  torus(R: number, r: number, x: number, y: number, z: number, c: string, rx = 0, ry = 0, arc = Math.PI * 2, rz = 0) { this.put(new THREE.TorusGeometry(R, r, 6, 20, arc), this.at(x, y, z, rx, ry, rz), c) }
  /** Drehkörper um die Hochachse aus Punkten [Radius, Höhe], von unten nach oben. Für Hohles das Profil außen hoch und innen wieder hinunter führen. */
  lathe(pts: readonly (readonly [number, number])[], x: number, y: number, z: number, c: string, n = 20, sx = 1, sz = 1) { const g = new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(p[0], p[1])), n); g.scale(sx, 1, sz); this.put(g, this.at(x, y, z), c) }
  /** Halbe Kugelschale, außen und innen gefärbt, z. B. ein Verdeck. Ohne Drehung wölbt sie sich nach hinten (−z), die offene Seite zeigt nach vorn. */
  hood(r: number, x: number, y: number, z: number, c: string, inner: string, rx = 0, sx = 1, sy = 1, sz = 1) {
    const m = this.at(x, y, z, rx); m.scale(new THREE.Vector3(sx, sy, sz))
    const out = new THREE.SphereGeometry(r, 14, 10, Math.PI, Math.PI), inn = new THREE.SphereGeometry(r * .97, 14, 10, Math.PI, Math.PI).toNonIndexed()
    const p = inn.getAttribute('position'), q = inn.getAttribute('normal')
    for (let i = 0; i < p.count; i += 3) for (const a of [p, q]) { const v = [a.getX(i + 1), a.getY(i + 1), a.getZ(i + 1)] as const; a.setXYZ(i + 1, a.getX(i + 2), a.getY(i + 2), a.getZ(i + 2)); a.setXYZ(i + 2, ...v) }
    for (let i = 0; i < q.count; i++) q.setXYZ(i, -q.getX(i), -q.getY(i), -q.getZ(i))
    this.put(out, m, c); this.put(inn, m, inner)
  }
  /** Alles bisher Gesammelte drehen (um die Hochachse) und verschieben. */
  move(x: number, y: number, z: number, ry = 0, from = 0) { const m = this.at(x, y, z, 0, ry); for (const p of this.parts.slice(from)) p.applyMatrix4(m) }
  /** Alles bisher Gesammelte auf andere Maße strecken. */
  scale(x: number, y: number, z: number) { const m = new THREE.Matrix4().makeScale(x, y, z); for (const p of this.parts) p.applyMatrix4(m) }
  get count() { return this.parts.length }
  leaf(l: number, w: number, x: number, y: number, z: number, ry: number, tilt: number, c: string) { const g = new THREE.SphereGeometry(1, 8, 6); g.scale(w, l / 2, .012); g.translate(0, l / 2, 0); this.put(g, new THREE.Matrix4().makeRotationY(ry).multiply(new THREE.Matrix4().makeRotationX(tilt)).setPosition(x, y, z), c) }
  mesh(): THREE.Mesh | null {
    if (!this.parts.length) return null
    const m = new THREE.Mesh(mergeGeometries(this.parts)!, new THREE.MeshLambertMaterial({ vertexColors: true })); m.castShadow = m.receiveShadow = true
    for (const p of this.parts) p.dispose(); this.parts = []; return m
  }
}

export interface Decor { /** Immer sichtbar. */ always: Kit; /** Nur innen, bei raumhohen Wänden. */ high: Kit; /** Hängelampen einzeln, damit keine direkt vor der Nase hängt. */ lamps: { kit: Kit; x: number; z: number }[] }

function plant(k: Kit, x: number, y: number, z: number, s = 1) {
  k.cyl(.15 * s, .11 * s, .26 * s, x, y + .13 * s, z, C.pot); k.cyl(.135 * s, .135 * s, .02, x, y + .255 * s, z, '#a8937c')
  for (let i = 0; i < 13; i++) { const a = i * 2.4, t = .16 + (i % 4) * .17; k.leaf((.42 + (i * 7 % 5) * .07) * s, .055 * s, x, y + .25 * s, z, a, t, i % 2 ? C.leaf : C.leaf2) }
}
/** Möbel, die nur zum Wohnlichmachen da sind. */
export function cosy(f: Fixture): Kit {
  const k = new Kit(), { x, z, w, d, h } = f, cx = x + w / 2, cz = z + d / 2
  if (f.kind === 'bed') {
    k.box(.06, .95, d + .06, x + w - .03, 0, cz, '#e2d3bd', .02); k.box(w - .06, .2, d, cx - .03, .08, cz, '#e2d3bd', .02); k.box(w - .1, .22, d - .06, cx - .03, .27, cz, '#f7f5f1', .06)
    k.box(w * .68, .09, d + .03, x + w * .34 - .01, .43, cz, '#dfe4ea', .04); k.box(w * .2, .1, d + .04, x + w * .2, .435, cz, '#cfd8e0', .04); k.box(.1, .1, d + .035, x + w * .68, .435, cz, '#f7f5f1', .04)
    for (const s of [-1, 1]) k.box(.36, .13, d * .4, x + w - .28, .47, cz + s * d * .24, '#fbfaf7', .06)
    for (const a of [.1, w - .16]) for (const b of [.08, d - .08]) k.box(.05, .09, .05, x + a, 0, z + b, '#cdb592', 0)
  } else if (f.kind === 'sofa') {
    const c = '#d5dbdc', s = '#e1e5e5'; k.box(w, .28, d, cx, .12, cz, c, .05); k.box(w, h - .14, .2, cx, .14, z + d - .1, c, .07)
    for (const q of [-1, 1]) { k.box(.17, .46, d, cx + q * (w / 2 - .085), .12, cz, c, .06); k.box((w - .36) / 2 - .01, .15, d - .24, cx + q * (w - .36) / 4, .38, cz - .1, s, .05); k.box((w - .36) / 2 - .01, .36, .16, cx + q * (w - .36) / 4, .48, z + d - .26, s, .07) }
    k.box(.38, .36, .13, x + .42, .54, z + d - .42, '#d9c7bb', .06, .25); k.box(.36, .34, .13, x + w - .42, .54, z + d - .42, '#c6d0c6', .06, -.25)
    for (const a of [.1, w - .1]) for (const b of [.08, d - .08]) k.box(.05, .13, .05, x + a, 0, z + b, '#cdb592', 0)
  } else {
    // Niedriges Spielzeugregal mit Körben, Klötzen, Ball und Teddy
    const wood = '#ecdfca'; for (const a of [x + .012, cx, x + w - .012]) k.box(.024, h - .02, d, a, 0, cz, wood, .004)
    for (const y of [.03, h / 2, h - .02]) k.box(w, .022, d, cx, y, cz, wood, .004); k.box(w, h, .012, cx, 0, z + .008, '#f5efe5', 0)
    const u = w / 4; for (const [q, y, c] of [[-1, .055, '#d9e2dd'], [1, .055, '#ecdcd6'], [1, h / 2 + .025, '#dde1ea']] as const) { k.box(u * 1.6, .18, d - .07, cx + q * u, y, cz + .01, c, .025); k.box(.08, .02, .012, cx + q * u, y + .12, z + d - .02, '#ffffff', .004) }
    for (let i = 0; i < 6; i++) k.box(.026, .17 + (i * 3 % 4) * .012, .15, cx - u * 1.6 + i * .031, h / 2 + .025, cz, KIDS[i % 5]!, .003)
    for (const [a, b, c] of [[0, 0, 0], [.085, 0, 1], [.04, .075, 2]] as const) k.box(.072, .072, .072, x + .1 + a, h + .003 + b, cz + .02, KIDS[c]!, .008, .2 * c)
    k.ball(.075, x + w - .12, h + .078, cz, '#e6d3cd')
    const t = '#dccbb5', bx = cx + .06; k.ball(.07, bx, h + .07, cz, t, 1.1); k.ball(.052, bx, h + .175, cz, t); for (const q of [-1, 1]) { k.ball(.02, bx + q * .038, h + .215, cz, t); k.ball(.026, bx + q * .05, h + .03, cz + .05, t); k.ball(.022, bx + q * .068, h + .1, cz + .02, t) } k.ball(.02, bx, h + .168, cz + .042, '#efe4d5')
  }
  return k
}
/** Höhe der Schildmitte über dem Regal und Maße des Schilds. */
export const SIGN = { up: .42, w: .82, h: .26 }
/** Offenes Regal oder niedriger Tisch für einen Bereich, helles Holz wie die übrige Kulisse. */
export function rack(f: Extract<Fixture, { kind: 'rack' }>): Kit {
  const k = new Kit(), side = !!((f.turn ?? 0) % 180), L = side ? f.d : f.w, T = side ? f.w : f.d, wood = '#ecdfca'
  if (!f.levels.length) { k.box(L, .035, T, 0, f.h - .035, 0, wood, .01); for (const a of [-1, 1]) for (const b of [-1, 1]) k.box(.045, f.h - .03, .045, a * (L / 2 - .06), 0, b * (T / 2 - .06), wood, .008) }
  else {
    for (const s of [-1, 1]) k.box(.022, f.h - .02, T, s * (L / 2 - .011), 0, 0, wood, .004)
    for (const y of [...f.levels, f.h - .022]) k.box(L - .04, .022, T - .01, 0, y, .003, wood, .004)
    k.box(L - .03, f.h - .03, .012, 0, .01, -T / 2 + .008, '#f5efe5', 0)
  }
  if (f.sign) for (const s of [-1, 1]) k.box(.014, SIGN.up, .014, s * .28, f.h - .01, -T / 2 + .03, wood, .003)
  k.move(f.x + f.w / 2, 0, f.z + f.d / 2, (f.turn ?? 0) * Math.PI / 180)
  return k
}
const KIDS = ['#e8cfc8', '#d2dfd5', '#d5dbe8', '#efe3c4', '#e2d6e6']
/** Kinderzimmer: Wimpelkette, Bilder und runder Teppich. */
function kids(r: RoomDef, k: Kit, high: Kit) {
  k.cyl(.98, .98, .008, r.w * .52, .006, r.d * .62, '#efe6da', 0, 0, 48); k.cyl(.8, .8, .008, r.w * .52, .009, r.d * .62, '#dfe6e2', 0, 0, 48); k.cyl(.5, .5, .008, r.w * .52, .012, r.d * .62, '#efe6da', 0, 0, 48)
  const a = 1.1, b = r.w - .12, n = 13, at = (t: number) => 2.46 - Math.sin(t * Math.PI) * .13
  for (let i = 0; i < n; i++) { const t = (i + .5) / n, x = a + (b - a) * t, y = at(t), s = Math.atan2(at(t + .04) - at(t - .04), (b - a) * .08); high.box((b - a) / n + .01, .008, .006, x, y, .08, '#d8d2c8', 0, 0, s); high.cyl(.066, .001, .13, x, y - .068, .085, KIDS[i % 5]!, 0, 0, 3) }
  // Zwei Bilder über dem Spielzeugregal: Mond und Haus
  const f = r.fixtures?.find(f => f.kind === 'toys'); if (!f) return
  for (const [i, x] of [f.x + .2, f.x + .6].entries()) { high.box(.3, .38, .02, x, 1.24, .075, '#eadcc6', .004); high.box(.26, .34, .006, x, 1.26, .087, i ? '#eef1ec' : '#e9ecf3', 0)
    if (i) { high.box(.12, .1, .004, x, 1.34, .092, KIDS[0]!, 0); high.cyl(.001, .1, .09, x, 1.485, .092, KIDS[3]!, 0, 0, 4); high.box(.03, .055, .004, x, 1.34, .095, '#ffffff', 0) } else { high.cyl(.07, .07, .004, x, 1.44, .092, KIDS[3]!, Math.PI / 2, 0, 24); high.cyl(.06, .06, .004, x + .035, 1.46, .095, '#e9ecf3', Math.PI / 2, 0, 24) } }
}

/** Freie Plätze an der Kleiderstange bekommen leere Bügel. Alles andere bleibt leer, denn Kulisse darf nie wie ein Verkaufsartikel aussehen. */
export function fillers(r: RoomDef, taken: Spot[]): Kit {
  const k = new Kit(), same = (a: Spot, b: Spot) => Math.abs(a.x - b.x) < .02 && Math.abs(a.z - b.z) < .02 && a.top !== undefined && b.top !== undefined
  const fx = fixturesOf(r), home = (s: Spot) => fx.find(f => s.x > f.x && s.x < f.x + f.w && s.z > f.z && s.z < f.z + f.d + .1)
  spotsOf(r).spots.filter(s => s.top !== undefined && !taken.some(t => same(t, s))).forEach((s, n) => {
    const f = home(s); if (!f || n % 3 !== 1) return
    const { x, z } = s, t = f.kind === 'closet' ? f.y + RAIL(f.h) : s.top!
    k.cyl(.004, .004, .07, x, t - .02, z, '#a9b3ba', 0, 0, 6); for (const q of [-1, 1]) k.box(.21, .014, .014, x + q * .095, t - .105, z, '#ede2cd', .003, 0, -q * .35); k.box(.36, .012, .012, x, t - .145, z, '#ede2cd', .003)
  })
  return k
}
/** Setzt Teile auf eine Wand: a läuft an der Wand entlang, off ist der Abstand in den Raum. */
function onWall(r: RoomDef, s: Side) { return (a: number, off: number): [number, number] => s === 'back' ? [a, off] : s === 'front' ? [a, r.d - off] : s === 'left' ? [off, a] : [r.w - off, a] }

export function decorate(r: RoomDef): Decor {
  const lamps: Decor['lamps'] = [], always = new Kit(), high = new Kit(), k = always, fx = fixturesOf(r), first = (...n: string[]) => fx.find(f => n.includes(f.kind))
  const shelf = first('shelf')
  // Vorhänge neben jedem Fenster
  if (r.type === 'living' || r.type === 'bedroom') for (const w of r.window ?? []) {
    const p = onWall(r, w.side), side = w.side === 'left' || w.side === 'right', mid = (w.from + w.to) / 2, rod = w.to - w.from + .5
    { const [x, z] = p(mid, .13); high.cyl(.012, .012, rod, x, 2.33, z, C.steel, side ? Math.PI / 2 : 0, side ? 0 : Math.PI / 2, 8) }
    for (const a0 of [w.from - .2, w.to - .08]) for (let i = 0; i < 5; i++) { const [x, z] = p(Math.max(.05, a0 + i * .07), .12 + (i % 2) * .025); high.cyl(.042, .046, 2.26, x, 1.18, z, i % 2 ? '#f1efe9' : '#e8e5dd', 0, 0, 8) }
  }
  if (r.type === 'living' && r.name) {
    // Zimmerpflanze in der Fensterecke hinten, Kartons vorn links
    plant(k, r.w - .32, 0, .3, 1.25)
    if (shelf) { plant(k, shelf.x + .25, shelf.h, shelf.z + .18, .55) }
    high.cyl(.004, .004, .5, r.w * .5, 2.35, r.d * .55, C.dark, 0, 0, 6); high.cyl(.1, .24, .2, r.w * .5, 2.02, r.d * .55, '#f3eee4')
  }
  if (r.type === 'bedroom') {
    if (r.theme) { /* Ecke gehört dem Spielzeugregal */ } else if (!shelf) plant(k, r.w - .3, 0, .32, 1.05)
    high.cyl(.004, .004, .35, r.w * .5, 2.43, r.d * .5, C.dark, 0, 0, 6); high.cyl(.2, .2, .16, r.w * .5, 2.18, r.d * .5, '#f3eee4')
  }
  if (r.type === 'kitchen') {
    const c = fx.find(f => f.kind === 'counter' && f.bare), stove = first('box'), isle = first('island')
    if (c) {
      // Spüle mit Hahn, Kräutertopf, Schneidebrett
      const x = c.x + c.w * .52, z = c.z + .32; k.box(.62, .012, .42, x, c.h - .002, z, C.steel, .005); k.box(.54, .014, .34, x, c.h - .001, z, '#8e999f', .006)
      k.cyl(.014, .014, .26, x, c.h + .13, c.z + .09, C.steel, 0, 0, 10); k.cyl(.011, .011, .17, x, c.h + .255, c.z + .17, C.steel, Math.PI / 2, 0, 10)
      plant(k, c.x + .14, c.h, c.z + .16, .42)
    }
    // Fliesenspiegel
    const cs = fx.filter(f => f.kind === 'counter'); if (cs.length) { const a = Math.min(...cs.map(f => f.x)), b = Math.max(...cs.map(f => f.x + f.w)); k.box(b - a, .5, .012, (a + b) / 2, .94, .068, '#f7f8f6', 0); for (let i = 1; i < 5; i++) k.box(b - a, .004, .014, (a + b) / 2, .94 + i * .1, .069, '#dfe3e2', 0); for (let x = a + .2; x < b; x += .2) k.box(.004, .5, .014, x, .94, .069, '#dfe3e2', 0) }
    if (stove) { k.box(stove.w - .02, .015, stove.d - .04, stove.x + stove.w / 2, stove.h + .015, stove.z + stove.d / 2, '#6f7a82', .004); for (const [a, b] of [[-.14, -.14], [.14, -.14], [-.14, .14], [.14, .14]] as const) k.cyl(.075, .075, .012, stove.x + stove.w / 2 + a, stove.h + .034, stove.z + stove.d / 2 + b, '#98a2a9') }
    if (isle) for (const t of [.27, .73]) { const x = isle.x + isle.w * t, z = isle.z + isle.d / 2, kit = new Kit(); kit.cyl(.004, .004, .7, x, 2.25, z, C.dark, 0, 0, 6); kit.cyl(.05, .15, .17, x, 1.86, z, C.slate); lamps.push({ kit, x, z }) }
  }
  if (r.type === 'bath') {
    const s = first('sink'), t = first('tub')
    if (s) {
      const x = s.x + s.w / 2, z = s.z + s.d * BASIN; k.cyl(.2, .15, .1, x + .03, s.h + .05, z, C.white); k.cyl(.17, .17, .012, x + .03, s.h + .097, z, '#d5e2e6'); k.cyl(.012, .012, .2, s.x + .08, s.h + .1, z, C.steel, 0, 0, 10); k.cyl(.01, .01, .13, s.x + .14, s.h + .2, z, C.steel, 0, Math.PI / 2, 10)
      const m = s.z + s.d / 2; high.box(.02, .8, s.d * .8, .075, 1.12, m, C.steel, .005); high.box(.01, .76, s.d * .8 - .04, .09, 1.14, m, '#e3eff3', 0)
      // Toilette zwischen Waschtisch und Wanne
      if (t) { const z = t.z > s.z ? (s.z + s.d + t.z) / 2 : (t.z + t.d + s.z) / 2; k.box(.2, .4, .4, .17, .4, z, C.white, .03); k.box(.42, .3, .26, .4, 0, z, '#f4f6f6', .05); k.cyl(.2, .15, .16, .5, .32, z, C.white); k.cyl(.205, .205, .025, .5, .415, z, '#f4f6f6') }
    }
    if (t) { const x = t.x + t.w - .1; k.cyl(.014, .014, .18, x, t.h + .09, t.z + .12, C.steel, 0, 0, 10); k.cyl(.012, .012, .14, x - .06, t.h + .17, t.z + .12, C.steel, 0, Math.PI / 2, 10) }
  }
  if (r.type === 'hall' && r.name) {
    // Kartons oben auf dem Kleiderschrank
  }
  if (r.type === 'balcony') {
    // Blumenkasten am Geländer
    for (const z of [r.d * .42, r.d * .72]) { k.box(.17, .17, .6, r.w - .16, .82, z, C.pot, .02); for (let i = 0; i < 26; i++) { const a = i * 2.4, zz = z - .26 + i * .021, x = r.w - .16 + (i % 3 - 1) * .035, l = .13 + (i * 5 % 4) * .025; k.leaf(l, .013, x, .98, zz, a, .3 + (i % 3) * .15, i % 2 ? C.leaf : C.leaf2); if (i % 4 === 1) k.ball(.017, x + Math.sin(a) * .04, .98 + l * .95, zz + Math.cos(a) * .04, i % 8 === 1 ? '#ecd6d0' : '#f4efe2') } }
    plant(k, .24, 0, Math.min(1.05, r.d * .45), .85)
  }
  if (r.theme === 'kids') kids(r, k, high)
  // Badematte vor der Wanne, dezente Lichterkette auf dem Balkon, Hocker an der Kücheninsel
  if (r.type === 'bath') { const t = first('tub'); if (t) { const z = t.z > 1 ? t.z - .3 : t.z + t.d + .3; k.box(.8, .018, .46, t.x + t.w * .45, .004, z, '#eef0ed', .008); k.box(.7, .02, .36, t.x + t.w * .45, .006, z, '#dfe6e3', .008) } }
  if (r.type === 'balcony') for (let i = 0; i <= 9; i++) { const t = i / 9, y = 2.32 - Math.sin(t * Math.PI) * .2; high.ball(.026, .1 + (r.w - .2) * t, y, .12, '#fbf0cf'); if (i < 9) { const u = (i + 1) / 9, y2 = 2.32 - Math.sin(u * Math.PI) * .2; high.box((r.w - .2) / 9 + .01, .006, .006, .1 + (r.w - .2) * (t + u) / 2, (y + y2) / 2 + .02, .11, C.dark, 0, 0, Math.atan2(y2 - y, (r.w - .2) / 9)) } }
  if (r.type === 'kitchen') { const isle = first('island'); if (isle) for (const t of [.27, .73]) { const x = isle.x + isle.w * t, z = isle.z + isle.d + .2; k.cyl(.16, .15, .05, x, .64, z, '#e0cfb2'); for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) k.box(.025, .62, .025, x + a * .1, 0, z + b * .1, '#cdb592', .004) } }
  if (r.type === 'garage') garage(r, k, high)
  return { always, high, lamps }
}

function garage(r: RoomDef, k: Kit, high: Kit) {
  const fx = fixturesOf(r), t = fx.find(f => f.kind === 'table')
  if (t) {
    // Werkzeugwand über der Werkbank
    const x0 = t.x, w = t.w, y = t.h + .1, h = .5, z = .072; k.box(w, h, .02, x0 + w / 2, y, z, '#e9e2d6', .004)
    for (let i = 0; i < Math.floor(w / .08); i++) for (let j = 0; j < 6; j++) k.box(.008, .008, .003, x0 + .045 + i * .08, y + .045 + j * .08, z + .011, '#cfc5b4', 0)
  }
  // Wandregal über den Fahrrädern, nur von innen zu sehen
  { const z0 = r.d * .3, z1 = r.d * .92, x = r.w - .2; high.box(.32, .03, z1 - z0, x, 1.86, (z0 + z1) / 2, C.wood, .004); for (const z of [z0 + .2, (z0 + z1) / 2, z1 - .2]) { high.box(.26, .02, .025, x + .02, 1.84, z, C.dark, .003); high.box(.02, .2, .025, r.w - .075, 1.66, z, C.dark, .003) }
 }
  // Gummimatte auf dem Boden, Lichtleiste an der Decke
  k.box(2.5, .008, 1.7, r.w * .5, .002, r.d * .62, '#c5cacd', .003); k.box(2.42, .009, 1.62, r.w * .5, .002, r.d * .62, '#ced3d5', .003)
  for (const z of [r.d * .35, r.d * .7]) { high.box(1.5, .05, .12, r.w * .5, 2.53, z, '#ffffff', .01); high.box(1.4, .02, .07, r.w * .5, 2.515, z, '#fffbe9', .005) }
}
