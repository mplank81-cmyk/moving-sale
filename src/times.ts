import { fromDay, type Edit } from './pics'
import type { Api } from './api'

/** Von den Verkäufern gesperrte Abholzeiten. Eigene Zeilen in item_photos, kein Artikel, die Nummer ist verboten (tools/check.mjs). Eine Zeile je Sperre: zu + JJMMTT + von + bis, z. B. zu27010510001200. */
export const SHUT = 'sperre'
/** Eine Sperre. from und to in Minuten ab Mitternacht, Ortszeit des Verkaufs. */
export interface Block { day: string; from: number; to: number }
export const DAY_END = 1440
const two = (n: number) => String(n).padStart(2, '0'), hm = (m: number) => two(Math.floor(m / 60)) + two(m % 60)
export const clockAt = (m: number) => `${two(Math.floor(m / 60))}:${two(m % 60)}`
export const minuteOf = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5))
export const shutMark = (b: Block) => `zu${b.day.slice(2).replaceAll('-', '')}${hm(b.from)}${hm(b.to)}`
export function shutBlock(photo: string): Block | null {
  const m = /^zu(\d{6})(\d\d)([0-5]\d)(\d\d)([0-5]\d)$/.exec(photo), day = m && fromDay(`ab20${m[1]}`); if (!day) return null
  const from = +m[2]! * 60 + +m[3]!, to = +m[4]! * 60 + +m[5]!; return from < to && to <= DAY_END ? { day, from, to } : null
}
export const blocksOf = (edits: Edit[] | null): Block[] => (edits ?? []).flatMap(e => (e.item_id === SHUT && e.state === 'hidden' ? shutBlock(e.photo) ?? [] : []))
export const isShut = (blocks: Block[], slot: string) => { const m = minuteOf(slot.slice(11)); return blocks.some(b => b.day === slot.slice(0, 10) && m >= b.from && m < b.to) }
/** Alle gesperrten Uhrzeiten im Viertelstundentakt, wie vergebene Termine. */
export const shutSlots = (edits: Edit[] | null) => [...new Set(blocksOf(edits).flatMap(b => { const out: string[] = []; for (let m = Math.ceil(b.from / 15) * 15; m < b.to; m += 15) out.push(`${b.day} ${clockAt(m)}`); return out }))].sort()

/** Was sich ändert, um einen Zeitraum zu sperren oder freizugeben. Freigeben schneidet nur diesen Zeitraum heraus, der Rest bleibt gesperrt. */
export function changeOf(blocks: Block[], w: Block, shut: boolean): { add: Block[]; drop: Block[] } {
  const same = blocks.filter(b => b.day === w.day)
  if (shut) return same.some(b => b.from <= w.from && b.to >= w.to) ? { add: [], drop: [] } : { add: [w], drop: same.filter(b => b.from >= w.from && b.to <= w.to) }
  const drop = same.filter(b => b.from < w.to && b.to > w.from), keep = new Set(same.filter(b => !drop.includes(b)).map(shutMark))
  const add = new Map(drop.flatMap(b => [{ ...b, to: w.from }, { ...b, from: w.to }]).filter(b => b.from < b.to).map(b => [shutMark(b), b])); return { add: [...add.values()].filter(b => !keep.has(shutMark(b))), drop }
}
export const changed = (blocks: Block[], w: Block, shut: boolean) => { const c = changeOf(blocks, w, shut), off = new Set(c.drop.map(shutMark)); return [...blocks.filter(b => !off.has(shutMark(b))), ...c.add] }

/** Speichert mit frischem Stand, damit nichts verloren geht, was gerade auf einem anderen Gerät gesperrt wurde. Erst dazu, dann weg: Bricht es ab, ist eher zu viel gesperrt als zu wenig. Gibt den neuen Stand zurück. */
export async function saveBlock(api: Api, w: Block, shut: boolean, today: string): Promise<Edit[]> {
  const now = blocksOf(await api.photos()), c = changeOf(now, w, shut)
  await Promise.all(c.add.map(b => api.editPhoto(SHUT, shutMark(b), 'hide'))); await Promise.all(c.drop.map(b => api.editPhoto(SHUT, shutMark(b), 'show')))
  // Vergangenes aufräumen. Klappt es nicht, stört es nicht.
  await Promise.all(now.filter(b => b.day < today).map(b => api.editPhoto(SHUT, shutMark(b), 'show').catch(() => {})))
  return await api.photos() ?? []
}
