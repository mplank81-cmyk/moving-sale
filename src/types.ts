import type { Fixture } from './fixtures'

export type RoomType = 'living' | 'kitchen' | 'bedroom' | 'bath' | 'balcony' | 'hall' | 'garage'
export type Side = 'back' | 'front' | 'left' | 'right'
/** Raum in Metern. x nach rechts, z nach vorn (zum Betrachter). */
export interface RoomDef {
  id: string; name: string; type: RoomType
  x: number; z: number; w: number; d: number
  /** Andere Lage auf hochkant gehaltenen Bildschirmen, damit die Übersicht groß genug bleibt. */
  narrow?: { x: number; z: number }
  /** Seiten ohne Wand (offener Grundriss). */
  open?: Side[]
  window?: { side: Side; from: number; to: number }[]
  /** Garagentor, geschlossen dargestellt. */
  gate?: { side: Side; from: number; to: number }
  /** Eingangstür der Wohnung, nur links. Sie darf über zwei Räume gehen. */
  front?: { side: Side; from: number; to: number }
  /** Nische oder Flur, der optisch zu einem anderen Raum gehört. */
  partOf?: string
  /** Eigene Einbauten statt der Vorlage des Raumtyps. */
  fixtures?: Fixture[]
  /** Kinderzimmer: runder Teppich, Wimpelkette, Bilder, Spielzeug. */
  theme?: 'kids'
  /** Fester Startblick statt des errechneten: Standpunkt im Raum in Metern, Drehung und Neigung in Grad (0 schaut zur Rückwand, negativ nach rechts). Für hochkant gehaltene Bildschirme eigene Werte unter tall. */
  view?: { x: number; z: number; yaw: number; pitch?: number; tall?: { x: number; z: number; yaw: number; pitch?: number } }
  /** Abstand von der Rückwand, ab dem Bodenartikel stehen. */
  floorFrom?: number
  doors?: { side: Side; at: number; w?: number }[]
  /** Kleine Schilder an der Wand: at läuft an der Wand entlang, y ist die Höhe der Mitte. */
  signs?: { text: string; sub?: string; side: Side; at: number; y?: number }[]
}
/** Bereiche im Kinderzimmer, in dieser Reihenfolge im Rondell. Die Altersangaben sind unsere Einschätzung, keine Herstellerangabe. */
export const ZONES: Record<string, { name: string; sub?: string }> = {
  baby: { name: 'Baby and toddler', sub: 'our guess: ages 0 to 2' }, preschool: { name: 'Preschool', sub: 'our guess: ages 3 to 5' }, pretend: { name: 'Pretend play' },
  games: { name: 'Puzzles, games and crafts' }, books: { name: 'Books' },
}
export interface Plan { rooms: RoomDef[]; /** Platzierung je Artikelnummer: Modell, Bereich und fester Platz. Steht hier statt in items.json, damit Grundriss und Plätze zusammen bleiben. */ items?: Record<string, Pick<Item, 'model' | 'zone' | 'at' | 'deep' | 'show' | 'group' | 'front'>> }

export type Place = 'floor' | 'surface' | 'closet' | 'wall'
export type Status = 'available' | 'pending' | 'sold'
export interface Item {
  id: string; title: string; room: string; place: Place
  /** Ganze Dollar, 0 = zu verschenken. */
  price: number
  /** false: Festpreis, kein Angebotsfeld. */
  offers?: boolean
  status: Status
  /** Reale Höhe in Metern, nur für den Maßstab im Raum. */
  h: number
  /** Seitenverhältnis Breite/Höhe des Raumbilds, setzt tools/photo.py. */
  ar: number
  mode: 'cutout' | 'card'
  /** Wie es im Schrank gezeigt wird: Kleidung hängt, Bücher klappen auf. */ kind?: 'clothes' | 'book'
  /** Art des Kleidungsstücks, für den Filter im Schrank. */ type?: Wear
  /** Maße in Zoll: Breite, Tiefe, Höhe. Nur was nachgemessen ist. */ dims?: { w?: number; d?: number; h?: number }
  /** Hängt groß an einer Halterung an der besten freien Wand, zum Beispiel ein Fahrrad. Nur mit place "wall". */ mount?: boolean
  /** Steht als 3D-Modell im Raum statt als Foto: Name aus src/models.ts, oder "box" für einen Quader mit dem Foto auf der Vorderseite. */ model?: string
  /** Bereich im Raum, z. B. im Kinderzimmer: baby, preschool, pretend, games, books. Regale mit demselben Bereich nehmen den Artikel auf. */ zone?: string
  /** Fester Platz im Raum in Metern, gemessen wie die Einbauten. r: Drehung in Grad, 0 = Vorderseite nach vorn, 90 = nach rechts. level: Boden eines Regals von unten gezählt, ohne Angabe obenauf. */ at?: { x: number; z: number; r?: number; level?: number; /** Hängt an der Wand: Höhe der Mitte über dem Boden. Nur direkt vor einer Wand. */ hang?: number }
  /** Tiefe eines Quaders (model "box") oder Dicke eines liegenden Teils (model "flat") in Metern. */ deep?: number
  /** false: nur im Rondell, nicht im offenen Schrank oder Regal. Für schwach fotografierte oder unscheinbare Teile. */ show?: boolean
  /** Zusammengehöriges: steht nebeneinander und folgt im Rondell direkt aufeinander. */ group?: string
  /** Es gibt eine gerade Vorderansicht in front/<id>.webp, die auf die Vorderseite des Modells gelegt wird. */ front?: boolean
  size?: string; condition?: string; note?: string; tags?: string[]
  /** Kennung „n…“, unter der die Verkäufer ihn mit der Kamera angelegt haben. Damit gilt er dort als eingetragen. */ from?: string
  /** Erst ab diesem Tag zu haben, JJJJ-MM-TT, Ortszeit des Verkaufs. Setzt edited() aus der Markierung der Verkäufer, nur solange der Tag in der Zukunft liegt. */ later?: string
  /** Zusätzliche Fotos in photos/. Standard ist photos/<id>.webp. */
  more?: string[]
  /** Fotos nach den Änderungen der Verkäufer, erst im Browser gesetzt. */
  pics?: string[]
  /** Es gibt eine große Fassung in full/ für die Vollbildansicht. */
  full?: boolean
  credit?: string
  /** Es gibt noch kein Foto, das Bild ist eine Zeichnung. */
  drawn?: boolean
}
export type Wear = 'top' | 'pants' | 'dress' | 'skirt' | 'jacket' | 'shoes' | 'accessory'
/**
 * Paket oder Mengenpreis. Ohne count: alle items zusammen für price. Mit count: beliebige count Teile für price,
 * gewählt aus items oder nach kind, mit upTo nur Teile bis zu diesem Einzelpreis.
 */
export interface Deal { id: string; /** Ohne Preis, z. B. "All 14 books". */ title: string; price: number; items?: string[]; count?: number; kind?: Item['kind']; upTo?: number; /** Überschrift in der Bundles-Ansicht. */ group?: BundleGroup }
export type BundleGroup = 'kids' | 'baby' | 'books' | 'home' | 'holiday'
export interface Sale {
  deals?: Deal[]
  /** Name im Copyright-Hinweis. */ owner?: string
  title: string; intro: string; area: string
  /** Nächste große Kreuzung mit Ort, öffentlich. Nie die Hausnummer. */ near?: string
  /** Letzter Tag, JJJJ-MM-TT, Ortszeit. */
  lastDay: string
  sample?: boolean
  contact: { sms?: string; whatsapp?: string; email?: string }
  payment: string[]
  /** Angaben zum Haushalt, z. B. "Smoke-free home". Stehen oben und bei jedem Artikel. */ home?: string[]
  /** Datenbank für Reservierungen. demo: alles nur auf diesem Gerät. Fehlt sie, bleibt es bei Anfragen per Nachricht. */
  backend?: { url: string; key: string } | { demo: true }
  /** Abholfenster in Ortszeit. full: Uhrzeiten, die schon voll sind. */
  pickup?: { date: string; from: string; to: string; full?: string[] }[]
  /** Täglich gleiche Zeiten von heute bis lastDay. */
  daily?: { from: string; to: string }[]
  /** Tage ohne Abholung. */
  closed?: string[]
  /** Takt in Minuten (15, 30, 60). Standard 30. */
  step?: number
  /** Vorlauf in Minuten: so kurzfristig geht keine Buchung mehr. */
  notice?: number
}
