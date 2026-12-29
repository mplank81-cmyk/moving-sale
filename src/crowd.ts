import * as THREE from 'three'
import { GUIDES, avatar } from './avatars'

/** Andere Besucher, die gerade da sind. k: Zufallszahl des Besuchs, f: Figur, r: Raum, i: Artikel. */
export interface Stroller { k: number; f: string; r: string; i: string }
type P2 = { x: number; z: number }
/** Was die Figuren von der Wohnung wissen müssen. */
export interface Ground { /** Freier Platz in einem Raum oder vor einem Artikel. */ spot(s: Stroller, taken: P2[]): P2 | null; way(a: P2, b: P2): P2[]; door: P2 | null }
/** So viele Figuren höchstens je Raum. Gezählt werden alle. */
export const PER_ROOM = 6
const HOP = .42, SPEED = 1.5
interface Body { sprite: THREE.Sprite; key: string; path: P2[]; at: P2; goal: P2; hop: number; size: number; to: number }

const pictures = new Map<string, Promise<THREE.Texture>>()
function picture(id: string) {
  let p = pictures.get(id)
  if (!p) pictures.set(id, p = new Promise((ok, no) => {
    const img = new Image(); img.onload = () => {
      const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d')!
      // Heller Rand, damit die Figur sich von jedem Hintergrund abhebt.
      g.shadowColor = '#fff'; g.shadowBlur = 7; for (let n = 0; n < 3; n++) g.drawImage(img, 14, 14, 228, 220)
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; ok(t)
    }; img.onerror = no
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(avatar(id).replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" width="456" height="440" '))}`
  }))
  return p
}

/** Kleine Figuren der anderen Besucher. Sie hüpfen von Raum zu Raum und lassen sich nicht anklicken. */
export class Crowd {
  private all = new Map<number, Body>(); private gone = false; private rest = 3; private turn = 0
  constructor(private scene: THREE.Scene, private ground: Ground, private still: boolean, private wake: () => void) {}
  get bodies() { return [...this.all].map(([k, b]) => ({ k, ...b.at, key: b.key, moving: b.path.length > 0, visible: b.sprite.visible, opacity: b.sprite.material.opacity })) }
  set(list: Stroller[]) {
    const n = new Map<string, number>(), show = [...list].sort((a, b) => a.k - b.k).filter(s => { if (!s.r || !GUIDES.some(g => g.id === s.f)) return false; const c = (n.get(s.r) ?? 0) + 1; n.set(s.r, c); return c <= PER_ROOM }), ids = new Set(show.map(s => s.k))
    for (const [k, b] of this.all) if (!ids.has(k)) b.to = 0
    for (const s of show) {
      const key = `${s.r}|${s.i}`, old = this.all.get(s.k); if (old) old.to = 1
      if (old?.key === key) continue
      const goal = this.ground.spot(s, [...this.all].filter(([k]) => k !== s.k).map(([, b]) => b.goal)); if (!goal) { if (old) old.to = 0; continue }
      // Wer neu dazukommt, kommt durch die Haustür.
      const from = old?.at ?? this.ground.door ?? goal, path = this.still ? [] : this.ground.way(from, goal).slice(1)
      if (old) { Object.assign(old, { key, goal, path }); if (this.still) old.at = goal }
      else { const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, opacity: 0, depthWrite: false, toneMapped: false })); sprite.center.set(.5, .06); sprite.renderOrder = 3; sprite.visible = false; sprite.raycast = () => {}
        const b: Body = { sprite, key, goal, path, at: this.still ? goal : { ...from }, hop: 0, size: this.still ? 1 : 0, to: 1 }; this.all.set(s.k, b); this.scene.add(sprite)
        void picture(s.f).then(t => { if (this.gone) return; sprite.material.map = t; sprite.material.needsUpdate = true; this.wake() }, () => {}) }
    }
    this.wake()
  }
  /** true: Es hat sich etwas bewegt. */
  step(dt: number, lively: boolean) {
    let moved = false; this.rest -= dt
    for (const [k, b] of this.all) {
      if (b.size !== b.to) { b.size = this.still ? b.to : Math.max(0, Math.min(1, b.size + Math.sign(b.to - b.size) * dt * 2.5)); moved = true; if (!b.size && !b.to) { this.drop(b); this.all.delete(k); continue } }
      if (b.path.length) {
        let go = SPEED * dt; b.hop = (b.hop + dt * SPEED / HOP) % 1; moved = true
        while (go > 0 && b.path.length) { const p = b.path[0]!, d = Math.hypot(p.x - b.at.x, p.z - b.at.z); if (d <= go) { b.at = { ...p }; b.path.shift(); go -= d } else { b.at = { x: b.at.x + (p.x - b.at.x) * go / d, z: b.at.z + (p.z - b.at.z) * go / d }; go = 0 } }
      } else if (b.hop) { b.hop += dt * 2.6; if (b.hop >= 1) b.hop = 0; moved = true }
    }
    // Im Stehen macht ab und zu eine Figur einen kleinen Hüpfer, nur im Raum und nie mehrere zugleich. Das schont den Akku.
    if (lively && !this.still && !moved && this.rest < 0 && this.all.size) { this.rest = 4; const a = [...this.all.values()]; a[this.turn++ % a.length]!.hop = .01 }
    return moved
  }
  /** grow: 0 Übersicht, 1 im Raum. Dicht vor der Kamera verblasst eine Figur. */
  draw(cam: THREE.Vector3, grow: number) {
    for (const b of this.all.values()) {
      const jump = Math.sin(b.hop * Math.PI), tall = THREE.MathUtils.lerp(.95, .46, grow) * b.size, d = Math.hypot(cam.x - b.at.x, cam.z - b.at.z), o = grow > .5 ? THREE.MathUtils.clamp((d - .7) / .6, 0, 1) : 1
      b.sprite.position.set(b.at.x, .02 + jump * tall * .32, b.at.z); b.sprite.scale.set(tall * (1 - jump * .06), tall * (1 + jump * .08), 1); b.sprite.material.opacity = o; b.sprite.visible = !!b.sprite.material.map && b.size > 0 && o > 0
    }
  }
  private drop(b: Body) { b.sprite.removeFromParent(); b.sprite.material.dispose() }
  dispose() { this.gone = true; for (const b of this.all.values()) { b.sprite.material.map = null; this.drop(b) } this.all.clear() }
}
