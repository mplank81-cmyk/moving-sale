import type { Item } from './types'

/** Änderungen der Verkäufer an den Fotos: hidden gelöscht, added hochgeladen („u-…“, liegt im Speicher von Supabase), order die Reihenfolge, Kennungen mit Komma getrennt. */
export interface Edit { item_id: string; photo: string; state: 'hidden' | 'added' | 'order' }
/** Kein Foto, sondern die Markierung „ganzer Artikel gelöscht“. Steht wie ein gelöschtes Foto in item_photos. Auch tools/hints.sh kennt sie. */
export const GONE = 'geloescht'
export const removed = (edits: Edit[] | null) => new Set((edits ?? []).filter(e => e.photo === GONE).map(e => e.item_id))
let base = ''
/** Adresse des öffentlichen Foto-Speichers. */
export const setPhotoBase = (u: string) => { base = u }
const own = (id: string) => /^u-[0-9a-f-]{36}$/.test(id)
export const photo = (id: string) => (own(id) ? `${base}${id}.jpg` : `./photos/${id}.webp`)
export const large = (id: string) => (own(id) ? photo(id) : `./full/${id}.webp`)
/** Fotos eines Artikels in der gezeigten Reihenfolge. Das erste ist das Hauptbild. */
export const picsOf = (i: Item) => i.pics ?? [i.id, ...(i.more ?? [])]
/** Ohne Foto bleibt ein Artikel nie: Dann gilt wieder das ursprüngliche Hauptbild. */
export function edited(items: Item[], edits: Edit[]): Item[] {
  const by = new Map<string, Edit[]>(); for (const e of edits) if (e.photo !== GONE) by.set(e.item_id, [...(by.get(e.item_id) ?? []), e])
  return items.map(i => { const a = by.get(i.id); if (!a) return i
    const off = new Set(a.filter(e => e.state === 'hidden').map(e => e.photo)), pics = [...[i.id, ...(i.more ?? [])].filter(p => !off.has(p)), ...a.filter(e => e.state === 'added' && own(e.photo)).map(e => e.photo)]
    const row = a.find(e => e.state === 'order')?.photo.split(',').filter(p => p !== GONE) ?? [], at = (p: string) => (row.includes(p) ? row.indexOf(p) : row.length)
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
