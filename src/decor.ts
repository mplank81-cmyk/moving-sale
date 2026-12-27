import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import type { RoomDef, Side } from './types'
import { fixturesOf } from './fixtures'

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
    if (shelf) { carton(k, shelf.x + .3, shelf.h, shelf.z + .18, .44, .26, .3); carton(k, shelf.x + .78, shelf.h, shelf.z + .18, .36, .2, .28) }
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
      const x = s.x + s.w / 2, z = s.z + s.d / 2; k.cyl(.2, .15, .1, x + .03, s.h + .05, z, C.white); k.cyl(.17, .17, .012, x + .03, s.h + .097, z, '#d5e2e6'); k.cyl(.012, .012, .2, s.x + .08, s.h + .1, z, C.steel, 0, 0, 10); k.cyl(.01, .01, .13, s.x + .14, s.h + .2, z, C.steel, 0, Math.PI / 2, 10)
      high.box(.02, .8, s.d * .8, .075, 1.12, z, C.steel, .005); high.box(.01, .76, s.d * .8 - .04, .09, 1.14, z, '#e3eff3', 0)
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
    plant(k, .26, 0, .3, 1)
  }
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
