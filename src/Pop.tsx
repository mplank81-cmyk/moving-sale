import type { Item } from './types'

/** Kurze Meldung oben im Bild, die Frage unten, damit „My list“ frei bleibt. Nimmt nie den Fokus weg. */
export interface Toast { text: string; ms: number }
export const named = (ids: string[], items: Item[]) => (ids.length === 1 ? items.find(i => i.id === ids[0])?.title ?? 'Your item' : `${ids.length} items`)
/** ask: Diese Artikel laufen bald ab (oder sind es gerade, während die Seite im Hintergrund war). */
export function Pop({ toast, close, ask, busy, keep, no }: { toast: Toast | null; close: () => void; ask: { ids: string[]; what: string; time: string | null } | null; busy: boolean; keep: () => void; no: () => void }) {
  return <div className="pops" role="status">
    {toast && <div className="pop" onClick={close}>{toast.text}</div>}
    {ask && <div className="pop ask"><p>{ask.time === null ? <>Time is up for <b>{ask.what}</b>. Still want {ask.ids.length === 1 ? 'it' : 'them'}?</> : <><b>{ask.what}</b>: your time is almost up. <span className="timer" aria-hidden="true">{ask.time}</span></>}</p>
      <div><button type="button" className="btn note" disabled={busy} onClick={keep}>Keep for 15 more minutes</button><button type="button" className="link" onClick={no}>Close</button></div></div>}
  </div>
}
