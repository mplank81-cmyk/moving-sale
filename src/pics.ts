import type { Item } from './types'

/** Änderungen der Verkäufer an den Fotos: hidden gelöscht, added hochgeladen („u-…“, liegt im Speicher von Supabase), order die Reihenfolge, Kennungen mit Komma getrennt. */
export interface Edit { item_id: string; photo: string; state: 'hidden' | 'added' | 'order' }
/** Kein Foto, sondern die Markierung „ganzer Artikel gelöscht“. Steht wie ein gelöschtes Foto in item_photos. Auch tools/hints.sh kennt sie. */
export const GONE = 'geloescht'
export const removed = (edits: Edit[] | null) => new Set((edits ?? []).filter(e => e.photo === GONE).map(e => e.item_id))
/** Auch kein Foto, sondern „verfügbar ab“: ab20270105. Liegt wie GONE als Zeile „hidden“ in item_photos. Auch live/catalog.mjs kennt es. */
export const fromMark = (day: string) => `ab${day.replaceAll('-', '')}`
/** Tag einer solchen Markierung, null bei allem anderen und bei Tagen, die es nicht gibt. */
export const fromDay = (photo: string) => { const m = /^ab(20\d\d)(\d\d)(\d\d)$/.exec(photo); if (!m) return null; const d = `${m[1]}-${m[2]}-${m[3]}`, t = new Date(`${d}T00:00:00Z`); return !isNaN(+t) && t.toISOString().startsWith(d) ? d : null }
/** Eigene Zeile für den letzten Verkaufstag, kein Artikel. Als Artikelnummer verboten (tools/check.mjs). */
export const MOVE = 'umzug'
export const endMark = (day: string) => `ende${day.replaceAll('-', '')}`
export const endDay = (photo: string) => (/^ende\d{8}$/.test(photo) ? fromDay(`ab${photo.slice(4)}`) : null)
/** Letzter Verkaufstag: was die Verkäufer zuletzt gesetzt haben, sonst fallback aus sale.json. edits kommen nach Zeit geordnet. Gleiche Regel in live/end.mjs. */
export const lastDayOf = (edits: Edit[] | null, fallback: string) => (edits ?? []).flatMap(e => (e.item_id === MOVE && e.state === 'hidden' ? endDay(e.photo) ?? [] : [])).at(-1) ?? fallback
const isMark = (photo: string) => photo === GONE || /^((ab|ende)\d{8}|zu\d{14})$/.test(photo)
/** Fotos, die sich zurückholen lassen: ohne die Markierungen. */
export const hiddenPics = (edits: Edit[] | null, id: string) => (edits ?? []).filter(e => e.item_id === id && e.state === 'hidden' && !isMark(e.photo))
/** Artikel, die am Tag today noch nicht zu haben sind, mit ihrem Tag. Liegen zwei Tage da, gilt der spätere. */
export function upcoming(edits: Edit[] | null, today: string): Map<string, string> {
  const m = new Map<string, string>(); for (const e of edits ?? []) { const d = e.state === 'hidden' ? fromDay(e.photo) : null; if (d && d > today && d > (m.get(e.item_id) ?? '')) m.set(e.item_id, d) } return m
}
let base = ''
/** Adresse des öffentlichen Foto-Speichers. */
export const setPhotoBase = (u: string) => { base = u }
const own = (id: string) => /^u-[0-9a-f-]{36}$/.test(id)
export const photo = (id: string) => (own(id) ? `${base}${id}.jpg` : `./photos/${id}.webp`)
export const large = (id: string) => (own(id) ? photo(id) : `./full/${id}.webp`)
/** Fotos eines Artikels in der gezeigten Reihenfolge. Das erste ist das Hauptbild. */
export const picsOf = (i: Item) => i.pics ?? [i.id, ...(i.more ?? [])]
/** Ohne Foto bleibt ein Artikel nie: Dann gilt wieder das ursprüngliche Hauptbild. */
export function edited(items: Item[], edits: Edit[], /** Heute am Ort des Verkaufs. */ today: string): Item[] {
  const wait = upcoming(edits, today)
  const by = new Map<string, Edit[]>(); for (const e of edits) if (!isMark(e.photo)) by.set(e.item_id, [...(by.get(e.item_id) ?? []), e])
  return items.map(x => { const d = wait.get(x.id), i = d ? { ...x, later: d } : x, a = by.get(i.id); if (!a) return i
    const off = new Set(a.filter(e => e.state === 'hidden').map(e => e.photo)), pics = [...[i.id, ...(i.more ?? [])].filter(p => !off.has(p)), ...a.filter(e => e.state === 'added' && own(e.photo)).map(e => e.photo)]
    const row = a.find(e => e.state === 'order')?.photo.split(',').filter(p => !isMark(p)) ?? [], at = (p: string) => (row.includes(p) ? row.indexOf(p) : row.length)
    return { ...i, pics: pics.length ? pics.sort((x, y) => at(x) - at(y)) : [i.id] } })
}
/** Verkleinert und neu gespeichert. Dabei fallen Aufnahmeort und andere versteckte Angaben weg. */
export async function shrink(file: Blob, max = 1400): Promise<Blob> {
  const url = URL.createObjectURL(file), img = new Image()
  try {
    await new Promise((ok, no) => { img.onload = ok; img.onerror = no; img.src = url })
    const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement('canvas'); c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k))
    const g = c.getContext('2d')!; g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height)
    return await new Promise((ok, no) => c.toBlob(b => (b ? ok(b) : no(new Error('image'))), 'image/jpeg', .84))
  } finally { URL.revokeObjectURL(url) }
}
