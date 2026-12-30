import { expect, test } from 'vitest'
import { KIDS_MARK, NOTE_MAX, collected, dueOf, forKids, kidsNote, settleHunt, totalOf, withKids, type Hunt } from './stars'
import type { Item } from './types'

const I = (id: string, room: string, o: Partial<Item> = {}): Item => ({ id, title: id, room, place: 'floor', price: 10, status: 'available', h: .5, ar: 1, mode: 'cutout', tags: ['toy'], ...o })
const rooms = [{ id: 'kids', theme: 'kids' as const }, { id: 'living' }, { id: 'garage' }, { id: 'kitchen' }, { id: 'hall' }], reach = (i: Item) => (i.place === 'closet' ? 12 : 0), none: Hunt = { hide: [], found: [] }
const roomsOf = (h: Hunt, items: Item[]) => h.hide.map(id => items.find(i => i.id === id)!.room)
const many = [...['k1', 'k2', 'k3', 'k4'].map(x => I(x, 'kids')), I('l1', 'living'), I('g1', 'garage'), I('g2', 'garage'), I('c1', 'kitchen', { place: 'closet' }), I('desk', 'hall', { tags: ['furniture'] })]

test('fünf Sterne an Kindersachen, höchstens zwei im Kinderzimmer, einer im Schrank', () => {
  const h = settleHunt(none, many, rooms, reach), r = roomsOf(h, many)
  expect(h.hide).toHaveLength(5); expect(new Set(r).size).toBeGreaterThanOrEqual(3); expect(r.filter(x => x === 'kids').length).toBeLessThanOrEqual(2); expect(h.hide).not.toContain('desk'); expect(h.hide).toContain('c1'); expect(settleHunt(h, many, rooms, reach)).toBe(h)
})
test('nur Kinderzimmer: weniger Sterne statt zu viele, unerreichbare nie', () => { expect(totalOf(settleHunt(none, many.slice(0, 4), rooms, reach))).toBe(2); expect(totalOf(settleHunt(none, many, rooms, () => null))).toBe(0) })
test('verkauft: ein anderer rückt nach, Gefundenes zählt weiter, der Rest bleibt', () => {
  let h: Hunt = { ...settleHunt(none, many, rooms, reach), on: true }; const [a, b, ...rest] = h.hide as [string, string]
  h = collected(h, many.find(i => i.id === a)!); expect(h.found).toHaveLength(1); const left = many.map(i => (i.id === a || i.id === b ? { ...i, status: 'sold' as const } : i)), n = settleHunt(h, left, rooms, reach)
  expect(n.found).toHaveLength(1); expect(totalOf(n)).toBe(5); expect(n.hide).not.toContain(b); expect(n.hide).toEqual(expect.arrayContaining(rest)); expect(n.hide).not.toContain(a)
})
test('gewonnen erst mit allen Sternen, und es bleibt dabei', () => {
  let h: Hunt = { ...settleHunt(none, many, rooms, reach), on: true }; expect(collected({ ...h, on: false }, many[0]!).found).toHaveLength(0); expect(collected(h, I('fremd', 'living'))).toBe(h)
  for (const id of [...h.hide]) { expect(h.won).toBeUndefined(); h = collected(h, many.find(i => i.id === id)!) } expect(h.won).toBe(true); expect(settleHunt(h, [], rooms, reach)).toBe(h); expect(settleHunt(h, many, rooms, reach)).toBe(h)
})
test('Rest ausverkauft: Die kleinere Zahl gilt. Ohne einen gefundenen Stern gibt es nichts', () => { const h: Hunt = { on: true, hide: ['l1'], found: [{ id: 'x', room: 'garage' }] }; expect(settleHunt(h, [I('desk', 'hall', { tags: [] })], rooms, reach).won).toBe(true); expect(settleHunt({ on: true, hide: ['l1'], found: [] }, [I('desk', 'hall', { tags: [] })], rooms, reach).won).toBeUndefined() })
test('was für Kinder ist', () => { expect(forKids(I('a', 'x', { tags: ['baby'], title: 'Medela Freestyle breast pump set' }))).toBe(false); expect(forKids(I('a', 'x', { tags: ['baby'], title: 'U-shaped pregnancy pillow' }))).toBe(false); expect(forKids(I('a', 'x', { tags: ['shoes'], title: 'Kickers toddler boots' }))).toBe(true); expect(forKids(I('a', 'x', { tags: ['games'], title: 'PlayStation 4' }))).toBe(false) })
test('10 % nur auf Festpreise, ganze Dollar', () => {
  expect(dueOf([{ price: 100 }, { price: 30, offer: 20 }], true)).toEqual({ full: 120, off: 10, pay: 110 }); expect(dueOf([{ price: 100 }, { price: 30, offer: null }], false)).toEqual({ full: 130, off: 0, pay: 130 })
  expect(dueOf([{ price: 25 }], true).off).toBe(3); expect(dueOf([{ price: 24 }], true).off).toBe(2); expect(dueOf([{ price: 4 }], true).off).toBe(0); expect(dueOf([{ price: 50, offer: 40 }], true).off).toBe(0); expect(dueOf([], true)).toEqual({ full: 0, off: 0, pay: 0 })
})
test('Markierung in der Nachricht', () => {
  expect(kidsNote(withKids('Hallo\nDu', true))).toEqual({ kids: true, note: 'Hallo\nDu' }); expect(kidsNote(withKids('', true))).toEqual({ kids: true, note: '' }); expect(kidsNote(withKids('Hallo', false))).toEqual({ kids: false, note: 'Hallo' }); expect(kidsNote(`Hi\n${KIDS_MARK}`).kids).toBe(false)
  expect(withKids('x'.repeat(NOTE_MAX), true)).toHaveLength(400); expect(KIDS_MARK).not.toMatch(/[<>\n$]/)
})
