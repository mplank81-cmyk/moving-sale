import { freeHeight, nextRoom } from './Next'
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { GROUPS, PER_SHELF, groupOf, route } from './tour'
import type { Item, Plan } from './types'

const plan = JSON.parse(readFileSync('public/data/plan.json', 'utf8')) as Plan
const I = (id: string, o: Partial<Item> = {}): Item => ({ id, title: id, room: 'living', place: 'floor', price: 5, status: 'available', h: 1, ar: 1, mode: 'cutout', ...o })
describe('Führung', () => {
  it('ordnet jeden Artikel genau einer Gruppe zu', () => {
    expect([I('a', { zone: 'baby', tags: ['toy'] }), I('b', { kind: 'book', zone: 'books' }), I('c', { kind: 'book' }), I('d', { tags: ['toy'] }), I('e', { kind: 'clothes' }), I('f', { tags: ['bicycle'] }), I('g')].map(groupOf)).toEqual(['baby', 'kidbooks', 'books', 'toys', 'clothes', 'sport', 'rest'])
    expect(new Set(GROUPS.map(g => g.id)).size).toBe(GROUPS.length)
  })
  it('zeigt nur Gewünschtes und Verfügbares, Garage zuletzt', () => {
    const s = route(plan.rooms, [I('g', { room: 'garage' }), I('k', { room: 'kitchen', place: 'closet', tags: ['kitchen'] }), I('x', { status: 'sold' }), I('l')], [])
    expect(s.map(x => (x.kind === 'end' ? 'end' : `${x.kind} ${x.room}`))).toEqual(['room kitchen', 'open kitchen', 'reel kitchen', 'close kitchen', 'room living', 'item living', 'room garage', 'item garage', 'end'])
    expect(route(plan.rooms, [I('k', { room: 'kitchen', tags: ['kitchen'] }), I('l')], ['kitchen'])).toHaveLength(3)
    expect(route(plan.rooms, [], [])).toEqual([])
  })
  it('bleibt vor vollen Regalen nicht ewig stehen und nennt den Rest', () => {
    const s = route(plan.rooms, Array.from({ length: 20 }, (_, k) => I(`b${k}`, { place: 'closet' })), []), r = s.filter(x => x.kind === 'reel')
    expect(r).toHaveLength(PER_SHELF); expect(r.at(-1)).toMatchObject({ rest: 20 - PER_SHELF })
  })
  it('geht im Raum immer zum nächsten Artikel', () => {
    const x: Record<string, number> = { a: 9, b: 1, c: 5 }, s = route([{ id: 'living', name: 'L', type: 'living', x: 0, z: 0, w: 2, d: 0 }] as Plan['rooms'], ['a', 'b', 'c'].map(k => I(k)), [], i => i, i => ({ x: x[i.id]!, z: 0 }))
    expect(s.flatMap(k => (k.kind === 'item' ? [k.id] : []))).toEqual(['b', 'c', 'a'])
  })
  it('kommt mit allen echten Artikeln durch jeden Raum', () => {
    const items = (JSON.parse(readFileSync('public/data/items.json', 'utf8')) as Item[]).filter(i => !(i as { credit?: string }).credit).map(i => ({ ...i, ...plan.items?.[i.id] })), s = route(plan.rooms, items, [])
    for (const r of new Set(items.filter(i => i.status === 'available').map(i => i.room))) expect(s.some(x => x.kind === 'room' && x.room === r), r).toBe(true)
  })
})
it('Nächster Raum: Reihenfolge der Tour, vom jetzigen aus weiter, leere und besuchte übersprungen', () => {
  const R = (id: string, x: number, type = 'living') => ({ id, name: id, type, x, z: 0, w: 2, d: 2 }) as Plan['rooms'][number], rooms = [R('entry', 0, 'hall'), R('a', 2), R('b', 4), R('c', 6), R('leer', 8), R('g', 1, 'garage')]
  const I = (room: string, status = 'available') => ({ id: room, title: room, room, place: 'floor', price: 5, status, h: 1, ar: 1, mode: 'cutout' }) as Item, items = [I('c'), I('a'), I('g'), I('b'), I('leer', 'sold')]
  expect(nextRoom(rooms, items, 'a', ['a'])).toEqual({ all: ['a', 'b', 'c', 'g'], next: 'b' }); expect(nextRoom(rooms, items, 'b', ['b', 'c']).next).toBe('g'); expect(nextRoom(rooms, items, 'g', ['g', 'b']).next).toBe('a')
  expect(nextRoom(rooms, items, 'leer', []).next).toBe('a'); expect(nextRoom(rooms, items, 'a', ['b', 'c', 'g']).next).toBeNull()
})
it('Die Pille weicht Preisschildern am rechten Rand aus', () => {
  expect(freeHeight([], 390, 600)).toBe(.5); expect(freeHeight([{ x: 50, y: 300 }], 390, 600)).toBe(.5); expect(freeHeight([{ x: 350, y: 300 }], 390, 600)).not.toBe(.5); expect(freeHeight([.5, .42, .58, .34, .66, .26].map(k => ({ x: 350, y: 600 * k })), 390, 600)).toBeGreaterThan(0)
})
