import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { Glide, Spring, gridOf, wayTo } from './glide'

// Zwei Räume, dazwischen eine Wand bei x = 3 mit einer Tür bei z = 3 bis 4.
const free = (x: number, z: number) => x > .3 && x < 5.7 && z > .3 && z < 4.7 && !(Math.abs(x - 3) < .3 && !(z > 3.2 && z < 3.8)), m = gridOf(0, 6, 5, free)
describe('Kamerafahrt', () => {
  it('geht durch die Tür, nicht durch die Wand', () => {
    const w = wayTo(m, { x: 1, z: 1 }, { x: 5, z: 1 })!; expect(w[0]).toEqual({ x: 1, z: 1 }); expect(w.at(-1)).toEqual({ x: 5, z: 1 })
    for (let i = 1; i < w.length; i++) for (let t = 0; t <= 1; t += .05) expect(free(w[i - 1]!.x + (w[i]!.x - w[i - 1]!.x) * t, w[i - 1]!.z + (w[i]!.z - w[i - 1]!.z) * t)).toBe(true)
  })
  it('meldet, wenn es keinen Weg gibt', () => { expect(wayTo(gridOf(0, 6, 5, x => Math.abs(x - 3) > .3), { x: 1, z: 1 }, { x: 5, z: 1 })).toBeNull() })
  it('kommt an und wird nie ruckartig schneller, auch wenn das Ziel unterwegs wechselt', () => {
    const g = new Glide(new THREE.Vector3(1, 1.4, 1), 0, 0, 70), pose = (x: number, z: number) => ({ p: new THREE.Vector3(x, 1.3, z), q: new THREE.Quaternion(), f: 40 }), dt = 1 / 60
    g.go(wayTo(m, { x: 1, z: 1 }, { x: 5, z: 1 })!, pose(5, 1), 1)
    let p = g.at, v = new THREE.Vector3(), jerk = 0
    for (let i = 0; i < 1500; i++) { if (i === 150) g.go(wayTo(m, g.at, { x: 1, z: 4 })!, pose(1, 4), 1); const q = g.step(dt).p, u = q.clone().sub(p).divideScalar(dt); if (i) jerk = Math.max(jerk, u.distanceTo(v)); v = u; p = q }
    expect(jerk).toBeLessThan(.15); expect(p.distanceTo(new THREE.Vector3(1, 1.3, 4))).toBeLessThan(.2)
  })
  it('Feder überschwingt nicht', () => { const s = new Spring(0, 3); let top = 0; for (let i = 0; i < 600; i++) top = Math.max(top, s.to(1, 1 / 60)); expect(top).toBeLessThanOrEqual(1.0001); expect(s.x).toBeCloseTo(1, 2) })
})
