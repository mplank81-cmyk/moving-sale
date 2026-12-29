import { storeKey } from './keys'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { Api } from './api'
import type { Stroller } from './crowd'
import { GUIDES } from './avatars'

const KEY = storeKey('moving-sale-walk-off-v1'), EVERY = 6000
/** Die gewählte Figur. Wer keine gewählt hat, bekommt für diesen Besuch eine zugelost. */
const lot = GUIDES[Math.floor(Math.random() * GUIDES.length)]!.id
const figure = () => { try { const v = (JSON.parse(localStorage.getItem(storeKey('moving-sale-guide-v1')) ?? '') as { id?: string }).id; return GUIDES.some(g => g.id === v) ? v! : lot } catch { return lot } }
const NONE: Stroller[] = []

/** Wer gerade noch im Haus unterwegs ist. hidden: Man selbst ist für andere unsichtbar. on: Die Datenbank macht mit. */
export function useStroll(api: Api | null, room: string, item: string) {
  const [others, setOthers] = useState(NONE), [on, setOn] = useState(false), [hidden, setHidden] = useState(() => { try { return localStorage.getItem(KEY) === '1' } catch { return false } })
  const at = useRef({ room, item, hidden }); at.current = { room, item, hidden }
  const tick = useCallback(async () => {
    if (!api || document.hidden) return
    const { room, item, hidden } = at.current, r = await api.stroll(hidden ? null : { figure: figure(), room, item })
    if (!r) return setOthers(NONE)
    setOn(true); setOthers(o => (JSON.stringify(o) === JSON.stringify(r) ? o : r))
  }, [api])
  useEffect(() => { const t = setInterval(() => void tick(), EVERY), f = () => void tick(); document.addEventListener('visibilitychange', f); return () => { clearInterval(t); document.removeEventListener('visibilitychange', f) } }, [tick])
  // Ein Raumwechsel ist bei den anderen schnell zu sehen, hastiges Blättern zählt nur am Ende.
  useEffect(() => { const t = setTimeout(() => void tick(), 500); return () => clearTimeout(t) }, [tick, room, item, hidden])
  const toggle = () => setHidden(h => { try { if (h) localStorage.removeItem(KEY); else localStorage.setItem(KEY, '1') } catch { /* gilt dann nur jetzt */ } return !h })
  return { others, on, hidden, toggle }
}
