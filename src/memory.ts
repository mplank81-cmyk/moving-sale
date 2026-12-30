import { storeKey } from './keys'
import type { Pick } from './message'

const KEY = storeKey('moving-sale-list-v1')
/** Eigene Reservierung auf diesem Gerät. id ist geheim: Damit lässt sie sich ansehen und stornieren. */
export interface Own { id: string; code: string; slot: string; name: string; phone?: string; lines: Pick[]; /** Rabatt der Sternsuche. */ kids?: boolean; /** Abgeschickt, aber noch ohne Antwort: Wir wissen nicht, ob sie ankam. */ unsure?: boolean; /** Wann abgeschickt. */ at?: number }
export interface Stored { picks: Pick[]; name: string; phone: string; slot: string; orders: Own[] }
const shape = (v: Partial<Stored>): Stored => ({ picks: v.picks ?? [], name: String(v.name ?? ''), phone: String(v.phone ?? ''), slot: String(v.slot ?? ''), orders: Array.isArray(v.orders) ? v.orders : [] })
const read = (): Stored | null => { try { const v = JSON.parse(localStorage.getItem(KEY) ?? '') as Partial<Stored>; return Array.isArray(v.picks) ? shape(v) : null } catch { return null } }
export const load = (): Stored => read() ?? shape({})

/** Zwei Tabs, ein Speicher: Was der andere Tab reserviert oder entfernt hat, bleibt gültig. base ist der Stand, den dieser Tab zuletzt kannte. */
export function mergeOrders(base: Own[], mine: Own[], there: Own[]): Own[] {
  const knew = new Set(base.map(o => o.id)), here = new Set(mine.map(o => o.id)), stored = new Map(there.map(o => [o.id, o]))
  return [...there.filter(o => !here.has(o.id) && !knew.has(o.id)), ...mine.flatMap(o => { const t = stored.get(o.id); return t ? [o.unsure && !t.unsure ? t : o] : knew.has(o.id) ? [] : [o] })]
}
export function save(base: Stored, mine: Stored): Stored {
  const there = read(), next = shape({ ...mine, orders: there ? mergeOrders(base.orders, mine.orders, there.orders) : mine.orders })
  try { localStorage.setItem(KEY, JSON.stringify(next)) } catch { /* nur Komfort */ }
  return next
}
export function onOther(f: (s: Stored) => void) { const g = (e: StorageEvent) => { if (e.key === KEY && e.newValue) f(load()) }; addEventListener('storage', g); return () => removeEventListener('storage', g) }
