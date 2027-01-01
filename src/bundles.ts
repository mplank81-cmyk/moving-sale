import type { Deal, Item } from './types'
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
