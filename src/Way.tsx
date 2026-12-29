import type { Sale } from './types'

/** Anfahrt in Google Maps, ab dem Standort der Person. Öffnet die App oder ein neues Fenster. */
export const drive = (to: string) => `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(to)}`
const Link = ({ to, children }: { to: string; children: string }) => <a href={drive(to)} target="_blank" rel="noopener noreferrer">{children}</a>

/** Ungefährer Abholort vor dem Reservieren: nächste große Kreuzung, sonst nur der Ort. */
export function Near({ sale }: { sale: Sale }) {
  return <>{sale.near ? `Near ${sale.near}` : sale.area} · <Link to={sale.near ?? sale.area}>Check the drive</Link></>
}
