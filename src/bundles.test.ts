import { expect, test } from 'vitest'
import { bundleOf, dealsHere, freeSpot, gather, grouped, nudge, percent } from './bundles'
import { offered } from './deals'
import type { Deal, Item } from './types'

const I = (id: string, price: number, o: Partial<Item> = {}): Item => ({ id, title: id, room: 'r', place: 'floor', price, status: 'available', h: 1, ar: 1, mode: 'cutout', ...o })
const items = [I('a', 10), I('b', 8), I('c', 7), I('d', 5, { kind: 'book' }), I('e', 5, { kind: 'book' }), I('f', 4, { kind: 'book' }), I('g', 1, { kind: 'book' })]
const deals: Deal[] = [{ id: 'set', title: 'Bath set', price: 20, items: ['a', 'b', 'c'] }, { id: 'any', title: 'Any 3 books', price: 10, count: 3, kind: 'book' }], off = (picked: string[], list = items) => offered(deals, list, i => i.status === 'available', id => picked.includes(id))
const hint = (picked: string[], list = items) => { const n = nudge(off(picked, list), picked, list, deals); return n && [n.o.deal.id, n.item.id, n.saves] }

test('Prozent abgerundet, nie geschönt', () => { expect(percent(25, 20)).toBe(20); expect(percent(30, 20)).toBe(33); expect(percent(100, 90.5)).toBe(9); expect(percent(10, 10)).toBe(0); expect(percent(0, 0)).toBe(0); expect(percent(10, 12)).toBe(0) })
test('ein Teil fehlt: Vorschlag mit der echten Ersparnis', () => { expect(hint(['a', 'b'])).toEqual(['set', 'c', 5]); expect(hint(['a'])).toBeNull(); expect(hint(['a', 'b', 'c'])).toBeNull(); expect(hint([])).toBeNull() })
test('Mengenpreis: eins fehlt, nur wenn es sich lohnt', () => { expect(hint(['d', 'e'])).toEqual(['any', 'f', 4]); expect(hint(['f', 'g'])).toBeNull(); expect(hint(['d'])).toBeNull() })
test('höchstens einer, der mit der größten Ersparnis', () => { expect(hint(['a', 'b', 'd', 'e'])).toEqual(['set', 'c', 5]) })
test('verkauftes Teil: kein Vorschlag, kein Hinweis', () => { const list = items.map(i => (i.id === 'c' ? { ...i, status: 'sold' as const } : i)); expect(hint(['a', 'b'], list)).toBeNull(); expect(bundleOf('a', off([], list))).toBeNull(); expect(bundleOf('a', off([]))?.off).toBe(20); expect(bundleOf('x', off([]))).toBeNull() })
test('nach Gruppen, Verfügbares zuerst, ohne group keine Überschrift', () => {
  const d: Deal[] = [{ ...deals[0]!, group: 'holiday' }, { ...deals[1]!, group: 'kids' }], g = grouped(offered(d, items, i => i.id !== 'a', () => false)); expect(g.map(x => x.name)).toEqual(['Kids', 'Holiday']); expect(grouped(off([])).map(x => x.name)).toEqual([''])
  const two: Deal[] = [{ id: 'x', title: 'X', price: 5, items: ['a', 'b'], group: 'kids' }, { id: 'y', title: 'Y', price: 5, items: ['b', 'c'], group: 'kids' }, { id: 'z', title: 'Z', price: 5, items: ['b', 'c'] }]; expect(grouped(offered(two, items, i => i.id !== 'a', () => false)).map(x => [x.name, x.list.map(o => o.deal.id)])).toEqual([['Kids', ['y', 'x']], ['More', ['z']]])
})
test('Pakete an diesem Ort, nur was zu haben ist', () => { expect(dealsHere(off([]), new Set(['d', 'e', 'a'])).map(o => o.deal.id)).toEqual(['any', 'set']); expect(dealsHere(off([]), new Set(['zz']))).toEqual([]); expect(dealsHere(off([], items.map(i => (i.id === 'c' ? { ...i, status: 'sold' as const } : i))), new Set(['a']))).toEqual([]) })
test('Teile eines Pakets liegen beieinander hinter dem vorderen Artikel', () => {
  expect(gather(['1', '2', '3', '4', '5'], '3', ['1', '5'])).toEqual({ ids: ['2', '3', '1', '5', '4'], from: 1, to: 2 }); expect(gather(['1', '2', '3'], '2', ['3', '2', '9'])).toEqual({ ids: ['1', '3', '2', '9'], from: 2, to: 1 }); expect(gather(['1'], '1', ['7', '8']).ids).toEqual(['1', '7', '8'])
})
test('freier Platz am Rand: nie über Schildern oder Knöpfen', () => {
  const p = { w: 80, h: 20 }, a = freeSpot(400, 600, p, [], [], [])!; expect(a.x).toBe(90); const tag = { x: 90, y: a.y }, b = freeSpot(400, 600, p, [], [tag], [], a)!; expect(Math.abs(b.y - tag.y) >= 38 || Math.abs(b.x - tag.x) >= 114).toBe(true); expect(freeSpot(400, 600, p, [], [], [], a)).toBe(a); expect(freeSpot(400, 600, p, [], [], [{ x: 200, y: 300, w: 200, h: 300 }])).toBeNull(); expect(freeSpot(100, 600, p, [], [], [])).toBeNull()
})
