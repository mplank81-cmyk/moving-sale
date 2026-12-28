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
  /** Abstand von der Rückwand, ab dem Bodenartikel stehen. */
  floorFrom?: number
  doors?: { side: Side; at: number; w?: number }[]
}
export interface Plan { rooms: RoomDef[] }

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
  size?: string; condition?: string; note?: string; tags?: string[]
  /** Zusätzliche Fotos in photos/. Standard ist photos/<id>.webp. */
  more?: string[]
  /** Es gibt eine große Fassung in full/ für die Vollbildansicht. */
  full?: boolean
  credit?: string
}
export type Wear = 'top' | 'pants' | 'dress' | 'skirt' | 'jacket' | 'shoes' | 'accessory'
/**
 * Paket oder Mengenpreis. Ohne count: alle items zusammen für price. Mit count: beliebige count Teile für price,
 * gewählt aus items oder nach kind, mit upTo nur Teile bis zu diesem Einzelpreis.
 */
export interface Deal { id: string; /** Ohne Preis, z. B. "All 14 books". */ title: string; price: number; items?: string[]; count?: number; kind?: Item['kind']; upTo?: number }
export interface Sale {
  deals?: Deal[]
  /** Name im Copyright-Hinweis. */ owner?: string
  title: string; intro: string; area: string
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
