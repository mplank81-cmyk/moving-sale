import { expect, test } from 'vitest'
import { circleTurn, mod, near } from './spin'
const run = (pts: [number, number][]) => { const f = circleTurn(); return pts.reduce((s, [x, y], i) => s + f(x, y, 1000 + i * 16), 0) }
const circle = (turns: number, dir = 1, r = 60, n = 30) => Array.from({ length: Math.round(turns * n) }, (_, i): [number, number] => [300 + r * Math.cos(dir * i / n * 2 * Math.PI), 300 + r * Math.sin(dir * i / n * 2 * Math.PI)])
test('Kreise drehen, Richtung stimmt', () => { expect(run(circle(3))).toBeGreaterThan(2 * Math.PI * 2); expect(run(circle(3, -1))).toBeLessThan(-2 * Math.PI * 2); expect(run(circle(3, 1, 25, 20))).toBeGreaterThan(8) })
test('Normale Mausbewegung dreht nicht', () => {
  expect(run(Array.from({ length: 60 }, (_, i) => [i * 9, 200 + i]))).toBe(0); expect(run(circle(.5))).toBe(0)
  expect(run(Array.from({ length: 90 }, (_, i) => [i * 8, 200 + 60 * Math.sin(i / 7)]))).toBe(0)
  expect(run(Array.from({ length: 60 }, (_, i) => [300 + (Math.floor(i / 10) % 2 ? 10 - i % 10 : i % 10) * 20, 200]))).toBe(0)
})
test('Ringweg nimmt die kurze Seite', () => { expect(near(0, 19, 20, true)).toBe(-1); expect(near(20, 1, 20, true)).toBe(21); expect(near(2, 4, 5, false)).toBe(4); expect(mod(-1, 5)).toBe(4) })
