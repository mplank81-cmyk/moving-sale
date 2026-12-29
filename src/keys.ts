/** Unter roombye.com/1001/ teilen sich mehrere Seiten denselben Speicher im Browser. Dort bekommt jeder Schlüssel die Nummer des Verkaufs davor. Auf allen anderen Adressen bleibt er, wie er ist. */
export const keyAt = (path: string, name: string) => { const n = /^\/(\d+)\//.exec(path)?.[1]; return n ? `${n}:${name}` : name }
export const storeKey = (name: string) => keyAt(typeof location === 'undefined' ? '' : location.pathname, name)
