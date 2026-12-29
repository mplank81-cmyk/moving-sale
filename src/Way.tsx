import { useState } from 'react'
import type { Sale } from './types'

/** Anfahrt in Google Maps, ab dem Standort der Person. Öffnet die App oder ein neues Fenster. */
export const drive = (to: string) => `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(to)}`
const Link = ({ to, children }: { to: string; children: string }) => <a href={drive(to)} target="_blank" rel="noopener noreferrer">{children}</a>

/** Ungefährer Abholort vor dem Reservieren: nächste große Kreuzung, sonst nur der Ort. */
export function Near({ sale }: { sale: Sale }) {
  return <>{sale.near ? `Near ${sale.near}` : sale.area} · <Link to={sale.near ?? sale.area}>Check the drive</Link></>
}

/** Volle Adresse, nur bei der eigenen Reservierung. */
export function Address({ address }: { address: string }) {
  const [said, tell] = useState('')
  const copy = async () => { try { await navigator.clipboard.writeText(address); tell('Copied.') } catch { tell('Copying is blocked here. Select the address instead.') } }
  return <div className="place address"><b>Pickup address</b><strong>{address}</strong><span><Link to={address}>Get directions</Link> · <button type="button" className="link" onClick={() => void copy()}>Copy address</button></span><small role="status">{said}</small></div>
}
