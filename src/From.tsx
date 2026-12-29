import { useState } from 'react'
import type { Item } from './types'
import { ApiError, type Api } from './api'
import { dayName, saleDay } from './message'
import { fromDay, fromMark, type Edit } from './pics'

/** 2027-01-05 wird „5. Januar“ */
export const tag = (day: string) => dayName(day, 'de-DE', 'long')
const plus = (day: string) => new Date(Date.parse(day) + 864e5).toISOString().slice(0, 10)
/** Warum ein Tag nicht geht. null: in Ordnung. */
export function badDay(day: string, last: string, today = saleDay()): string | null {
  if (!/^\d{4}-\d\d-\d\d$/.test(day) || !fromDay(fromMark(day))) return 'Bitte einen Tag wählen.'
  if (day <= today) return 'Der Tag muss in der Zukunft liegen. Sonst bitte „Sofort verfügbar“ nehmen.'
  return day > last ? `Der letzte Verkaufstag ist der ${tag(last)}. Später geht nicht.` : null
}
/** Setzt oder entfernt den Tag. Erst der neue, dann die alten weg: So ist der Artikel zwischendurch nie versehentlich sofort zu haben. */
export async function setFrom(api: Api, id: string, day: string | null, edits: Edit[]) {
  const want = day && fromMark(day), old = edits.filter(e => e.item_id === id && e.state === 'hidden' && /^ab\d{8}$/.test(e.photo) && e.photo !== want)
  if (want) await api.editPhoto(id, want, 'hide')
  try { for (const e of old) await api.editPhoto(id, e.photo, 'show') } catch (e) { throw want ? new ApiError('from_half') : e }
}
/** Worauf man vor dem Setzen achten muss. */
export interface Risk { /** Reserviert für diese Person. */ held?: string; /** Jemand hält gerade frei. */ cart: boolean; /** Abgeschickte Gebote. */ bids: number }

function Pick({ day, set, last, id }: { day: string; set: (d: string) => void; last: string; id: string }) {
  return <input id={id} type="date" value={day} min={plus(saleDay())} max={last} onChange={e => set(e.target.value)} />
}

/** „Verfügbar ab“ in einer Artikelkarte. */
export function From({ item: i, last, risk, busy, ask, save }: { item: Item; last: string; risk: Risk; busy: boolean; /** Vor dem Öffnen frisch laden. */ ask: () => Promise<boolean>; save: (day: string | null) => Promise<boolean> }) {
  const [on, setOn] = useState(false), [day, setDay] = useState(''), [err, setErr] = useState('')
  const put = async (d: string | null) => { const bad = d === null ? null : badDay(d, last); setErr(bad ?? ''); if (!bad && await save(d)) setOn(false) }
  if (!on) return <p className="since"><span>{i.later ? <>Verfügbar ab <b>{tag(i.later)}</b></> : 'Sofort verfügbar'}</span> <button className="link" disabled={busy} onClick={() => void ask().then(ok => { if (ok) { setDay(i.later ?? ''); setErr(''); setOn(true) } })}>Ändern</button></p>
  return <div className="asking" role="group" aria-label="Verfügbar ab">
    {risk.held && <p className="warn">Achtung: {risk.held} hat diesen Artikel schon reserviert. Die Reservierung bleibt gültig.</p>}
    {risk.cart && <p className="warn">Achtung: Jemand hält diesen Artikel gerade frei und kann ihn vielleicht noch reservieren.</p>}
    {risk.bids > 0 && <p className="warn">Es {risk.bids === 1 ? 'liegt schon ein Gebot' : `liegen schon ${risk.bids} Gebote`} vor. Das neue Datum steht auf der Seite, eine Nachricht geht nicht hinaus. Bitte sagt selbst Bescheid.</p>}
    <label htmlFor={`ab-${i.id}`}>Verfügbar ab</label><Pick id={`ab-${i.id}`} day={day} set={d => { setDay(d); setErr('') }} last={last} />
    <p><small>Bis dahin kann niemand kaufen, nur fest bieten.</small></p><p className="err" role="alert">{err}</p>
    <div className="acts"><button className="btn main" disabled={busy} onClick={() => void put(day)}>Speichern</button>{i.later && <button className="btn" disabled={busy} onClick={() => void put(null)}>Sofort verfügbar</button>}<button className="btn" onClick={() => setOn(false)}>Abbrechen</button></div></div>
}

/** Leiste unten: ein Tag für alle angekreuzten Artikel. */
export function Bulk({ chosen, seen, set, last, riskOf, api, load, done }: { /** Angekreuzt. */ chosen: Item[]; /** Was gerade in der Liste steht und nicht verkauft ist. */ seen: Item[]; set: (ids: string[]) => void; last: string; riskOf: (i: Item) => Risk; api: Api; load: () => Promise<unknown>; done: () => void }) {
  const [day, setDay] = useState(''), [err, setErr] = useState(''), [said, setSaid] = useState(''), [sure, setSure] = useState<{ day: string | null } | null>(null), [at, setAt] = useState<number | null>(null)
  const n = chosen.length, things = (k: number) => (k === 1 ? '1 Artikel' : `${k} Artikel`), rs = chosen.map(riskOf), held = rs.filter(r => r.held).length, cart = rs.filter(r => r.cart).length, bids = rs.filter(r => r.bids).length
  const ask = async (d: string | null) => { const bad = d === null ? null : badDay(d, last); setErr(bad ?? ''); setSaid(''); if (bad) return; if (await load()) setSure({ day: d }); else setErr('Keine Verbindung. Bitte noch einmal versuchen.') }
  const go = async () => {
    const d = sure!.day, todo = [...chosen], bad: Item[] = []; setSure(null); setErr(''); setAt(0)
    let edits: Edit[]; try { edits = await api.photos() ?? [] } catch { setErr('Keine Verbindung. Nichts wurde geändert.'); setAt(null); return }
    let k = 0; const work = async () => { for (let i = todo.shift(); i; i = todo.shift()) { try { await setFrom(api, i.id, d, edits) } catch { bad.push(i) } setAt(++k) } }
    await Promise.all([work(), work(), work(), work()]); await load(); setAt(null)
    const good = n - bad.length, what = d ? `ab ${tag(d)} verfügbar` : 'sofort verfügbar'; setSaid(good ? `${things(good)} ${good === 1 ? 'ist' : 'sind'} jetzt ${what}.` : '')
    if (bad.length) setErr(`Nicht geklappt bei ${things(bad.length)}: ${bad.slice(0, 5).map(i => `#${i.id} ${i.title}`).join(', ')}${bad.length > 5 ? ` und ${bad.length - 5} weiteren` : ''}. Sie sind noch angekreuzt, bitte noch einmal versuchen.`)
    set(bad.map(i => i.id))
  }
  return <section className="bulk" aria-label="Mehrere Artikel ändern"><div className="row"><b>{things(n)} angekreuzt</b><button className="link" onClick={done}>Fertig</button></div>
    {said && <p className="good" role="status">{said}</p>}<p className="err" role="alert">{err}</p>
    {at !== null ? <p role="status">Speichert… {at} von {n}</p> : sure ? <div className="asking">
      <p><b>{things(n)} {sure.day ? `erst ab ${tag(sure.day)} verfügbar machen` : 'sofort verfügbar machen'}?</b></p>
      {held > 0 && <p className="warn">{held === 1 ? 'Einer davon ist' : `${held} davon sind`} schon reserviert. Diese Reservierungen bleiben gültig.</p>}{cart > 0 && <p className="warn">{cart === 1 ? 'Einer wird' : `${cart} werden`} gerade freigehalten.</p>}{bids > 0 && <p className="warn">Bei {bids === 1 ? 'einem' : bids} liegen schon Gebote vor. Bitte sagt diesen Personen selbst Bescheid.</p>}
      <div className="acts"><button className="btn main" onClick={() => void go()}>Ja, ändern</button><button className="btn" onClick={() => setSure(null)}>Abbrechen</button></div></div>
      : <><div className="acts"><button className="btn" disabled={!seen.length} onClick={() => set([...new Set([...chosen, ...seen].map(i => i.id))])}>Alle {seen.length} in dieser Ansicht</button>{n > 0 && <button className="btn" onClick={() => set([])}>Keinen</button>}</div>
        <label htmlFor="ab-alle">Verfügbar ab</label><Pick id="ab-alle" day={day} set={d => { setDay(d); setErr(''); setSaid('') }} last={last} />
        <div className="acts"><button className="btn main" disabled={!n} onClick={() => void ask(day)}>Datum setzen</button><button className="btn" disabled={!n} onClick={() => void ask(null)}>Sofort verfügbar</button></div></>}
  </section>
}
