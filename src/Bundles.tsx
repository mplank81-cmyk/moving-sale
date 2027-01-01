import { useEffect, useRef, useState } from 'react'
import type { Item } from './types'
import { dealName, isSet, type Offered } from './deals'
import { dayName, money } from './message'
import { grouped, percent } from './bundles'

/** So viele stehen bei „such dir aus“ zuerst da. */
const FIRST = 6
interface Props { offers: Offered[]; items: Item[]; pic: (i: Item) => string; /** Auf der Liste zum Festpreis. */ on: (id: string) => boolean; take: (o: Offered) => Promise<string>; toggle: (id: string) => void; show: (id: string) => void; list: () => void; close: () => void; /** Meldungen müssen im Fenster selbst stehen, sonst liegen sie dahinter. */ pop: React.ReactNode; /** Dieses Paket zuerst zeigen. */ at?: string }

export function Bundles({ offers, items, pic, on, take, toggle, show, list, close, pop, at }: Props) {
  const dlg = useRef<HTMLDialogElement>(null), by = new Map(items.map(i => [i.id, i])), shared = { by, pic, on, take, toggle, show, list }
  useEffect(() => { const d = dlg.current!; if (!d.open) d.showModal(); if (at) document.getElementById(`bundle-${at}`)?.scrollIntoView({ block: 'start' }); return () => d.close() }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const groups = grouped(offers), heads = groups.length > 1 || !!groups[0]?.name, jump = (id: string) => document.getElementById(`bundles-${id}`)?.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
  return <dialog ref={dlg} className={`bundles ${heads ? 'jumps' : ''}`} aria-labelledby="bundles" onClick={e => { if (e.target === dlg.current) close() }} onClose={close}><div className="sheet">{pop}
    <div className="row"><h2 id="bundles">Bundles</h2><button className="x" onClick={close} aria-label="Close">×</button></div>
    <p>Take a few things together and pay less. The bundle price shows up on your list by itself.</p>
    {groups.length > 1 && <nav className="bunnav" aria-label="Kinds of bundles">{groups.map(g => <button key={g.id} type="button" onClick={() => jump(g.id)}>{g.name} <span>{g.list.filter(o => o.ok).length}</span></button>)}</nav>}
    {groups.map(g => <section key={g.id} id={`bundles-${g.id}`} className="bungroup" aria-label={g.name || 'Bundles'}>{heads && <h3 className="bunhead">{g.name}</h3>}
      <ul className="buns">{g.list.map(o => <li key={o.deal.id} id={`bundle-${o.deal.id}`} className={o.ok ? '' : 'outbun'}>{isSet(o.deal) ? <Fixed o={o} {...shared} /> : <Choice o={o} {...shared} />}</li>)}</ul></section>)}
  </div></dialog>
}
type Inner = { o: Offered; by: Map<string, Item> } & Pick<Props, 'pic' | 'on' | 'take' | 'toggle' | 'show' | 'list'>

/** Festes Paket: alle Teile zusammen. */
function Fixed({ o, by, pic, take, show, list }: Inner) {
  const [busy, setBusy] = useState(false), [err, setErr] = useState(''), parts = o.ids.flatMap(id => by.get(id) ?? []), off = percent(o.was, o.deal.price), have = o.have === parts.length
  return <><h3>{o.deal.title}</h3>
    <ul className="parts">{parts.map(i => <li key={i.id}><button type="button" onClick={() => show(i.id)}><img src={pic(i)} alt="" loading="lazy" /><small>{i.title}</small></button></li>)}</ul>
    {o.ok ? <><p className="cost"><s>{money(o.was)}</s> <b>{money(o.deal.price)}</b> {off > 0 && <em>Save {off}%</em>}</p>
      {have ? <p className="have"><b>✓ On your list</b><button type="button" className="btn" onClick={list}>Go to my list</button></p> : <button type="button" className="btn main" disabled={busy} onClick={() => { setBusy(true); setErr(''); void take(o).then(e => { setErr(e); setBusy(false) }) }}>{busy ? 'One moment…' : 'Take the set'}</button>}</>
      : <p className="info">{o.from ? `Available as a set from ${dayName(o.from)}.` : parts.every(i => i.status === 'available') ? 'Someone is reserving part of this set right now.' : 'No longer available as a set. What is left is still for sale one by one.'}</p>}
    <p className="err" role="alert">{err}</p></>
}

/** Such dir n aus: antippen legt auf die Liste oder nimmt wieder herunter. */
function Choice({ o, by, pic, on, toggle, list }: Inner) {
  const [all, setAll] = useState(false), n = o.deal.count!, every = o.ids.flatMap(id => by.get(id) ?? []), seen = all ? every : every.filter((i, k) => k < FIRST || on(i.id)), off = percent(o.was, o.deal.price), rest = o.have % n, full = o.have > 0 && !rest
  return <><h3>{dealName(o.deal)}</h3>
    <p className="cost stay">{off > 0 && <em>Save up to {off}%</em>} <span className="npick" role="status"><b>{full ? n : rest} of {n} picked</b>{o.have > n ? ` (${o.have} in all)` : ''}</span></p>
    <p className="hint">{full ? (o.used ? 'The bundle price is on your list.' : 'Your picks cost less one by one, so you pay the lower price.') : 'Tap what you like. Your picks go on your list.'}</p>
    <ul className="parts pick">{seen.map(i => <li key={i.id}><button type="button" aria-pressed={on(i.id)} onClick={() => toggle(i.id)}><img src={pic(i)} alt="" loading="lazy" /><small>{i.title}</small><b>{money(i.price)}</b></button></li>)}</ul>
    {seen.length < every.length && <button type="button" className="link" onClick={() => setAll(true)}>Show all {every.length}</button>}
    {o.have > 0 && <button type="button" className={`btn ${full ? 'main' : ''}`} onClick={list}>Go to my list</button>}</>
}
