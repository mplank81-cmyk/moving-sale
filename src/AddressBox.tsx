import { useState } from 'react'

/**
 * Abholadresse. place: hinterlegt in der Datenbank, null heißt update-5.sql fehlt, dann wie früher nur auf diesem Gerät.
 * own: früher auf diesem Gerät eingetragen. Wird nur vorgeschlagen, gespeichert wird sie erst mit dem Knopf.
 */
export function AddressBox({ place, own, keep, save }: { place: string | null; own: string; keep: (v: string) => void; save: (v: string) => Promise<void> }) {
  const [draft, setDraft] = useState<string | null>(null), [busy, setBusy] = useState(false), [said, tell] = useState(''), [err, setErr] = useState('')
  if (place === null) return <div className="addr"><label htmlFor="addr">Adresse für die Antwort-SMS</label><input id="addr" value={own} autoComplete="off" onChange={e => keep(e.target.value)} /><small>Bleibt nur auf diesem Gerät. Damit Käufer sie direkt nach dem Reservieren sehen, bitte „update-5.sql“ in Supabase ausführen.</small></div>
  const text = draft ?? (place || own), next = text.trim().replace(/\s+/g, ' '), changed = next !== place
  const go = async (e: React.FormEvent) => {
    e.preventDefault(); if (busy || !changed) return
    setBusy(true); setErr(''); tell('')
    try { await save(next); setDraft(null); tell(next ? 'Gespeichert. Wer reserviert, sieht die Adresse jetzt sofort.' : 'Gelöscht. Käufer sehen keine Adresse mehr.') } catch { setErr('Nicht gespeichert. Bitte noch einmal versuchen.') }
    setBusy(false)
  }
  return <form className="addr" onSubmit={e => void go(e)} noValidate><label htmlFor="addr">Abholadresse</label>
    <div className="row"><input id="addr" value={text} maxLength={200} autoComplete="off" placeholder="Straße, Hausnummer, Ort" onChange={e => { setDraft(e.target.value); tell(''); setErr('') }} /><button className="btn" disabled={busy || !changed}>{busy ? 'Speichert…' : 'Speichern'}</button></div>
    {changed && <small className="warn">{!place && own && draft === null ? 'Vorschlag von diesem Gerät. Noch nicht gespeichert.' : 'Noch nicht gespeichert.'}</small>}
    <small>Sieht jeder, der mit Name und US-Nummer reserviert hat, vorher niemand. Bei einem Angebot erst, wenn ihr es annehmt. Steht auch in eurer Antwort-SMS.</small>
    <p role="status">{said}</p><p className="err" role="alert">{err}</p></form>
}
