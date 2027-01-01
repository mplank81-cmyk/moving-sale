import type { BundleGroup, Deal, Item } from './types'
import { bill, isSet, type Offered } from './deals'

/** Ersparnis in ganzen Prozent, immer abgerundet. */
export const percent = (was: number, price: number) => (was > price && was > 0 ? Math.floor((was - price) / was * 100) : 0)
/** Kurzer Hinweis am Artikel: in welchem Paket er steckt. Das günstigste, das gerade zu haben ist. */
export function bundleOf(id: string, offers: Offered[]): { o: Offered; off: number } | null {
  return offers.filter(o => o.ok && o.ids.includes(id)).map(o => ({ o, off: percent(o.was, o.deal.price) })).sort((a, b) => b.off - a.off)[0] ?? null
}
/** Was auf der Liste nur noch ein Teil von einem Paket entfernt ist. saves: so viel weniger als einzeln, mit der echten Rechnung geprüft. */
export interface Nudge { o: Offered; item: Item; saves: number }
/** Höchstens ein Vorschlag, der mit der größten Ersparnis. picked: Artikel auf der Liste zum Festpreis. */
export function nudge(offers: Offered[], picked: string[], items: Item[], deals: Deal[] = []): Nudge | null {
  const by = new Map(items.map(i => [i.id, i])), have = new Set(picked), cost = (ids: string[]) => bill(ids.flatMap(id => { const i = by.get(id); return i ? [{ id, price: i.price }] : [] }), items, deals), now = cost(picked), all: Nudge[] = []
  for (const o of offers) {
    if (!o.ok) continue
    const left = o.ids.filter(id => !have.has(id)), need = isSet(o.deal) ? left.length === 1 : o.have > 0 && o.have % o.deal.count! === o.deal.count! - 1
    if (need) for (const id of left) { const b = cost([...picked, id]), saves = b.saves - now.saves; if (saves > 0 && b.applied.filter(a => a.deal.id === o.deal.id).length > now.applied.filter(a => a.deal.id === o.deal.id).length) all.push({ o, item: by.get(id)!, saves }) }
  }
  return all.sort((a, b) => b.saves - a.saves || Number(isSet(b.o.deal)) - Number(isSet(a.o.deal)) || a.item.price - b.item.price || (a.item.id < b.item.id ? -1 : 1))[0] ?? null
}

/** Überschriften der Bundles-Ansicht, in dieser Reihenfolge. */
export const BUNDLE_GROUPS: [BundleGroup, string][] = [['kids', 'Kids'], ['baby', 'Baby'], ['books', 'Books'], ['home', 'Home'], ['holiday', 'Holiday']]
/** Nach group geordnet, in jeder Gruppe zuerst, was zu haben ist. Ohne group eine einzige Gruppe ohne Überschrift. */
export function grouped(offers: Offered[]): { id: string; name: string; list: Offered[] }[] {
  const show = offers.filter(o => o.ok || isSet(o.deal)), sort = (a: Offered[]) => [...a.filter(o => o.ok), ...a.filter(o => !o.ok)], known = new Set<string>(BUNDLE_GROUPS.map(g => g[0]))
  const out = BUNDLE_GROUPS.map(([id, name]) => ({ id: id as string, name, list: sort(show.filter(o => o.deal.group === id)) })).filter(g => g.list.length), rest = sort(show.filter(o => !o.deal.group || !known.has(o.deal.group)))
  return rest.length ? [...out, { id: 'more', name: out.length ? 'More' : '', list: rest }] : out
}
/** Pakete, von denen hier Teile liegen, die mit den meisten zuerst. here: Artikel im Schrank, im Blick oder im Raum. */
export function dealsHere(offers: Offered[], here: Set<string>): Offered[] {
  return offers.map((o, k) => ({ o, k, n: o.ids.filter(id => here.has(id)).length })).filter(x => x.o.ok && x.n > 0).sort((a, b) => Math.min(b.n, 4) - Math.min(a.n, 4) || a.k - b.k).map(x => x.o)
}
/** Reihenfolge im Rondell, wenn ein Paket gewählt ist: Seine Teile liegen direkt hinter dem vorderen Artikel beieinander. to: Platz des ersten Teils, from: Platz des bisher vorderen. */
export function gather(ids: string[], front: string, parts: string[]): { ids: string[]; from: number; to: number } {
  const inside = new Set(parts), at = ids.indexOf(front), keep = (a: string[]) => a.filter(x => !inside.has(x)), head = [...keep(ids.slice(0, at)), ...(inside.has(front) ? [] : [front])], out = [...head, ...parts, ...keep(ids.slice(at + 1))]
  return { ids: out, from: out.indexOf(front), to: head.length }
}

export interface Rect { x: number; y: number; w: number; h: number }
/**
 * Freier Platz am linken oder rechten Rand, nie über einem Preisschild, Knopf oder Text. null: gerade keiner. w und h sind halbe Größen, x und y die Mitte.
 * items: Artikel, die dürfen zur Not etwas verdeckt werden. now: jetziger Platz, der bleibt, solange er frei ist.
 */
export function freeSpot(W: number, H: number, pill: { w: number; h: number }, items: Rect[], tags: { x: number; y: number }[], solid: Rect[], now: { x: number; y: number } | null = null): { x: number; y: number } | null {
  const hard = [...solid, ...tags.map(t => ({ ...t, w: 34, h: 18 }))], lap = (x: number, y: number, b: Rect, m = 0) => [pill.w + b.w + m - Math.abs(b.x - x), pill.h + b.h + m - Math.abs(b.y - y)] as const
  const clear = (x: number, y: number) => x - pill.w >= 0 && x + pill.w <= W && y - pill.h >= 0 && y + pill.h <= H && !hard.some(b => { const [a, c] = lap(x, y, b, 4); return a > 0 && c > 0 })
  if (now && clear(now.x, now.y)) return now
  let best: { x: number; y: number } | null = null, low = Infinity
  for (const x of [pill.w + 10, W - pill.w - 10]) for (let y = pill.h + 8; y <= H - pill.h - 8; y += 8) {
    if (!clear(x, y)) continue
    const c = items.reduce((n, b) => { const [a, d] = lap(x, y, b); return n + (a > 0 && d > 0 ? Math.min(a, 2 * b.w, 2 * pill.w) * Math.min(d, 2 * b.h, 2 * pill.h) / (4 * pill.w * pill.h) : 0) }, 0) * 2 + Math.abs(y / H - .35) + (x > W / 2 ? .15 : 0)
    if (c < low) { low = c; best = { x, y } }
  }
  return best
}

/** Höhe von Name und Preis unter einem Bild, Abstand zwischen den Teilen. */
const UNDER = 54, GAP = 10
/** Ordnet n Teile so an, dass alle zugleich und so groß wie möglich zu sehen sind. Würden sie kleiner als least, kommen sie in eine oder zwei Reihen zum Schieben. */
export function layPack(W: number, H: number, n: number, least: number): { cols: number; rows: number; size: number; slide: boolean } {
  let best = { cols: 1, rows: n, size: 0, slide: false }
  for (let cols = 1; cols <= n; cols++) { const rows = Math.ceil(n / cols), size = Math.floor(Math.min((W - GAP * (cols - 1)) / cols, (H - GAP * (rows - 1)) / rows - UNDER, 340)); if (size > best.size) best = { cols, rows, size, slide: false } }
  if (best.size >= least) return best
  const rows = n > 3 && H >= 2 * (least + UNDER) + GAP ? 2 : 1; return { cols: Math.ceil(n / rows), rows, size: Math.max(48, Math.floor(Math.min((H - GAP * (rows - 1)) / rows - UNDER, least * 1.3))), slide: true }
}
