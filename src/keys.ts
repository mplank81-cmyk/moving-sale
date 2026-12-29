/** Unter roombye.com/1001/ teilen sich mehrere Seiten denselben Speicher im Browser. Dort bekommt jeder Schlüssel die Nummer des Verkaufs davor. Auf allen anderen Adressen bleibt er, wie er ist. */
export const keyAt = (path: string, name: string) => { const n = /^\/(\d+)\//.exec(path)?.[1]; return n ? `${n}:${name}` : name }
export const storeKey = (name: string) => keyAt(typeof location === 'undefined' ? '' : location.pathname, name)
/** Auf roombye.com kann auch die Homepage den Speicher im Browser lesen. Verkäufer melden sich deshalb nur auf der eigenen Adresse des Verkaufs an. null: hier ist sie erlaubt. */
export const loginAt = (host: string) => (/(^|\.)roombye\.com$/.test(host) ? 'https://moving-sale.snipandgo.workers.dev/#seller' : null)
export const LOGIN = loginAt(typeof location === 'undefined' ? '' : location.hostname)
// Reste einer früheren Anmeldung dort entfernen, samt der Adresse für die SMS.
if (LOGIN) try { for (const k of ['moving-sale-seller-v1', 'moving-sale-address-v1']) localStorage.removeItem(storeKey(k)) } catch { /* gesperrt */ }
