import { useEffect, useRef, useState } from 'react'

/** id: Paket, from: Raum, aus dem man kam, part: Teil, dessen Karte offen ist. */
export interface Packed { id: string; from: string; part?: string }
interface Mark { pack: string; /** So viele Schritte zurück liegt das normale Rondell. */ d: number }
const mark = () => (history.state as Mark | null)?.pack ? history.state as Mark : null

/**
 * Paketansicht mit Zurück-Taste: Sie ist ein eigener Schritt im Verlauf, erkennbar an history.state. Jede Karte zu einem Teil ist ein weiterer.
 * Zurück führt so erst von der Karte ins Paket, dann ins Rondell.
 */
export function usePack() {
  const [now, set] = useState<Packed | null>(null), cur = useRef(now), after = useRef<(() => void) | null>(null); cur.current = now
  useEffect(() => {
    // Auch ein Wechsel der Adresse durch die Seite selbst löst popstate aus, bevor der Schritt markiert ist. Deshalb erst danach nachsehen.
    const f = () => setTimeout(() => { const m = mark(), g = after.current; after.current = null; if (cur.current && !m) set(null); else if (cur.current && m && m.d === 1) set(c => c && { ...c, part: undefined }); g?.() })
    addEventListener('popstate', f); return () => removeEventListener('popstate', f)
  }, [])
  return {
    now,
    /** clear: nimmt eine offene Karte weg, ohne eigenen Schritt. */
    enter: (id: string, from: string, clear: () => void) => { history.pushState({ pack: id, d: 1 } satisfies Mark, ''); if (location.hash.slice(1) !== from) { clear(); history.replaceState({ pack: id, d: 1 } satisfies Mark, '') } set({ id, from }) },
    swap: (id: string) => { history.replaceState({ pack: id, d: mark()?.d ?? 1 } satisfies Mark, ''); set(c => c && { ...c, id, part: undefined }) },
    /** Nach dem Öffnen einer Karte: Der neue Schritt gehört noch zum Paket. */
    keep: (part: string) => { const c = cur.current; if (!c) return; history.replaceState({ pack: c.id, d: 2 } satisfies Mark, ''); set({ ...c, part }) },
    /** Ein Schritt zurück, danach then. */
    back: (then: () => void) => { after.current = then; history.back() },
    /** Ganz hinaus ins normale Rondell, danach then. */
    leave: (then: () => void) => { const m = mark(); if (!m) { set(null); then(); return } after.current = then; history.go(-m.d) },
    /** Ansicht vergessen, ohne den Verlauf zu bewegen. */
    drop: () => { if (mark()) history.replaceState(null, ''); if (cur.current) set(null) },
  }
}
