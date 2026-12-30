import { useEffect, useRef, useState } from 'react'
import { ApiError, type Api, type Order } from './api'
import type { Edit } from './pics'
import type { Sale } from './types'
import { pickupDays, saleDay } from './message'
import { DAY_END, blocksOf, changed, clockAt, isShut, minuteOf, saveBlock, type Block } from './times'

const NOON = 720, day = (d: string, o: Intl.DateTimeFormatOptions) => new Date(`${d}T12:00:00Z`).toLocaleDateString('de-DE', { ...o, timeZone: 'UTC' }), long = (d: string) => day(d, { weekday: 'long', day: 'numeric', month: 'long' })
type Kind = 'frei' | 'zu' | 'kal' | 'res'
const SAYS: Record<Kind, string> = { frei: 'frei', zu: 'gesperrt', kal: 'Kalender', res: 'reserviert' }

/** Abholzeiten sperren und freigeben. Jeder Tipp gilt sofort. busy: belegt laut Familienkalender, das zeigt die Ansicht nur an. */
export function Times({ api, sale, orders, busy, edits, setEdits }: { api: Api; sale: Sale; orders: Order[]; busy: string[]; edits: Edit[]; setEdits: (e: Edit[]) => void }) {
  const today = saleDay(), [open, setOpen] = useState<string | null>(null), [wait, setWait] = useState<{ w: Block; shut: boolean; n: number }[]>([]), [said, tell] = useState(''), [err, setErr] = useState(''), [span, setSpan] = useState({ from: '', to: '' }), queue = useRef<Promise<unknown>>(Promise.resolve()), count = useRef(0)
  // Noch nicht Gespeichertes schon zeigen, damit mehrere Tipps hintereinander flüssig gehen.
  const saved = blocksOf(edits), blocks = wait.reduce((b, x) => changed(b, x.w, x.shut), saved), family = new Set(busy), step = sale.step ?? 30
  const who = new Map(orders.filter(o => o.slot && o.state !== 'cancelled').map(o => [o.slot, o])), days = pickupDays({ ...sale, notice: 0 }), byDay = new Map(days.map(d => [d.date, d.times.map(t => t.id)]))
  const kind = (s: string): Kind => (who.has(s) ? 'res' : isShut(blocks, s) ? 'zu' : family.has(s) ? 'kal' : 'frei')
  const all: string[] = []; for (let d = today; d <= sale.lastDay && all.length < 60; d = new Date(Date.parse(d) + 864e5).toISOString().slice(0, 10)) all.push(d)
  // Eine Warnung bleibt stehen, alles andere geht von selbst weg.
  useEffect(() => { if (!said || said.includes('Achtung')) return; const t = setTimeout(() => tell(''), 7000); return () => clearTimeout(t) }, [said])
  if (!days.length) return null
  const change = (from: number, to: number, shut: boolean, what: string) => {
    const w = { day: open!, from, to }, n = ++count.current, slots = (byDay.get(w.day) ?? []).filter(s => minuteOf(s.slice(11)) >= from && minuteOf(s.slice(11)) < to), hit = shut ? slots.flatMap(s => who.get(s) ?? []) : []
    setWait(x => [...x, { w, shut, n }]); setErr(''); tell('Speichert…')
    queue.current = queue.current.then(async () => {
      try {
        const e = await saveBlock(api, w, shut, today); setEdits(e)
        if (!slots.every(s => isShut(blocksOf(e), s) === shut)) throw new ApiError('network')
        tell(`${shut ? 'Gesperrt' : 'Freigegeben'}: ${long(w.day)}, ${what}.${hit.length ? ` Achtung: ${hit.map(o => `${o.name} kommt um ${o.slot.slice(11)} Uhr`).join(', ')}. ${hit.length === 1 ? 'Diese Reservierung bleibt' : 'Diese Reservierungen bleiben'} bestehen. Bitte sagt selbst Bescheid oder ändert den Termin.` : ''}`)
      } catch (x) { tell(''); setErr(x instanceof ApiError && x.code === 'login' ? 'Nicht gespeichert. Bitte neu anmelden.' : `Nicht gespeichert: ${long(w.day)}, ${what}. Bitte prüft die Verbindung und versucht es noch einmal.`); await api.photos().then(e => { if (e) setEdits(e) }, () => {}) }
      setWait(x => x.filter(y => y.n !== n))
    })
  }
  const times = open ? byDay.get(open) ?? [] : [], cut = (from: number, to: number) => times.filter(s => minuteOf(s.slice(11)) >= from && minuteOf(s.slice(11)) < to)
  const part = (name: string, from: number, to: number, what: string) => { const l = cut(from, to), shut = l.length > 0 && l.every(s => isShut(blocks, s)); return l.length > 0 && <button key={name} type="button" className={`btn ${shut ? '' : 'stop'}`} onClick={() => change(from, to, !shut, what)}>{name} {shut ? 'freigeben' : 'sperren'}</button> }
  const marks = [...new Set(times.map(s => minuteOf(s.slice(11))))], from = marks.includes(Number(span.from)) ? Number(span.from) : marks[0]!, ends = marks.map(m => m + step).filter(m => m > from), to = ends.includes(Number(span.to)) ? Number(span.to) : ends[0]!
  return <section className="abhol" aria-label="Abholzeiten"><h2>Abholzeiten</h2>
    <p><small>Tag antippen und sperren, was nicht passt. Gilt sofort, ohne Speichern. Käufer sehen gesperrte Zeiten nicht und auch keinen Grund.</small></p>
    <div className="week" role="group" aria-label="Tage">{['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'].map(d => <small key={d} aria-hidden="true">{d}</small>)}
      {all.map((d, k) => { const l = byDay.get(d) ?? [], n = (x: Kind) => l.filter(s => kind(s) === x).length, off = n('zu') + n('kal'), res = [...who.keys()].filter(s => s.startsWith(d)).length, state = !l.length ? 'vorbei' : !n('frei') ? (off ? 'zu' : 'voll') : off ? 'teils' : 'frei'
        return <button key={d} type="button" disabled={!l.length} className={state} aria-pressed={open === d} aria-label={`${long(d)}: ${{ vorbei: 'keine Zeiten mehr', zu: 'nichts mehr frei', voll: 'alles reserviert', teils: 'teilweise gesperrt', frei: 'frei' }[state]}${res ? `, ${res} ${res === 1 ? 'Abholung' : 'Abholungen'}` : ''}`} style={k ? undefined : { gridColumnStart: (new Date(`${d}T12:00:00Z`).getUTCDay() + 6) % 7 + 1 }} onClick={() => { setOpen(open === d ? null : d); if (!wait.length) { tell(''); setErr('') } }}><b className={!k || d.endsWith('-01') ? 'mon' : undefined}>{!k || d.endsWith('-01') ? day(d, { day: 'numeric', month: 'numeric' }) : Number(d.slice(8))}</b><span>{state === 'vorbei' ? '–' : state}</span><i>{res ? `${res} Abh.` : ''}</i></button> })}</div>
    <ul className="key"><li className="frei">frei</li><li className="zu">von euch gesperrt</li><li className="kal">aus dem Familienkalender</li><li className="res">reserviert, mit Name</li></ul>
    {open && times.length > 0 && <div className="oneday"><h3>{long(open)}</h3>
      <div className="acts">{part('Ganzen Tag', 0, DAY_END, 'ganzer Tag')}{part('Vormittag', 0, NOON, 'Vormittag')}{part('Nachmittag', NOON, DAY_END, 'Nachmittag ab 12 Uhr')}</div>
      <div className="span"><label>von <select value={from} onChange={e => setSpan(s => ({ ...s, from: e.target.value }))}>{marks.map(m => <option key={m} value={m}>{clockAt(m)}</option>)}</select></label><label>bis <select value={to} onChange={e => setSpan(s => ({ ...s, to: e.target.value }))}>{ends.map(m => <option key={m} value={m}>{clockAt(m)}</option>)}</select></label>
        <button type="button" className="btn stop" onClick={() => change(from, to, true, `${clockAt(from)} bis ${clockAt(to)} Uhr`)}>Sperren</button><button type="button" className="btn" onClick={() => change(from, to, false, `${clockAt(from)} bis ${clockAt(to)} Uhr`)}>Freigeben</button></div>
      <p><small>Oder einzelne Uhrzeiten antippen:</small></p>
      <div className="slots">{times.map(s => { const k = kind(s), shut = isShut(blocks, s), m = minuteOf(s.slice(11)), text = k === 'res' ? `${who.get(s)!.name}${shut ? ', gesperrt' : ''}` : SAYS[k]
        return <button key={s} type="button" className={k} aria-pressed={shut} aria-label={`${s.slice(11)} Uhr, ${k === 'res' ? `reserviert von ${text}` : k === 'zu' ? 'von euch gesperrt' : k === 'kal' ? 'aus dem Familienkalender gesperrt' : 'frei'}`} onClick={() => { if (k === 'kal') { setErr(''); tell(`${s.slice(11)} Uhr ist durch euren Familienkalender gesperrt. Ändern könnt ihr das dort.`) } else change(m, m + step, !shut, `${s.slice(11)} Uhr`) }}><b>{s.slice(11)}</b><span>{text}</span></button> })}</div></div>}
    <div className={`told ${said || err ? 'on' : ''}`}><p className="good" role="status">{said}</p><p className="err" role="alert">{err}</p></div>
  </section>
}
