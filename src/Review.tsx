import { picsOf } from './pics'
import { useEffect, useRef, useState } from 'react'
import type { Item } from './types'
import type { Api, Board, Card } from './api'
import { money } from './message'
import { Photos, when } from './Stock'

type Choice = Card['choice']
const WORD = { sell: 'Verkaufen', keep: 'Nicht verkaufen' }

/** „Zu klären“: Fragen von Claude zu Fotos, eine Karte nach der anderen. drafts liegt außerhalb, damit Angefangenes beim Wechseln stehen bleibt. */
export function Review({ api, items, board, busy, run, drafts, setDrafts }: { api: Api; items: Item[]; board: Board; busy: boolean; run: (f: () => Promise<unknown>) => Promise<void>; drafts: Record<string, string>; setDrafts: React.Dispatch<React.SetStateAction<Record<string, string>>> }) {
  const open = board.cards.filter(c => !c.done_at), done = board.cards.filter(c => c.done_at), left = open.filter(c => !c.replied_at).length
  const [at, setAt] = useState<string | null>(null), n = Math.max(0, open.findIndex(c => c.id === (at ?? open.find(x => !x.replied_at)?.id))), card = open[n], from = useRef<{ x: number; y: number } | null>(null)
  // Beim ersten Bild stehen bleiben, auch wenn im Hintergrund neu geladen wird.
  useEffect(() => { if (card && at !== card.id) setAt(card.id) }, [card, at])
  const text = card ? drafts[card.id] ?? card.reply : '', changed = !!card && text.trim() !== card.reply, go = (k: number) => { if (open[k]) setAt(open[k].id) }
  const save = (choice: Choice, move = true) => card && run(async () => {
    await api.answer(card.id, text.trim(), choice); setDrafts(o => { const x = { ...o }; delete x[card.id]; return x })
    // Weiter zur nächsten offenen Frage, sonst einfach zur nächsten Karte.
    if (move) setAt((open.slice(n + 1).find(c => !c.replied_at) ?? open[n + 1] ?? card).id)
  })
  const next = () => (changed ? void save(card.choice) : go(n + 1))
  return <section className="review" aria-label="Zu klären">
    {!card ? <p className="empty">Gerade ist nichts zu klären. Fragt Claude etwas zu einem Foto, steht es hier.</p> : <>
      <div className="row"><h2>{n + 1} von {open.length}</h2><small>{left ? `${left} noch ohne Antwort` : 'Alles beantwortet. Tippt unten auf „Update“.'}</small></div>
      <article key={card.id} className="card ask1" onTouchStart={e => { const t = e.touches[0]!, el = e.target as Element; from.current = el.closest('textarea') || (el.closest('.strip')?.childElementCount ?? 0) > 1 ? null : { x: t.clientX, y: t.clientY } }}
        onTouchEnd={e => { const s = from.current, t = e.changedTouches[0]!; from.current = null; if (!s || busy) return; const dx = t.clientX - s.x; if (Math.abs(dx) < 60 || Math.abs(t.clientY - s.y) > Math.abs(dx) / 2) return; if (dx < 0) next(); else go(n - 1) }}>
        <Shot api={api} card={card} items={items} />
        <p className="question"><small>Claude fragt:</small>{card.question}</p>
        {card.replied_at && <p><small>Eure Antwort ist gespeichert{card.choice && <>: <b>{WORD[card.choice]}</b></>}. Ihr könnt sie noch ändern.</small></p>}
        <label htmlFor="reply">Eure Antwort</label><textarea id="reply" rows={2} maxLength={1000} value={text} onChange={e => { const v = e.target.value; setDrafts(o => ({ ...o, [card.id]: v })) }} />
        <div className="two">{(['sell', 'keep'] as const).map(c => <button key={c} className="btn" aria-pressed={card.choice === c} disabled={busy} onClick={() => void save(c)}>{WORD[c]}</button>)}</div>
        <div className="two"><button className="btn" disabled={!n || busy} onClick={() => go(n - 1)}>Zurück</button><button className="btn main" disabled={busy || (!changed && n === open.length - 1)} onClick={next}>{changed ? (n === open.length - 1 ? 'Speichern' : 'Speichern und weiter') : 'Weiter'}</button></div>
      </article></>}
    <Update api={api} board={board} busy={busy} run={run} />
    {!!done.length && <Done api={api} cards={done} items={items} />}
  </section>
}

const clock = (s: string) => { const [d, t] = when(s).split(', '); return d === when(new Date().toISOString()).split(', ')[0] ? `um ${t} Uhr` : `am ${d} um ${t} Uhr` }
/** Bitte um ein Update. Ruft keine KI auf, sondern merkt nur vor. */
export function Update({ api, board, busy, run }: { api: Api; board: Board; busy: boolean; run: (f: () => Promise<unknown>) => Promise<void> }) {
  const r = board.request, open = !!r && (!r.handled_at || Date.parse(r.handled_at) < Date.parse(r.requested_at)), hints = board.hints.filter(h => !h.done_at).length, cards = board.cards.filter(c => !c.done_at && c.replied_at).length
  return <div className="update"><button className="btn main" disabled={busy} onClick={() => void run(() => api.request())}>{open ? 'Noch einmal bitten' : 'Update: Claude soll prüfen'}</button>
    <p role="status">{open ? <><b>Angefordert {clock(r.requested_at)}.</b> {Date.now() - Date.parse(r.requested_at) > 2 * 36e5 ? 'Das dauert länger als geplant. Schreibt bitte im Hauptchat.' : 'Claude schaut spätestens in etwa einer Stunde nach.'}</> : r ? <><b>Von Claude bearbeitet {clock(r.handled_at!)}.</b> {r.message}</> : 'Tippt darauf, wenn ihr mit euren Antworten und Hinweisen fertig seid.'}</p>
    <p><small>Wartet auf Claude: {hints} {hints === 1 ? 'Hinweis' : 'Hinweise'}, {cards} beantwortete {cards === 1 ? 'Karte' : 'Karten'}.</small></p></div>
}

function Done({ api, cards, items }: { api: Api; cards: Card[]; items: Item[] }) {
  const [on, set] = useState(false)
  return <details onToggle={e => set(e.currentTarget.open)}><summary>Von Claude erledigt ({cards.length})</summary>{on && <ul className="stock">{cards.map(c => <li key={c.id}><Shot api={api} card={c} items={items} /><p><small>Frage:</small> {c.question}</p>{(c.reply || c.choice) && <p><small>Ihr:</small> {[c.choice && WORD[c.choice], c.reply].filter(Boolean).join('. ')}</p>}<p><b>Claude:</b> {c.answer}</p></li>)}</ul>}</details>
}

/** Foto der Karte: das nicht veröffentlichte Vorschaubild aus der Datenbank oder die Fotos des Artikels von der Seite. */
const cache = new Map<string, string>()
function Shot({ api, card, items }: { api: Api; card: Card; items: Item[] }) {
  const key = `${card.id} ${card.question}`, [src, setSrc] = useState(cache.get(key) ?? ''), [bad, setBad] = useState(false), [again, setAgain] = useState(0), i = items.find(x => x.id === card.item_id), box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!card.has_photo || cache.has(key) || !box.current) return
    let on = true; setBad(false)
    // Erst laden, wenn die Karte in die Nähe des Bildschirms kommt.
    const see = new IntersectionObserver(([e]) => { if (!e?.isIntersecting) return; see.disconnect(); api.photo(card.id).then(b => { const u = `data:image/${b.startsWith('/9j/') ? 'jpeg' : 'webp'};base64,${b}`; cache.set(key, u); if (on) setSrc(u) }).catch(() => { if (on) setBad(true) }) }, { rootMargin: '300px' })
    see.observe(box.current); return () => { on = false; see.disconnect() }
  }, [api, card.id, card.has_photo, key, again])
  return <div ref={box}>{card.has_photo && (src ? <div className="photos"><div className="strip"><img src={src} alt="Foto zur Frage" /></div></div> : <div className="wait">{bad ? <button className="link" onClick={() => setAgain(k => k + 1)}>Foto konnte nicht geladen werden. Noch einmal versuchen</button> : 'Foto lädt…'}</div>)}
    {!card.has_photo && i && <Photos ids={picsOf(i)} title={i.title} />}
    <p className="which"><small>{card.item_id ? (i ? `#${i.id} · ${i.title} · ${money(i.price)}` : `Nr. ${card.item_id}, gerade nicht auf der Seite`) : 'Noch nicht veröffentlicht, nur ihr seht dieses Foto.'}</small></p></div>
}
