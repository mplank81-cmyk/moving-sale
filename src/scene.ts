import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import type { Item, Plan, RoomDef, Side } from './types'
import { displaySize, type Placed } from './placement'
import { WALL_H, WALL_T, fixturesOf } from './fixtures'
import { badgeCanvas, haloCanvas, loadImage, makeSticker, noteCanvas, type Sticker } from './sticker'

export interface SceneItem { item: Item; url: string; note: string | null }
export interface Callbacks { onItem(id: string): void; onRoom(id: string): void; onCloset(room: string): void; onLabels(p: Record<string, { x: number; y: number }>): void }
interface Node3 { id: string; room: string; placed: Placed; group: THREE.Group; face: THREE.Group; mesh?: THREE.Mesh; sticker?: Sticker; sharp?: boolean; size: THREE.Vector2; dead?: boolean; last: SceneItem }
interface Wall { room: RoomDef; side: Side; g: THREE.Group; axis: 'x' | 'z'; at: number }
interface Closet { doors: { pivot: THREE.Object3D; dir: number }[]; hit: THREE.Object3D[]; center: THREE.Vector3; open: number; to: number }

export function webgl(): boolean { try { return !!document.createElement('canvas').getContext('webgl2') } catch { return false } }

const COLORS = { living: '#d9e6ec', kitchen: '#f4ead2', bedroom: '#e3dff0', bath: '#d3e9e6', balcony: '#e9efe2', hall: '#ece7e1', garage: '#dfe3e6' } as const
const WOOD = '#d8c3a5', PLAIN = '#f3f5f6', EDGE = '#c9d3da'
const MAX_AZ = 1.15

export class Scene {
  private r: THREE.WebGLRenderer
  private scene = new THREE.Scene()
  private cam = new THREE.PerspectiveCamera(36, 1, .1, 90)
  private ctl: OrbitControls
  private nodes = new Map<string, Node3>()
  private walls: Wall[] = []
  private groups: Record<string, THREE.Group> = {}
  private floors: { id: string; mesh: THREE.Mesh }[] = []
  private closets: Record<string, Closet> = {}
  /** An der Rückwand befestigt: verschwindet mit ihr, statt in der Luft zu hängen. */
  private mounted: { room: string; o: THREE.Object3D }[] = []
  private W: number; private D: number
  private room: RoomDef | null = null
  private focus: string | null = null
  private hover: string | null = null
  private tween: { t0: number; ms: number; a: THREE.Vector3; b: THREE.Vector3; s: THREE.Spherical; e: THREE.Spherical } | null = null
  private raf = 0; private last = 0; private dirty = true; private gone = false; private started = false
  private down: { x: number; y: number } | null = null
  private ro: ResizeObserver
  private blob = blobTex()
  private sold = tex(badgeCanvas('Sold', '#d93a2b')); private pending = tex(badgeCanvas('On hold', '#51657a'))
  private geo = new Map<string, THREE.BufferGeometry>(); private mats = new Map<string, THREE.Material>()
  private calls: Callbacks

  constructor(private host: HTMLElement, private plan: Plan, cb: Callbacks, private reduced: boolean) {
    this.calls = cb
    this.W = Math.max(...plan.rooms.map(r => r.x + r.w)); this.D = Math.max(...plan.rooms.map(r => r.z + r.d))
    this.r = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' })
    this.r.setPixelRatio(Math.min(devicePixelRatio, 2))
    this.r.shadowMap.enabled = true; this.r.shadowMap.type = THREE.PCFShadowMap; this.r.shadowMap.autoUpdate = false; this.r.shadowMap.needsUpdate = true
    const el = this.r.domElement
    el.tabIndex = 0; el.setAttribute('role', 'application')
    el.setAttribute('aria-label', '3D view of the apartment. Arrow keys turn, plus and minus zoom. Every item is also in the list below.')
    host.appendChild(el)
    this.scene.add(new THREE.HemisphereLight('#ffffff', '#e4e0da', 2.4))
    const sun = new THREE.DirectionalLight('#fff4e4', 1.6), R = Math.max(this.W, this.D) * .75
    sun.position.set(this.W / 2 + 5, 14, this.D / 2 + 8); sun.target.position.set(this.W / 2, 0, this.D / 2)
    sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.radius = 5; sun.shadow.bias = -.0006; sun.shadow.normalBias = .03
    Object.assign(sun.shadow.camera, { left: -R, right: R, top: R, bottom: -R, near: 1, far: 40 })
    this.scene.add(sun, sun.target)
    for (const room of plan.rooms) this.build(room)
    this.ctl = new OrbitControls(this.cam, el)
    Object.assign(this.ctl, { enableDamping: !reduced, dampingFactor: .1, minDistance: .7, maxDistance: 60, minPolarAngle: .25, maxPolarAngle: 1.48, minAzimuthAngle: -MAX_AZ, maxAzimuthAngle: MAX_AZ, rotateSpeed: .7, zoomSpeed: .9 })
    el.style.touchAction = 'pan-y' // Senkrecht wischen scrollt die Seite, seitlich dreht den Raum.
    this.ctl.addEventListener('change', this.wake); this.ctl.addEventListener('start', () => { this.tween = null })
    el.addEventListener('pointerdown', e => { this.down = { x: e.clientX, y: e.clientY } })
    el.addEventListener('pointerup', this.onUp); el.addEventListener('pointermove', this.onMove)
    el.addEventListener('pointerleave', () => { this.hover = null; this.halo(); this.wake() })
    el.addEventListener('keydown', this.onKey)
    this.ro = new ResizeObserver(() => this.resize()); this.ro.observe(host)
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
    if (r.type === 'living' || r.type === 'bedroom') {
      for (const [k, c] of [[1, '#d3c6b2'], [.9, '#ebe3d6']] as const) {
        const rug = new THREE.Mesh(new THREE.PlaneGeometry(r.w * .62 * k + .1 * (1 - k), r.d * .42 * k), this.mat(c)); rug.rotation.x = -Math.PI / 2; rug.position.set(r.w / 2, .006 + (1 - k) * .05, r.d * .64); rug.receiveShadow = true; fx.add(rug)
      }
    }
    for (const s of ['back', 'front', 'left', 'right'] as const) if (!r.open?.includes(s)) this.wall(r, s)
    for (const x of fixturesOf(r)) {
      const cx = x.x + x.w / 2, cz = x.z + x.d / 2
      if (x.kind === 'closet') this.closet(r, fx, x)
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
        if (x.kind === 'vanity') { const m = new THREE.Mesh(new THREE.PlaneGeometry(x.w * .8, .8), new THREE.MeshBasicMaterial({ color: '#eef8fb' })); m.position.set(cx, 1.65, .07); fx.add(m); this.mounted.push({ room: r.id, o: m }) }
      }
    }
  }

  private wall(r: RoomDef, side: Side) {
    const g = new THREE.Group(), horiz = side === 'back' || side === 'front', len = horiz ? r.w : r.d, T = WALL_T
    const rail = r.type === 'balcony' && side !== 'back', H = rail ? 1.05 : WALL_H, c = rail ? '#dfe6ea' : COLORS[r.type]
    const at = side === 'back' ? r.z : side === 'front' ? r.z + r.d : side === 'left' ? r.x : r.x + r.w
    const inner = side === 'back' || side === 'left' ? T / 2 : -T / 2
    const seg = (a: number, b: number, y: number, h: number, col = c, t = T, off = 0) => {
      if (b - a < .02) return
      if (horiz) this.box(g, b - a, h, t, r.x + (a + b) / 2, y, at + inner + off, col, 0, false)
      else this.box(g, t, h, b - a, at + inner + off, y, r.z + (a + b) / 2, col, 0, false)
    }
    const holes = [
      ...(r.doors ?? []).filter(d => d.side === side).map(d => ({ a: d.at - (d.w ?? .9) / 2, b: d.at + (d.w ?? .9) / 2, y0: 0, y1: 2.05, win: false })),
      ...(r.window ?? []).filter(w => w.side === side).map(w => ({ a: w.from, b: w.to, y0: .8, y1: 2.2, win: true })),
      ...(r.gate?.side === side ? [{ a: r.gate.from, b: r.gate.to, y0: 0, y1: 2.15, win: false }] : []),
    ].sort((p, q) => p.a - q.a)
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
    this.scene.add(g); this.walls.push({ room: r, side, g, axis: horiz ? 'z' : 'x', at })
  }

  private closet(r: RoomDef, p: THREE.Group, o: { x: number; z: number; w: number; d: number; h: number; y: number; levels: number[] }) {
    const g = new THREE.Group(); g.position.set(o.x + o.w / 2, o.y, o.z); p.add(g)
    const { w, h, d } = o, hit: THREE.Object3D[] = []
    hit.push(this.box(g, .03, h, d, -w / 2 + .015, 0, d / 2, PLAIN, .005), this.box(g, .03, h, d, w / 2 - .015, 0, d / 2, PLAIN, .005), this.box(g, w, .035, d, 0, h - .02, d / 2, PLAIN, .006), this.box(g, w, .035, d, 0, 0, d / 2, PLAIN, .006))
    this.box(g, w - .05, h - .04, .015, 0, .02, .01, WOOD, 0)
    for (const y of o.levels) this.box(g, w - .06, .02, d - .08, 0, y, d / 2 - .02, WOOD, 0)
    const doors = [1, -1].map(dir => {
      const pivot = new THREE.Group(); pivot.position.set(-dir * (w / 2 - .005), 0, d); g.add(pivot)
      const dw = w / 2 - .01
      hit.push(this.box(pivot, dw, h - .02, .03, dir * dw / 2, .01, .016, '#ffffff', .01), this.box(pivot, .025, .14, .04, dir * (dw - .05), h / 2 - .07, .05, '#1f5fd6', .01))
      return { pivot, dir }
    })
    if (o.y > 1) this.mounted.push({ room: r.id, o: g })
    this.closets[r.id] = { doors, hit, center: new THREE.Vector3(r.x + o.x + w / 2, o.y + h / 2, r.z + o.z + d), open: 0, to: 0 }
  }

  /* ---------- Zustand ---------- */
  setRoom(id: string | null) {
    const r = this.plan.rooms.find(x => x.id === id) ?? null
    if (this.started && r === this.room) return
    const first = !this.started; this.started = true; this.room = r; this.focus = null
    this.visibility(); this.home(first)
  }
  setItems(list: { room: string; placed: Placed[] }[], data: (i: Item) => SceneItem) {
    const keep = new Set<string>()
    for (const { room, placed } of list) for (const p of placed) {
      const d = data(p.item), key = [p.item.id, room, d.url, p.spot.x.toFixed(2), p.spot.y.toFixed(2), p.spot.z.toFixed(2)].join('|')
      keep.add(key)
      const n = this.nodes.get(key) ?? this.add(key, room, p, d)
      this.tag(n, d)
    }
    for (const [k, n] of this.nodes) if (!keep.has(k)) { this.drop(n); this.nodes.delete(k) }
    this.visibility(); this.wake()
  }
  setCloset(room: string, open: boolean) { const c = this.closets[room]; if (!c) return; c.to = open ? 1 : 0; if (this.reduced) c.open = c.to; this.doors(); this.wake() }
  hasCloset(room: string) { return !!this.closets[room] }
  focusCloset(room: string) { const c = this.closets[room]; if (c) this.fly(c.center.clone().setZ(c.center.z - .2), new THREE.Spherical(this.dist(1.9), 1.36, .1)) }
  focusItem(id: string | null) {
    this.focus = id
    const n = id ? [...this.nodes.values()].find(x => x.id === id) : undefined
    if (n) {
      const c = n.group.position.clone(); if (n.placed.spot.kind !== 'wall') c.y += n.size.y / 2
      const s = Math.max(n.size.x / Math.min(1, this.cam.aspect), n.size.y, .4)
      this.fly(c, new THREE.Spherical(Math.max(n.placed.spot.kind === 'closet' ? 1.7 : 1.1, s * 2.05), n.placed.spot.kind === 'floor' ? 1.22 : 1.36, .12))
      this.sharpen(n)
    } else if (this.started) this.home()
    this.doors(); this.halo(); this.wake()
  }
  /** Der ausgewählte Artikel bekommt das Foto in voller Schärfe, die übrigen bleiben klein und schnell. */
  private sharpen(n: Node3) {
    if (n.sharp || !n.mesh) return
    n.sharp = true
    void loadImage(n.last.url).then(img => {
      if (n.dead || this.gone || Math.max(img.naturalWidth, img.naturalHeight) <= 420) return
      const m = n.mesh!.material as THREE.MeshBasicMaterial, old = m.map
      const t = tex(makeSticker(img, n.placed.item.mode, 1100).canvas); t.anisotropy = 8; m.map = t; old?.dispose(); this.wake()
    }).catch(() => { n.sharp = false })
  }
  home(instant = false) {
    const a = this.cam.aspect, r = this.room
    if (!r) {
      // So weit weg, dass der ganze Grundriss ins Bild passt.
      const d = Math.max(this.dist(this.W * 1.12 + (a < 1 ? 0 : 1)), this.D * .78 / Math.tan(THREE.MathUtils.degToRad(this.cam.fov / 2)) / 2 + 2)
      this.fly(new THREE.Vector3(this.W / 2, .1, this.D * .5), new THREE.Spherical(Math.min(d, 55) + this.D * .35, a < 1 ? .5 : .72, 0), instant)
    } else this.fly(new THREE.Vector3(r.x + r.w / 2, .75, r.z + r.d * .45), new THREE.Spherical(THREE.MathUtils.clamp(this.dist(r.w * (a < 1 ? .92 : 1.12)) + r.d * .8, 6, 26), 1.08, a < 1 ? .08 : .24), instant)
  }
  /** Abstand, bei dem eine Breite von w Metern ins Bild passt. */
  private dist(w: number) { return w / 2 / (Math.tan(THREE.MathUtils.degToRad(this.cam.fov / 2)) * this.cam.aspect) }
  zoom(f: number) { const s = this.sph(); s.radius = THREE.MathUtils.clamp(s.radius * f, .7, 60); this.fly(this.ctl.target.clone(), s, false, 220) }
  turn(az: number, pol = 0) { const s = this.sph(); s.theta = THREE.MathUtils.clamp(s.theta + az, -MAX_AZ, MAX_AZ); s.phi = THREE.MathUtils.clamp(s.phi + pol, .25, 1.48); this.fly(this.ctl.target.clone(), s, false, 180) }
  private sph() { return new THREE.Spherical().setFromVector3(this.cam.position.clone().sub(this.ctl.target)) }

  private visibility() {
    const r = this.room
    for (const x of this.plan.rooms) {
      // Räume zwischen Betrachter und aktuellem Raum werden leer gezeigt, damit nichts verdeckt.
      const show = !r || x === r || x.partOf === r.id || x.z + x.d <= r.z + .01
      if (this.groups[x.id]!.visible !== show) this.r.shadowMap.needsUpdate = true
      this.groups[x.id]!.visible = show
    }
    this.doors()
  }
  private doors() {
    for (const c of Object.values(this.closets)) for (const d of c.doors) d.pivot.rotation.y = -d.dir * (1 - Math.pow(1 - c.open, 3)) * 1.95
    const f = this.focus ? [...this.nodes.values()].find(n => n.id === this.focus) : undefined
    // Was vor dem ausgewählten Artikel steht, wird solange ausgeblendet.
    const hides = (n: Node3) => !!f && n !== f && n.placed.spot.kind === 'floor' && n.placed.spot.z > f.placed.spot.z + .1 && Math.abs(n.placed.spot.x - f.placed.spot.x) < (n.size.x + f.size.x) / 2 + .25
    for (const n of this.nodes.values()) n.group.visible = (!this.room || this.room.id === n.room) && !hides(n) && (n.placed.spot.kind !== 'closet' || (this.closets[n.room]?.open ?? 1) > .12)
  }

  /* ---------- Artikel ---------- */
  private add(key: string, room: string, p: Placed, d: SceneItem): Node3 {
    const def = this.plan.rooms.find(r => r.id === room)!, group = new THREE.Group(), face = new THREE.Group()
    group.position.set(def.x + p.spot.x, p.spot.y, def.z + p.spot.z); group.add(face); this.scene.add(group)
    const n: Node3 = { id: p.item.id, room, placed: p, group, face, size: new THREE.Vector2(.4, .4), last: d }
    this.nodes.set(key, n)
    void loadImage(d.url).then(img => {
      if (n.dead || this.gone) return
      const st = makeSticker(img, p.item.mode, 420), want = displaySize({ h: p.item.h, ar: st.aspect }, p.spot.maxW, p.spot.maxH), floor = p.spot.kind === 'floor'
      const m = new THREE.Mesh(new THREE.PlaneGeometry(want.w, want.h), new THREE.MeshBasicMaterial({ map: tex(st.canvas), alphaTest: .5, toneMapped: false, side: THREE.DoubleSide }))
      m.position.y = p.spot.kind === 'wall' ? 0 : want.h * (.5 - st.pad)
      n.mesh = m; n.sticker = st; n.size.set(want.w, want.h); face.add(m)
      if (p.spot.kind !== 'wall') { const b = new THREE.Mesh(new THREE.PlaneGeometry(want.w * 1.12, Math.min(.5, want.w * .5)), new THREE.MeshBasicMaterial({ map: this.blob, transparent: true, depthWrite: false })); b.rotation.x = -Math.PI / 2; b.position.y = floor ? .02 : .006; b.renderOrder = 1; face.add(b) }
      this.tag(n, n.last); if (this.focus === n.id) this.focusItem(n.id); else if (this.focus) this.doors()
      this.wake()
    }).catch(() => { /* Artikel bleibt über die Liste erreichbar */ })
    return n
  }
  private tag(n: Node3, d: SceneItem) {
    n.last = d; if (!n.mesh) return
    const st = d.item.status, t = st === 'sold' ? 'sold' : d.note ? `n:${d.note}` : st === 'pending' ? 'pending' : ''
    ;(n.mesh.material as THREE.MeshBasicMaterial).color.set(st === 'sold' ? '#aeb7be' : '#ffffff')
    const old = n.face.getObjectByName('tag') as THREE.Mesh | undefined
    if ((old?.userData.t ?? '') === t) return
    if (old) { n.face.remove(old); free(old, this.sold, this.pending) }
    if (!t) return
    const s = THREE.MathUtils.clamp(Math.max(n.size.x, n.size.y) * .42, .15, .4)
    const m = new THREE.Mesh(new THREE.PlaneGeometry(s, s), new THREE.MeshBasicMaterial({ map: t === 'sold' ? this.sold : t === 'pending' ? this.pending : tex(noteCanvas(d.note!)), transparent: true, toneMapped: false }))
    m.name = 'tag'; m.userData.t = t; m.renderOrder = 3; m.rotation.z = d.note ? -.08 : .1
    m.position.set(n.size.x * .5 - s * .3, n.mesh.position.y + n.size.y * .5 - s * .35, .025); n.face.add(m)
  }
  private halo() {
    for (const n of this.nodes.values()) {
      const h = n.face.getObjectByName('halo') as THREE.Mesh | undefined, want = n.id === this.focus || n.id === this.hover
      if (want && !h && n.mesh && n.sticker) {
        const { canvas, m: pad } = haloCanvas(n.sticker.canvas), src = n.sticker.canvas
        const m = new THREE.Mesh(new THREE.PlaneGeometry(n.size.x * (1 + 2 * pad / src.width), n.size.y * (1 + 2 * pad / src.height)), new THREE.MeshBasicMaterial({ map: tex(canvas), alphaTest: .5, toneMapped: false, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 4 }))
        m.name = 'halo'; m.position.copy(n.mesh.position); m.position.z = -.008; n.face.add(m)
      } else if (!want && h) { n.face.remove(h); free(h) }
    }
  }
  private drop(n: Node3) { n.dead = true; this.scene.remove(n.group); n.group.traverse(o => { if (o instanceof THREE.Mesh) free(o, this.sold, this.pending, this.blob) }) }

  /* ---------- Bild ---------- */
  private fly(b: THREE.Vector3, e: THREE.Spherical, instant = false, ms = 750) {
    if (instant || this.reduced) { this.tween = null; this.ctl.target.copy(b); this.cam.position.setFromSpherical(e).add(b); this.ctl.update() }
    else this.tween = { t0: performance.now(), ms, a: this.ctl.target.clone(), b, s: this.sph(), e }
    this.wake()
  }
  private wake = () => { this.dirty = true }
  private loop = (now: number) => {
    if (this.gone) return
    this.raf = requestAnimationFrame(this.loop)
    const dt = Math.min(.05, (now - this.last) / 1000); this.last = now
    const w = this.tween
    if (w) {
      const k = THREE.MathUtils.clamp((now - w.t0) / w.ms, 0, 1), e = k < .5 ? 4 * k ** 3 : 1 - (-2 * k + 2) ** 3 / 2, L = THREE.MathUtils.lerp
      this.ctl.target.lerpVectors(w.a, w.b, e)
      this.cam.position.setFromSpherical(new THREE.Spherical(L(w.s.radius, w.e.radius, e), L(w.s.phi, w.e.phi, e), L(w.s.theta, w.e.theta, e))).add(this.ctl.target)
      if (k >= 1) this.tween = null
      this.dirty = true
    }
    let moved = false
    for (const c of Object.values(this.closets)) if (c.open !== c.to) { const d = c.to - c.open; c.open = Math.abs(d) < .02 ? c.to : c.open + Math.sign(d) * Math.min(Math.abs(d), dt * 2); moved = true }
    if (moved) { this.doors(); this.r.shadowMap.needsUpdate = true; this.dirty = true }
    this.ctl.update()
    if (!this.tween) {
      const t = this.ctl.target, id = this.room?.id, rs = this.plan.rooms.filter(r => !id || r.id === id || r.partOf === id)
      t.set(THREE.MathUtils.clamp(t.x, Math.min(...rs.map(r => r.x)), Math.max(...rs.map(r => r.x + r.w))), THREE.MathUtils.clamp(t.y, 0, 2.3), THREE.MathUtils.clamp(t.z, Math.min(...rs.map(r => r.z)), Math.max(...rs.map(r => r.z + r.d))))
    }
    if (this.dirty) { this.dirty = false; this.draw() }
  }
  private draw() {
    const cam = this.cam.position, t = this.ctl.target, r = this.room
    for (const w of this.walls) {
      const blocks = w.axis === 'z' ? cam.z > w.at && t.z < w.at + .05 : (cam.x - w.at) * (t.x - w.at) <= .02
      const outer = (w.side === 'back' && w.at < .1) || (w.side === 'left' && w.at < .1) || (w.side === 'right' && w.at > this.W - .1 && w.room.type !== 'hall')
      // Puppenhaus: Außenwände hinten hoch, Innenwände niedrig; im Raum nur die Wände, die nicht im Weg stehen.
      const s = r ? (((w.room === r || w.room.partOf === r.id) && !blocks) || (w.side === 'back' && w.at < .1 && r.z > .1) ? 1 : .04) : w.side === 'front' ? .04 : outer && !(w.axis === 'x' && blocks) ? 1 : .3
      if (w.g.scale.y !== s) { w.g.scale.y = s; this.r.shadowMap.needsUpdate = true }
    }
    const up = (id: string) => this.walls.some(w => w.room.id === id && w.side === 'back' && w.g.scale.y === 1)
    for (const m of this.mounted) m.o.visible = up(m.room)
    for (const n of this.nodes.values()) if (n.placed.spot.kind === 'wall') n.face.visible = up(n.room)
    for (const n of this.nodes.values()) if (n.placed.spot.kind !== 'wall') {
      const lim = n.placed.spot.kind === 'floor' ? 1.15 : .6
      n.face.rotation.y = THREE.MathUtils.clamp(Math.atan2(cam.x - n.group.position.x, cam.z - n.group.position.z), -lim, lim)
    }
    this.r.render(this.scene, this.cam)
    if (!r) this.calls.onLabels(Object.fromEntries(this.plan.rooms.map(x => [x.id, this.project(new THREE.Vector3(x.x + x.w / 2, 0, x.z + x.d - .28))])))
  }
  private project(v: THREE.Vector3) { v.project(this.cam); return { x: (v.x + 1) / 2 * this.host.clientWidth, y: (1 - v.y) / 2 * this.host.clientHeight } }
  /** Für automatisierte Tests. */
  screenPos(id: string) { const n = [...this.nodes.values()].find(x => x.id === id); if (!n?.mesh) return null; return { ...this.project(n.mesh.getWorldPosition(new THREE.Vector3())), visible: n.group.visible } }
  get info(): Record<string, unknown> { return { nodes: this.nodes.size, loaded: [...this.nodes.values()].filter(n => n.mesh).length, busy: !!this.tween, room: this.room?.id ?? null, textures: this.r.info.memory.textures, calls: this.r.info.render.calls } }
  private resize() {
    const w = this.host.clientWidth, h = this.host.clientHeight; if (!w || !h) return
    const before = this.cam.aspect
    this.r.setSize(w, h); this.cam.aspect = w / h; this.cam.updateProjectionMatrix()
    if (Math.abs(before - this.cam.aspect) > .1 && this.started) { if (this.focus) this.focusItem(this.focus); else this.home(true) }
    this.draw()
  }

  /* ---------- Eingabe ---------- */
  private pick(e: PointerEvent): { item?: string; room?: string; closet?: string } {
    const b = this.r.domElement.getBoundingClientRect(), ray = new THREE.Raycaster()
    ray.setFromCamera(new THREE.Vector2((e.clientX - b.left) / b.width * 2 - 1, 1 - (e.clientY - b.top) / b.height * 2), this.cam)
    const own = new Map<THREE.Object3D, Node3>(), hits = new Map<THREE.Object3D, string>()
    for (const n of this.nodes.values()) if (n.group.visible && n.mesh) own.set(n.mesh, n)
    if (this.room) for (const o of this.closets[this.room.id]?.hit ?? []) hits.set(o, this.room.id)
    const fl = new Map(this.floors.map(f => [f.mesh as THREE.Object3D, f.id]))
    for (const h of ray.intersectObjects([...own.keys(), ...hits.keys(), ...fl.keys()], false)) {
      const n = own.get(h.object)
      if (n) { if (h.uv && n.sticker!.hit(h.uv.x, h.uv.y)) return { item: n.id }; continue }
      const c = hits.get(h.object); if (c) return { closet: c }
      const f = fl.get(h.object); return f && f !== this.room?.id ? { room: f } : {}
    }
    return {}
  }
  private onUp = (e: PointerEvent) => {
    const d = this.down; this.down = null
    if (!d || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 7) return
    const p = this.pick(e)
    // In der Übersicht führt jeder Klick zuerst in den Raum, dort sind Artikel groß genug zum Treffen.
    if (!this.room && p.item) this.calls.onRoom([...this.nodes.values()].find(n => n.id === p.item)!.room)
    else if (p.item) this.calls.onItem(p.item)
    else if (p.closet) this.calls.onCloset(p.closet)
    else if (p.room) this.calls.onRoom(p.room)
  }
  private onMove = (e: PointerEvent) => {
    if (e.pointerType !== 'mouse' || e.buttons) return
    const p = this.pick(e); this.r.domElement.style.cursor = p.item || p.room || p.closet ? 'pointer' : 'grab'
    const h = (this.room && p.item) || null
    if (h !== this.hover) { this.hover = h; this.halo(); this.wake() }
  }
  private onKey = (e: KeyboardEvent) => {
    const f = ({ ArrowLeft: () => this.turn(-.2), ArrowRight: () => this.turn(.2), ArrowUp: () => this.turn(0, -.12), ArrowDown: () => this.turn(0, .12), '+': () => this.zoom(.8), '=': () => this.zoom(.8), '-': () => this.zoom(1.25), '0': () => this.home() } as Record<string, () => void>)[e.key]
    if (f) { e.preventDefault(); f() }
  }
  dispose() {
    this.gone = true; cancelAnimationFrame(this.raf); this.ro.disconnect(); this.ctl.dispose()
    for (const n of this.nodes.values()) this.drop(n)
    this.scene.traverse(o => { if (o instanceof THREE.Mesh) free(o) })
    for (const t of [this.blob, this.sold, this.pending]) t.dispose()
    this.r.dispose(); this.r.forceContextLoss(); this.r.domElement.remove()
  }
}

function free(m: THREE.Mesh, ...shared: THREE.Texture[]) { m.geometry.dispose(); const a = m.material as THREE.MeshBasicMaterial; if (a.map && !shared.includes(a.map)) a.map.dispose(); a.dispose() }
function tex(c: HTMLCanvasElement) { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t }
function canvas(size: number, draw: (g: CanvasRenderingContext2D, s: number) => void) { const c = document.createElement('canvas'); c.width = c.height = size; draw(c.getContext('2d')!, size); const t = tex(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t }
function blobTex() { return canvas(64, g => { const r = g.createRadialGradient(32, 32, 4, 32, 32, 31); r.addColorStop(0, 'rgba(40,30,30,.42)'); r.addColorStop(1, 'rgba(40,30,30,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64) }) }
function planks(c: string) {
  return canvas(512, (g, s) => {
    const n = 8, h = s / n, shade = (f: number) => `#${new THREE.Color(c).multiplyScalar(f).getHexString()}`
    g.fillStyle = shade(.97); g.fillRect(0, 0, s, s)
    for (let r = 0; r < n; r++) { for (let k = -1; k < 3; k++) { const x = (r * 197) % s + k * s / 2 - s; g.fillStyle = shade(.94 + ((r * 3 + k * 5 + 8) % 5) * .025); g.fillRect(x, r * h, s / 2, h); g.fillStyle = 'rgba(90,60,30,.2)'; g.fillRect(x, r * h, 2, h) } g.fillRect(0, r * h, s, 2) }
  })
}
function concrete() { return canvas(512, (g, s) => { g.fillStyle = '#d6d8d8'; g.fillRect(0, 0, s, s); for (let i = 0; i < 260; i++) { g.fillStyle = i % 2 ? 'rgba(255,255,255,.07)' : 'rgba(90,100,110,.035)'; const x = Math.random() * s, y = Math.random() * s, r = 8 + Math.random() * 40; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill() } g.strokeStyle = 'rgba(90,100,110,.35)'; g.lineWidth = 3; g.strokeRect(0, 0, s, s) }) }
function tiles() { return canvas(512, (g, s) => { const h = s / 4; for (let i = 0; i < 16; i++) { const x = i % 4, y = i >> 2; g.fillStyle = (x + y) % 2 ? '#f4f2ed' : '#e9ecec'; g.fillRect(x * h, y * h, h, h); g.strokeStyle = 'rgba(110,120,130,.16)'; g.lineWidth = 3; g.strokeRect(x * h, y * h, h, h) } }) }
