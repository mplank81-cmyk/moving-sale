import { useSyncExternalStore } from 'react'
import { storeKey } from './keys'
import { ZONES, type Item, type RoomDef } from './types'

/** Sternsuche für Kinder: Sterne an Kindersachen, alle gefunden gibt Rabatt. */
export const STARS = 5
/** So viele höchstens im Kinderzimmer, damit die Suche durch mehrere Räume führt. */
const KIDS_ROOM = 2
/** on: läuft, undefined heißt noch nicht gefragt. hide: Artikel mit einem Stern, der noch wartet. found: gefundene Sterne mit ihrem Raum. won: alle gefunden, bleibt so. */
export interface Hunt { on?: boolean; hide: string[]; found: { id: string; room: string }[]; won?: boolean }
export const totalOf = (h: Hunt) => h.found.length + h.hide.length

/** Spielzeug, Kinderfahrzeuge, Kinderbücher und was sonst für Kinder ist. Sachen für Schwangere und Stillende nicht. */
export const forKids = (i: Item) => (!!i.zone && i.zone in ZONES) || !!i.tags?.some(t => ['toy', 'kids', 'baby', 'stroller', 'ride-on', 'tricycle'].includes(t)) && !/pregnan|nursing|breast/i.test(i.title) || /\b(kids?|toddler|baby)\b/i.test(i.title)
const fun = (i: Item) => (i.tags?.some(t => ['toy', 'kids', 'ride-on'].includes(t)) ? 0 : 1)

/**
 * Bringt die Verstecke auf den Stand der Artikel: Was noch da ist, behält seinen Stern. Fehlt einer, rückt ein anderer Kinderartikel nach.
 * reach: wie leicht ein Artikel zu finden ist, 0 am besten, null heißt gar nicht. Gefundenes zählt weiter, auch wenn der Artikel verkauft ist.
 */
export function settleHunt(h: Hunt, items: Item[], rooms: Pick<RoomDef, 'id' | 'theme'>[], reach: (i: Item) => number | null): Hunt {
  if (h.won || !items.length) return h
  const kids = new Set(rooms.filter(r => r.theme === 'kids').map(r => r.id)), known = new Set(rooms.map(r => r.id)), got = new Set(h.found.map(f => f.id)), far = new Map(items.flatMap(i => { const n = i.status === 'sold' || i.tags?.includes('potty') || !forKids(i) || !known.has(i.room) || got.has(i.id) ? null : reach(i); return n === null ? [] : [[i.id, n] as const] }))
  const by = new Map(items.map(i => [i.id, i])), used = new Map<string, number>(), add = (r: string) => used.set(r, (used.get(r) ?? 0) + 1), full = (r: string) => kids.has(r) && (used.get(r) ?? 0) >= KIDS_ROOM
  for (const f of h.found) add(f.room)
  const hide: string[] = []; for (const id of h.hide) if (far.has(id) && !hide.includes(id) && h.found.length + hide.length < STARS && !full(by.get(id)!.room)) { hide.push(id); add(by.get(id)!.room) }
  while (h.found.length + hide.length < STARS) {
    const score = (i: Item) => (used.get(i.room) ?? 0) * 1000 + far.get(i.id)! * 10 + fun(i)
    const next = items.filter(i => i.status === 'available' && far.has(i.id) && !hide.includes(i.id) && !full(i.room)).sort((a, b) => score(a) - score(b) || (a.id < b.id ? -1 : 1))[0]
    if (!next) break
    hide.push(next.id); add(next.room)
  }
  const won = !!h.on && h.found.length > 0 && !hide.length
  return won || hide.join() !== h.hide.join() ? { ...h, hide, ...(won && { won }) } : h
}
/** Ein Stern zählt nur durch Antippen. */
export function collected(h: Hunt, item: Pick<Item, 'id' | 'room'>): Hunt {
  if (!h.on || h.won || !h.hide.includes(item.id)) return h
  const hide = h.hide.filter(x => x !== item.id)
  return { ...h, hide, found: [...h.found, { id: item.id, room: item.room }], ...(hide.length ? {} : { won: true }) }
}

/* Ein Stand für Figur, Bild, Rondell und Liste. Eigener Schlüssel: Die Raum-Sterne des früheren Spiels zählen nicht mit. */
const KEY = storeKey('moving-sale-stars-v1')
const read = (): Hunt => { try { const v = JSON.parse(localStorage.getItem(KEY) ?? '') as Hunt; return { on: typeof v.on === 'boolean' ? v.on : undefined, hide: Array.isArray(v.hide) ? v.hide.map(String) : [], found: Array.isArray(v.found) ? v.found.filter(f => typeof f?.id === 'string' && typeof f.room === 'string') : [], won: v.won === true || undefined } } catch { return { hide: [], found: [] } } }
let now: Hunt | null = null; const all = new Set<() => void>()
const get = () => (now ??= read())
export function setHunt(f: (h: Hunt) => Hunt) {
  const next = f(get()); if (next === now) return
  now = next; if (next.on !== undefined) try { localStorage.setItem(KEY, JSON.stringify(next)) } catch { /* nur Komfort */ }
  for (const g of all) g()
}
if (typeof addEventListener !== 'undefined') addEventListener('storage', e => { if (e.key === KEY) { now = read(); for (const g of all) g() } })
export const useHunt = () => useSyncExternalStore(f => { all.add(f); return () => { all.delete(f) } }, get)

/* ---------- Rabatt ---------- */
export const KIDS_OFF = 10
export interface Due { /** Summe ohne Rabatt. */ full: number; off: number; pay: number }
/** Die eine Rechnung für Liste, Bestätigung, Verkäuferseite und SMS: 10 % auf alles zum Festpreis, auf ganze Dollar gerundet. Angebote bleiben, wie sie sind. */
export function dueOf(rows: { price: number; offer?: number | null }[], kids: boolean): Due {
  const full = rows.reduce((n, r) => n + (r.offer ?? r.price), 0), fixed = rows.reduce((n, r) => n + (r.offer == null ? r.price : 0), 0), off = kids ? Math.round(fixed * KIDS_OFF / 100) : 0
  return { full, off, pay: full - off }
}
/** Steht als erste Zeile in der Nachricht zur Reservierung. So lesen es die Verkäufer auch in E-Mail und Kalender. Ohne Betrag, weil später Artikel wegfallen können. */
export const KIDS_MARK = '★ Sternsuche: 10 % Rabatt auf Festpreise (nicht auf Angebote), bitte noch abziehen'
/** So viel Platz bleibt der Person für ihre eigene Nachricht. Die Datenbank nimmt 400 Zeichen. */
export const NOTE_MAX = 400 - KIDS_MARK.length - 1
export const withKids = (note: string, kids: boolean) => (kids ? [KIDS_MARK, note].filter(Boolean).join('\n') : note)
export function kidsNote(note: string): { kids: boolean; note: string } { const kids = note === KIDS_MARK || note.startsWith(`${KIDS_MARK}\n`); return { kids, note: kids ? note.slice(KIDS_MARK.length + 1) : note } }
