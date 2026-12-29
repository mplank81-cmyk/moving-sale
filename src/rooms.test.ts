import { readFileSync } from 'node:fs'
import { describe, expect, test } from 'vitest'
import type { Item, Plan, RoomDef } from './types'
import { ZONES } from './types'
import { arrange, fixedSpots, modelOf, ordered, withPlaces } from './placement'
import { fixturesOf, spotsOf, WALL_T } from './fixtures'
import { MODELS } from './models'
import { Kit } from './decor'

/** Platzregeln, geprüft an den echten Daten: Grundriss und Artikel, so wie sie veröffentlicht werden. */
const read = <T,>(f: string) => JSON.parse(readFileSync(new URL(`../public/data/${f}.json`, import.meta.url), 'utf8')) as T
const plan = read<Plan>('plan'), all = withPlaces(read<Item[]>('items'), plan), real = all.filter(i => !i.credit)
const room = (id: string) => plan.rooms.find(r => r.id === id)!
interface Box { x0: number; x1: number; z0: number; z1: number; y0: number; y1: number; name: string }
const cross = (a: Box, b: Box, gap = 0) => a.x0 < b.x1 - gap && b.x0 < a.x1 - gap && a.z0 < b.z1 - gap && b.z0 < a.z1 - gap && a.y0 < b.y1 - .01 && b.y0 < a.y1 - .01
/** Standfläche und Höhe eines Artikels mit festem Platz. */
const spotOf = (i: Item) => fixedSpots(all.filter(o => o.room === i.room), spotsOf(room(i.room))).get(i.id)!
function boxOf(i: Item): Box { const s = spotOf(i), side = !s.deep && !!((i.at!.r ?? 0) % 180), d0 = s.deep ?? Math.min(s.maxW, .12), w = side ? d0 : s.maxW, d = side ? s.maxW : d0; return { x0: s.x - w / 2, x1: s.x + w / 2, z0: s.z - d / 2, z1: s.z + d / 2, y0: s.kind === 'wall' ? s.y - s.maxH / 2 : s.y, y1: s.kind === 'wall' ? s.y + s.maxH / 2 : s.y + (modelOf(i)?.seat ?? s.maxH), name: `#${i.id} ${i.title}` } }
/** Der Raum samt Nischen, die zu ihm gehören. */
const parts = (r: RoomDef) => [r, ...plan.rooms.filter(x => x.partOf === r.id)]
const fixed = all.filter(i => i.at)

describe('Platzregeln', () => {
  test('jedes Modell und jeder Bereich ist bekannt, jeder Platz gehört zu einem Artikel', () => {
    const ids = new Set(read<Item[]>('items').map(i => i.id))
    for (const [id, p] of Object.entries(plan.items ?? {})) { expect(ids.has(id), `#${id} steht im Grundriss, aber nicht in items.json`).toBe(true); if (p.model && p.model !== 'box' && p.model !== 'flat') expect(MODELS[p.model], `Modell ${p.model} für #${id}`).toBeDefined(); if (p.zone) expect(ZONES[p.zone], `Bereich ${p.zone} für #${id}`).toBeDefined() }
  })
  test('Schwerkraft: nichts schwebt, alles steht auf dem Boden oder ganz auf einem Möbel', () => {
    for (const i of fixed) {
      const b = boxOf(i), tops = spotsOf(room(i.room)).tops ?? []
      if (i.at!.hang !== undefined) { const r = room(i.room), ps = parts(r), near = (x: number, z: number) => !ps.some(q => x > q.x - r.x + .2 && x < q.x - r.x + q.w - .2 && z > q.z - r.z + .2 && z < q.z - r.z + q.d - .2); expect(near(i.at!.x, i.at!.z), `${b.name} hängt frei in der Luft statt an einer Wand`).toBe(true); continue }
      if (b.y0 === 0) continue
      // Entweder auf einem Möbel oder auf einem anderen Artikel, etwa dem Sideboard.
      const on = fixed.filter(o => o !== i && o.room === i.room).map(boxOf).find(o => Math.abs(o.y1 - b.y0) < .001 && b.x0 >= o.x0 - .02 && b.x1 <= o.x1 + .02 && b.z0 >= o.z0 - .02 && b.z1 <= o.z1 + .02); if (on) continue
      const t = tops.find(t => i.at!.x > t.x0 && i.at!.x < t.x1 && i.at!.z > t.z0 && i.at!.z < t.z1)
      expect(t, `${b.name} steht auf Höhe ${b.y0} ohne Möbel darunter`).toBeDefined(); expect(t!.ys, b.name).toContain(b.y0)
      expect(b.x0 >= t!.x0 - .02 && b.x1 <= t!.x1 + .02 && b.z0 >= t!.z0 - .02 && b.z1 <= t!.z1 + .02, `${b.name} ragt über das Möbel hinaus`).toBe(true)
    }
  })
  test('nichts durchdringt Wände, Möbel oder andere Artikel', () => {
    for (const i of fixed) {
      const b = boxOf(i), r = room(i.room), ps = parts(r)
      // Ganz innerhalb des Raums oder einer seiner Nischen, mit Abstand zur Wand.
      const inside = (x: number, z: number) => ps.some(q => x >= q.x - r.x + WALL_T - .02 && x <= q.x - r.x + q.w - WALL_T + .02 && z >= q.z - r.z + WALL_T - .02 && z <= q.z - r.z + q.d - WALL_T + .02)
      expect([[b.x0, b.z0], [b.x1, b.z0], [b.x0, b.z1], [b.x1, b.z1]].every(([x, z]) => inside(x!, z!)), `${b.name} steht in der Wand oder außerhalb des Raums`).toBe(true)
      for (const f of fixturesOf(r)) {
        const y0 = f.kind === 'closet' ? f.y : 0, fb: Box = { x0: f.x, x1: f.x + f.w, z0: f.z, z1: f.z + f.d, y0, y1: y0 + f.h, name: f.kind }
        if (b.y0 >= fb.y1 - .01 || (b.y0 > 0 && b.x0 >= fb.x0 - .02 && b.x1 <= fb.x1 + .02)) continue // steht darauf oder darin
        expect(cross(b, fb, .01), `${b.name} steckt in ${f.kind} bei x ${f.x}`).toBe(false)
      }
      for (const o of fixed) if (o !== i && o.room === i.room && o.id > i.id) expect(cross(b, boxOf(o), .01), `${b.name} überschneidet sich mit ${boxOf(o).name}`).toBe(false)
    }
  })
  test('Türen und der Weg hinein bleiben frei', () => {
    for (const r of plan.rooms) {
      const blocks: Box[] = [...fixed.filter(i => i.room === r.id).map(boxOf).filter(b => b.y0 === 0), ...fixturesOf(r).filter(f => f.kind !== 'closet' || f.y < 1).map(f => ({ x0: f.x, x1: f.x + f.w, z0: f.z, z1: f.z + f.d, y0: 0, y1: f.h, name: `${f.kind} in ${r.id}` }))]
      for (const d of r.doors ?? []) {
        const w = Math.min(d.w ?? .9, 1), a = d.at - w / 2, b = d.at + w / 2, D = .6
        const zone: Box = d.side === 'back' ? { x0: a, x1: b, z0: 0, z1: D, y0: 0, y1: 2, name: '' } : d.side === 'front' ? { x0: a, x1: b, z0: r.d - D, z1: r.d, y0: 0, y1: 2, name: '' } : d.side === 'left' ? { x0: 0, x1: D, z0: a, z1: b, y0: 0, y1: 2, name: '' } : { x0: r.w - D, x1: r.w, z0: a, z1: b, y0: 0, y1: 2, name: '' }
        for (const k of blocks) expect(cross(k, zone, .01), `${k.name} steht vor der Tür ${d.side} in ${r.id}`).toBe(false)
      }
    }
  })
  test('Vorderseite zum Raum: Modelle an einer Wand schauen von ihr weg', () => {
    for (const i of fixed) {
      const m = modelOf(i); if (!m) continue
      const r = room(i.room), b = boxOf(i), a = (i.at!.r ?? 0) * Math.PI / 180, fx = Math.sin(a), fz = Math.cos(a), ps = parts(r)
      const wall = (x: number, z: number) => !ps.some(q => x > q.x - r.x && x < q.x - r.x + q.w && z > q.z - r.z && z < q.z - r.z + q.d)
      // Steht der Rücken des Modells an einer Wand, darf vor ihm keine sein.
      const reach = Math.abs(fx) * (b.x1 - b.x0) / 2 + Math.abs(fz) * (b.z1 - b.z0) / 2 + .3
      if (wall(i.at!.x + fx * reach, i.at!.z + fz * reach)) expect.fail(`${b.name} schaut gegen die Wand`)
    }
  })
  test('was eine Rückseite hat, steht gerade und direkt vor einer Wand, nie frei oder schräg im Raum', () => {
    const check = (name: string, r: RoomDef, x: number, z: number, deg: number, depth: number) => {
      expect(Math.abs(deg % 90), `${name} steht schräg`).toBe(0)
      const a = deg * Math.PI / 180, bx = x - Math.sin(a) * (depth / 2 + .16), bz = z - Math.cos(a) * (depth / 2 + .16), ps = parts(r)
      const free = ps.some(q => bx > q.x - r.x + WALL_T && bx < q.x - r.x + q.w - WALL_T && bz > q.z - r.z + WALL_T && bz < q.z - r.z + q.d - WALL_T) && !fixturesOf(r).some(f => f.kind === 'closet' && bx > f.x && bx < f.x + f.w)
      expect(free, `${name} steht frei im Raum statt vor einer Wand`).toBe(false)
    }
    for (const i of fixed) { const m = modelOf(i); if (m && !m.free) check(`#${i.id} ${i.title}`, room(i.room), i.at!.x, i.at!.z, i.at!.r ?? 0, m.d) }
    for (const r of plan.rooms) for (const f of r.fixtures ?? []) if (f.kind === 'rack') check(`Regal ${f.zone} in ${r.id}`, r, f.x + f.w / 2, f.z + f.d / 2, f.turn ?? 0, (f.turn ?? 0) % 180 ? f.w : f.d)
  })
  test('echte Größe: Modelle sind so hoch wie der Artikel', () => {
    for (const i of all) { const m = modelOf(i); if (!m || m.lies || ['ebike', 'roadbike', 'mtb'].includes(i.model!)) continue; expect(m.h / i.h, `#${i.id} ${i.title}: Modell ${m.h} m, Artikel ${i.h} m`).toBeGreaterThan(.7); expect(m.h / i.h, `#${i.id} ${i.title}: Modell ${m.h} m, Artikel ${i.h} m`).toBeLessThan(1.45) }
  })
  test('Großes steht fest: Jeder echte Bodenartikel hat einen festen Platz und ein Modell', () => {
    for (const i of real) if (i.place === 'floor' || i.mount) { expect(i.at, `#${i.id} ${i.title} braucht einen festen Platz`).toBeDefined(); expect(modelOf(i) ?? (i.model === 'flat' || undefined), `#${i.id} ${i.title} braucht ein Modell`).toBeDefined() }
  })
  test('wohin was gehört: Küchengeräte auf die Arbeitsplatte, Schuhe ins Schuhregal, Bücher ins Regal, Kleidung an die Stange', () => {
    const by = Object.fromEntries(plan.rooms.map(r => [r.id, arrange(real.filter(i => i.room === r.id), spotsOf(r))[0]!]))
    const spot = (id: string) => Object.values(by).flat().find(p => p.item.id === id)?.spot
    for (const id of ['161', '155', '156']) { const s = spot(id)!, c = fixturesOf(room('kitchen')).find(f => f.kind === 'counter' && !f.bare)!; expect(s.y, `#${id} steht nicht auf der Arbeitsplatte`).toBeCloseTo(c.h); expect(s.x > c.x && s.x < c.x + c.w && s.z < c.z + c.d).toBe(true) }
    for (const i of real) {
      const s = spot(i.id); if (!s) continue
      if (i.kind === 'clothes' && i.type !== 'shoes') expect(s.top, `#${i.id} ${i.title} hängt nicht an der Stange`).toBeDefined()
      if (i.type === 'shoes') expect(i.room, `#${i.id} ${i.title}`).toBe('utility')
      if (i.kind === 'book' || i.type === 'shoes') expect(s.y, `#${i.id} ${i.title} steht nicht im Regal`).toBeGreaterThan(0)
      if (i.place === 'closet' && room(i.room).type === 'kitchen') expect(s.kind, `#${i.id} ${i.title} gehört in den Küchenschrank`).toBe('closet')
    }
  })
  test('nichts steht mehr als flacher Fotoausschnitt frei im Raum: Jeder veröffentlichte Artikel auf Boden oder Fläche hat ein Modell oder hängt an der Wand', () => {
    const flat = real.filter(i => !(i as Item & { draft?: boolean }).draft && (i.place === 'floor' || i.place === 'surface') && !i.model && i.at?.hang === undefined)
    expect(flat.map(i => `#${i.id} ${i.title}`)).toEqual([])
  })
  test('Preisschild am Artikel: Es sitzt an der Unterkante des Modells, höchstens 15 cm unter dem, was man sieht', () => {
    // Das Schild hängt bei base (sonst am Boden des Modells). Gemessen wird die wirkliche Unterkante der gebauten Geometrie.
    for (const [name, m] of Object.entries(MODELS)) {
      const k = new Kit(); m.build(k); const g = k.mesh()!.geometry; g.computeBoundingBox()
      expect(g.boundingBox!.min.y - (m.base ?? 0), `${name}: Schild säße ${Math.round((g.boundingBox!.min.y - (m.base ?? 0)) * 100)} cm unter dem Modell`).toBeLessThanOrEqual(.15)
    }
  })
  test('freie Sicht auf die Regale: Vor jeder Regalfront bleibt ein Streifen von 90 cm frei von frei stehenden Stücken', () => {
    for (const r of plan.rooms) for (const f of r.fixtures ?? []) if (f.kind === 'rack' && f.levels.length) {
      const t = f.turn ?? 0, S = .9, strip: Box = t === -90 ? { x0: f.x - S, x1: f.x, z0: f.z, z1: f.z + f.d, y0: 0, y1: 2, name: '' } : t === 90 ? { x0: f.x + f.w, x1: f.x + f.w + S, z0: f.z, z1: f.z + f.d, y0: 0, y1: 2, name: '' } : t === 180 ? { x0: f.x, x1: f.x + f.w, z0: f.z - S, z1: f.z, y0: 0, y1: 2, name: '' } : { x0: f.x, x1: f.x + f.w, z0: f.z + f.d, z1: f.z + f.d + S, y0: 0, y1: 2, name: '' }
      for (const i of fixed.filter(i => i.room === r.id)) { const m = modelOf(i), b = boxOf(i); if (!m || m.lies || b.y0 > 0 || m.h < .25) continue; expect(cross(b, strip, .02), `${b.name} steht vor dem Regal ${f.zone} in ${r.id}`).toBe(false) }
    }
  })
  test('was in echt liegt, liegt flach: Schalen, Tablett und Kuchenformen stehen nicht aufrecht', () => {
    for (const id of ['151', '152', '153', '154']) { const i = real.find(x => x.id === id)!; expect(i.model === 'flat' || modelOf(i)?.lies, `#${id} ${i.title}`).toBeTruthy(); expect(i.at, `#${id}`).toBeDefined() }
  })
  test('kein stiller Überlauf: Was in Schrank oder Regal gehört, steht dort oder nur im Rondell, nie auf einer anderen Fläche', () => {
    for (const r of plan.rooms) {
      const sp = spotsOf(r), closets = sp.spots.some(s => s.kind === 'closet' && s.top === undefined), zones = new Set(sp.spots.map(s => s.zone).filter(Boolean))
      for (const p of arrange(real.filter(i => i.room === r.id), sp).flat()) {
        if (p.item.place !== 'closet' || p.spot.fixed) continue
        if (p.item.zone && zones.has(p.item.zone)) expect(p.spot.zone, `#${p.item.id}`).toBe(p.item.zone); else if (closets) expect(p.spot.kind, `#${p.item.id} ${p.item.title} steht außerhalb des Schranks`).toBe('closet')
        expect(p.item.show, `#${p.item.id} sollte nur im Rondell sein`).not.toBe(false)
      }
    }
  })
  test('sichtbare Plätze und Rondell: Wertvolles zuerst, Zusammengehöriges direkt hintereinander, Verkauftes gibt seinen Platz frei', () => {
    const k = ordered(real.filter(i => i.room === 'kitchen' && i.place === 'closet')), at = (id: string) => k.findIndex(i => i.id === id)
    for (const [a, b] of [['109', '110'], ['157', '158']] as const) expect(Math.abs(at(a) - at(b)), `#${a} und #${b} gehören zusammen`).toBeLessThanOrEqual(2)
    const top = ordered([{ id: 'a', price: 5 }, { id: 'b', price: 50, group: 'g' }, { id: 'c', price: 20 }, { id: 'd', price: 1, group: 'g' }]).map(i => i.id); expect(top).toEqual(['b', 'd', 'c', 'a'])
    const r = room('kitchen'), mine = real.filter(i => i.room === 'kitchen'), shown = (list: Item[]) => arrange(list, spotsOf(r))[0]!.filter(p => p.spot.kind === 'closet').map(p => p.item.id)
    const before = shown(mine), sold = before[0]!, after = shown(mine.map(i => (i.id === sold ? { ...i, status: 'sold' as const } : i)))
    expect(after).not.toContain(sold); expect(after.length).toBe(Math.min(before.length, mine.filter(i => i.place === 'closet' && i.show !== false && !(i.mode === 'card' && !i.model && i.kind !== 'clothes')).length - 1))
  })
  test('Kinderzimmer: jeder Artikel hat einen Bereich. Ist ein Regal voll, steht der Rest nur im Rondell', () => {
    const r = room('bedroom2'), mine = real.filter(i => i.room === 'bedroom2'), spots = spotsOf(r).spots, placed = arrange(mine, spotsOf(r))
    expect(placed).toHaveLength(1)
    for (const i of mine) if (i.kind !== 'clothes') expect(i.zone && ZONES[i.zone], `#${i.id} ${i.title} hat keinen Bereich`).toBeTruthy()
    const shown = new Set(placed[0]!.map(p => p.item.id)), used = (z: string) => placed[0]!.filter(p => p.spot.zone === z && !p.spot.fixed).length
    for (const z of Object.keys(ZONES)) { const hidden = mine.filter(i => i.zone === z && !i.at && !shown.has(i.id)); if (hidden.length) expect(used(z), `Bereich ${z} hat freie Plätze, aber ${hidden.length} Artikel fehlen`).toBeGreaterThanOrEqual(Math.min(5, spots.filter(s => s.zone === z).length)) }
    for (const p of placed[0]!) if (p.item.zone && !p.spot.fixed) expect(p.spot.zone, `#${p.item.id} steht im falschen Bereich`).toBe(p.item.zone)
    expect(mine.filter(i => !shown.has(i.id) && !(i.zone && i.place === 'closet')).map(i => `#${i.id} ${i.title}`), 'alles ohne Regalbereich ist im Raum zu sehen').toEqual([])
  })
})
