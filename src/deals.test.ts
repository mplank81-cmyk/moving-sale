import { describe, expect, it } from 'vitest'
import { bill, explain, offered, split } from './deals'
import { compose, dimsText } from './message'
import type { Deal, Item } from './types'

const I = (id: string, price: number, o: Partial<Item> = {}): Item => ({ id, title: `T${id}`, room: 'r', place: 'closet', price, status: 'available', h: 1, ar: 1, mode: 'card', ...o })
const items = [I('b1', 3), I('b2', 4), I('b3', 2), ...[5, 12, 15, 18, 5, 12].map((p, k) => I(`c${k}`, p, { kind: 'clothes' })), I('f', 0, { kind: 'clothes' }), I('x', 100)]
const set: Deal = { id: 's', title: 'All 3 books', price: 5, items: ['b1', 'b2', 'b3'] }, any: Deal = { id: 'a', title: 'Any 3 clothes', price: 20, count: 3, kind: 'clothes' }, deals = [set, any]
const rows = (...ids: string[]) => ids.map(id => ({ id, price: items.find(i => i.id === id)!.price }))
const add = (p: Record<string, number>) => Object.values(p).reduce((a, b) => a + b, 0)

describe('Pakete', () => {
  it('verteilt auf ganze Dollar, Summe stimmt immer', () => {
    for (let n = 2; n <= 30; n++) for (const price of [1, 7, 25, 199]) { const s = split(price, Array.from({ length: n }, (_, k) => ({ id: `i${k}`, price: (k * 7) % 13 }))); expect(add(s)).toBe(price); expect(Object.values(s).every(x => Number.isInteger(x) && x >= 0)).toBe(true) }
  })
  it('gilt nur vollständig', () => { expect(bill(rows('b1', 'b2', 'b3', 'x'), items, deals)).toMatchObject({ total: 105, saves: 4 }); expect(bill(rows('b1', 'b2'), items, deals)).toMatchObject({ total: 7, saves: 0 }) })
  it('eigenes Angebot zählt nicht zum Paket', () => { const b = bill([...rows('b1', 'b2'), { id: 'b3', price: 2, offer: 1 }], items, deals); expect(b.applied).toEqual([]); expect(b.total).toBe(8) })
  it('Reihenfolge der Liste ist egal', () => expect(bill(rows('c3', 'c0', 'c2', 'c1'), items, deals).price).toEqual(bill(rows('c0', 'c1', 'c2', 'c3'), items, deals).price))
  it('such dir aus: teuerste zuerst, mehrfach, nie teurer, Gratis zählt nicht', () => {
    expect(bill(rows('c0', 'c1', 'c2', 'c3'), items, deals)).toMatchObject({ total: 25, saves: 25 })
    expect(bill(rows('c0', 'c1', 'c2', 'c3', 'c4', 'c5'), items, deals)).toMatchObject({ total: 40, saves: 27 })
    expect(bill(rows('c0', 'c4', 'f'), items, deals).total).toBe(10)
    expect(bill(rows('c0', 'c4', 'c1'), items, [{ ...any, price: 50 }]).total).toBe(22)
    expect(bill(rows('c1', 'c2', 'c3'), items, [{ ...any, upTo: 15 }]).applied).toEqual([])
  })
  it('vereinbarte Preise werden wieder zum Paket, bei Lücken einzeln mit gleicher Summe', () => {
    const b = bill(rows('b1', 'b2', 'b3', 'x'), items, deals), agreed = ['b1', 'b2', 'b3', 'x'].map(id => ({ id, price: b.price[id]! }))
    expect(explain(agreed, items, deals)).toMatchObject([{ ids: ['b1', 'b2', 'b3'], amount: 5 }, { ids: ['x'], amount: 100 }])
    const left = explain(agreed, items, deals, id => id !== 'b2'); expect(left.every(e => !e.deal)).toBe(true); expect(left.reduce((n, e) => n + e.amount, 0)).toBe(105 - b.price['b2']!)
    expect(explain(rows('b1', 'b2', 'b3'), items, deals).every(e => !e.deal)).toBe(true)
  })
  it('Paket verschwindet, sobald ein Teil weg ist', () => {
    const free = (gone: string) => (i: Item) => i.id !== gone
    expect(offered(deals, items, free(''), () => false).map(o => o.ok)).toEqual([true, true]); expect(offered(deals, items, free('b2'), () => false)[0]!.ok).toBe(false)
  })
  it('Nachricht nennt Paket und richtige Summe', () => { const t = compose([{ id: 'b1' }, { id: 'b2' }, { id: 'b3' }, { id: 'x', offer: 80 }], items, { name: 'A', slot: '', deals }); expect(t).toContain('All 3 books for $5: #b1, #b2, #b3'); expect(t).toContain('Total: $85') })
  it('Maße in Zoll und Zentimetern', () => expect(dimsText({ w: 31, d: 33, h: 39.5 })).toEqual(['31 W × 33 D × 39.5 H in', '79 × 84 × 100 cm']))
})
