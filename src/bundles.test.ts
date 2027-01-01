import { expect, test } from 'vitest'
import { bundleOf, nudge, percent } from './bundles'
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
