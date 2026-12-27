import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import type { RoomDef, Side } from './types'
import { BASIN, RAIL, fixturesOf, spotsOf, type Fixture } from './fixtures'
import type { Spot } from './placement'

/** Reine Kulisse in ruhigen Farben: nicht anklickbar, nicht zu verkaufen. Zu verkaufen ist nur, was als Foto im Raum steht. */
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
  box(w: number, h: number, d: number, x: number, y: number, z: number, c: string, r = .008, ry = 0, rz = 0) { const q = Math.min(r, w / 2.1, h / 2.1, d / 2.1); this.put(q > .004 ? new RoundedBoxGeometry(w, h, d, 1, q) : new THREE.BoxGeometry(w, h, d), this.at(x, y + h / 2, z, 0, ry, rz), c) }
  /** Mittelpunkt bei x, y, z. */
  cyl(r0: number, r1: number, h: number, x: number, y: number, z: number, c: string, rx = 0, rz = 0, n = 18) { this.put(new THREE.CylinderGeometry(r0, r1, h, n), this.at(x, y, z, rx, 0, rz), c) }
  ball(r: number, x: number, y: number, z: number, c: string, sy = 1) { const m = this.at(x, y, z); m.scale(new THREE.Vector3(1, sy, 1)); this.put(new THREE.IcosahedronGeometry(r, 2), m, c) }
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
function carton(k: Kit, x: number, y: number, z: number, w = .42, h = .32, d = .36, ry = 0) {
  k.box(w, h, d, x, y, z, C.card, .006, ry); k.box(w + .003, .004, .06, x, y + h - .001, z, C.tape, 0, ry); k.box(.06, h * .3, d + .004, x, y + h * .7, z, C.tape, 0, ry)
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

/** Füllt Plätze, an denen gerade nichts zum Verkauf steht: helle Bücher, Kisten, Vasen, im Schrank leere Bügel. So wirkt ein Raum auch mit wenigen Artikeln bewohnt. */
export function fillers(r: RoomDef, taken: Spot[]): Kit {
  const k = new Kit(), same = (a: Spot, b: Spot) => Math.abs(a.x - b.x) < .02 && Math.abs(a.z - b.z) < .02 && (a.top !== undefined && b.top !== undefined || Math.abs(a.y - b.y) < .02)
  const fx = fixturesOf(r), home = (s: Spot) => fx.find(f => s.x > f.x && s.x < f.x + f.w && s.z > f.z && s.z < f.z + f.d + .1), bags = r.type === 'garage' || r.type === 'hall'
  const free = spotsOf(r).spots.filter(s => s.kind !== 'wall' && !taken.some(t => same(t, s)))
  free.forEach((s, n) => {
    const f = home(s); if (!f) return
    const { x, y, z } = s, i = Math.round(x * 7 + y * 11), tone = ['#e3ddd2', '#d5dcdd', '#e4d6cc', '#d3dbd1'][i % 4]!
    if (s.top !== undefined) { if (n % 3 !== 1) return; const t = f.kind === 'closet' ? f.y + RAIL(f.h) : s.top; k.cyl(.004, .004, .07, x, t - .02, z, '#a9b3ba', 0, 0, 6); for (const q of [-1, 1]) k.box(.21, .014, .014, x + q * .095, t - .105, z, '#ede2cd', .003, 0, -q * .35); k.box(.36, .012, .012, x, t - .145, z, '#ede2cd', .003); return }
    if (f.kind === 'table' || f.kind === 'vanity') return
    if (f.kind === 'sink') { k.cyl(.035, .035, .15, x - .1, y + .075, z, '#e9e5dc'); k.cyl(.012, .012, .05, x - .1, y + .17, z, C.steel, 0, 0, 8); plant(k, x + .06, y, z, .38); return }
    if (f.kind === 'shelf' || f.kind === 'closet') {
      if (r.type === 'kitchen') { for (let n = 0; n < 3; n++) k.cyl(.075, .05, .05, x, y + .025 + n * .022, z, n % 2 ? '#e9e5dc' : '#f7f5f0'); return }
      if (bags || r.type === 'bath' || i % 4 === 0) { k.box(.36, .2, .24, x, y, z - .02, tone, .02); k.box(.37, .03, .25, x, y + .19, z - .02, '#f1eee8', .01); return }
      if (i % 4 === 1) for (let n = 0; n < 7; n++) k.box(.03 + n % 2 * .01, .19 + (n * 3 % 4) * .015, .15, x - .13 + n * .042, y, z - .03, ['#cfd6da', '#e6ddd2', '#d9c8bc', '#ccd6cb', '#e2dccb'][(n + i) % 5]!, .003)
      else if (i % 4 === 2) { for (let n = 0; n < 3; n++) k.box(.24 - n * .02, .035, .17, x - .05, y + n * .036, z - .02, ['#d9c8bc', '#cfd6da', '#e6ddd2'][n]!, .004, n * .12); k.ball(.045, x + .13, y + .045, z, tone) }
      else { k.cyl(.035, .055, .15, x - .06, y + .075, z - .02, tone); for (let n = 0; n < 5; n++) k.leaf(.16, .018, x - .06, y + .14, z - .02, n * 1.3, .25 + n % 2 * .2, n % 2 ? C.leaf : C.leaf2); k.box(.13, .17, .02, x + .1, y, z - .05, '#f3efe7', .004) }
      return
    }
    // Große Flächen bleiben überwiegend frei, je Möbel höchstens ein Stück am rechten Ende.
    if (x < f.x + f.w * .7) return
    if (f.kind === 'island' || f.kind === 'counter') { if (f.kind === 'counter') { for (const [a, h] of [[-.1, .2], [.03, .16], [.14, .12]] as const) { k.cyl(.05, .05, h, x + a, y + h / 2, z - .12, '#f0ece3'); k.cyl(.052, .052, .02, x + a, y + h + .01, z - .12, '#d9c4a3') } } else { k.cyl(.16, .09, .08, x, y + .04, z, '#e6ddd2'); for (const [a, b, c] of [[-.05, .02, '#dfe0bb'], [.05, .03, '#e8cdb5'], [0, -.05, '#dbe0c4']] as const) k.ball(.045, x + a, y + .1, z + b, c) } }
    else if (f.kind === 'dresser' || f.kind === 'console') { k.cyl(.05, .07, .2, x, y + .1, z - .03, tone); for (let n = 0; n < 6; n++) k.leaf(.24, .024, x, y + .18, z - .03, n * 1.05, .2 + n % 3 * .13, n % 2 ? C.leaf : C.leaf2) }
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
    if (shelf) { plant(k, shelf.x + .25, shelf.h, shelf.z + .18, .55); for (let i = 0; i < 5; i++) k.box(.035 + (i % 2) * .012, .2 + (i * 3 % 4) * .015, .15, shelf.x + .62 + i * .052, shelf.h, shelf.z + .17, [C.slate, C.pot, C.clay, C.leaf, C.steel][i]!, .003) }
    high.cyl(.004, .004, .5, r.w * .5, 2.35, r.d * .55, C.dark, 0, 0, 6); high.cyl(.1, .24, .2, r.w * .5, 2.02, r.d * .55, '#f3eee4')
  }
  if (r.type === 'bedroom') {
    if (r.theme) { /* Ecke gehört dem Spielzeugregal */ } else if (shelf) { carton(k, shelf.x + .3, shelf.h, shelf.z + .18, .44, .26, .3); carton(k, shelf.x + .78, shelf.h, shelf.z + .18, .36, .2, .28) }
    else plant(k, r.w - .3, 0, .32, 1.05)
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
    if (t) { const x = t.x + t.w - .1; k.cyl(.014, .014, .18, x, t.h + .09, t.z + .12, C.steel, 0, 0, 10); k.cyl(.012, .012, .14, x - .06, t.h + .17, t.z + .12, C.steel, 0, Math.PI / 2, 10); k.box(.42, .09, .26, t.x + .35, t.h, t.z + .16, C.cloth, .03) }
    // Handtuch an der rechten Wand
    const z = r.d * .42; k.cyl(.01, .01, .6, r.w - .11, 1.38, z, C.steel, Math.PI / 2, 0, 8); k.box(.03, .62, .4, r.w - .11, .77, z, '#cfdcd9', .012)
  }
  if (r.type === 'hall' && r.name) {
    // Kartons oben auf dem Kleiderschrank
    const c = first('closet'); if (c) { carton(k, c.x + .35, c.h, c.z + .22, .46, .24, .32); carton(k, c.x + .95, c.h, c.z + .22, .4, .3, .3) }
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
  const fx = fixturesOf(r), t = fx.find(f => f.kind === 'table'), shelf = fx.find(f => f.kind === 'shelf')
  if (shelf) { carton(k, shelf.x + .32, shelf.h, shelf.z + .21, .5, .3, .36); k.box(.52, .24, .34, shelf.x + .92, shelf.h, shelf.z + .2, '#c4ced4', .02); k.box(.55, .035, .37, shelf.x + .92, shelf.h + .235, shelf.z + .2, C.slate, .012) }
  if (t) {
    // Werkzeugwand über der Werkbank
    const x0 = t.x, w = t.w, y = t.h + .1, h = .5, z = .072; k.box(w, h, .02, x0 + w / 2, y, z, '#e9e2d6', .004)
    for (let i = 0; i < Math.floor(w / .08); i++) for (let j = 0; j < 6; j++) k.box(.008, .008, .003, x0 + .045 + i * .08, y + .045 + j * .08, z + .011, '#cfc5b4', 0)
    const f = z + .025, top = y + h - .06, X = (n: number) => x0 + w * n
    // Hammer
    k.box(.026, .27, .02, X(.09), top - .29, f, C.wood, .008); k.box(.12, .042, .034, X(.09), top - .035, f, C.dark, .01)
    // Säge
    k.box(.36, .075, .006, X(.3), top - .075, f, C.steel, 0, 0, -.06); k.box(.1, .12, .022, X(.3) - .2, top - .1, f, C.wood, .02)
    // Schraubendreher
    for (let i = 0; i < 4; i++) { const x = X(.47) + i * .06; k.cyl(.013, .011, .09, x, top - .045, f, i % 2 ? C.slate : C.clay, 0, 0, 10); k.cyl(.004, .004, .1 + i * .012, x, top - .14, f, C.dark, 0, 0, 6) }
    // Schraubenschlüssel nach Größe
    for (let i = 0; i < 5; i++) { const x = X(.68) + i * .055, l = .28 - i * .034; k.box(.015, l, .008, x, top - l, f, C.steel, .003); k.cyl(.019, .019, .009, x, top - l, f, C.steel, Math.PI / 2, 0, 12); k.cyl(.021, .021, .009, x, top - .005, f, C.steel, Math.PI / 2, 0, 12) }
    // Maßband und Klebeband, dazu eine Zange
    k.cyl(.045, .045, .03, X(.3) - .1, y + .1, f, C.clay, Math.PI / 2); k.cyl(.042, .042, .025, X(.3) + .06, y + .1, f, C.pot, Math.PI / 2); k.cyl(.022, .022, .028, X(.3) + .06, y + .1, f, '#e9e2d6', Math.PI / 2)
    k.box(.014, .15, .012, X(.93) - .012, top - .2, f, C.slate, .005, 0, .13); k.box(.014, .15, .012, X(.93) + .012, top - .2, f, C.slate, .005, 0, -.13); k.box(.03, .06, .012, X(.93), top - .07, f, C.dark, .006)
    // Unter der Werkbank: Werkzeugkiste, Farbdosen, Karton
    k.box(.44, .2, .24, x0 + .34, 0, t.z + .26, C.slate, .02); k.box(.45, .03, .25, x0 + .34, .2, t.z + .26, C.dark, .01); k.box(.2, .02, .03, x0 + .34, .25, t.z + .26, C.dark, .008)
    for (const [a, b, c] of [[.74, 0, C.steel], [.94, 0, C.steel], [.84, .2, '#bcc5ca']] as const) { k.cyl(.09, .09, .18, x0 + a, b + .09, t.z + .25, c); k.cyl(.093, .093, .014, x0 + a, b + .185, t.z + .25, C.pot) }
    carton(k, x0 + w - .3, 0, t.z + .26, .42, .34, .36)
  }
  // Besen und Schneeschaufel ohne Schatten auf Artikel: links neben dem Tor in der Ecke
  k.cyl(.012, .012, 1.3, .16, .78, r.d - .3, C.wood, 0, .06, 8); k.box(.08, .14, .32, .21, .02, r.d - .3, C.clay, .02)
  // Wandregal über den Fahrrädern, nur von innen zu sehen
  { const z0 = r.d * .3, z1 = r.d * .92, x = r.w - .2; high.box(.32, .03, z1 - z0, x, 1.86, (z0 + z1) / 2, C.wood, .004); for (const z of [z0 + .2, (z0 + z1) / 2, z1 - .2]) { high.box(.26, .02, .025, x + .02, 1.84, z, C.dark, .003); high.box(.02, .2, .025, r.w - .075, 1.66, z, C.dark, .003) }
    carton(high, x, 1.89, z0 + .32, .3, .26, .42); high.box(.28, .2, .4, x, 1.89, z0 + .85, '#c4ced4', .02); high.box(.3, .03, .42, x, 2.09, z0 + .85, C.slate, .01); high.cyl(.12, .12, .02, x + .05, 2.01, z0 + 1.32, C.dark, 0, Math.PI / 2, 24); high.cyl(.05, .05, .1, x + .05, 1.95, z0 + 1.6, C.pot); carton(high, x, 1.89, z1 - .35, .3, .22, .38) }
  // Gummimatte auf dem Boden, Lichtleiste an der Decke
  k.box(2.5, .008, 1.7, r.w * .5, .002, r.d * .62, '#c5cacd', .003); k.box(2.42, .009, 1.62, r.w * .5, .002, r.d * .62, '#ced3d5', .003)
  for (const z of [r.d * .35, r.d * .7]) { high.box(1.5, .05, .12, r.w * .5, 2.53, z, '#ffffff', .01); high.box(1.4, .02, .07, r.w * .5, 2.515, z, '#fffbe9', .005) }
}
