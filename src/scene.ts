import { Glide, gridOf, wayTo, type Grid } from './glide'
import type { Dot, World } from './leader'
import { Crowd, type Stroller } from './crowd'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { ZONES, type Item, type Plan, type RoomDef, type Side } from './types'
import { MOUNT_EDGE, TURN, displaySize, modelOf, shown, type Placed } from './placement'
import { RAIL, WALL_H, WALL_T, fixturesOf, isCosy } from './fixtures'
import { Kit, SIGN, cosy, decorate, fillers, rack } from './decor'
import { SHADE_LOW, SHADE_SIDE, SHADE_TOP, badgeCanvas, castCanvas, grips, loadImage, makeSticker, noteCanvas, openCanvas, priceCanvas, shadeCanvas, type Sticker } from './sticker'

export interface SceneItem { item: Item; url: string; note: string | null }
export interface Callbacks { onItem(id: string): void; onRoom(id: string): void; /** false: Hier gibt es nichts zu öffnen. */ onCloset(room: string, zone?: string): boolean; onLabels(p: Record<string, { x: number; y: number }>): void }
interface Node3 { id: string; room: string; placed: Placed; group: THREE.Group; face: THREE.Group; mesh?: THREE.Mesh; /** 3D-Modell statt Foto: Breite und Tiefe der Standfläche, Drehung. */ solid?: { w: number; d: number; r: number; /** Unterkante des sichtbaren Teils über dem Standpunkt, wenn das Modell an der Wand hängt. */ base?: number }; /** Lädt die kleine Fototextur neu hoch, nachdem das Handy der Seite die Grafik weggenommen hatte. */ retex?: () => void; /** Liegt flach. */ flat?: boolean; sticker?: Sticker; sharp?: boolean; /** Standplatz im Raum. */ home: THREE.Vector3; shade?: THREE.Mesh; size: THREE.Vector2; dead?: boolean; /** Preisschild. */ price?: THREE.Sprite; last: SceneItem }
/** Jede Wand gibt es zweimal: raumhoch für innen und auf Modellhöhe geschnitten für die Übersicht. Keine blendet sich je nach Blickwinkel aus. */
interface Wall { full: THREE.Group; low: THREE.Group }
interface Furniture { room: string; box: Solid; g: THREE.Group; c: THREE.Vector3; w: number; h: number; closet: boolean; /** Bereich des Regals. */ zone?: string; /** Blickrichtung der Vorderseite. */ n?: number }
/** Hindernis im Grundriss: Wand oder hohes Möbel. */
export interface Solid { x0: number; x1: number; z0: number; z1: number }
interface Pose { p: THREE.Vector3; q: THREE.Quaternion; f: number }
interface Closet { doors: { pivot: THREE.Object3D; dir: number; /** So weit geht sie auf. */ max?: number }[]; /** Türen gehen kurz einen Spalt auf. */ peek?: number; open: number; to: number; bare?: boolean }

/** Das Handy schickt nach dem Tippen noch einen Klick an dieselbe Stelle. Dort liegt dann schon die Artikelkarte, und ihr Foto ginge ungewollt auf. */
function oneTap(x: number, y: number) {
  const f = (e: MouseEvent) => { if (Math.hypot(e.clientX - x, e.clientY - y) < 12) { e.stopPropagation(); e.preventDefault() } }
  for (const k of ['mousedown', 'click'] as const) { addEventListener(k, f, true); setTimeout(() => removeEventListener(k, f, true), 350) }
}

export function webgl(): boolean { try { return !!document.createElement('canvas').getContext('webgl2') } catch { return false } }

const COLORS = { living: '#d9e6ec', kitchen: '#f4ead2', bedroom: '#e3dff0', bath: '#d3e9e6', balcony: '#e9efe2', hall: '#ece7e1', garage: '#e9ebe9' } as const
const WOOD = '#d8c3a5', PLAIN = '#f3f5f6', EDGE = '#c9d3da'
/** So nah muss man an einem Regal stehen, damit die Preiszettel seiner kleinen Teile erscheinen. */
const NEAR_TAGS = 2.3
const MAX_AZ = 1.15, UP = new THREE.Vector3(0, 1, 0)
/** Augenhöhe, Abstand zu Wänden, Schnitthöhe der Übersicht, Blickwinkel innen und in der Übersicht. */
const EYE = 1.42, BODY = .22, CUT = 1.5, FOV = 74, /** Halber Blickwinkel in der Breite: weit genug, dass kleine Räume groß wirken. */ SPAN = 52, FOV_OVER = 32, TILT = .62, SHADE_ROWS = 8

/** Echtes Foto, das sich weich über ein nachgebautes Modell legt. */
interface Reveal { n: Node3; mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>; ar: number; k: number; to: number; faded: { m: THREE.Mesh; old: THREE.Material | THREE.Material[]; now: THREE.Material[] }[] }

export class Scene {
  private r: THREE.WebGLRenderer
  private scene = new THREE.Scene()
  private cam = new THREE.PerspectiveCamera(FOV_OVER, 1, .05, 120)
  private ctl: OrbitControls
  private nodes = new Map<string, Node3>()
  private walls: Wall[] = []
  private groups: Record<string, THREE.Group> = {}
  private floors: { id: string; mesh: THREE.Mesh }[] = []
  private closets: Record<string, Closet> = {}
  private furniture: Furniture[] = []
  private solids: Solid[] = []
  /** Grundriss reicht von X0 bis W und von 0 bis D. */
  private X0: number; private W: number; private D: number
  private room: RoomDef | null = null
  private focus: string | null = null
  /** false: Modell von oben. true: Man steht im Raum. */
  private inside = false
  private yaw = 0; private pitch = 0
  /** 0 = Wände auf Schnitthöhe, 1 = raumhoch. */
  private grow = 0
  private tween: { t0: number; ms: number; path: Pose[]; g0: number; g1: number } | null = null
  /** Zu Fuß betreten: Der Wechsel kommt vom Laufen, die Kamera bleibt also, wo sie ist. */
  private here: string | null = null
  /** Beim Betreten direkt vor dieses Möbel stellen. */
  private next: Furniture | null = null
  private touches = new Map<number, { x: number; y: number }>(); private pinch = 0; private gesture = false
  private ring = new THREE.Mesh(new THREE.RingGeometry(.15, .2, 40), new THREE.MeshBasicMaterial({ color: '#1f5fd6', transparent: true, opacity: .8, depthWrite: false }))
  private raf = 0; private last = 0; private dirty = true; private gone = false; private started = false
  private down: { x: number; y: number } | null = null
  private ro: ResizeObserver
  /** Weggescrollt wird nichts gezeichnet. */
  private io: IntersectionObserver; private onScreen = true
  /** Deko, die nur bei raumhohen Wänden zu sehen ist: Lampen, Vorhänge, Spiegel. */
  private lamps: { m: THREE.Mesh; x: number; z: number }[] = []; private highs: THREE.Mesh[] = []; private skirt = new Kit()
  private sold = tex(badgeCanvas('Sold', '#d93a2b')); private pending = tex(badgeCanvas('On hold', '#51657a'))
  private geo = new Map<string, THREE.BufferGeometry>(); private mats = new Map<string, THREE.Material>()
  private calls: Callbacks

  constructor(private host: HTMLElement, private plan: Plan, cb: Callbacks, private reduced: boolean) {
    this.calls = cb
    this.X0 = Math.min(...plan.rooms.map(r => r.x)); this.W = Math.max(...plan.rooms.map(r => r.x + r.w)); this.D = Math.max(...plan.rooms.map(r => r.z + r.d))
    this.r = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' })
    this.r.setPixelRatio(Math.min(devicePixelRatio, 2))
    this.r.shadowMap.enabled = true; this.r.shadowMap.type = THREE.PCFShadowMap; this.r.shadowMap.autoUpdate = false; this.r.shadowMap.needsUpdate = true
    const el = this.r.domElement
    // Handys nehmen der Seite im Hintergrund manchmal die Grafik weg. Danach alles neu zeichnen, auch die Schatten.
    el.addEventListener('webglcontextrestored', () => { this.r.shadowMap.needsUpdate = true; for (const n of this.nodes.values()) n.retex?.(); this.wake() })
    el.tabIndex = 0; el.setAttribute('role', 'application')
    el.setAttribute('aria-label', '3D view of the apartment. Arrow keys turn and walk, plus and minus move closer or away. Every item is also in the list below.')
    host.appendChild(el)
    this.scene.add(new THREE.HemisphereLight('#ffffff', '#e4e0da', 2.4))
    const sun = new THREE.DirectionalLight('#fff4e4', 1.6), mx = (this.X0 + this.W) / 2, R = Math.max(this.W - this.X0, this.D) * .75
    sun.position.set(mx + 5, 14, this.D / 2 + 8); sun.target.position.set(mx, 0, this.D / 2)
    sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.radius = 5; sun.shadow.bias = -.0006; sun.shadow.normalBias = .03
    Object.assign(sun.shadow.camera, { left: -R, right: R, top: R, bottom: -R, near: 1, far: 40 })
    this.scene.add(sun, sun.target)
    for (const room of plan.rooms) this.build(room)
    this.frontDoor()
    { const m = this.skirt.mesh(); if (m) { m.castShadow = false; this.scene.add(m) } }
    this.ctl = new OrbitControls(this.cam, el)
    Object.assign(this.ctl, { enableDamping: !reduced, dampingFactor: .1, minDistance: 4, maxDistance: 70, minPolarAngle: .05, maxPolarAngle: 1.15, minAzimuthAngle: -MAX_AZ, maxAzimuthAngle: MAX_AZ, rotateSpeed: .7, zoomSpeed: .9 })
    el.style.touchAction = 'pan-y' // Senkrecht wischen scrollt die Seite, seitlich dreht den Raum.
    this.ctl.addEventListener('change', this.wake); this.ctl.addEventListener('start', () => { if (!this.inside) this.tween = null })
    this.ring.rotation.x = -Math.PI / 2; this.ring.position.y = .03; this.ring.visible = false; this.ring.renderOrder = 2; this.scene.add(this.ring)
    el.addEventListener('pointerdown', this.onDown); el.addEventListener('pointercancel', this.onCancel); el.addEventListener('wheel', this.onWheel, { passive: false })
    el.addEventListener('pointerup', this.onUp); el.addEventListener('pointermove', this.onMove)
    el.addEventListener('pointerleave', () => { this.ring.visible = false; this.wake() })
    el.addEventListener('keydown', this.onKey)
    this.ro = new ResizeObserver(() => this.resize()); this.ro.observe(host)
    this.io = new IntersectionObserver(e => { this.onScreen = e.at(-1)!.isIntersecting }); this.io.observe(host)
    this.crowd = new Crowd(this.scene, { spot: (s, taken) => this.standFor(s, taken), way: (a, b) => wayTo(this.paths(), a, b) ?? [a, b], door: this.porch ? { x: this.porch.x + .5, z: this.porch.z } : null }, reduced, this.wake)
    this.resize(); this.loop(performance.now())
  }

  /* ---------- Bauen ---------- */
  private mat(c: string) { let m = this.mats.get(c); if (!m) this.mats.set(c, m = new THREE.MeshLambertMaterial({ color: c })); return m }
  private box(p: THREE.Object3D, w: number, h: number, d: number, x: number, y: number, z: number, c: string, r = .02, shadow = true) {
    const rr = Math.min(r, w / 2.01, h / 2.01, d / 2.01), k = [w, h, d, rr].map(n => n.toFixed(3)).join()
    let g = this.geo.get(k)
    if (!g) this.geo.set(k, g = rr > .004 ? new RoundedBoxGeometry(w, h, d, 2, rr) : new THREE.BoxGeometry(w, h, d))
    const m = new THREE.Mesh(g, this.mat(c)); m.position.set(x, y + h / 2, z); m.castShadow = shadow; m.receiveShadow = true
    p.add(m); return m
  }

  private build(r: RoomDef) {
    const g = new THREE.Group(); g.position.set(r.x, 0, r.z); this.scene.add(g)
    this.box(this.scene as unknown as THREE.Object3D, r.w + .16, .22, r.d + .16, r.x + r.w / 2, -.24, r.z + r.d / 2, '#ffffff', .03)
    const t = r.type === 'bath' || r.type === 'kitchen' ? tiles() : r.type === 'garage' ? concrete() : planks(r.type === 'balcony' ? '#c9b79c' : '#e6d3b8')
    t.repeat.set(r.w / 2.6, r.d / 2.6)
    const f = new THREE.Mesh(new THREE.PlaneGeometry(r.w, r.d), new THREE.MeshLambertMaterial({ map: t }))
    f.rotation.x = -Math.PI / 2; f.position.set(r.x + r.w / 2, .001, r.z + r.d / 2); f.receiveShadow = true
    this.scene.add(f); this.floors.push({ id: r.id, mesh: f })
    const fx = new THREE.Group(); g.add(fx); this.groups[r.id] = fx
    if ((r.type === 'living' && r.name) || (r.type === 'bedroom' && !r.theme)) {
      for (const [k, c] of [[1, '#d3c6b2'], [.9, '#ebe3d6']] as const) {
        const rug = new THREE.Mesh(new THREE.PlaneGeometry(r.w * .62 * k + .1 * (1 - k), r.d * .42 * k), this.mat(c)); rug.rotation.x = -Math.PI / 2; rug.position.set(r.w / 2, .006 + (1 - k) * .05, r.d * .64); rug.receiveShadow = true; fx.add(rug)
      }
    }
    for (const s of ['back', 'front', 'left', 'right'] as const) if (!r.open?.includes(s)) this.wall(r, s)
    // Die Decke ist nur von unten zu sehen, von oben schaut man hindurch.
    if (r.type !== 'balcony') { const c = new THREE.Mesh(new THREE.PlaneGeometry(r.w, r.d), new THREE.MeshBasicMaterial({ color: '#f7f6f2' })); c.rotation.x = Math.PI / 2; c.position.set(r.x + r.w / 2, WALL_H, r.z + r.d / 2); this.scene.add(c) }
    const rootFx = fx, deco = decorate(r)
    for (const [n, s] of (r.signs ?? []).entries()) {
      const m = this.sign(s.text, s.sub, n + 2), off = WALL_T + .012, y = s.y ?? 1.7
      if (s.side === 'back') m.position.set(s.at, y, off); else if (s.side === 'left') { m.position.set(off, y, s.at); m.rotation.y = Math.PI / 2 } else if (s.side === 'right') { m.position.set(r.w - off, y, s.at); m.rotation.y = -Math.PI / 2 } else { m.position.set(s.at, y, r.d - off); m.rotation.y = Math.PI }
      g.add(m); if (y + SIGN.h / 2 > CUT) this.highs.push(m)
    }
    { const a = deco.always.mesh(), h = deco.high.mesh(); if (a) g.add(a); if (h) { h.castShadow = false; g.add(h); this.highs.push(h) }
      for (const l of deco.lamps) { const m = l.kit.mesh(); if (m) { m.castShadow = false; g.add(m); this.lamps.push({ m, x: r.x + l.x, z: r.z + l.z }) } } }
    for (const x of fixturesOf(r)) {
      const fx = new THREE.Group(); rootFx.add(fx)
      const y0 = x.kind === 'closet' ? x.y : 0
      this.furniture.push({ room: r.id, box: { x0: r.x + x.x, x1: r.x + x.x + x.w, z0: r.z + x.z, z1: r.z + x.z + x.d }, g: fx, c: new THREE.Vector3(r.x + x.x + x.w / 2, y0 + x.h / 2, r.z + x.z + x.d / 2), w: x.kind === 'rack' && (x.turn ?? 0) % 180 ? x.d : x.w, h: x.h, closet: x.kind === 'closet' || x.kind === 'rack' || (x.kind === 'shelf' && !fixturesOf(r).some(f => f.kind === 'closet')), ...(x.kind === 'rack' ? { zone: x.zone, n: (x.turn ?? 0) * Math.PI / 180 } : {}) })
      if (y0 + x.h > 1.2 && y0 < 1) this.solids.push({ x0: r.x + x.x, x1: r.x + x.x + x.w, z0: r.z + x.z, z1: r.z + x.z + x.d })
      const cx = x.x + x.w / 2, cz = x.z + x.d / 2
      if (x.kind === 'closet') this.closet(r, fx, x)
      else if (isCosy(x)) fx.add(cosy(x).mesh()!)
      else if (x.kind === 'rack') {
        fx.add(rack(x).mesh()!)
        const z = x.zone ? ZONES[x.zone] : undefined
        if (x.sign && z) { const a = (x.turn ?? 0) * Math.PI / 180, T = (x.turn ?? 0) % 180 ? x.w : x.d, m = this.sign(z.name, z.sub, Object.keys(ZONES).indexOf(x.zone!)); m.position.set(cx + Math.sin(a) * (-T / 2 + .012), x.h + SIGN.up, cz + Math.cos(a) * (-T / 2 + .012)); m.rotation.y = a; rootFx.add(m) }
      }
      else if (x.kind === 'shelf') {
        for (const s of [-1, 1]) this.box(fx, .04, x.h, x.d, cx + s * (x.w / 2 - .02), 0, cz, PLAIN, .006)
        for (const y of [...x.levels, x.h - .03]) this.box(fx, x.w - .05, .028, x.d, cx, y - .01, cz, WOOD, .005)
      } else if (x.kind === 'counter') {
        this.box(fx, x.w, .84, x.d - .04, cx, .03, cz, PLAIN); this.box(fx, x.w + .03, .05, x.d + .03, cx, x.h - .05, cz, WOOD, .015)
        for (let i = 0, n = Math.round(x.w / .6); i < n; i++) { this.box(fx, x.w / n - .04, .72, .02, x.x + (i + .5) / n * x.w, .1, x.z + x.d - .02, '#ffffff', .01); this.box(fx, .2, .02, .03, x.x + (i + .5) / n * x.w, .74, x.z + x.d + .002, EDGE, .008, false) }
      } else if (x.kind === 'fridge') { this.box(fx, x.w, x.h, x.d, cx, .02, cz, '#e3e9ed', .04); this.box(fx, x.w - .04, .01, .02, cx, 1.2, x.z + x.d, '#aebbc4', 0); for (const y of [.8, 1.28]) this.box(fx, .025, .3, .04, x.x + .1, y, x.z + x.d + .02, '#aebbc4', .01) }
      else if (x.kind === 'tub') { this.box(fx, x.w, x.h, x.d, cx, .01, cz, '#ffffff', .06); this.box(fx, x.w - .18, .02, x.d - .18, cx, x.h - .005, cz, '#c8dbe3', .06, false) }
      else if (x.kind === 'box') { this.box(fx, x.w, x.h, x.d, cx, .02, cz, '#eef2f4', .04); const m = new THREE.Mesh(new THREE.CircleGeometry(Math.min(x.w, x.h) * .28, 24), this.mat('#8fa1ae')); m.position.set(cx, x.h * .5, x.z + x.d + .012); fx.add(m) }
      else {
        const legs = x.kind === 'table' || x.kind === 'console'
        this.box(fx, x.w, legs ? .06 : x.h - .06, x.d, cx, legs ? x.h - .06 : .06, cz, legs ? WOOD : PLAIN)
        if (legs) for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) this.box(fx, .04, x.h - .05, .04, cx + a * (x.w / 2 - .06), 0, cz + b * (x.d / 2 - .06), WOOD, .01)
        else for (let i = 0; i < 2; i++) this.box(fx, x.w - .06, (x.h - .16) / 2, .02, cx, .1 + i * ((x.h - .16) / 2 + .02), x.z + x.d, '#ffffff', .01)
        if (x.kind === 'vanity') { const m = new THREE.Mesh(new THREE.PlaneGeometry(x.w * .8, .8), new THREE.MeshBasicMaterial({ color: '#eef8fb' })); m.position.set(cx, 1.65, .07); fx.add(m) }
      }
    }
  }

  /** Kleines Schild mit Text, in den hellen Farben der Kulisse. Nicht anklickbar. */
  private sign(text: string, sub: string | undefined, n: number) {
    const c = document.createElement('canvas'); c.width = 600; c.height = 190
    const t = tex(c), draw = () => {
      const g = c.getContext('2d')!; g.clearRect(0, 0, 600, 190); g.fillStyle = ['#f6dcd4', '#d9ead9', '#dbe3f3', '#f6ecc9', '#e9dcee'][n % 5]!; g.beginPath(); g.roundRect(4, 4, 592, 182, 26); g.fill(); g.strokeStyle = '#ffffff'; g.lineWidth = 8; g.stroke()
      g.fillStyle = '#33414f'; g.textAlign = 'center'; g.textBaseline = 'middle'
      let size = sub ? 62 : 88; do { g.font = `700 ${size}px "Bricolage Grotesque Variable", "Figtree Variable", system-ui, sans-serif`; size -= 3 } while (g.measureText(text).width > 540 && size > 24)
      g.fillText(text, 300, sub ? 76 : 98); if (sub) { g.font = '500 32px "Figtree Variable", system-ui, sans-serif'; g.fillStyle = '#5b6875'; g.fillText(sub, 300, 138) }
      t.needsUpdate = true; this.wake()
    }
    draw(); void document.fonts?.load('700 60px "Bricolage Grotesque Variable"').then(() => { if (!this.gone) draw() }).catch(() => undefined)
    return new THREE.Mesh(new THREE.PlaneGeometry(SIGN.w, SIGN.h), new THREE.MeshBasicMaterial({ map: t, transparent: true, toneMapped: false, side: THREE.DoubleSide }))
  }

  private wall(r: RoomDef, side: Side) {
    const horiz = side === 'back' || side === 'front', len = horiz ? r.w : r.d, T = WALL_T
    const rail = r.type === 'balcony' && side !== 'back', H = rail ? 1.05 : WALL_H, c = rail ? '#dfe6ea' : COLORS[r.type]
    const at = side === 'back' ? r.z : side === 'front' ? r.z + r.d : side === 'left' ? r.x : r.x + r.w
    const inner = side === 'back' || side === 'left' ? T / 2 : -T / 2
    const full = new THREE.Group(), low = new THREE.Group()
    const seg = (a: number, b: number, y: number, h: number, col = c, t = T, off = 0) => {
      if (b - a < .02) return
      part(full, a, b, y, h, col, t, off)
      // Fußleiste
      if (!rail && !y && h > .7 && col === c) { if (horiz) this.skirt.box(b - a, .08, t + .024, r.x + (a + b) / 2, 0, at + inner, '#fbfbf9', 0); else this.skirt.box(t + .024, .08, b - a, at + inner, 0, r.z + (a + b) / 2, '#fbfbf9', 0) }
      const k = Math.min(h, CUT - y); if (k > .01) part(low, a, b, y, k, col, t, off)
      // Helle Schnittkante oben auf dem Modell
      if (!rail && y < CUT && y + h > CUT) part(low, a, b, CUT, .035, '#ffffff', t + .012, off)
    }
    const part = (g: THREE.Group, a: number, b: number, y: number, h: number, col: string, t: number, off: number) => {
      if (horiz) this.box(g, b - a, h, t, r.x + (a + b) / 2, y, at + inner + off, col, 0, false)
      else this.box(g, t, h, b - a, at + inner + off, y, r.z + (a + b) / 2, col, 0, false)
    }
    const holes = [
      ...(r.doors ?? []).filter(d => d.side === side).map(d => ({ a: d.at - (d.w ?? .9) / 2, b: d.at + (d.w ?? .9) / 2, y0: 0, y1: 2.05, win: false })),
      ...(r.window ?? []).filter(w => w.side === side).map(w => ({ a: w.from, b: w.to, y0: .8, y1: 2.2, win: true })),
      ...(r.gate?.side === side ? [{ a: r.gate.from, b: r.gate.to, y0: 0, y1: 2.15, win: false }] : []),
      ...(r.front?.side === side ? [{ a: r.front.from, b: r.front.to, y0: 0, y1: 2.05, win: false }] : []),
    ].sort((p, q) => p.a - q.a)
    // Türen sind frei, alles andere ist beim Laufen ein Hindernis.
    const block = (a: number, b: number) => { if (b - a > .02) this.solids.push(horiz ? { x0: r.x + a, x1: r.x + b, z0: at - T, z1: at + T } : { x0: at - T, x1: at + T, z0: r.z + a, z1: r.z + b }) }
    { let k = 0; for (const d of holes) if (!d.y0 && ![r.gate, r.front].some(g => g?.side === side && d.a === g.from)) { block(k, d.a); k = d.b } block(k, len) }
    let from = 0
    if (rail) { for (let k = 0; k <= len; k += .16) seg(Math.max(0, k - .012), Math.min(len, k + .012), 0, H, '#aebbc4', .025); seg(0, len, H, .05, '#8b9aa6', .06) }
    else {
      for (const h of holes) {
        seg(from, h.a, 0, H); seg(h.a, h.b, h.y1, H - h.y1); if (h.y0) seg(h.a, h.b, 0, h.y0)
        if (h.win) { for (const [a, b] of [[h.a, h.a + .05], [h.b - .05, h.b], [(h.a + h.b) / 2 - .02, (h.a + h.b) / 2 + .02]] as const) seg(a, b, h.y0, h.y1 - h.y0, '#ffffff', .08); seg(h.a, h.b, h.y0, .05, '#ffffff', .1); seg(h.a, h.b, h.y1 - .05, .05, '#ffffff', .08) }
        from = h.b
      }
      // Garagentor aus waagerechten Lamellen
      if (r.gate?.side === side) for (let k = 0; k < 6; k++) seg(r.gate.from + .02, r.gate.to - .02, k * .358, .335, k % 2 ? '#f7f9fa' : '#eef2f4', .035)
      seg(from, len, 0, H); seg(0, len, H, .04, '#ffffff', T + .01)
    }
    this.scene.add(full, low); this.walls.push({ full, low })
  }

  /** Eingangstür mit Fußmatte und kleinem Vorplatz. */
  private frontDoor() {
    const rs = this.plan.rooms.filter(r => r.front?.side === 'left'); if (!rs.length) return
    const x = rs[0]!.x, z0 = Math.min(...rs.map(r => r.z + r.front!.from)), z1 = Math.max(...rs.map(r => r.z + r.front!.to)), w = z1 - z0 - .06, mid = (z0 + z1) / 2, doors: Closet['doors'] = []
    const out = new THREE.Group(); this.scene.add(out)
    this.box(out, 1.5, .1, 2.2, x - .83, -.12, mid - .35, '#e4e0d8', .03, false); this.box(out, .5, .02, .78, x - .42, -.02, mid, '#c7a77b', .01, false); this.box(out, .42, .006, .7, x - .42, 0, mid, '#d8bd95', 0, false)
    for (const [z, k] of [[z0 - .95, 1], [z1 + .3, .8]] as const) {
      this.box(out, .3, .3 * k, .3, x - .3, -.02, z, '#c9785a', .03, false)
      for (const [a, b, c, r] of [[0, .2, 0, .2], [.06, .42, .05, .16], [-.05, .6, -.03, .11]] as const) { const m = new THREE.Mesh(new THREE.SphereGeometry(r * k, 14, 10), this.mat('#7fa886')); m.position.set(x - .3 + a, (.2 + b) * k, z + c); out.add(m) }
    }
    // Einheitliche Fassade mit hellem Türrahmen und Lampe, nur von außen zu sehen.
    const face = this.walls[0]!.full, a = z0 - 3.4, b = z1 + 3.4, F = '#fff8ee', fx = x - .05
    for (const [p, q, y, h] of [[a, z0, 0, WALL_H], [z1, b, 0, WALL_H], [z0, z1, 2.05, WALL_H - 2.05]] as const) this.box(face, .05, h, q - p, fx, y, (p + q) / 2, F, 0, false)
    this.box(face, .09, .16, b - a, fx, WALL_H, (a + b) / 2, '#ffffff', .01, false)
    for (const z of [z0 - .04, z1 + .04]) this.box(face, .1, 2.13, .1, fx - .02, 0, z, '#ffffff', .01, false)
    this.box(face, .1, .1, z1 - z0 + .18, fx - .02, 2.05, mid, '#ffffff', .01, false)
    this.box(face, .1, .26, .13, fx - .06, 1.62, z0 - .36, '#3a4650', .02, false); this.box(face, .11, .16, .09, fx - .065, 1.67, z0 - .36, '#ffe9a8', .02, false)
    for (const [g, h] of [[this.walls[0]!.full, 2.02], [this.walls[0]!.low, CUT]] as const) {
      const pivot = new THREE.Group(); pivot.position.set(x + .05, 0, z1 - .03); g.add(pivot); doors.push({ pivot, dir: 1, max: 1.5 })
      this.box(pivot, .05, h, w, 0, .01, -w / 2, '#2f6f73', .008, false)
      if (h > 1) for (const [y, k] of [[.25, .62], [1.05, .75]] as const) this.box(pivot, .062, k, w - .24, 0, y, -w / 2, '#3b8085', .01, false)
      if (h > .95) for (const s of [-1, 1]) this.box(pivot, .06, .035, .13, s * .045, .98, -w + .12, '#f0c94a', .01, false)
    }
    this.closets['@front'] = { doors, open: 0, to: 0 }; this.porch = new THREE.Vector3(x, 0, mid)
  }
  private porch: THREE.Vector3 | null = null
  /** Zur Eingangstür hin, Tür auf und hinein. false: Unterwegs hat jemand etwas anderes gewählt. */
  async welcome(): Promise<boolean> {
    const p = this.porch, door = this.closets['@front']; if (!p || !door || this.room) return !this.room
    if (this.reduced) return true
    const wait = (ms: number) => new Promise<void>(r => setTimeout(r, ms)), done = () => new Promise<void>(r => { const f = () => { if (this.gone || this.room || !this.tween) r(); else requestAnimationFrame(f) }; f() }), on = () => !this.gone && !this.room
    const far = this.stance(p.x - 3.1, p.z - .3, -Math.PI / 2 + .02, -.1)
    this.fly(far, 2300); await done(); await wait(350); if (!on()) return false
    this.setCloset('@front', true); await wait(650); if (!on()) return false
    if (this.touring) { this.glideTo(this.stance(p.x + 1.9, p.z - .25, -Math.PI / 2 + .2, -.08)); while (on() && this.rest > 1) await wait(30); return on() }
    this.fly(this.stance(p.x + 1.9, p.z - .25, -Math.PI / 2 + .2, -.08), 1500, true, true); await done()
    return on()
  }

  private closet(r: RoomDef, p: THREE.Group, o: { x: number; z: number; w: number; d: number; h: number; y: number; levels: number[]; rail?: boolean; bare?: boolean }) {
    const g = new THREE.Group(); g.position.set(o.x + o.w / 2, o.y, o.z); p.add(g)
    const { w, h, d } = o
    void (this.box(g, .03, h, d, -w / 2 + .015, 0, d / 2, PLAIN, .005), this.box(g, .03, h, d, w / 2 - .015, 0, d / 2, PLAIN, .005), this.box(g, w, .035, d, 0, h - .02, d / 2, PLAIN, .006), this.box(g, w, .035, d, 0, 0, d / 2, PLAIN, .006))
    this.box(g, w - .05, h - .04, .015, 0, .02, .01, WOOD, 0)
    for (const y of o.levels) this.box(g, w - .06, .02, d - .08, 0, y, d / 2 - .02, WOOD, 0)
    if (o.rail) { const b = new THREE.Mesh(new THREE.CylinderGeometry(.013, .013, w - .05, 10), new THREE.MeshLambertMaterial({ color: '#8d979d' })); b.rotation.z = Math.PI / 2; b.position.set(0, RAIL(h), d * .45); g.add(b) }
    if (o.bare) { this.closets[r.id] = { doors: [], open: 1, to: 1, bare: true }; return }
    const doors = [1, -1].map(dir => {
      const pivot = new THREE.Group(); pivot.position.set(-dir * (w / 2 - .005), 0, d); g.add(pivot)
      const dw = w / 2 - .01
      void (this.box(pivot, dw, h - .02, .03, dir * dw / 2, .01, .016, '#ffffff', .01), this.box(pivot, .025, .14, .04, dir * (dw - .05), h / 2 - .07, .05, '#1f5fd6', .01))
      return { pivot, dir }
    })
    this.closets[r.id] = { doors, open: 0, to: 0 }
  }

  /* ---------- Zustand ---------- */
  setRoom(id: string | null) {
    const r = this.plan.rooms.find(x => x.id === id) ?? null
    if (this.started && r === this.room) return
    const first = !this.started, walked = !!r && this.here === r.id, f = this.next?.room === r?.id ? this.next : null
    this.started = true; this.room = r; this.focus = null; this.here = this.next = null; this.ring.visible = false
    if (f && r) this.approach(f); else if (!walked) this.home(first)
    this.doors()
  }
  setItems(list: { room: string; placed: Placed[] }[], data: (i: Item) => SceneItem) {
    const keep = new Set<string>(); this.tagZ = null
    for (const { room, placed } of list) for (const p of placed) {
      const d = data(p.item), key = [p.item.id, room, d.url, p.spot.x.toFixed(2), p.spot.y.toFixed(2), p.spot.z.toFixed(2)].join('|')
      keep.add(key)
      const n = this.nodes.get(key) ?? this.add(key, room, p, d)
      this.tag(n, d)
    }
    for (const [k, n] of this.nodes) if (!keep.has(k)) { this.drop(n); this.nodes.delete(k) }
    for (const { room, placed } of list) {
      const def = this.plan.rooms.find(r => r.id === room)!, used = placed.map(p => p.spot).filter(s => s.kind === 'surface' || s.kind === 'closet'), key = used.map(s => `${s.x.toFixed(2)},${s.y.toFixed(2)},${s.z.toFixed(2)}`).sort().join('|'), old = this.fill.get(room)
      if (old?.key === key) continue
      if (old?.mesh) { old.mesh.removeFromParent(); free(old.mesh) }
      const mesh = fillers(def, used).mesh(); if (mesh) { mesh.position.set(def.x, 0, def.z); mesh.castShadow = false; this.scene.add(mesh) }
      this.fill.set(room, { key, mesh })
    }
    if (this.fresh && this.nodes.size) { this.fresh = false; if (this.inside && !this.focus) this.home(true) }
    this.doors(); this.wake()
  }
  private fresh = true
  /** Helle Kleinigkeiten auf Plätzen ohne Artikel, je Raum. */
  private fill = new Map<string, { key: string; mesh: THREE.Mesh | null }>()
  setCloset(room: string, open: boolean) { const c = this.closets[room]; if (!c || c.bare) return; c.to = open ? 1 : 0; if (this.reduced) c.open = c.to; this.doors(); this.wake() }
  hasCloset(room: string) { return !!this.closets[room] }
  focusCloset(room: string, zone?: string) { if (this.touring) this.focus = null; const all = this.furniture.filter(x => x.closet && x.room === room), f = (zone ? all.find(x => x.zone === zone) : undefined) ?? all[0]; if (!f) return; if (this.room?.id === room) this.approach(f); else this.next = f }
  private approach(f: Furniture) { this.fly(this.view(f.c, f.w, Math.max(f.h, f.zone ? 1.3 : 0), false, undefined, f.n, 2, 1.2)) }
  focusItem(id: string | null) {
    this.focus = id
    const n = id ? [...this.nodes.values()].find(x => x.id === id) : undefined
    if (n) { this.fly((n.solid && this.askew(n)) || this.view(this.center(n), n.size.x, n.size.y, n.placed.spot.kind === 'floor', n, n.solid?.r ?? n.placed.spot.n)); this.sharpen(n); this.eased = null; if (!this.touring && !this.reduced) this.ebb = { n, t: 0 } }
    // Artikel geschlossen: stehen bleiben und wieder geradeaus schauen, nicht zurückspringen.
    else if (this.inside && !this.tween) this.fly(this.stance(this.cam.position.x, this.cam.position.z, this.yaw), 350)
    else if (this.started && !this.inside) this.home()
    this.doors(); this.wake()
  }
  /** Nach dem Herangehen geht die Kamera von selbst wieder ein Stück zurück, damit niemand herauszoomen muss. t: seit wann sie steht. */
  private ebb: { n: Node3; t: number } | null = null; private eased: string | null = null
  /** Der Artikel wurde neu gezeichnet. Wer schon zurückgegangen ist, bleibt stehen. */
  private refocus(n: Node3) { if (this.eased === n.id) { this.sharpen(n); this.doors(); this.wake() } else this.focusItem(n.id) }
  private stepBack(n: Node3) {
    const c = this.center(n), at = this.cam.position, dx = at.x - c.x, dz = at.z - c.z, l = Math.hypot(dx, dz) || 1, d0 = at.distanceTo(c), half = Math.tan(THREE.MathUtils.degToRad(this.cam.fov / 2))
    const walls = this.solids.filter(w => !(c.x > w.x0 && c.x < w.x1 && c.z > w.z0 && c.z < w.z1))
    let p = at.clone()
    for (const [m, a] of [1.5, 1.2, .9, .6, .3].flatMap(m => [0, .3, -.3, .6, -.6].map(a => [m, a] as const))) {
      // Geradeaus zurück oder etwas zur Seite, je nachdem, wo Platz ist.
      const g = Math.atan2(dx, dz) + a, x = c.x + Math.sin(g) * (l + m), z = c.z + Math.cos(g) * (l + m)
      if (!this.standable(x, z) || this.inFurniture(x, z) || walls.some(w => crosses(w, c.x, c.z, x, z)) || this.between(n, x, z).length) continue
      p = new THREE.Vector3(x, THREE.MathUtils.lerp(at.y, Math.max(at.y, 1.45), Math.min(1, m)), z); break
    }
    // Der Artikel ist danach gut halb so groß wie ganz nah. Ist hinten kein Platz, hilft ein weiterer Blickwinkel.
    const f = THREE.MathUtils.clamp(THREE.MathUtils.radToDeg(2 * Math.atan(half * 1.8 * d0 / p.distanceTo(c))), 45, 80)
    this.fly(look(p, c, f), 1200); this.eased = n.id; this.doors()
  }
  /** Modelle sieht man leicht schräg und etwas von oben an, dann wirken sie räumlich. null: Dort ist kein Platz zum Stehen. */
  private askew(n: Node3): Pose | null {
    const c = this.center(n), s = n.solid!, big = Math.max(s.w, s.d, n.size.y), asp = this.cam.aspect, tv = Math.tan(THREE.MathUtils.degToRad(25)), dist = Math.max(.75, big * 1.45 / 2 / tv / Math.min(1, asp * 1.1))
    const walls = this.solids.filter(w => !(c.x > w.x0 && c.x < w.x1 && c.z > w.z0 && c.z < w.z1)), up = n.flat ? .75 : .32
    for (const k of [1, .85, .7, .55, .45]) for (const a of [.5, -.5, .3, -.3, .8, -.8]) {
      const d = dist * k, x = c.x + Math.sin(s.r + a) * d, z = c.z + Math.cos(s.r + a) * d
      if (!this.standable(x, z) || this.inFurniture(x, z) || walls.some(w => crosses(w, c.x, c.z, x, z)) || this.between(n, x, z).length) continue
      const p = new THREE.Vector3(x, Math.min(2.2, c.y + d * up + .1), z)
      return look(p, c, THREE.MathUtils.clamp(THREE.MathUtils.radToDeg(2 * Math.atan(big * 1.5 / 2 / Math.min(1, asp) / p.distanceTo(c))), 24, 80))
    }
    return null
  }
  /** Worauf ein Artikel steht: anderer Artikel (n:…), Möbel (f:…) oder null für Boden und Wand. */
  private under(n: Node3) {
    if (n.placed.spot.kind === 'wall' || n.home.y < .05) return null
    const { x, z } = n.home, on = [...this.nodes.values()].find(o => { if (o === n || !o.solid || o.home.y > .05) return false; const c = Math.cos(o.solid.r), s = Math.sin(o.solid.r), a = x - o.home.x, b = z - o.home.z; return Math.abs(a * c - b * s) < o.solid.w / 2 + .02 && Math.abs(a * s + b * c) < o.solid.d / 2 + .02 })
    if (on) return `n:${on.id}`
    const f = this.furniture.findIndex(q => x > q.box.x0 - .02 && x < q.box.x1 + .02 && z > q.box.z0 - .02 && z < q.box.z1 + .02); return f < 0 ? null : `f:${f}`
  }
  /**
   * Artikel, die aus dieser Kamera gerade zu sehen sind, der angetippte zuerst. Danach, was auf demselben Möbel oder direkt daneben steht, dann nach Entfernung.
   * Nur derselbe Raum, nichts Verkauftes, nichts hinter Wänden oder Möbeln und nichts, was nur als Rest ohne Preisschild am Rand hereinragt.
   */
  inSight(id: string): string[] {
    const t = [...this.nodes.values()].find(x => x.id === id); if (!t) return [id]
    this.cam.updateMatrixWorld(); this.scene.updateMatrixWorld(true)
    const eye = this.cam.position, W = this.host.clientWidth, H = this.host.clientHeight, room = this.main(t.room), right = new THREE.Vector3(1, 0, 0).applyQuaternion(this.cam.quaternion), shows = (o: THREE.Object3D | null): boolean => !o || (o.visible && shows(o.parent))
    // Fotos, Schilder und Schatten sind durchsichtig und verdecken nichts.
    const solid: THREE.Mesh[] = []; this.scene.traverseVisible(o => { if (o instanceof THREE.Mesh && !([] as THREE.Material[]).concat(o.material as THREE.Material).every(m => m.transparent)) solid.push(o) })
    const wide = (n: Node3) => (n.solid ? Math.max(n.solid.w, n.solid.d) : n.size.x), ray = new THREE.Raycaster(); ray.camera = this.cam
    const seen = (n: Node3) => {
      const c = this.center(n), w = wide(n), h = n.size.y, own = (o: THREE.Object3D | null): boolean => !!o && (o === n.group || own(o.parent)), at = (a: number, b: number) => c.clone().addScaledVector(right, a * w).add(new THREE.Vector3(0, b * h, 0))
      if (c.clone().applyMatrix4(this.cam.matrixWorldInverse).z > -.15) return false
      const p = this.project(at(-.5, .5)), q = this.project(at(.5, -.5)), x0 = Math.min(p.x, q.x), x1 = Math.max(p.x, q.x), y0 = Math.min(p.y, q.y), y1 = Math.max(p.y, q.y), iw = Math.min(x1, W) - Math.max(x0, 0), ih = Math.min(y1, H) - Math.max(y0, 0)
      const tag = n.price?.visible ? this.project(n.price.getWorldPosition(new THREE.Vector3())) : null, tagged = !!tag && tag.x > 8 && tag.x < W - 8 && tag.y > 8 && tag.y < H - 8
      if (iw < 6 || ih < 4 || !tagged && iw * ih < .35 * (x1 - x0) * (y1 - y0) && iw * ih < .08 * W * H) return false
      return [[0, 0], [0, .35], [-.35, .1], [.35, .1], [0, -.35]].some(([a, b]) => {
        const to = at(a!, b!), v = this.project(to.clone()); if (v.x < 0 || v.x > W || v.y < 0 || v.y > H) return false
        const d = to.sub(eye), L = d.length(); ray.set(eye, d.normalize()); ray.near = .05; ray.far = L
        const hit = ray.intersectObjects(solid, false)[0]; return !hit || own(hit.object) || hit.distance > L - Math.min(.25, Math.max(w, h) * .5)
      })
    }
    const base = this.under(t), gap = (n: Node3) => Math.hypot(n.home.x - t.home.x, n.home.z - t.home.z) - (wide(n) + wide(t)) / 2, near = (n: Node3) => { const b = this.under(n); return (base !== null && (b === base || base === `n:${n.id}`)) || b === `n:${t.id}` || gap(n) < .3 ? 0 : 1 }, far = (n: Node3) => this.center(n).distanceTo(this.center(t))
    return [t, ...[...this.nodes.values()].filter(n => n !== t && n.id !== id && n.mesh && this.main(n.room) === room && n.placed.item.status !== 'sold' && shows(n.group) && seen(n)).map(n => ({ n, a: near(n), d: far(n) })).sort((x, y) => x.a - y.a || x.d - y.d).map(x => x.n)].map(n => n.id)
  }
  /** Für die Prüfung aller Artikel: Ist der Artikel nach dem Antippen ganz im Bild und frei zu sehen? */
  seen(id: string) {
    const n = [...this.nodes.values()].find(x => x.id === id); if (!n?.mesh) return null
    this.cam.updateMatrixWorld(); this.scene.updateMatrixWorld(true)
    const c = this.center(n), eye = this.cam.position, w = n.solid ? Math.max(n.solid.w, n.solid.d) : n.size.x, own = (o: THREE.Object3D | null): boolean => !!o && (o === n.group || own(o.parent)), shown = (o: THREE.Object3D | null): boolean => !o || (o.visible && shown(o.parent))
    const pts = [c, ...[-1, 1].flatMap(a => [-1, 1].map(b => c.clone().add(new THREE.Vector3(a * w * .35, b * n.size.y * .35, 0))))], inView = pts.every(p => { const v = p.clone().project(this.cam); return v.z < 1 && Math.abs(v.x) < 1 && Math.abs(v.y) < 1 })
    const to = c.clone().sub(eye), L = to.length(), ray = Object.assign(new THREE.Raycaster(eye, to.normalize(), .05, L + 1), { camera: this.cam }), hits = ray.intersectObjects(this.scene.children, true).filter(h => h.object instanceof THREE.Mesh && shown(h.object) && !(h.object.material as THREE.Material).transparent)
    const first = hits[0], free = !first || own(first.object) || first.distance > L - Math.max(w, n.size.y) * .6
    return { inView, free, by: free ? '' : first!.object.parent?.type ?? '', dist: Math.round(L * 100) / 100, visible: n.group.visible }
  }
  private center(n: Node3) { const c = n.home.clone(); if (n.placed.spot.kind !== 'wall') c.y += n.size.y / 2; return c }
  /** Der ausgewählte Artikel bekommt das Foto in voller Schärfe, die übrigen bleiben klein und schnell. */
  private sharpen(n: Node3) {
    if (n.sharp || !n.mesh || n.solid) return
    n.sharp = true
    void loadImage(n.last.url).then(img => {
      if (n.dead || this.gone || Math.max(img.naturalWidth, img.naturalHeight) <= 420) return
      const m = n.mesh!.material as THREE.MeshBasicMaterial, old = m.map
      const t = tex(makeSticker(img, n.placed.item.mode, 1100).canvas); t.anisotropy = 8; m.map = t; old?.dispose(); this.wake()
    }).catch(() => { n.sharp = false })
  }
  home(instant = false) { const r = this.room; if (r) this.fly(this.entrance(r), instant ? 0 : 900); else { this.setCloset('@front', false); this.fly(this.overview(), instant ? 0 : 900, false) } }

  /* ---------- Kamera ---------- */
  /** Das ganze Modell passt gerade ins Bild. */
  private overview(): Pose {
    const c = new THREE.Vector3((this.X0 + this.W) / 2, 0, this.D / 2), dir = new THREE.Vector3().setFromSphericalCoords(1, TILT, 0), cam = new THREE.PerspectiveCamera(FOV_OVER, this.cam.aspect, .1, 200)
    this.ctl.target.copy(c)
    let d = 8
    for (; d < 68; d += .4) {
      cam.position.copy(c).addScaledVector(dir, d); cam.lookAt(c); cam.updateMatrixWorld()
      if ([this.X0, this.W].every(x => [0, this.D].every(z => [0, CUT].every(y => { const v = new THREE.Vector3(x, y, z).project(cam); return Math.abs(v.x) < .94 && v.y > -.94 && v.y < .9 })))) break
    }
    return look(c.clone().addScaledVector(dir, d), c, FOV_OVER)
  }
  /** Aufrecht stehen und in eine Richtung schauen. */
  private stance(x: number, z: number, yaw: number, pitch = -.1): Pose { return { p: new THREE.Vector3(x, EYE, z), q: new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, yaw, 0, 'YXZ')), f: this.fov() } }
  /** Auf breiten Bildschirmen enger, sonst verzerrt es an den Rändern. */
  private fov() { return Math.min(FOV, 2 * THREE.MathUtils.radToDeg(Math.atan(Math.tan(THREE.MathUtils.degToRad(SPAN)) / this.cam.aspect))) }
  /**
   * Startblick eines Raums: der Platz, von dem aus möglichst viele Artikel ganz und von vorn zu sehen sind, frei von Knöpfen und Hinweisen.
   * Möbel zählen ein wenig mit, damit auch ein Raum mit wenigen oder keinen Artikeln einladend aussieht.
   */
  private entrance(r: RoomDef): Pose {
    // Begehbarer Schrank: gerade davor stehen, das ganze Regal im Blick.
    if (r.view) { const v = this.cam.aspect < 1 && r.view.tall ? r.view.tall : r.view; return this.stance(r.x + v.x, r.z + v.z, THREE.MathUtils.degToRad(v.yaw), THREE.MathUtils.degToRad(v.pitch ?? -9)) }
    const niche = r.type === 'hall' && this.furniture.find(f => f.room === r.id && f.closet)
    if (niche) return this.view(niche.c, niche.w, niche.h, false, undefined, undefined, 2, 1.2)
    interface Thing { x: number; y: number; z: number; w: number; h: number; /** Blickrichtung, falls es nicht frei steht. */ n: number | null; k: number; floor: boolean; /** Möbel. */ prop?: boolean; /** So weit dreht es sich zum Betrachter. */ lim: number }
    const own = [...this.nodes.values()].filter(n => n.room === r.id && n.placed.spot.kind !== 'closet'), star = own.find(n => n.placed.item.mount && n.placed.spot.kind === 'wall')
    const things: Thing[] = own.map(n => {
      const s = n.placed.spot, i = n.placed.item, floor = s.kind === 'floor', { w, h } = s === star?.placed.spot ? { w: s.maxW + MOUNT_EDGE * 2, h: s.maxH + MOUNT_EDGE * 2 } : shown(i, s)
      return { x: n.home.x, y: n.home.y + (s.kind === 'wall' ? 0 : h / 2), z: n.home.z, w, h, n: n.solid ? n.solid.r : s.n ?? (floor ? null : 0), floor, lim: s.kind === 'wall' || n.solid ? 0 : floor ? TURN : .6, k: star && Math.hypot(n.home.x - star.home.x, n.home.z - star.home.z) < 1 ? 4 : i.status === 'sold' ? .5 : 1 }
    })
    const inRoom = this.furniture.filter(f => f.room === r.id && f.c.x > r.x && f.c.x < r.x + r.w), low = inRoom.filter(f => f.c.y - f.h / 2 < .5)
    if (!star) for (const f of inRoom) things.push({ x: f.c.x, y: f.c.y, z: f.c.z, w: f.w, h: f.h, n: f.c.z < r.z + r.d / 2 ? 0 : null, k: (own.length > 3 ? .15 : .4) * (f.w > 1.8 ? 1.8 : 1), floor: false, prop: true, lim: 0 })
    if (!things.length) return this.stance(r.x + r.w / 2, r.z + r.d * .8, 0, -.16)
    const W = this.host.clientWidth || 1, H = this.host.clientHeight || 1, sum = things.reduce((n, t) => n + t.k, 0), mx = things.reduce((n, t) => n + t.x * t.k, 0) / sum, mz = things.reduce((n, t) => n + t.z * t.k, 0) / sum
    const right = 1 - 144 / W, corner = -1 + 250 / H, top = 1 - 96 / H, foot = -1 + ([...this.nodes.values()].some(n => n.room === r.id && n.placed.item.place === 'closet') ? 150 : 20) / H, wide = this.fov(), fovs = this.cam.aspect > 1.2 ? [wide, Math.min(FOV, wide * 1.12)] : [wide]
    const walls = this.solids, backs = [.35, .7, 1.1, r.d * .3, r.d * .5, ...(r.open?.includes('front') && r.d < 3 ? [-.3, -.6, -.9] : [])]
    let best: { s: number; pose: Pose } | null = null
    for (const u of [.5, 0, 1, .25, .75]) for (const back of backs) {
      const x = r.x + .4 + u * (r.w - .8), z = r.z + r.d - back
      if (!this.standable(x, z) || low.some(f => { const b = f.box; return x > b.x0 - .15 && x < b.x1 + .15 && z > b.z0 - .15 && z < b.z1 + .15 })) continue
      const clear = things.map(t => !walls.some(s => !(t.x > s.x0 - .02 && t.x < s.x1 + .02 && t.z > s.z0 - .02 && t.z < s.z1 + .02) && crosses(s, t.x, t.z, x, z)))
      // Steht etwas Niedriges davor, zählt der Artikel weniger: Sofa, Bett oder ein anderer Bodenartikel.
      const free = things.map(t => { const d = Math.hypot(t.x - x, t.z - z), a = Math.atan2(t.x - x, t.z - z), foot = t.y - t.h / 2
        const hid = low.some(f => foot < f.h - .1 && !(t.x > f.box.x0 && t.x < f.box.x1 && t.z > f.box.z0 && t.z < f.box.z1) && crosses(f.box, t.x, t.z, x, z)) || things.some(o => { if (!o.floor || o === t) return false; const e = Math.hypot(o.x - x, o.z - z), b = Math.abs(Math.atan2(o.x - x, o.z - z) - a); return e < d - .2 && Math.min(b, 2 * Math.PI - b) < o.w / 2 / e + t.w / 4 / d && (o.h - EYE) / e > (foot - EYE) / d })
        return hid ? .35 : 1 })
      // Abstand halten: Man soll in den Raum schauen, nicht vor dem ersten Möbel stehen.
      const aim = Math.atan2(x - mx, z - mz), near = things.reduce((n, t) => n + (t.floor && Math.hypot(t.x - x, t.z - z) < 1.1 ? 1.5 : 0) + (t.prop && !own.length ? 0 : Math.max(0, 2.1 - Math.hypot(t.x - x, t.z - z)) * .7 * Math.min(1, t.k)), 0) + back * .25
      for (const off of [0, -.22, .22, -.45, .45]) for (const pitch of [-.04, -.14, -.24, -.34]) for (const f of fovs) {
        const yaw = aim + off, cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch), tv = Math.tan(THREE.MathUtils.degToRad(f / 2)), th = tv * this.cam.aspect
        let s = -near - Math.abs(off) * .3 - Math.abs(pitch + .14) * .8 - (f - wide) * .055
        // Nicht mit der Nase vor einer Wand stehen.
        for (const a of [-.4, 0, .4]) if (walls.some(w => crosses(w, x, z, x - Math.sin(yaw + a) * 1.3, z - Math.cos(yaw + a) * 1.3))) s -= a ? .5 : 1.2
        things.forEach((t, i) => {
          if (!clear[i]) return
          const dx = t.x - x, dz = t.z - z, d = Math.hypot(dx, dz) || 1, to = Math.atan2(-dx, -dz), turn = t.n === null ? 0 : Math.atan2(Math.sin(to - t.n), Math.cos(to - t.n)), face = t.n === null ? to : t.n + THREE.MathUtils.clamp(turn, -t.lim, t.lim), ax = Math.cos(face) * t.w / 2, az = -Math.sin(face) * t.w / 2; let seen = 0, cut = 0, bits = 0
          for (const o of [-1, 0, 1]) for (const v of [-1, 0, 1]) {
            const px = dx + ax * o, pz = dz + az * o, py = t.y + v * t.h / 2 - EYE, fw = -px * sy - pz * cy, e = fw * cp + py * sp
            if (e < .1) continue
            const sx = (px * cy - pz * sy) / e / th, sh = (py * cp - fw * sp) / e / tv
            if (Math.abs(sx) < .96 && sh > -.97 && sh < 1) { bits++; if (!o || !v) continue; if (sh > top || (sh < foot && !t.prop) || (sx > right && sh < corner)) cut++; else seen++ }
          }
          const front = t.n === null ? 1 : Math.max(0, (Math.sin(t.n) * -dx + Math.cos(t.n) * -dz) / d)
          s += t.k * free[i]! * (seen === 4 ? (.4 + .6 * front) * 1.2 : seen + cut === 4 ? .35 * front : 0)
          // Angeschnittenes stört, auch wenn es schon verkauft ist.
          if (bits && seen + cut < 4) s -= t.prop ? .06 : .9
        })
        if (!best || s > best.s) best = { s, pose: { ...this.stance(x, z, yaw, pitch), f } }
      }
    }
    return best?.pose ?? this.stance(r.x + r.w / 2, r.z + r.d * .7, 0, -.16)
  }
  /** Davorstellen: ganz im Bild, nie hinter einer Wand und möglichst nichts dazwischen. */
  private view(c: THREE.Vector3, w: number, h: number, floor: boolean, self?: Node3, n?: number, /** Wie wichtig gerade davor ist, bei Schränken wegen der offenen Türen. */ straight = .45, /** Luft drumherum. */ air = 1.5): Pose {
    const tv = Math.tan(THREE.MathUtils.degToRad(Math.min(this.cam.aspect > 1 ? 56 : 62, this.fov()) / 2)), asp = this.cam.aspect, want = Math.max(h * air / 2 / tv, w * air / 2 / tv / asp, floor ? 1.5 : 1.1)
    const walls = this.solids.filter(s => !(c.x > s.x0 && c.x < s.x1 && c.z > s.z0 && c.z < s.z1)), room = this.furniture.length ? this.roomAt(c.x, c.z) : null
    let best: { cost: number; x: number; z: number; d: number } | null = null
    for (const k of [1.15, 1, .85, .7, .55, .42]) for (const a of floor && n === undefined ? [0, .4, -.4, .8, -.8, 1.25, -1.25, 1.9, -1.9, 2.6, -2.6, Math.PI] : [0, .3, -.3, .6, -.6]) {
      const d = want * k, x = c.x + Math.sin(a + (n ?? 0)) * d, z = c.z + Math.cos(a + (n ?? 0)) * d
      if (!this.standable(x, z) || (self && this.inFurniture(x, z)) || walls.some(s => crosses(s, c.x, c.z, x, z))) continue
      const cost = Math.abs(1.05 - k) * 3 + Math.abs(a) * straight + (self ? this.between(self, x, z).length * .7 : 0) + (this.roomAt(x, z) === room ? 0 : .3)
      if (!best || cost < best.cost) best = { cost, x, z, d }
    }
    const b = best ?? { x: c.x + Math.sin(n ?? 0) * .7, z: c.z + Math.cos(n ?? 0) * .7, d: .7 }
    // Schräg von oben fotografierte Dinge auch von oben ansehen, sonst hängt ihr hinteres Ende in der Luft.
    const lift = floor && self?.sticker ? Math.max(0, ...self.sticker.feet.map(f => f.y)) * h : 0
    const p = new THREE.Vector3(b.x, Math.max(THREE.MathUtils.clamp(c.y + b.d * (self?.placed.item.mount ? .03 : .2), .55, 1.7), Math.min(1.5, .55 + lift * 2.8)), b.z), need = 2 * Math.atan(Math.max(h * air, w * air / asp) / 2 / p.distanceTo(c))
    return look(p, c, THREE.MathUtils.clamp(THREE.MathUtils.radToDeg(need), 24, 92))
  }
  /** Bodenartikel, die zwischen Standpunkt und Artikel stehen. */
  private between(f: Node3, x: number, z: number) {
    const a = f.home, L = Math.hypot(x - a.x, z - a.z) || 1, ux = (x - a.x) / L, uz = (z - a.z) / L
    return [...this.nodes.values()].filter(n => { if (n === f || n.placed.spot.kind !== 'floor') return false; const p = n.home, t = (p.x - a.x) * ux + (p.z - a.z) * uz; return t > .08 && t < L + .1 && Math.abs((p.x - a.x) * uz - (p.z - a.z) * ux) < (n.size.x + f.size.x) / 2 * (1 - t / L * .5) })
  }
  /** Steht man hier in einem Sofa, Bett oder Regal? Die Kamera darf dort nicht hin, sonst sieht man nur das Möbel von innen. */
  private inFurniture(x: number, z: number) { return this.furniture.some(f => f.c.y - f.h / 2 < 1 && x > f.box.x0 - .12 && x < f.box.x1 + .12 && z > f.box.z0 - .12 && z < f.box.z1 + .12) }
  private roomAt(x: number, z: number, tol = 0) { const r = this.plan.rooms.find(r => x >= r.x - tol && x <= r.x + r.w + tol && z >= r.z - tol && z <= r.z + r.d + tol); return r ? this.main(r.id) : null }
  /** Nischen und Flure zählen zu ihrem Raum. Räume ohne Namen kann man nicht betreten. */
  private main(id: string) { const r = this.plan.rooms.find(x => x.id === id)!; return r.partOf ?? (r.name ? r.id : null) }
  private standable(x: number, z: number) { return !!this.roomAt(x, z, .06) && !this.solids.some(s => Math.hypot(x - THREE.MathUtils.clamp(x, s.x0, s.x1), z - THREE.MathUtils.clamp(z, s.z0, s.z1)) < BODY) }
  /** Schritt für Schritt vorwärts oder zurück, an Wänden entlang statt hindurch. */
  private stepped(m: number) {
    let { x, z } = this.cam.position
    const n = Math.max(1, Math.ceil(Math.abs(m) / .08)), dx = -Math.sin(this.yaw) * m / n, dz = -Math.cos(this.yaw) * m / n
    for (let i = 0; i < n; i++) if (this.standable(x + dx, z + dz)) { x += dx; z += dz } else if (this.standable(x + dx, z)) x += dx; else if (this.standable(x, z + dz)) z += dz; else break
    return { x, z }
  }
  private walk(m: number) {
    if (this.tween) return
    const { x, z } = this.stepped(m), p = this.cam.position, f = this.fov(), k = Math.min(1, Math.abs(m) * 2)
    p.set(x, p.y + (EYE - p.y) * k, z); this.cam.fov += (f - this.cam.fov) * k; this.cam.updateProjectionMatrix(); this.arrive(x, z); this.wake()
  }
  /** Ein freier Punkt auf dem Boden, den man sieht, ist auch geradlinig erreichbar. */
  private goTo(x: number, z: number) {
    const p = this.cam.position, L = Math.hypot(x - p.x, z - p.z); let d = L
    while (d > 0 && !this.standable(p.x + (x - p.x) * d / L, p.z + (z - p.z) * d / L)) d -= .08
    if (d <= .05) return
    const tx = p.x + (x - p.x) * d / L, tz = p.z + (z - p.z) * d / L
    this.fly(this.stance(tx, tz, this.yaw), 350 + Math.min(4, d) * 200); this.arrive(tx, tz)
  }
  private arrive(x: number, z: number) { const id = this.roomAt(x, z, .06); if (id && id !== this.room?.id && id !== this.here) { this.here = id; this.calls.onRoom(id) } }
  zoom(f: number) {
    this.ebb = null
    if (this.inside) { const { x, z } = this.stepped(f < 1 ? .7 : -.7); this.fly(this.stance(x, z, this.yaw), 260); this.arrive(x, z); return }
    const s = this.sph(); s.radius = THREE.MathUtils.clamp(s.radius * f, 4, 70); this.orbit(s)
  }
  turn(az: number, pol = 0) {
    if (this.inside) { this.yaw -= az; this.aim(); return }
    const s = this.sph(); s.theta = THREE.MathUtils.clamp(s.theta + az, -MAX_AZ, MAX_AZ); s.phi = THREE.MathUtils.clamp(s.phi + pol, .05, 1.15); this.orbit(s)
  }
  private orbit(s: THREE.Spherical) { this.fly(look(new THREE.Vector3().setFromSpherical(s).add(this.ctl.target), this.ctl.target, FOV_OVER), 200, false) }
  private aim() { this.pitch = THREE.MathUtils.clamp(this.pitch, -1.1, .9); this.cam.quaternion.setFromEuler(new THREE.Euler(this.pitch, this.yaw, 0, 'YXZ')); this.wake() }
  private sph() { return new THREE.Spherical().setFromVector3(this.cam.position.clone().sub(this.ctl.target)) }

  private doors() {
    for (const c of Object.values(this.closets)) for (const d of c.doors) d.pivot.rotation.y = -d.dir * Math.max((c.peek ?? 0) * .16, (1 - Math.pow(1 - c.open, 3)) * (d.max ?? 1.95))
    const f = this.focus ? [...this.nodes.values()].find(n => n.id === this.focus) : undefined, at = this.glide?.end ?? this.tween?.path.at(-1)?.p ?? this.cam.position
    // Nur was direkt vor dem ausgewählten Artikel steht, tritt solange zur Seite.
    const gone = new Set(f && this.inside ? this.between(f, at.x, at.z) : [])
    for (const n of this.nodes.values()) n.group.visible = !gone.has(n) && (n.placed.spot.kind !== 'closet' || (this.closets[n.room]?.open ?? 1) > .12)
  }

  /* ---------- Artikel ---------- */
  private add(key: string, room: string, p: Placed, d: SceneItem): Node3 {
    const def = this.plan.rooms.find(r => r.id === room)!, group = new THREE.Group(), face = new THREE.Group()
    group.position.set(def.x + p.spot.x, p.spot.y, def.z + p.spot.z); group.add(face); this.scene.add(group); if (p.spot.kind === 'wall') face.rotation.y = p.spot.n ?? 0
    const n: Node3 = { id: p.item.id, room, placed: p, group, face, home: group.position.clone(), size: new THREE.Vector2(.4, .4), last: d }
    this.nodes.set(key, n)
    const model = modelOf(p.item)
    if (model) {
      // Echtes Modell: steht fest, dreht sich nicht mit und wirft Schatten. Nur das Schild dreht sich zum Betrachter.
      const kit = new Kit(), r = p.spot.r ?? p.spot.n ?? 0; model.build(kit)
      const m = kit.mesh()!; m.rotation.y = r; group.add(m)
      n.mesh = m; n.solid = { w: model.w, d: model.d, r, base: model.base }; n.size.set(p.spot.fixed ? p.spot.maxW : Math.max(model.w, model.d), model.h)
      this.r.shadowMap.needsUpdate = true; this.tag(n, d); this.wake()
      // Gibt es eine gerade Vorderansicht, liegt sie als Bild auf der Vorderseite des Modells.
      if (p.item.front) void loadImage(`./front/${p.item.id}.webp`).then(img => {
        if (n.dead || this.gone) return
        const c = document.createElement('canvas'), s = Math.min(1, 768 / Math.max(img.naturalWidth, img.naturalHeight)); c.width = Math.round(img.naturalWidth * s); c.height = Math.round(img.naturalHeight * s); c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height)
        const f = new THREE.Mesh(new THREE.PlaneGeometry(model.w, model.h), new THREE.MeshBasicMaterial({ map: tex(c), alphaTest: .5, toneMapped: false })); f.position.set(0, model.h / 2, model.d / 2 + .004); m.add(f); this.wake()
      }).catch(() => undefined)
      return n
    }
    void twice(d.url).then(async img => {
      if (n.dead || this.gone) return
      // Quader und Liegendes: erst die kleine Textur holen, dann bauen. So ist nie eine schwarze oder leere Fläche zu sehen.
      const map = p.item.model === 'flat' || (p.item.model === 'box' && p.item.mode === 'card') ? await smallTex(img) : null
      if (map && (n.dead || this.gone)) { map.dispose(); return }
      // Nach dem Hochladen ist das verkleinerte Bild freigegeben. Nimmt das Handy der Seite die Grafik weg, wird die Textur aus dem Foto neu gebaut.
      if (map) { let now = map; n.retex = () => void smallTex(img).then(nt => { if (n.dead || this.gone) { nt.dispose(); return } n.group.traverse(o => { if (o instanceof THREE.Mesh) for (const m of (Array.isArray(o.material) ? o.material : [o.material]) as THREE.MeshBasicMaterial[]) if (m.map === now) m.map = nt }); now.dispose(); now = nt; this.wake() }) }
      if (map && p.item.model === 'flat') {
        // Liegt flach wie in echt: Tablett, Blech, Backform. Das von oben aufgenommene Foto ist die Oberseite, darunter die echte Dicke.
        const ar = img.naturalWidth / img.naturalHeight, D = p.item.h, W = D * ar, t = p.item.deep ?? .03, r = p.spot.r ?? 0, hold = new THREE.Group(); hold.rotation.y = r; group.add(hold)
        const cut = p.item.mode === 'cutout'
        let top!: THREE.Mesh
        if (cut) {
          // Freigestellt: mehrere Lagen übereinander ergeben den Rand, die unteren etwas dunkler.
          const N = 5
          for (let k = 0; k < N; k++) { const m = new THREE.Mesh(new THREE.PlaneGeometry(W, D), new THREE.MeshBasicMaterial({ map, alphaTest: .5, toneMapped: false, color: k === N - 1 ? '#ffffff' : '#b9b6b0' })); m.rotation.x = -Math.PI / 2; m.position.y = .002 + t * k / (N - 1); m.castShadow = k === N - 1; hold.add(m); top = m }
        } else {
          const geo = new THREE.BoxGeometry(W, t, D); geo.clearGroups(); geo.addGroup(0, 12, 0); geo.addGroup(12, 6, 1); geo.addGroup(18, 18, 0)
          top = new THREE.Mesh(geo, [new THREE.MeshLambertMaterial({ color: '#d9d5cd' }), new THREE.MeshBasicMaterial({ map, toneMapped: false })]); top.position.y = t / 2; top.castShadow = true; hold.add(top)
        }
        n.mesh = top; n.solid = { w: W, d: D, r }; n.flat = true; n.size.set(Math.max(W, D), Math.max(t, .06)); this.r.shadowMap.needsUpdate = true
        this.tag(n, n.last); if (this.focus === n.id) this.refocus(n); this.wake(); return
      }
      if (map) { // Freigestellte Fotos bleiben Ausschnitte, ein Quader passt nur zu einem rechteckigen Foto.
        // Echter Quader mit dem Foto auf der Vorderseite: Schachtel, Buch, Puzzle. Steht fest und lehnt sich leicht an.
        const ar = img.naturalWidth / img.naturalHeight, want = displaySize({ h: p.item.h, ar }, p.spot.maxW, p.spot.maxH), k = want.h / p.item.h, deep = Math.min((p.item.deep ?? (p.item.kind === 'book' ? .02 : .05)) * k, .16), r = p.spot.r ?? p.spot.n ?? 0
        // Seiten in der mittleren Farbe des Fotorands, etwas heller.
        const side = new THREE.MeshLambertMaterial({ color: edgeColor(img) })
        const front = new THREE.MeshBasicMaterial({ map, toneMapped: false }), lean = deep < .045 * k ? .13 : 0
        // Drei Gruppen statt sechs: Seiten, Vorderseite, Rückseite. Das spart auf dem Handy Zeichenaufrufe.
        const geo = new THREE.BoxGeometry(want.w, want.h, deep); geo.clearGroups(); geo.addGroup(0, 24, 0); geo.addGroup(24, 6, 1); geo.addGroup(30, 6, 0)
        const m = new THREE.Mesh(geo, [side, front]); m.castShadow = true
        const hold = new THREE.Group(); hold.rotation.y = r; m.rotation.x = -lean; m.position.set(0, want.h / 2 * Math.cos(lean) + deep / 2 * Math.sin(lean), -want.h / 2 * Math.sin(lean)); hold.add(m); group.add(hold)
        n.mesh = m; n.solid = { w: want.w, d: deep, r }; n.size.set(want.w, want.h); this.r.shadowMap.needsUpdate = true
        this.tag(n, n.last); if (this.focus === n.id) this.refocus(n); this.wake(); return
      }
      const st = makeSticker(img, p.item.mode, 420), want = displaySize({ h: p.item.mount && p.spot.kind === 'wall' ? p.spot.maxH : p.item.h, ar: st.aspect }, p.spot.maxW, p.spot.maxH), floor = p.spot.kind === 'floor'
      const m = new THREE.Mesh(new THREE.PlaneGeometry(want.w, want.h), new THREE.MeshBasicMaterial({ map: tex(st.canvas), alphaTest: .5, toneMapped: false, side: THREE.DoubleSide }))
      m.position.y = p.spot.kind === 'wall' ? 0 : want.h * (.5 - st.pad)
      n.mesh = m; n.sticker = st; n.size.set(want.w, want.h); face.add(m)
      if (p.spot.kind !== 'wall' && p.spot.top === undefined) {
        const b = new THREE.Mesh(new THREE.PlaneGeometry(1, 1, 1, SHADE_ROWS), new THREE.MeshBasicMaterial({ map: tex(shadeCanvas(st.feet, st.aspect)), transparent: true, depthWrite: false, side: THREE.DoubleSide })); b.position.y = floor ? .016 : .006; b.renderOrder = 1; b.frustumCulled = false; face.add(b); n.shade = b
        // Schräg fotografierte Dinge brauchen hinten Platz, damit auch das hintere Rad noch auf dem Boden steht.
        if (p.spot.n !== undefined && floor) { const y = Math.max(0, ...st.feet.map(f => f.y)) * want.h, more = Math.min(.75, Math.max(0, 2.4 * y / (EYE - y) - want.w / 2 * Math.sin(TURN))); n.home.x += Math.sin(p.spot.n) * more; n.home.z += Math.cos(p.spot.n) * more; group.position.copy(n.home) }
      }
      if (p.item.mount && p.spot.kind === 'wall') this.mount(n, img, st)
      this.tag(n, n.last); if (this.focus === n.id) this.refocus(n); else if (this.focus) this.doors()
      this.wake()
    }).catch(() => { /* Artikel bleibt über die Liste erreichbar */ })
    return n
  }
  /** Holzwand, Halterung und Schatten hinter einem hängenden Artikel. Gehört zum Artikel und verschwindet mit ihm. */
  private mount(n: Node3, img: HTMLImageElement, st: Sticker) {
    const { x: w, y: h } = n.size, iw = w * (1 - 2 * st.pad / st.aspect), ih = h * (1 - 2 * st.pad), back = WALL_T - n.placed.spot.z, kit = new Kit(), W = w + MOUNT_EDGE * 2, H = h + MOUNT_EDGE * 2, N = Math.round(H / .19)
    kit.box(W - .02, H - .02, .012, 0, -H / 2 + .01, back + .006, '#a98f69', 0)
    for (let i = 0; i < N; i++) kit.box(W, H / N - .007, .02, 0, -H / 2 + i * H / N, back + .02, ['#dcc6a2', '#d3bb95', '#d8c19b'][i * 2 % 3]!, .004)
    // Zwei Arme greifen unter den Artikel und ragen ein kleines Stück davor heraus.
    for (const g of grips(img)) { const x = g.x * iw, y = g.y * ih - st.pad * h * .7; kit.box(.06, .17, .016, x, y - .11, back + .036, '#4a5560', .005); kit.box(.034, .03, .05 - back, x, y - .03, (back + .05) / 2, '#4a5560', .008) }
    const s = new THREE.Mesh(new THREE.PlaneGeometry(iw * 1.25, ih + iw * .25), new THREE.MeshBasicMaterial({ map: tex(castCanvas(img)), transparent: true, depthWrite: false })); s.position.set(.03, -.045, back + .034)
    const m = kit.mesh()!; m.castShadow = false; n.face.add(m, s)
  }
  /* ---------- Was ist zu haben? ---------- */
  /** Preisschilder, je Preis einmal gezeichnet. */
  private prices = new Map<string, THREE.SpriteMaterial>()
  /** Hinweise an Schränken und Regalen, in denen etwas steckt. */
  private hints: { f: Furniture; s: THREE.Sprite; ar: number }[] = []
  /** Reihum macht ein Artikel oder ein Schrank mit einer kleinen Bewegung auf sich aufmerksam. */
  private nudge: { n?: Node3; h?: Scene['hints'][number]; t: number } | null = null; private nudged: unknown[] = []; private rested = 0
  private priced(n: Node3, on: boolean) {
    if (!on) { if (n.price) { n.price.removeFromParent(); n.price = undefined } return }
    const t = n.last.item.price ? `$${n.last.item.price.toLocaleString('en-US')}` : 'Free'
    let m = this.prices.get(t); if (!m) { const c = priceCanvas(t); this.prices.set(t, m = new THREE.SpriteMaterial({ map: tex(c), transparent: true, toneMapped: false, depthWrite: false })); m.userData.ar = c.width / c.height }
    if (n.price?.material === m) return
    n.price?.removeFromParent(); n.price = new THREE.Sprite(m); n.price.renderOrder = 4; n.price.visible = false; this.scene.add(n.price)
  }
  /** Wo gerade Preisschilder und „Open“-Schilder im Bild sind. */
  tags() { return [...[...this.nodes.values()].map(n => n.price), ...this.hints.map(h => h.s)].flatMap(s => (s?.visible ? [this.project(s.getWorldPosition(new THREE.Vector3()))] : [])) }
  /** Rechtecke der Artikel, die gerade im Raum zu sehen sind, in Bildpunkten: Mitte und halbe Größe. */
  boxes() {
    const eye = this.cam.position, up = new THREE.Vector3(0, 1, 0).applyQuaternion(this.cam.quaternion)
    return [...this.nodes.values()].flatMap(n => {
      const c = this.center(n); if (n.dead || !n.group.visible || n.room !== this.room?.id || c.clone().applyMatrix4(this.cam.matrixWorldInverse).z > -.1 || c.distanceTo(eye) > 12) return []
      const p = this.project(c.clone()), q = this.project(c.clone().addScaledVector(up, n.size.y / 2)), h = Math.hypot(q.x - p.x, q.y - p.y); return [{ ...p, w: h * n.size.x / n.size.y, h }]
    })
  }
  /** Wie viel steckt wo? Schlüssel: Raum und Bereich, getrennt mit |. */
  setStash(stash: Record<string, number>) {
    for (const h of this.hints) { h.s.removeFromParent(); h.s.material.map?.dispose(); h.s.material.dispose() }
    this.hints = []; this.nudge = null
    for (const [k, n] of Object.entries(stash)) {
      const [room, zone] = k.split('|'), f = this.furniture.filter(x => x.closet && x.room === room && (x.zone ?? '') === zone).sort((a, b) => b.w - a.w)[0]; if (!f || !n) continue
      const c = openCanvas(`Open · ${n}`), s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex(c), transparent: true, toneMapped: false, depthWrite: false, depthTest: false })); s.renderOrder = 5; s.visible = false; this.scene.add(s); this.hints.push({ f, s, ar: c.width / c.height })
    }
    this.wake()
  }
  /** Schilder stehen immer gerade zum Betrachter, von Weitem nicht zu klein und von Nahem nicht zu groß. */
  private signs() {
    const cam = this.cam.position, on = this.inside && this.grow > .9 && !this.touring, per = Math.tan(THREE.MathUtils.degToRad(this.cam.fov / 2)) * 2 / Math.max(1, this.host.clientHeight)
    for (const n of this.nodes.values()) {
      const p = n.price; if (!p) continue
      p.visible = on && n.room === this.room?.id && n.group.visible && !!n.mesh && n.id !== this.focus; if (!p.visible) continue
      // Im Regal eines Bereichs stehen viele kleine Teile dicht an dicht: Ihre Zettel kommen erst, wenn man nah davor steht. Von weitem zeigt das Regal nur sein Schild.
      if (n.placed.spot.zone && !n.placed.spot.fixed && Math.hypot(cam.x - n.home.x, cam.z - n.home.z) > NEAR_TAGS) { p.visible = false; continue }
      const c = this.center(n), d = cam.distanceTo(c), ar = p.material.userData.ar as number, h = Math.min(24 * per * d, Math.max(.05, n.size.y * .45), Math.max(.045, n.size.x * 1.05 / ar))
      // An der unteren Kante, knapp vor dem Artikel, wie ein Preisschild am Regal.
      // Auf der Sichtlinie nach vorn gerückt und passend verkleinert, damit es nie im Modell steckt.
      // Vor einem Bild an der Wand rückt er um seine halbe Breite vor, sonst schneidet ihn die Wand von der Seite gesehen ab.
      // Hängt das Modell an der Wand, sitzt der Zettel an der Unterkante des sichtbaren Teils, nicht am Boden.
      const at = new THREE.Vector3(c.x, (n.solid?.base !== undefined ? n.home.y + n.solid.base : c.y - n.size.y / 2) + h * .6, c.z), k = Math.min(.6, ((n.solid ? Math.hypot(n.solid.w, n.solid.d) / 2 : n.placed.spot.kind === 'wall' ? h * ar / 2 : 0) + .04) / d)
      p.scale.set(h * ar * (1 - k), h * (1 - k), 1); p.position.copy(at.lerp(cam, k))
    }
    for (const { f, s, ar } of this.hints) {
      s.visible = on && !this.focus && f.room === this.room?.id && (this.closets[f.room]?.bare || !(this.closets[f.room]?.to)); if (!s.visible) continue
      const a = f.n ?? 0, deep = (Math.abs(Math.sin(a)) > .5 ? f.box.x1 - f.box.x0 : f.box.z1 - f.box.z0) / 2, x = f.c.x + Math.sin(a) * deep, z = f.c.z + Math.cos(a) * deep, h = 42 * per * Math.hypot(cam.x - x, cam.z - z), k = this.nudge?.h?.s === s ? this.nudge.t : 0
      s.scale.set(h * ar, h, 1); s.position.set(x, (this.closets[f.room]?.doors.length && !f.zone ? f.c.y : Math.min(1.9, f.c.y + f.h / 2 + h * .5)) + Math.abs(Math.sin(k * Math.PI * 2)) * h * .35, z)
    }
  }
  /** Das Rondell liegt davor: nichts wackelt. */
  quiet = false
  /** Lässt der Reihe nach wackeln, was gerade im Bild ist. Bei reduzierter Bewegung bleibt alles still. */
  private beckon(dt: number) {
    const g = this.nudge, idle = !this.reduced && !this.quiet && this.inside && !this.focus && !this.touring && !this.tween && !this.glide && !!this.room
    if (g) {
      g.t = idle ? Math.min(1, g.t + dt / .9) : 1; const w = Math.sin(g.t * Math.PI * 6) * (1 - g.t), n = g.n
      if (n) { const s = Math.max(n.size.x, n.size.y), to = this.cam.position.clone().sub(n.home).setY(0).normalize(); n.group.quaternion.setFromAxisAngle(to, w * Math.min(.13, .06 / s)); n.group.scale.setScalar(1 + Math.sin(g.t * Math.PI) * Math.min(.09, .05 / s)) }
      const c = g.h && this.closets[g.h.f.room]; if (c && !g.h!.f.zone) { c.peek = Math.sin(g.t * Math.PI); this.doors() }
      this.dirty = true; if (g.t >= 1) { n?.group.quaternion.identity(); n?.group.scale.setScalar(1); if (c) { c.peek = 0; this.doors() } this.nudge = null; this.rested = 0 }
      return
    }
    if (!idle) { this.rested = 0; return }
    if ((this.rested += dt) < 1.1) return
    this.rested = 0; this.cam.updateMatrixWorld()
    const seen = (v: THREE.Vector3) => { const q = v.clone().project(this.cam); return q.z < 1 && Math.abs(q.x) < .92 && Math.abs(q.y) < .92 }
    const all = [...[...this.nodes.values()].filter(n => n.price?.visible && seen(this.center(n))).map(n => ({ key: n as unknown, go: { n, t: 0 } as Scene['nudge'] })), ...this.hints.filter(h => h.s.visible && seen(h.s.position)).map(h => ({ key: h as unknown, go: { h, t: 0 } as Scene['nudge'] }))]; if (!all.length) return
    let left = all.filter(x => !this.nudged.includes(x.key)); if (!left.length) { this.nudged = []; left = all }
    const x = left[Math.floor(Math.random() * left.length)]!; this.nudged.push(x.key); this.nudge = x.go
  }
  private tag(n: Node3, d: SceneItem) {
    n.last = d; this.priced(n, d.item.status === 'available' && !d.note)
    if (!n.mesh) return
    const st = d.item.status, t = st === 'sold' ? 'sold' : d.note ? `n:${d.note}` : st === 'pending' ? 'pending' : ''
    for (const m of (Array.isArray(n.mesh.material) ? n.mesh.material : [n.mesh.material]) as THREE.MeshBasicMaterial[]) { m.userData.c ??= `#${m.color.getHexString()}`; m.color.set(m.userData.c as string); if (st === 'sold') m.color.multiply(new THREE.Color('#aeb7be')) }
    const old = n.face.getObjectByName('tag') as THREE.Mesh | undefined
    if ((old?.userData.t ?? '') === t) return
    if (old) { n.face.remove(old); free(old, this.sold, this.pending) }
    if (!t) return
    const s = THREE.MathUtils.clamp(Math.max(n.size.x, n.size.y) * .42, .15, .4) * (d.note?.includes('\n') ? 1.2 : 1)
    const m = new THREE.Mesh(new THREE.PlaneGeometry(s, s), new THREE.MeshBasicMaterial({ map: t === 'sold' ? this.sold : t === 'pending' ? this.pending : tex(noteCanvas(d.note!)), transparent: true, toneMapped: false }))
    m.name = 'tag'; m.userData.t = t; m.renderOrder = 3; m.rotation.z = d.note ? -.08 : .1
    // Klebt am Artikel selbst, nicht daneben in der Luft: von rechts oben nach innen bis zur ersten Stelle, an der etwas ist.
    if (n.solid) { m.position.set(Math.max(0, Math.min(n.solid.w, n.solid.d) / 2 - s * .3), Math.max(n.size.y * .72, n.size.y - s * .3), .1); n.face.add(m); return }
    let k = 0; while (k < .45 && !n.sticker!.hit(1 - k, 1 - k * .5)) k += .03
    m.position.set(n.size.x * (.5 - k) - s * .3, n.mesh.position.y + n.size.y * (.5 - k * .5) - s * .35, .025); n.face.add(m)
  }
  /** Legt den Schatten so auf den Boden, dass er aus jeder Blickrichtung genau unter Rädern und Beinen liegt: Jeder Punkt des Fotos wird von der Kamera aus auf den Boden verlängert. */
  private ground(n: Node3) {
    const s = n.shade, f = n.sticker; if (!s || !f) return
    const E = this.cam.position.y - n.group.position.y, on = n.placed.spot.kind !== 'floor'
    s.visible = E > .12; if (!s.visible) return
    const c = n.face.worldToLocal(this.cam.position.clone()), g = s.geometry.getAttribute('position') as THREE.BufferAttribute, w = n.size.x, h = n.size.y
    for (let i = 0; i < g.count; i++) {
      const u = i % 2 ? 1 : 0, v = (i >> 1) / SHADE_ROWS, y = Math.min(E * .7, (SHADE_TOP - v * (SHADE_TOP + SHADE_LOW)) * h), t = E / (E - y)
      const x = (u ? .5 + SHADE_SIDE : -.5 - SHADE_SIDE) * w, z = c.z * (1 - t)
      g.setXYZ(i, c.x + t * (x - c.x), 0, on ? Math.max(-.16, Math.min(.12, z)) : z)
    }
    g.needsUpdate = true
  }
  private drop(n: Node3) { n.dead = true; this.priced(n, false); if (this.nudge?.n === n) this.nudge = null; if (n.solid) this.r.shadowMap.needsUpdate = true; this.scene.remove(n.group); n.group.traverse(o => { if (o instanceof THREE.Mesh) free(o, this.sold, this.pending) }) }

  /* ---------- Bild ---------- */
  /* ---------- Geführte Tour ---------- */
  private glide: Glide | null = null; private touring = false; private grid: Grid | null = null
  private paths() { return this.grid ??= gridOf(this.X0, this.W, this.D, (x, z) => this.standable(x, z)) }
  /* ---------- Andere Besucher ---------- */
  private crowd!: Crowd
  setCrowd(list: Stroller[]) { this.views.clear(); this.crowd.set(list) }
  private views = new Map<string, (x: number, z: number) => boolean>()
  /** Freier Platz: vor dem Artikel, sonst irgendwo im Raum. Nicht vor der Kamera, nicht auf einem Artikel, nicht auf einer anderen Figur. */
  private standFor(s: Stroller, taken: { x: number; z: number }[]) {
    if (!this.plan.rooms.some(r => r.id === s.r && r.name)) return null
    const m = this.paths(), v = s.i ? (this.spotOf('item', s.i) ?? this.spotOf('closet', s.r))?.v : null, floor = [...this.nodes.values()].filter(n => n.placed.spot.kind === 'floor'), here = s.r === this.room?.id && this.inside, hid = this.views.get(s.r) ?? this.hiddenIn(s.r); this.views.set(s.r, hid); let best = null as { x: number; z: number } | null, low = Infinity
    for (let k = 0; k < m.cost.length; k++) {
      if (m.cost[k] === Infinity) continue
      const x = m.x + k % m.nx * m.g, z = m.z + Math.floor(k / m.nx) * m.g; if (this.roomAt(x, z) !== s.r) continue
      // Feste Streuung je Besucher, damit alle ungefähr dasselbe sehen und niemand springt.
      let c = Math.abs(Math.sin(k * 12.9898 + s.k % 9973) * 43758.5453) % 1; if (v) c = c * .3 + Math.abs(Math.hypot(v.x - x, v.z - z) - .75) * 2
      for (const t of taken) c += Math.max(0, .5 - Math.hypot(t.x - x, t.z - z)) * 12
      for (const n of floor) c += Math.max(0, .15 + Math.max(n.size.x, n.solid?.d ?? 0) / 2 - Math.hypot(n.home.x - x, n.home.z - z)) * 6
      c += hid(x, z) ? 2.5 : 0
      if (here) c += Math.max(0, 1.3 - Math.hypot(this.cam.position.x - x, this.cam.position.z - z)) * 3
      if (c < low) { low = c; best = { x, z } }
    }
    return best
  }
  /** Wo eine Figur beim Betreten des Raums nicht zu sehen wäre: außerhalb des Bilds oder hinter Möbeln und Artikeln. */
  private hiddenIn(id: string) {
    const r = this.plan.rooms.find(x => x.id === id)!, e = this.entrance(r), cam = new THREE.PerspectiveCamera(e.f, this.cam.aspect, .05, 60); cam.position.copy(e.p); cam.quaternion.copy(e.q); cam.updateMatrixWorld()
    const near = (x: number, z: number) => x > r.x - 3 && x < r.x + r.w + 3 && z > r.z - 3 && z < r.z + r.d + 3
    const blocks = [...this.furniture.filter(f => near(f.c.x, f.c.z) && f.c.y - f.h / 2 < .5).map(f => ({ ...f.box, h: f.c.y + f.h / 2 })), ...[...this.nodes.values()].filter(n => n.placed.spot.kind === 'floor' && near(n.home.x, n.home.z)).map(n => { const w = (n.solid ? Math.max(n.solid.w, n.solid.d) : n.size.x) / 2; return { x0: n.home.x - w, x1: n.home.x + w, z0: n.home.z - w, z1: n.home.z + w, h: n.size.y } }), ...this.solids.filter(s => near((s.x0 + s.x1) / 2, (s.z0 + s.z1) / 2)).map(s => ({ ...s, h: 2 }))]
    const known = new Map<string, boolean>(), of = (x: number, z: number) => {
      const v = new THREE.Vector3(x, .25, z).project(cam); if (v.z > 1 || Math.abs(v.x) > .8 || Math.abs(v.y) > .85) return true
      for (let k = 1; k < 24; k++) { const t = k / 24, a = e.p.x + (x - e.p.x) * t, b = e.p.z + (z - e.p.z) * t, y = e.p.y + (.25 - e.p.y) * t; if (blocks.some(q => y < q.h && a > q.x0 && a < q.x1 && b > q.z0 && b < q.z1)) return true }
      return false
    }
    return (x: number, z: number) => { const k = `${x} ${z}`; let v = known.get(k); if (v === undefined) known.set(k, v = of(x, z)); return v }
  }
  /** Für Tests. */
  get others() { return this.crowd.bodies }
  /** Während der Tour werden alle Kamerawege zu einer einzigen, durchgehenden Fahrt. */
  tour(on: boolean) {
    if (on === this.touring) return
    this.touring = on
    if (on) this.paths()
    else if (this.glide) { this.glide = null; this.settle(); this.wake() }
  }
  /** Meter bis zum Ziel der Fahrt, 0 wenn sie steht. */
  get rest() { return this.tween ? 9 : this.glide ? this.glide.rest : 0 }
  /** Steht still am Ziel, auch wenn die Tour-Fahrt noch sanft weiterzieht. */
  get landed() { return !this.tween && (!this.glide || this.glide.done) }
  private glideTo(b: Pose) {
    const at = this.cam.position, e = new THREE.Euler().setFromQuaternion(this.cam.quaternion, 'YXZ'), n = this.focus ? [...this.nodes.values()].find(x => x.id === this.focus) : undefined
    this.tween = null; this.glide ??= new Glide(at, e.y, e.x, this.cam.fov)
    // Vor der Haustür geht es erst durch die Tür.
    const o = this.porch, out = o && at.x < o.x + .5 && Math.abs(at.z - o.z) < 1.2 && b.p.x > o.x, inner = wayTo(this.grid!, out ? { x: o.x + .8, z: o.z } : at, b.p), way = out && inner ? [{ x: at.x, z: at.z }, { x: o.x, z: o.z }, ...inner] : inner; this.glide.go(way ?? [at, b.p], b, n ? b.p.distanceTo(this.center(n)) : 1.4, way ? 0 : 5.2)
    this.inside = true; this.ctl.enabled = false; this.wake()
  }
  private reveals: Reveal[] = []; private want: string | null = null
  private veil = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: '#f4efe6', transparent: true, opacity: 0, depthTest: false, depthWrite: false }))
  /** Ist der Artikel nachgebaut, sieht man im Raum also nicht das Foto selbst? */
  built(id: string) { const n = [...this.nodes.values()].find(x => x.id === id); return !!n?.placed.item.model && n.placed.item.model !== 'box' }
  /** Das nachgebaute Modell geht in das echte Foto über, null: wieder zurück. */
  reveal(id: string | null) {
    this.want = id; for (const r of this.reveals) r.to = r.n.id === id ? 1 : 0; this.wake()
    const n = id ? [...this.nodes.values()].find(x => x.id === id) : undefined; if (!n?.mesh || this.reveals.some(r => r.n === n)) return
    void loadImage(n.last.url).then(img => {
      if (this.gone || n.dead || this.want !== id || this.reveals.some(r => r.n === n)) return
      // Fotos mit Hintergrund bekommen einen weißen Rand, freigestellte bleiben wie sie sind.
      const s = Math.min(1, 1000 / Math.max(img.naturalWidth, img.naturalHeight)), w = Math.round(img.naturalWidth * s), h = Math.round(img.naturalHeight * s), e = n.placed.item.mode === 'card' ? Math.round(Math.max(w, h) * .022) : 0
      const c = document.createElement('canvas'); c.width = w + e * 2; c.height = h + e * 2; const g = c.getContext('2d')!; if (e) { g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height) } g.drawImage(img, e, e, w, h)
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: tex(c), transparent: true, opacity: 0, depthTest: false, depthWrite: false, toneMapped: false })); mesh.renderOrder = 22; mesh.frustumCulled = false; this.scene.add(mesh)
      const faded: Reveal['faded'] = []; n.group.traverse(o => { if (!(o instanceof THREE.Mesh)) return; const now = (Array.isArray(o.material) ? o.material : [o.material]).map((m: THREE.Material) => { const k = m.clone(); k.userData.full = m.opacity; k.transparent = true; return k }); faded.push({ m: o, old: o.material, now }); o.material = Array.isArray(o.material) ? now : now[0]! })
      this.reveals.push({ n, mesh, ar: c.width / c.height, k: 0, to: 1, faded }); this.wake()
    }).catch(() => undefined)
  }
  /** Das echte Foto ist ganz da. */
  get revealed() { return this.reveals.some(r => r.to === 1 && r.k >= 1) }
  private unveil(r: Reveal) { for (const f of r.faded) { f.m.material = f.old; f.now.forEach(m => m.dispose()) } this.scene.remove(r.mesh); r.mesh.material.map?.dispose(); r.mesh.material.dispose(); r.mesh.geometry.dispose() }
  private photos(dt: number) {
    if (!this.reveals.length) return
    const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(this.cam.quaternion), tan = Math.tan(THREE.MathUtils.degToRad(this.cam.fov / 2)); let dim = 0
    for (const r of [...this.reveals]) {
      r.k = this.reduced ? r.to : THREE.MathUtils.clamp(r.k + Math.sign(r.to - r.k) * dt / .9, 0, 1)
      if ((!r.k && !r.to) || r.n.dead) { this.unveil(r); this.reveals.splice(this.reveals.indexOf(r), 1); continue }
      const e = r.k * r.k * (3 - 2 * r.k), c = this.center(r.n), d = Math.max(.3, c.clone().sub(this.cam.position).dot(fwd)), H = 2 * d * tan, W = H * this.cam.aspect
      const own = Math.min(Math.max(r.n.size.y, r.n.size.x / r.ar), H * .8), full = Math.min(H * .8, W * .8 / r.ar), h = THREE.MathUtils.lerp(own, full, e)
      r.mesh.position.copy(c).lerp(this.cam.position.clone().addScaledVector(fwd, d), e); r.mesh.quaternion.copy(this.cam.quaternion); r.mesh.scale.set(h * r.ar, h, 1)
      r.mesh.material.opacity = Math.min(1, e * 1.6); for (const f of r.faded) for (const m of f.now) m.opacity = (m.userData.full as number) * Math.max(0, 1 - e * 1.25); dim = Math.max(dim, e)
      this.dirty = true
    }
    const v = this.veil; if (dim && !v.parent) { v.renderOrder = 20; v.frustumCulled = false; this.scene.add(v) } else if (!dim) v.removeFromParent()
    v.material.opacity = dim * .5; v.position.copy(this.cam.position).addScaledVector(fwd, .5); v.quaternion.copy(this.cam.quaternion); v.scale.set(tan * this.cam.aspect * 1.1, tan * 1.1, 1); this.dirty = true
  }
  private fly(b: Pose, ms = 750, inside = true, through = false) {
    this.ebb = null
    if (this.touring && !this.reduced && inside && !through && (this.inside || this.glide)) return this.glideTo(b)
    if (this.touring) ms *= 2.6
    this.glide = null
    const a: Pose = { p: this.cam.position.clone(), q: this.cam.quaternion.clone(), f: this.cam.fov }, g1 = inside ? 1 : 0
    const path = [a, b]
    // In einen anderen Raum geht es oben herum, nicht durch die Wand.
    if (inside && this.inside && !through && this.solids.some(s => crosses(s, a.p.x, a.p.z, b.p.x, b.p.z))) { const m = a.p.clone().lerp(b.p, .45).setY(6.5); path.splice(1, 0, look(m, b.p.clone().lerp(a.p, .15).setY(0), FOV)); ms = Math.max(ms, 1300) }
    this.inside = inside; this.ctl.enabled = false
    if (!ms || this.reduced) { this.tween = null; this.grow = g1; this.pose(b); this.settle() }
    else this.tween = { t0: performance.now(), ms, path, g0: this.grow, g1 }
    this.wake()
  }
  private pose(p: Pose) { this.cam.position.copy(p.p); this.cam.quaternion.copy(p.q); if (this.cam.fov !== p.f) { this.cam.fov = p.f; this.cam.updateProjectionMatrix() } }
  private settle() {
    if (this.inside) { const e = new THREE.Euler().setFromQuaternion(this.cam.quaternion, 'YXZ'); this.pitch = e.x; this.yaw = e.y; this.aim() }
    else { this.ctl.enabled = true; this.ctl.update() }
  }
  private wake = () => { this.dirty = true }
  private loop = (now: number) => {
    if (this.gone) return
    this.raf = requestAnimationFrame(this.loop)
    const dt = Math.min(.05, (now - this.last) / 1000); this.last = now
    const w = this.tween
    if (w) {
      const k = THREE.MathUtils.clamp((now - w.t0) / w.ms, 0, 1), e = k < .5 ? 4 * k ** 3 : 1 - (-2 * k + 2) ** 3 / 2, L = THREE.MathUtils.lerp
      const n = w.path.length - 1, i = Math.min(n - 1, Math.floor(e * n)), t = e * n - i, a = w.path[i]!, b = w.path[i + 1]!
      this.pose({ p: a.p.clone().lerp(b.p, t), q: a.q.clone().slerp(b.q, t), f: L(a.f, b.f, t) }); this.grow = L(w.g0, w.g1, e)
      if (k >= 1) { this.tween = null; this.settle() }
      this.dirty = true
    }
    if (this.ebb && !this.tween) { const b = this.ebb; if (b.n.dead) this.ebb = null; else if (!b.t) b.t = now; else if (now - b.t > 1000) this.stepBack(b.n) }
    if (this.glide) { const g = this.glide.step(dt); this.cam.position.copy(g.p); this.cam.quaternion.setFromEuler(new THREE.Euler(g.pitch, g.yaw, 0, 'YXZ')); this.cam.fov = g.f; this.cam.updateProjectionMatrix(); this.yaw = g.yaw; this.pitch = g.pitch; this.grow = 1; this.dirty = true }
    this.photos(dt); this.beckon(dt); if (this.crowd.step(dt, this.inside && !this.touring)) this.dirty = true
    let moved = false
    for (const c of Object.values(this.closets)) if (c.open !== c.to) { const d = c.to - c.open; c.open = Math.abs(d) < .02 ? c.to : c.open + Math.sign(d) * Math.min(Math.abs(d), dt * 2); moved = true }
    if (moved) { this.doors(); this.r.shadowMap.needsUpdate = true; this.dirty = true }
    if (!this.tween && !this.inside) { this.ctl.update(); const t = this.ctl.target; t.set(THREE.MathUtils.clamp(t.x, this.X0, this.W), 0, THREE.MathUtils.clamp(t.z, 0, this.D)) }
    if (this.dirty && this.onScreen) { this.dirty = false; this.draw() }
  }
  private draw() {
    const cam = this.cam.position, up = this.grow > .001
    for (const w of this.walls) { w.full.visible = up; w.low.visible = !up; for (const h of this.highs) h.visible = this.grow > .6; for (const l of this.lamps) l.m.visible = this.grow > .6 && Math.hypot(l.x - this.cam.position.x, l.z - this.cam.position.z) > 1.1; if (up) w.full.scale.y = THREE.MathUtils.lerp(CUT / WALL_H, 1, this.grow) }
    // An der Halterung hängt es über der Schnitthöhe. In der Übersicht rutscht es so weit herunter, dass es vor der Wand bleibt.
    for (const n of this.nodes.values()) if (n.placed.spot.kind === 'wall' && n.placed.item.mount) n.group.position.y = n.home.y - (1 - this.grow) * Math.max(0, n.home.y + n.size.y / 2 + MOUNT_EDGE - CUT)
    // Fotos drehen sich zum Betrachter. Auf Möbeln nur ein Stück, damit sie im Regal bleiben.
    for (const n of this.nodes.values()) if (n.solid) {
      // Das Schild klebt vorn am Modell, auf der Seite des Betrachters.
      const t = n.face.children[0]; if (!t) continue
      const a = Math.atan2(cam.x - n.home.x, cam.z - n.home.z), b = a - n.solid.r; n.face.rotation.y = a; t.position.z = Math.abs(Math.sin(b)) * n.solid.w / 2 + Math.abs(Math.cos(b)) * n.solid.d / 2 + .02
    } else if (n.placed.spot.kind !== 'wall') {
      const side = n.placed.spot.n, base = side ?? 0, lim = side !== undefined ? THREE.MathUtils.lerp(1.25, TURN, this.grow) : n.placed.spot.kind !== 'floor' ? .6 : this.inside ? Math.PI : 1.15
      // Von oben rücken Artikel an den Seitenwänden etwas vor und drehen sich weiter mit, sonst sähe man sie nur von der Kante.
      if (side) n.group.position.x = n.home.x + Math.sin(side) * (1 - this.grow) * n.size.x / 2 * (Math.sin(1.25) - Math.sin(TURN))
      const a = Math.atan2(cam.x - n.group.position.x, cam.z - n.group.position.z) - base
      n.face.rotation.y = base + THREE.MathUtils.clamp(Math.atan2(Math.sin(a), Math.cos(a)), -lim, lim); n.face.updateWorldMatrix(true, false); this.ground(n)
    }
    this.crowd?.draw(cam, this.grow); this.signs()
    // In einem geschlossenen Raum ohne Türen (Garage) sieht man nichts von nebenan: Dessen Artikel werden gar nicht erst gezeichnet. Das hält das Handy flüssig.
    const rm = this.room, alone = this.inside && !this.tween && rm && !rm.doors?.length && !rm.open?.length && !this.plan.rooms.some(x => x.partOf === rm.id)
    const off = alone ? [...this.nodes.values()].filter(n => n.group.visible && this.main(n.room) !== rm.id) : []
    for (const n of off) n.group.visible = false
    this.r.render(this.scene, this.cam)
    for (const n of off) n.group.visible = true
    if (!this.room) { this.tagZ ??= this.labelSpots(); const l = Object.fromEntries(this.plan.rooms.map(x => [x.id, this.project(new THREE.Vector3(x.x + x.w / 2, 0, x.z + x.d - (this.tagZ!.get(x.id) ?? .28)))])), k = JSON.stringify(l); if (k !== this.labelled) { this.labelled = k; this.calls.onLabels(l) } } // Bewegt sich nur eine Figur, bleiben die Namen stehen.
  }
  /** Abstand der Raumnamen vom vorderen Rand, einmal je Belegung: möglichst weit vorn, aber nicht auf Artikeln oder anderen Namen. */
  private tagZ: Map<string, number> | null = null; private labelled = ''
  private labelSpots() {
    const o = this.overview(), cam = new THREE.PerspectiveCamera(o.f, this.cam.aspect, .1, 200), W = this.host.clientWidth / 2, H = this.host.clientHeight / 2; cam.position.copy(o.p); cam.quaternion.copy(o.q); cam.updateMatrixWorld()
    const at = (x: number, y: number, z: number) => { const v = new THREE.Vector3(x, y, z).project(cam); return { x: v.x * W, y: v.y * H } }, px = Math.abs(at(1, 0, 1).x - at(0, 0, 1).x)
    const busy = [...this.nodes.values()].filter(n => n.placed.spot.kind !== 'closet').map(n => { const s = n.placed.spot, d = shown(n.placed.item, s), wall = s.kind === 'wall'; return { ...at(n.home.x, wall ? Math.min(n.home.y, CUT - .6) : n.home.y + d.h / 2, n.home.z), w: d.w / 2 * px, h: d.h * .3 * px, k: n.placed.item.place === 'closet' ? .2 : 1 } }), out = new Map<string, number>()
    for (const r of this.plan.rooms) {
      if (!r.name || ![...this.nodes.values()].some(n => n.room === r.id)) continue
      const half = r.name.length * 3.6 + 24; let best = { c: Infinity, z: .28, p: { x: 0, y: 0 } }
      for (let z = .28; z < Math.max(.3, r.d - .5); z += .3) { const p = at(r.x + r.w / 2, 0, r.z + r.d - z), c = z * .25 + busy.reduce((n, b) => n + (Math.abs(b.x - p.x) < b.w + half - 4 && Math.abs(b.y - p.y) < b.h + 13 ? b.k : 0), 0); if (c < best.c) best = { c, z, p } }
      out.set(r.id, best.z); busy.push({ ...best.p, w: half, h: 14, k: 6 })
    }
    return out
  }
  private project(v: THREE.Vector3) { v.project(this.cam); return { x: (v.x + 1) / 2 * this.host.clientWidth, y: (1 - v.y) / 2 * this.host.clientHeight } }
  /** Für automatisierte Tests. */
  /** Für Tests: Steht die Kamera frei vor dem Schrank, ganz im Bild und ohne Wand dazwischen? */
  frames(room: string) {
    const f = this.furniture.find(x => x.closet && x.room === room); if (!f) return null
    this.cam.updateMatrixWorld(); const eye = this.cam.position, dir = f.c.clone().sub(eye), dist = dir.length(), seen = (o: THREE.Object3D | null): boolean => !o || (o.visible && seen(o.parent)), own = (o: THREE.Object3D | null): boolean => !!o && (o === f.g || own(o.parent))
    const hit = [[0, 0], [-.4, .4], [.4, .4], [-.4, -.4], [.4, -.4]].some(([x, y]) => { const to = f.c.clone().add(new THREE.Vector3(x! * f.w, y! * f.h, 0)).sub(eye), l = to.length(); const ray = new THREE.Raycaster(eye, to.normalize(), .02, l); ray.camera = this.cam; return ray.intersectObjects(this.scene.children, true).some(h => h.object instanceof THREE.Mesh && seen(h.object) && !own(h.object) && h.distance < l - .4) })
    const inView = [-1, 1].every(x => [-1, 1].every(y => { const v = f.c.clone().add(new THREE.Vector3(x * f.w / 2, y * f.h / 2, 0)).project(this.cam); return v.z < 1 && Math.abs(v.x) <= 1.02 && Math.abs(v.y) <= 1.02 }))
    return { inView, blocked: hit, facing: Math.round(dir.z / dist * -100) / 100, dist: Math.round(dist * 100) / 100 }
  }
  /** Bildpunkt für die Figur: über einem Artikel, am Schrank oder am Stern eines Raums. side: links (-1) oder rechts (1) vom Blick. */
  spotOf(kind: 'item' | 'closet' | 'star', id: string) {
    let v: THREE.Vector3 | null = null
    if (kind === 'item') { const n = [...this.nodes.values()].find(x => x.id === id); if (n) { v = this.center(n); v.y += n.size.y * .3 } }
    else if (kind === 'closet') v = this.furniture.find(f => f.closet && f.room === id)?.c.clone() ?? null
    else { const r = this.plan.rooms.find(x => x.id === id), f = this.furniture.filter(x => x.room === id && x.c.y + x.h / 2 < 1.4).at(-1); if (r) v = f ? new THREE.Vector3(f.c.x + f.w * .36, Math.max(1.15, f.c.y + f.h / 2 + .3), f.c.z) : new THREE.Vector3(r.x + r.w * .75, 1.1, r.z + r.d * .3) }
    if (!v) return null
    const at = { x: v.x, y: v.y, z: v.z }, side = v.clone().applyMatrix4(this.cam.matrixWorldInverse), p = this.project(v)
    return { ...p, ahead: side.z < 0, side: Math.sign(side.x) || 1, v: at }
  }
  /** Für Tests und Bilder: an einen Punkt stellen und in eine Richtung schauen. */
  peek(x: number, z: number, yaw: number, pitch = -.15) { this.fly(this.stance(x, z, yaw, pitch), 0) }
  /** Für Bilder: schräg von der Seite auf einen Artikel schauen, a im Bogenmaß um ihn herum. */
  around(id: string, a: number) { const n = [...this.nodes.values()].find(x => x.id === id); if (!n) return; const c = this.center(n), d = Math.max(1.1, Math.max(n.size.x, n.size.y) * 1.5), room = this.roomAt(c.x, c.z); let b = 0, x = 0, z = 0; for (const q of [a, a / 2, 0]) { b = (n.solid?.r ?? n.placed.spot.n ?? 0) + q; x = c.x + Math.sin(b) * d; z = c.z + Math.cos(b) * d; if (this.roomAt(x, z) === room) break } this.fly(look(new THREE.Vector3(x, c.y + d * .45, z), c, 50), 0) }
  get flying() { return !!this.tween || (!!this.glide && this.glide.rest > .1) }
  get heading() { return new THREE.Euler().setFromQuaternion(this.cam.quaternion, 'YXZ').y }
  /** Eingangstür: Schwelle, und ob sie aufgeht. */
  get frontAt() { return this.porch ? { x: this.porch.x, z: this.porch.z, open: this.closets['@front']!.to === 1, /** Die Kamera ist unten angekommen. */ here: this.inside && this.cam.position.y < 2.2 } : null }
  dot(x: number, y: number, z: number): Dot { const v = new THREE.Vector3(x, y, z).applyMatrix4(this.cam.matrixWorldInverse), d = -v.z; return { ...this.project(new THREE.Vector3(x, y, z)), ahead: d > .3, scale: this.host.clientHeight / 2 / Math.tan(THREE.MathUtils.degToRad(this.cam.fov / 2)) / Math.max(.3, d) } }
  /** Was die Figur zum Laufen wissen muss. */
  world(): World {
    const r = this.room?.id, H = this.host.clientHeight, th = Math.tan(THREE.MathUtils.degToRad(this.cam.fov / 2)) * this.cam.aspect
    return { x: this.cam.position.x, z: this.cam.position.z, yaw: this.heading, th, W: this.host.clientWidth, H, walls: this.solids, low: this.furniture.filter(f => f.c.y - f.h / 2 < 1).map(f => f.box),
      things: [...this.nodes.values()].filter(n => n.room === r && n.group.visible && n.placed.spot.kind !== 'closet').map(n => ({ x: n.home.x, y: this.center(n).y, z: n.home.z, w: n.size.x, h: n.size.y, floor: n.placed.spot.kind === 'floor' })), dot: (x, y, z) => this.dot(x, y, z), inside: (x, z) => !!this.roomAt(x, z) }
  }
  screenPos(id: string) { const n = [...this.nodes.values()].find(x => x.id === id); if (!n?.mesh) return null; return { ...this.project(n.solid ? this.center(n) : n.mesh.getWorldPosition(new THREE.Vector3())), visible: n.group.visible } }
  get info(): Record<string, unknown> { return { nodes: this.nodes.size, loaded: [...this.nodes.values()].filter(n => n.mesh).length, busy: this.flying || !!this.ebb, room: this.room?.id ?? null, inside: this.inside, at: this.cam.position.toArray(), yaw: this.yaw, walls: this.walls.filter(w => (this.grow > .001 ? w.full : w.low).visible).length, allWalls: this.walls.length, tris: this.r.info.render.triangles, textures: this.r.info.memory.textures, calls: this.r.info.render.calls } }
  private resize() {
    const w = this.host.clientWidth, h = this.host.clientHeight; if (!w || !h) return
    const before = this.cam.aspect; this.tagZ = null
    this.r.setSize(w, h); this.cam.aspect = w / h; this.cam.updateProjectionMatrix()
    if (Math.abs(before - this.cam.aspect) > .1 && this.started) { if (this.focus) this.focusItem(this.focus); else if (!this.inside) this.home(true) }
    this.draw()
  }

  /* ---------- Eingabe ---------- */
  private pick(e: PointerEvent): { item?: string; room?: string | null; furniture?: Furniture; floor?: THREE.Vector3 } {
    const b = this.r.domElement.getBoundingClientRect(), ray = new THREE.Raycaster()
    ray.setFromCamera(new THREE.Vector2((e.clientX - b.left) / b.width * 2 - 1, 1 - (e.clientY - b.top) / b.height * 2), this.cam)
    const what = new Map<THREE.Object3D, Node3 | Furniture | string>()
    for (const n of this.nodes.values()) if (n.group.visible && n.mesh) what.set(n.mesh, n)
    // Ein Hinweis liegt vor allem anderen und öffnet seinen Schrank.
    if (this.inside) for (const h of ray.intersectObjects(this.hints.filter(h => h.s.visible).map(h => h.s), false)) return { furniture: this.hints.find(x => x.s === h.object)!.f }
    for (const n of this.nodes.values()) if (n.price?.visible) what.set(n.price, n)
    for (const f of this.furniture) f.g.traverse(o => { if (o instanceof THREE.Mesh) what.set(o, f) })
    // Innen verdecken Wände, was dahinter liegt. Im Modell klickt man über sie hinweg.
    if (this.inside) for (const w of this.walls) for (const o of w.full.children) what.set(o, '')
    for (const f of this.floors) what.set(f.mesh, f.id)
    for (const h of ray.intersectObjects([...what.keys()], false)) {
      const x = what.get(h.object)!
      if (typeof x === 'string') return x ? { room: this.main(x), floor: h.point } : {}
      if ('placed' in x) { if (h.object === x.price || x.solid || (h.uv && x.sticker!.hit(h.uv.x, h.uv.y))) return { item: x.id }; continue }
      return { furniture: x }
    }
    return {}
  }
  private onDown = (e: PointerEvent) => {
    this.ebb = null
    this.touches.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (this.touches.size === 1) { this.down = { x: e.clientX, y: e.clientY }; this.gesture = false } else { this.down = null; this.gesture = true; this.pinch = this.spread() }
    if (this.inside) { try { this.r.domElement.setPointerCapture(e.pointerId) } catch { /* schon losgelassen */ } }
  }
  private onCancel = (e: PointerEvent) => { this.touches.delete(e.pointerId); this.down = null }
  private spread() { const [a, b] = [...this.touches.values()]; return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0 }
  private onWheel = (e: WheelEvent) => { if (!this.inside) return; this.ebb = null; e.preventDefault(); this.walk(THREE.MathUtils.clamp(-e.deltaY * (e.ctrlKey ? .01 : .003), -.4, .4)) }
  private onUp = (e: PointerEvent) => {
    const d = this.down; this.touches.delete(e.pointerId); if (!this.touches.size) this.down = null
    if (!d || this.gesture || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 7) return
    const p = this.pick(e)
    if (p.item) { oneTap(e.clientX, e.clientY); this.calls.onItem(p.item) }
    else if (p.furniture) {
      const f = p.furniture, id = this.main(f.room); if (!id) return
      if (f.closet && this.calls.onCloset(id, f.zone)) return
      if (id === this.room?.id) this.approach(f)
      else { this.next = { ...f, room: id }; this.calls.onRoom(id) }
    }
    else if (this.inside) { if (p.floor && p.room) this.goTo(p.floor.x, p.floor.z) }
    else if (p.room) this.calls.onRoom(p.room)
  }
  private onMove = (e: PointerEvent) => {
    const t = this.touches.get(e.pointerId)
    if (t) {
      const dx = e.clientX - t.x, dy = e.clientY - t.y; t.x = e.clientX; t.y = e.clientY
      if (!this.inside) return
      if (this.touches.size > 1) { const s = this.spread(); this.walk((s - this.pinch) * .012); this.pinch = s; return }
      if (this.down && Math.hypot(e.clientX - this.down.x, e.clientY - this.down.y) <= 7) return
      // Beim Umschauen hält man einen Weg an, einen Flug über die Wände aber nicht.
      if (this.tween) { if (this.cam.position.y > 2) return; this.tween = null; this.grow = 1; this.settle() }
      const k = THREE.MathUtils.degToRad(this.cam.fov) / this.host.clientHeight; this.yaw += dx * k; if (e.pointerType === 'mouse') this.pitch += dy * k
      this.ring.visible = false; this.aim(); return
    }
    if (e.pointerType !== 'mouse' || this.tween) return
    const p = this.pick(e), go = this.inside && p.floor && p.room; this.r.domElement.style.cursor = p.item || p.furniture || p.room ? 'pointer' : 'grab'
    if (go || this.ring.visible) { this.ring.visible = !!go; if (go) this.ring.position.set(p.floor!.x, .03, p.floor!.z); this.wake() }
  }
  private onKey = (e: KeyboardEvent) => {
    const f = ({ ArrowLeft: () => this.turn(-.2), ArrowRight: () => this.turn(.2), ArrowUp: () => this.inside ? this.zoom(.8) : this.turn(0, -.12), ArrowDown: () => this.inside ? this.zoom(1.25) : this.turn(0, .12), '+': () => this.zoom(.8), '=': () => this.zoom(.8), '-': () => this.zoom(1.25), '0': () => this.home() } as Record<string, () => void>)[e.key]
    if (f) { e.preventDefault(); f() }
  }
  dispose() {
    this.gone = true; this.crowd.dispose(); for (const r of this.reveals) this.unveil(r); this.reveals = []; this.veil.geometry.dispose(); this.veil.material.dispose(); cancelAnimationFrame(this.raf); this.ro.disconnect(); this.io.disconnect(); this.ctl.dispose()
    for (const n of this.nodes.values()) this.drop(n)
    this.scene.traverse(o => { if (o instanceof THREE.Mesh) free(o) })
    this.setStash({}); for (const m of this.prices.values()) { m.map?.dispose(); m.dispose() }
    for (const t of [this.sold, this.pending]) t.dispose()
    this.r.dispose(); this.r.forceContextLoss(); this.r.domElement.remove()
  }
}

function look(p: THREE.Vector3, at: THREE.Vector3, f: number): Pose { return { p, q: new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(p, at, UP)), f } }
/** Schneidet die Strecke im Grundriss ein Hindernis? */
export function crosses(s: Solid, x0: number, z0: number, x1: number, z1: number) {
  let a = 0, b = 1
  for (const [o, d, lo, hi] of [[x0, x1 - x0, s.x0, s.x1], [z0, z1 - z0, s.z0, s.z1]] as const) {
    if (Math.abs(d) < 1e-9) { if (o < lo || o > hi) return false; continue }
    const p = (lo - o) / d, q = (hi - o) / d; a = Math.max(a, Math.min(p, q)); b = Math.min(b, Math.max(p, q)); if (a > b) return false
  }
  return true
}
function free(m: THREE.Mesh, ...shared: THREE.Texture[]) { m.geometry.dispose(); for (const a of (Array.isArray(m.material) ? m.material : [m.material]) as THREE.MeshBasicMaterial[]) { if (a.map && !shared.includes(a.map)) a.map.dispose(); a.dispose() } }
/** Größte Kante der Fototextur eines Quaders. Mehr braucht es im Raum nicht, und die Grafikkarte eines Handys dankt es. */
const PHOTO_MAX = 512
let work: HTMLCanvasElement | null = null
/**
 * Kleine Fototextur für Quader und Liegendes. Ohne dauerhaft gehaltenes Zwischenbild: Der Browser verkleinert direkt (ImageBitmap),
 * und nach dem Hochladen wird es freigegeben. Kann der Browser das nicht, dient ein einziges gemeinsames Arbeitsbild, dessen Punkte kopiert werden.
 * Beide Wege liefern das Bild ungedreht, die Textur dreht es über ihre Abbildung (repeat.y = -1).
 */
async function smallTex(img: HTMLImageElement): Promise<THREE.Texture> {
  const s = Math.min(1, PHOTO_MAX / Math.max(img.naturalWidth, img.naturalHeight)), w = Math.max(1, Math.round(img.naturalWidth * s)), h = Math.max(1, Math.round(img.naturalHeight * s))
  const ready = <T extends THREE.Texture>(t: T) => { t.colorSpace = THREE.SRGBColorSpace; t.flipY = false; t.repeat.set(1, -1); t.offset.set(0, 1); t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t }
  try {
    const b = await createImageBitmap(img, { resizeWidth: w, resizeHeight: h, resizeQuality: 'high' })
    if (b.width <= PHOTO_MAX + 1 && b.height <= PHOTO_MAX + 1) { const t = ready(new THREE.Texture(b)); t.onUpdate = () => { b.close(); t.onUpdate = null as never }; return t }
    b.close()
  } catch { /* älterer Browser */ }
  work ??= document.createElement('canvas'); work.width = w; work.height = h
  const g = work.getContext('2d', { willReadFrequently: true })!; g.drawImage(img, 0, 0, w, h)
  return ready(new THREE.DataTexture(new Uint8Array(g.getImageData(0, 0, w, h).data.buffer), w, h, THREE.RGBAFormat))
}
/** Lädt ein Foto, und nach einem Fehler einmal erneut nach kurzer Pause. */
function twice(url: string) { return loadImage(url).catch(() => new Promise<HTMLImageElement>((res, rej) => setTimeout(() => loadImage(url).then(res, rej), 2500))) }
/** Mittlere Farbe des oberen Fotorands, aufgehellt, für die Seiten eines Quaders. Lässt sie sich nicht lesen, ein helles neutrales Beige, nie Schwarz. */
function edgeColor(img: HTMLImageElement) {
  try {
    const c = document.createElement('canvas'); c.width = 8; c.height = 2; const g = c.getContext('2d')!; g.drawImage(img, 0, 0, img.naturalWidth, Math.max(1, img.naturalHeight * .04), 0, 0, 8, 2)
    const px = g.getImageData(0, 0, 8, 2).data; let R = 0, G = 0, B = 0, A = 0; for (let i = 0; i < px.length; i += 4) { R += px[i]!; G += px[i + 1]!; B += px[i + 2]!; A += px[i + 3]! } c.width = c.height = 0
    if (A > 16 * 128) return new THREE.Color(R / 16 / 255, G / 16 / 255, B / 16 / 255).lerp(new THREE.Color('#ffffff'), .35)
  } catch { /* gesperrt oder kein Speicher */ }
  return new THREE.Color('#e9e4da')
}
function tex(c: HTMLCanvasElement) { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t }
function canvas(size: number, draw: (g: CanvasRenderingContext2D, s: number) => void) { const c = document.createElement('canvas'); c.width = c.height = size; draw(c.getContext('2d')!, size); const t = tex(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t }
function planks(c: string) {
  return canvas(512, (g, s) => {
    const n = 8, h = s / n, shade = (f: number) => `#${new THREE.Color(c).multiplyScalar(f).getHexString()}`
    g.fillStyle = shade(.97); g.fillRect(0, 0, s, s)
    for (let r = 0; r < n; r++) { for (let k = -1; k < 3; k++) { const x = (r * 197) % s + k * s / 2 - s; g.fillStyle = shade(.94 + ((r * 3 + k * 5 + 8) % 5) * .025); g.fillRect(x, r * h, s / 2, h); g.fillStyle = 'rgba(90,60,30,.2)'; g.fillRect(x, r * h, 2, h) } g.fillRect(0, r * h, s, 2) }
  })
}
function concrete() { return canvas(512, (g, s) => { g.fillStyle = '#d6d8d8'; g.fillRect(0, 0, s, s); for (let i = 0; i < 260; i++) { g.fillStyle = i % 2 ? 'rgba(255,255,255,.07)' : 'rgba(90,100,110,.035)'; const x = Math.random() * s, y = Math.random() * s, r = 8 + Math.random() * 40; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill() } g.strokeStyle = 'rgba(90,100,110,.35)'; g.lineWidth = 3; g.strokeRect(0, 0, s, s) }) }
function tiles() { return canvas(512, (g, s) => { const h = s / 4; for (let i = 0; i < 16; i++) { const x = i % 4, y = i >> 2; g.fillStyle = (x + y) % 2 ? '#f4f2ed' : '#e9ecec'; g.fillRect(x * h, y * h, h, h); g.strokeStyle = 'rgba(110,120,130,.16)'; g.lineWidth = 3; g.strokeRect(x * h, y * h, h, h) } }) }
