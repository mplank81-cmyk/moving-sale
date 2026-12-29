import { useCallback, useEffect, useRef, useState } from 'react'
import { ApiError, type Api } from './api'
import { shrink } from './pics'
import { Sure } from './Stock'

/** Neue Artikel haben noch keine Nummer der Seite. Bis Claude sie einträgt, sammeln sich ihre Fotos unter so einer Kennung. */
export const isNew = (id: string) => /^n[a-z0-9]{7}$/.test(id)
const newId = () => `n${Array.from(crypto.getRandomValues(new Uint8Array(7)), v => (v % 36).toString(36)).join('')}`
const WHY: Record<string, string> = { network: 'Keine Verbindung.', upload: 'Das Foto wurde nicht angenommen.', full: 'Mehr als 20 Fotos je Artikel gehen nicht.', login: 'Bitte neu anmelden.', image: 'Dieses Foto ließ sich nicht lesen.' }

/** Kamera-Helfer (public/kamera) auf der Verkäuferseite. Jedes angenommene Foto lädt sofort hoch, während man weiter fotografiert. */
export function Camera({ api, item, files, hints, close }: { /** Schon vorhandene Bilder, dann ohne Kamera. */ files?: File[]; api: Api; /** Ohne Angabe: neuer Artikel. */ item?: { id: string; title: string }; hints: boolean; close: () => void }) {
  const [id, setId] = useState(() => item?.id ?? newId()), [end, setEnd] = useState(!!files), [sent, setSent] = useState(0), [ok, setOk] = useState(0), [bad, setBad] = useState(''), [text, setText] = useState(''), [saving, setSaving] = useState(false), [hint, setHint] = useState(() => crypto.randomUUID())
  const queue = useRef<{ id: string; blob: Blob }[]>([]), busy = useRef(false), frame = useRef<HTMLIFrameElement>(null), count = useRef(0), open = sent - ok
  const pump = useCallback(async () => {
    if (busy.current) return
    busy.current = true; setBad('')
    try {
      while (queue.current[0]) {
        const q = queue.current[0]; let b: Blob
        try { b = await shrink(q.blob, 2000); if (b.size > 1.9e6) b = await shrink(q.blob) } catch { throw new ApiError('image') }
        await api.addPhoto(q.id, b); queue.current.shift(); setOk(n => n + 1)
      }
    } catch (e) { const c = e instanceof ApiError ? e.code : 'network'; setBad(WHY[c] ?? (c.includes('full') ? WHY.full! : `Fehler: ${c}`)) } finally { busy.current = false }
  }, [api])
  useEffect(() => {
    const f = (e: MessageEvent) => {
      if (e.origin !== location.origin || e.source !== frame.current?.contentWindow) return
      const d = e.data as { camera?: string; blob?: unknown }
      if (d.camera === 'photo' && d.blob instanceof Blob) { queue.current.push({ id, blob: d.blob }); count.current++; setSent(n => n + 1); void pump() }
      if (d.camera === 'end') { if (count.current) setEnd(true); else close() }
    }
    addEventListener('message', f); return () => removeEventListener('message', f)
  }, [id, pump, close])
  const given = useRef(files)
  useEffect(() => { const g = given.current; if (!g) return; given.current = undefined; queue.current.push(...g.map(blob => ({ id, blob }))); count.current = g.length; setSent(g.length); void pump() }, [id, pump])
  useEffect(() => { if (!open) return; const f = (e: Event) => e.preventDefault(); addEventListener('beforeunload', f); return () => removeEventListener('beforeunload', f) }, [open])
  useEffect(() => { const o = document.body.style.overflow; document.body.style.overflow = 'hidden'; return () => { document.body.style.overflow = o } }, [])
  const save = async () => { if (!text.trim()) return true; setSaving(true); setBad(''); try { await api.hint(hint, id, text.trim()); return true } catch (e) { setBad(WHY[e instanceof ApiError ? e.code : 'network'] ?? 'Der Text wurde nicht gespeichert.'); return false } finally { setSaving(false) } }
  const again = async () => { if (await save()) { count.current = 0; setSent(0); setOk(0); setText(''); setHint(crypto.randomUUID()); setId(newId()); setEnd(false) } }
  const state = <p role="status" className={bad ? 'bad' : ''}>{bad ? <>{bad} {open > 0 && <button className="btn" onClick={() => void pump()}>Noch einmal versuchen</button>}</> : open ? `Lädt hoch: ${ok} von ${sent} fertig` : ok ? `${ok === 1 ? '1 Foto' : `${ok} Fotos`} hochgeladen` : 'Fotos laden automatisch hoch.'}</p>
  return <div className="camera" role="dialog" aria-modal="true" aria-label={item ? `Kamera für ${item.title}` : 'Neuen Artikel fotografieren'}>
    {!end ? <><iframe key={id} ref={frame} src="./kamera/index.html?sale" title="Kamera" allow="camera; accelerometer; gyroscope" />{state}</>
      : <div className="after"><h2>{item ? item.title : 'Neuer Artikel'}</h2>{state}
        {hints && <label>{item ? 'Hinweis an Claude (freiwillig)' : 'Was ist es, und was soll es kosten?'}<textarea rows={3} maxLength={1000} value={text} onChange={e => setText(e.target.value)} placeholder={item ? 'Zum Beispiel: Das erste neue Foto als Hauptbild' : 'Zum Beispiel: Holzpuzzle Tiere, alle Teile da, 8 Dollar'} /></label>}
        <button className="btn main" disabled={saving || open > 0} onClick={() => void save().then(y => { if (y) close() })}>Fertig</button>
        {!item && <button className="btn" disabled={saving || open > 0} onClick={() => void again()}>Nächsten Artikel fotografieren</button>}
        {open > 0 && bad && <Sure link label="Ohne die fehlenden Fotos schließen" sure="Wirklich? Sie gehen verloren." run={close} />}</div>}
  </div>
}
