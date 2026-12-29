import type { Deal, Item } from './types'

/** Zeile auf der Liste. price: Preis auf der Seite, bei fertigen Reservierungen der vereinbarte. */
export interface Row { id: string; price: number; offer?: number }
export interface Applied { deal: Deal; ids: string[]; was: number }
/** price: was jeder Artikel in dieser Zusammenstellung kostet. Die Summe stimmt immer auf den Dollar. */
export interface Bill { applied: Applied[]; price: Record<string, number>; total: number; saves: number }

const sum = (a: { price: number }[]) => a.reduce((n, x) => n + x.price, 0), byId = (a: { id: string }, b: { id: string }) => (a.id < b.id ? -1 : 1)
/** Festes Paket (alle Teile zusammen) oder „such dir n aus“. */
export const isSet = (d: Deal): d is Deal & { items: string[] } => !d.count && !!d.items
export const fits = (d: Deal, i: Item) => (d.items ? d.items.includes(i.id) : i.price > 0 && (!d.kind || i.kind === d.kind) && (d.upTo === undefined || i.price <= d.upTo))
export const dealName = (d: Deal) => `${d.title} for $${d.price.toLocaleString('en-US')}`

/** Verteilt den Paketpreis in ganzen Dollar auf die Teile, damit Datenbank, SMS und Kalender von selbst richtig addieren. */
export function split(price: number, parts: { id: string; price: number }[]): Record<string, number> {
  const all = sum(parts), out = parts.map(p => ({ id: p.id, n: Math.floor(price * p.price / all), rest: (price * p.price) % all }))
  let left = price - out.reduce((n, x) => n + x.n, 0)
  for (const x of [...out].sort((a, b) => b.rest - a.rest || byId(a, b))) if (left > 0) { x.n++; left-- }
  return Object.fromEntries(out.map(x => [x.id, x.n]))
}

/** Rechnet die Liste ab. Eigene Angebote zählen nicht für Pakete. Gleiche Liste ergibt immer die gleiche Rechnung. */
export function bill(rows: Row[], items: Item[], deals: Deal[] = []): Bill {
  const item = new Map(items.map(i => [i.id, i])), price = Object.fromEntries(rows.map(r => [r.id, r.offer ?? r.price])), applied: Applied[] = []
  let left = rows.filter(r => r.offer === undefined && item.has(r.id))
  const use = (deal: Deal, parts: Row[]) => { applied.push({ deal, ids: parts.map(p => p.id), was: sum(parts) }); Object.assign(price, split(deal.price, parts)); left = left.filter(r => !parts.includes(r)) }
  for (const d of deals) if (isSet(d)) { const parts = left.filter(r => d.items.includes(r.id)); if (parts.length === d.items.length && sum(parts) > d.price) use(d, parts) }
  for (const d of deals) if (d.count) for (;;) {
    const parts = left.filter(r => fits(d, item.get(r.id)!)).sort((a, b) => b.price - a.price || byId(a, b)).slice(0, d.count)
    if (parts.length < d.count || sum(parts) <= d.price) break
    use(d, parts)
  }
  const total = Object.values(price).reduce((a, b) => a + b, 0)
  return { applied, price, total, saves: applied.reduce((n, a) => n + a.was - a.deal.price, 0) }
}

/** Mehrere Teile zugleich im Verkauf: Paket nur, solange jedes Teil frei ist. */
export interface Offered { deal: Deal; ids: string[]; was: number; /** Schon auf der eigenen Liste, ohne eigenes Angebot. */ have: number; /** Alles da und noch frei. */ ok: boolean; /** Paket, das nur noch nicht verfügbar ist: ab diesem Tag. */ from?: string; /** Gilt gerade auf der eigenen Liste. */ used: boolean }
export function offered(deals: Deal[] | undefined, items: Item[], free: (i: Item) => boolean, picked: (id: string) => boolean): Offered[] {
  const now = new Set(bill(items.filter(i => free(i) && picked(i.id)), items, deals).applied.map(a => a.deal.id))
  return (deals ?? []).flatMap(deal => {
    const all = items.filter(i => fits(deal, i)), left = all.filter(free), ok = isSet(deal) ? left.length === deal.items.length : left.length >= deal.count!
    const top = isSet(deal) ? all : [...left].sort((a, b) => b.price - a.price).slice(0, deal.count), was = sum(top)
    return ok && was <= deal.price ? [] : [{ deal, ids: (isSet(deal) ? all : left).map(i => i.id), was, have: left.filter(i => picked(i.id)).length, ok, ...(isSet(deal) && !ok && all.length === deal.items.length && all.every(i => i.status === 'available') && all.some(i => i.later) && { from: all.map(i => i.later ?? '').sort().at(-1)! }), used: now.has(deal.id) }]
  })
}

export interface Entry { ids: string[]; amount: number; deal?: Deal; offer?: number }
/** Fasst vereinbarte Preise wieder zu Paketen zusammen. on: Teile, die noch dazugehören. Fehlt eines, stehen die übrigen einzeln da. */
export function explain(lines: Row[], items: Item[], deals: Deal[] = [], on: (id: string) => boolean = () => true): Entry[] {
  const item = new Map(items.map(i => [i.id, i])), b = bill(lines.map(l => ({ ...l, price: item.get(l.id)?.price ?? l.price })), items, deals), paid = new Map(lines.map(l => [l.id, l.offer ?? l.price]))
  const groups = b.applied.filter(a => a.ids.every(id => on(id) && paid.get(id) === b.price[id])), inside = new Set(groups.flatMap(g => g.ids))
  return [...groups.map(g => ({ ids: g.ids, amount: g.deal.price, deal: g.deal })), ...lines.filter(l => on(l.id) && !inside.has(l.id)).map(l => ({ ids: [l.id], amount: paid.get(l.id)!, ...(l.offer === undefined ? {} : { offer: l.offer }) }))]
}
