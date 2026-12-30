import type { Deal, Item, Sale } from './types'
import { bill, dealName, explain, isSet } from './deals'
import { KIDS_OFF, dueOf } from './stars'

export interface Pick { id: string; /** Angebot in ganzen Dollar; fehlt = zum genannten Preis. */ offer?: number; /** Betrag, den die Datenbank schon als Zettel kennt. */ shared?: number; /** Wann das Angebot angeklebt wurde, Zeit dieses Geräts. */ at?: number; /** Nehmen kam nicht durch (Zeitpunkt): wird nachgeholt. */ ask?: number; /** Festes Gebot auf etwas, das es erst später gibt: läuft nicht ab und wird erst mit Name und Telefon abgeschickt, vorher erfährt es niemand. */ firm?: boolean; /** Bei der Reservierung vereinbart, zum Beispiel im Paket. */ price?: number }
/** 14:05 */
export const countdown = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
export const money = (n: number) => (n === 0 ? 'Free' : `$${n.toLocaleString('en-US')}`)
export const priceOf = (p: Pick, i: Item) => p.offer ?? p.price ?? i.price
/** 28 W × 32 D × 40 H in */
export function dimsText(d: NonNullable<Item['dims']>): [string, string] {
  const a = ([['W', d.w], ['D', d.d], ['H', d.h]] as const).filter((x): x is readonly ['W' | 'D' | 'H', number] => !!x[1])
  return [`${a.map(([k, n]) => `${n} ${k}`).join(' × ')} in`, `${a.map(([, n]) => Math.round(n * 2.54)).join(' × ')} cm`]
}

/** Nur ganze Dollar über 0. Höher als der Preis ergibt keinen Sinn, dann gilt der Preis. */
export function parseOffer(raw: string, price: number, /** Der volle Preis bleibt ein Gebot und ist die Obergrenze. */ firm = false): { ok: true; offer?: number } | { ok: false; error: string } {
  const t = raw.trim().replace(/^\$\s*/, '')
  if (!/^\d{1,3}(,?\d{3})*$/.test(t)) return { ok: false, error: 'Enter a whole dollar amount, for example 25.' }
  const n = Number(t.replace(/,/g, ''))
  if (n < 1) return { ok: false, error: 'Enter at least $1.' }
  if (firm) return n > price ? { ok: false, error: `The listed price is ${money(price)}. You can offer up to that.` } : { ok: true, offer: n }
  return n >= price ? { ok: true } : { ok: true, offer: n }
}

/** Ein Paket als eine Zeile für Nachrichten. */
export const dealLine = (d: Deal, ids: string[], items: Item[]) => `- ${dealName(d)}: ${isSet(d) ? ids.map(x => `#${x}`).join(', ') : ids.map(x => items.find(i => i.id === x)?.title ?? `#${x}`).join(', ')}`

/** Rabatt der Sternsuche als Zeile für Nachrichten. */
export const kidsLine = (off: number) => `Kids’ star tour −${KIDS_OFF}%: −${money(off)}`

export function compose(picks: Pick[], items: Item[], o: { name: string; slot: string; question?: string; code?: string; deals?: Deal[]; kids?: boolean }): string {
  const rows = picks.flatMap(p => { const i = items.find(x => x.id === p.id); return i && (o.code || i.status !== 'sold') ? [{ p, i }] : [] })
  const b = bill(rows.map(({ p, i }) => ({ id: i.id, price: i.price, offer: p.offer })), items, o.deals), item = new Map(items.map(i => [i.id, i]))
  const lines = explain(rows.map(({ p, i }) => ({ id: i.id, price: b.price[i.id]!, offer: p.offer })), items, o.deals)
  const due = dueOf(rows.map(({ p, i }) => ({ price: b.price[i.id]!, offer: p.offer })), !!o.kids)
  return [
    o.code ? `Hi! I just reserved on your moving sale page. Code ${o.code}` : 'Hi! I found your moving sale page. I would like:',
    ...lines.map(e => { const i = item.get(e.ids[0]!)!; return e.deal ? dealLine(e.deal, e.ids, items) : `- #${i.id} ${i.title}: ${e.offer === undefined ? money(e.amount) : `my offer ${money(e.offer)} (listed ${money(i.price)})`}${i.later ? `, available from ${dayName(i.later)}` : ''}` }),
    ...(rows.length > 1 || due.off ? [`Total: ${money(b.total)}`] : []), ...(due.off ? [kidsLine(due.off), `New total: ${money(due.pay)}`] : []),
    `Pickup: ${o.slot || 'flexible, please suggest a time'}`,
    ...(o.question?.trim() ? [`Note: ${o.question.trim()}`] : []),
    ...(o.name.trim() ? [`Name: ${o.name.trim()}`] : []),
  ].join('\n')
}

export function links(c: Sale['contact'], text: string) {
  const t = encodeURIComponent(text), digits = (s: string) => s.replace(/[^\d]/g, '')
  return {
    // "?&body=" verstehen sowohl iOS als auch Android.
    sms: c.sms ? `sms:+${digits(c.sms)}?&body=${t}` : null,
    whatsapp: c.whatsapp ? `https://wa.me/${digits(c.whatsapp)}?text=${t}` : null,
    email: c.email ? `mailto:${c.email}?subject=${encodeURIComponent('Moving sale: my list')}&body=${t}` : null,
  }
}

const LOCAL = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
/** Uhrzeit am Ort des Verkaufs, egal wo das Gerät steht: 2027-01-02 09:15 */
export const saleTime = (d: Date) => LOCAL.format(d)

/** Heute am Ort des Verkaufs: 2027-01-02 */
export const saleDay = (d = new Date()) => saleTime(d).slice(0, 10)
/** 2027-01-05 wird „Jan 5“ */
export const dayName = (day: string, lang = 'en-US', month: 'short' | 'long' = 'short') => { const [y, m, d] = day.split('-').map(Number) as [number, number, number]; return new Date(y, m - 1, d).toLocaleDateString(lang, { month, day: 'numeric' }) }

export function daysLeft(lastDay: string, now = new Date()): number {
  return Math.round((Date.parse(lastDay) - Date.parse(saleTime(now).slice(0, 10))) / 864e5)
}

const clock = (t: string) => { const [h, m] = t.split(':').map(Number) as [number, number]; return `${h % 12 || 12}${m ? `:${String(m).padStart(2, '0')}` : ''} ${h < 12 ? 'am' : 'pm'}` }
export interface Day { date: string; weekday: string; day: string; times: { id: string; label: string }[] }
export interface Hours { lastDay: string; pickup?: Sale['pickup']; daily?: Sale['daily']; closed?: string[]; step?: number; notice?: number }
/** Freie Abholzeiten. Vergangenes, zu Kurzfristiges, Volles und schon Gebuchtes fällt weg, ebenso Tage ohne freie Zeit. */
export function pickupDays(s: Hours, taken: readonly string[] = [], now = new Date()): Day[] {
  const days = new Map<string, Day>(), gone = new Set(taken), step = s.step ?? 30, first = saleTime(new Date(now.getTime() + (s.notice ?? 0) * 6e4)), today = Date.parse(saleTime(now).slice(0, 10)), pad = (n: number) => String(n).padStart(2, '0')
  const windows = (s.pickup ?? []).filter(w => w.date <= s.lastDay)
  if (s.daily) for (let i = 0; i <= Math.min(44, daysLeft(s.lastDay, now)); i++) {
    const date = new Date(today + i * 864e5).toISOString().slice(0, 10)
    if (!s.closed?.includes(date)) for (const w of s.daily) windows.push({ date, ...w })
  }
  for (const w of windows.sort((a, b) => (a.date + a.from).localeCompare(b.date + b.from))) {
    const [y, mo, d] = w.date.split('-').map(Number) as [number, number, number], at = new Date(y, mo - 1, d)
    const min = (t: string) => { const [h, m] = t.split(':').map(Number) as [number, number]; return h * 60 + m }
    for (let t = min(w.from); t < min(w.to); t += step) {
      const hm = `${pad(Math.floor(t / 60))}:${pad(t % 60)}`, id = `${w.date} ${hm}`
      if (w.full?.includes(hm) || gone.has(id) || id <= first) continue
      const day = days.get(w.date) ?? { date: w.date, weekday: at.toLocaleDateString('en-US', { weekday: 'short' }), day: at.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }), times: [] }
      day.times.push({ id, label: clock(hm) }); days.set(w.date, day)
    }
  }
  return [...days.values()]
}
/** Viele Zeiten bleiben nach Tageszeit geordnet übersichtlich. */
export function dayParts(d: Day): { name: string; times: Day['times'] }[] {
  const h = (id: string) => Number(id.slice(11, 13))
  return [{ name: 'Morning', times: d.times.filter(t => h(t.id) < 12) }, { name: 'Afternoon', times: d.times.filter(t => h(t.id) >= 12 && h(t.id) < 17) }, { name: 'Evening', times: d.times.filter(t => h(t.id) >= 17) }].filter(p => p.times.length)
}
/** Beschriftung auch für vergangene oder inzwischen entfernte Zeiten. */
export function slotLabel(id: string, lang = 'en-US'): string {
  const m = /^(\d{4})-(\d\d)-(\d\d) (\d\d):(\d\d)$/.exec(id); if (!m) return ''
  const d = new Date(+m[1]!, +m[2]! - 1, +m[3]!, +m[4]!, +m[5]!)
  return `${d.toLocaleDateString(lang, { weekday: 'short', month: 'short', day: 'numeric' })}, ${lang === 'en-US' ? clock(`${m[4]}:${m[5]}`) : `${m[4]}:${m[5]} Uhr`}`
}
export function slotText(days: Day[], id: string): string { for (const d of days) { const t = d.times.find(x => x.id === id); if (t) return `${d.weekday}, ${d.day}, ${t.label}` } return '' }

/** Alle Wörter müssen vorkommen, kleine Tippfehler am Wortende sind egal. */
export function matches(i: Item, q: string): boolean {
  const hay = [i.title, i.id, i.note, i.condition, ...(i.tags ?? [])].join(' ').toLowerCase()
  return q.toLowerCase().split(/\s+/).filter(Boolean).every(w => hay.includes(w) || (w.length > 4 && hay.includes(w.slice(0, -1))))
}
