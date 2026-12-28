import { useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import type { Item, Plan } from './types'
import type { Scene } from './scene'
import { GUIDES, HAND, avatar } from './avatars'

const KEY = 'moving-sale-guide-v1'
/** id: gewählte Figur, null: ausgeschaltet, undefined: noch nicht gefragt. stars: Räume, deren Stern gefunden ist. */
interface Saved { id?: string | null; stars: string[] }
const load = (): Saved => { try { const v = JSON.parse(localStorage.getItem(KEY) ?? '') as Saved; return { id: v.id === null || GUIDES.some(g => g.id === v.id) ? v.id : undefined, stars: Array.isArray(v.stars) ? v.stars.map(String) : [] } } catch { return { stars: [] } } }
const Art = ({ id }: { id: string }) => { const h = useMemo(() => avatar(id), [id]); return <span className="art" dangerouslySetInnerHTML={{ __html: h }} /> }
interface Tip { say: string; at?: { item?: string; closet?: string; star?: string }; act?: { label: string; run: () => void } }
const LOOK = ['Have you seen this?', 'Look over here!', 'Psst, this one is nice:', 'And what about this?']
const YAY = ['A star! Four more to go.', 'You have sharp eyes! Three to go.', 'Another star! Only two left.', 'Almost there, just one more!']
const short = (t: string) => t.split(',')[0]!
/** Räume, in denen ein Stern steckt: nur solche mit Artikeln, höchstens fünf, die wichtigsten zuerst. */
const starRooms = (rooms: Plan['rooms'], items: Item[]) => { const rank = ['living', 'bedroom', 'kitchen', 'garage', 'balcony', 'bath']; return rooms.filter(r => r.name && rank.includes(r.type) && items.some(i => i.room === r.id)).sort((a, b) => rank.indexOf(a.type) - rank.indexOf(b.type)).slice(0, 5).map(r => r.id) }

/** Figur, die durch die Wohnung führt: zeigt auf Artikel und Schränke, in jedem Raum ein Stern. Lädt zum Schauen ein, nie zum Reservieren. */
export function Guide({ scene, rooms, room, busy, walking, enter, items, seen, closet, go, toggle }: { scene: RefObject<Scene | null>; rooms: Plan['rooms']; room: string | null; /** Artikel oder Schrank offen: Platz machen. */ busy: boolean; /** Läuft gerade von der Übersicht zur Eingangstür. */ walking: boolean; /** Zur Eingangstür und dann in diesen Raum. */ enter: (room: string) => void; items: Item[]; /** Artikel, die gerade frei im Raum stehen. */ seen: Item[]; closet: { n: number; what: string }; go: (h: string) => void; toggle: (room: string) => boolean }) {
  const [me, setMe] = useState(load), [open, setOpen] = useState(false), [step, setStep] = useState(0), [note, setNote] = useState<string | null>(null), [quiet, setQuiet] = useState(false), [greeted, setGreeted] = useState(false)
  useEffect(() => { try { localStorage.setItem(KEY, JSON.stringify(me)) } catch { /* nur Komfort */ } }, [me])
  // Vor der Auswahl winkt die erste Figur.
  const fresh = me.id === undefined, g = GUIDES.find(x => x.id === me.id) ?? (fresh && !room ? GUIDES[0] : undefined), stars = useMemo(() => starRooms(rooms, items), [rooms, items]), found = stars.filter(s => me.stars.includes(s)).length, hidden = !!room && stars.includes(room) && !me.stars.includes(room)
  const visited = useRef(new Set<string>())
  if (room) visited.current.add(room)
  // Rundgang: erst die Räume mit Stern, die wichtigsten vorn.
  const tour = [...stars.map(s => rooms.find(r => r.id === s)!), ...rooms.filter(r => !stars.includes(r.id))]
  const next = tour.find(r => r.name && r.id !== room && !visited.current.has(r.id) && items.some(i => i.room === r.id && i.status === 'available')) ?? tour.find(r => r.id !== room && stars.includes(r.id) && !me.stars.includes(r.id))
  const onward: Tip = next ? { say: room ? `Next stop: ${next.name}!` : `Tap any room to walk right in. Shall we start in the ${next.name.toLowerCase()}?`, act: { label: 'Let’s go', run: () => go(next.id) } } : { say: 'You have seen it all! Did you like something? Show it to a grown-up.', ...(room && { act: { label: 'Whole apartment', run: () => go('') } }) }
  const tips: Tip[] = !g ? [] : !room ? [onward, { say: 'You can open closets and cabinets, too. Tap them and peek inside!' }, ...(found < stars.length ? [{ say: `I lost ${stars.length === 1 ? 'a star' : `${stars.length} stars`} in these rooms. Can you help me look?` }] : [])]
    : [...seen.slice(0, 1).map(look), ...(closet.n ? [{ say: `Shall we peek into the ${closet.what}? There is something nice inside.`, at: { closet: room }, act: { label: 'Open it', run: () => void toggle(room) } }] : []), ...(hidden ? [{ say: 'A star is hiding in this room. Drag to look around!', at: { star: room } }] : []), ...seen.slice(1, 5).map((i, k) => look(i, k + 1)), onward]
  function look(i: Item, k: number): Tip { return { say: `${LOOK[k % LOOK.length]} ${short(i.title)}`, at: { item: i.id }, act: { label: 'Show me', run: () => go(`item-${i.id}`) } } }
  const invite = !room && !greeted && !walking, start = () => { if (fresh) setOpen(true); else enter(next?.id ?? stars[0] ?? rooms[0]!.id) }
  const tip = tips[step % (tips.length || 1)], at = note ? undefined : tip?.at
  useEffect(() => { setStep(0); setNote(null); setQuiet(false); if (room) setGreeted(true) }, [room])
  // Nach dem Schließen eines Artikels geht es mit dem nächsten Hinweis weiter.
  const was = useRef(false)
  useEffect(() => { if (was.current && !busy) { setQuiet(false); setNote('Nice, right? There is more to see!') } was.current = busy }, [busy])
  useEffect(() => { if (quiet || busy || invite || walking) return; const t = setTimeout(() => setQuiet(true), 16000); return () => clearTimeout(t) }, [quiet, busy, invite, walking, step, note, room])
  const more = () => { if (quiet) return setQuiet(false); if (note) setNote(null); setStep(s => s + 1) }

  // Hand, Stern und Arm folgen der Kamera, ohne React neu zu zeichnen.
  const root = useRef<HTMLDivElement>(null), hand = useRef<HTMLSpanElement>(null), star = useRef<HTMLButtonElement>(null), aim = useRef(at); aim.current = quiet ? undefined : at
  useEffect(() => {
    if (!g || !room || busy) return
    let raf = 0
    const f = () => {
      const s = scene.current, r = root.current
      if (s && r) {
        const W = r.parentElement!.clientWidth, H = r.parentElement!.clientHeight, inside = (p: { x: number; y: number; ahead: boolean } | null) => !!p && p.ahead && p.x > 8 && p.x < W - 8 && p.y > 8 && p.y < H - 8
        const put = (e: HTMLElement | null, p: { x: number; y: number; ahead: boolean } | null) => { if (!e) return; const on = inside(p); e.style.visibility = on ? 'visible' : 'hidden'; if (on) e.style.transform = `translate(${p!.x}px,${p!.y}px)` }
        const a = aim.current, p = a?.item ? s.spotOf('item', a.item) : a?.closet ? s.spotOf('closet', a.closet) : a?.star ? s.spotOf('star', a.star) : null
        put(hand.current, a?.star ? null : p); put(star.current, s.spotOf('star', room))
        const bx = 95, by = H - 60, deg = !p ? null : inside(p) ? Math.atan2(p.y - by, p.x - bx) * 180 / Math.PI : p.side < 0 ? -150 : -10
        r.style.setProperty('--aim', `${deg === null ? 58 : Math.max(-150, Math.min(30, deg))}deg`)
      }
      raf = requestAnimationFrame(f)
    }
    f(); return () => cancelAnimationFrame(raf)
  }, [g, room, busy, scene])
  const collect = () => { if (!room) return; const n = found + 1; setMe(m => ({ ...m, stars: [...m.stars, room] })); setQuiet(false); setNote(n >= stars.length ? 'You found all the stars! Now you know this home by heart.' : YAY[n - 1 + (5 - stars.length)] ?? 'A star!') }
  const pick = (id: string | null) => { setMe(m => ({ ...m, id })); setOpen(false); setQuiet(false); setNote(null); setStep(0); if (id && !room && !greeted) enter(next?.id ?? stars[0] ?? rooms[0]!.id) }

  if (busy) return null
  if (open) return <section className="guides" aria-labelledby="guides">
    <h2 id="guides">Pick your guide</h2><p>Your new friend shows you around.</p>
    <ul>{GUIDES.map(x => <li key={x.id}><button type="button" className={x.move} onClick={() => pick(x.id)}><Art id={x.id} /><b>{x.name}</b></button></li>)}</ul>
    <button type="button" className="link" onClick={() => pick(null)}>{g && !fresh ? 'Turn the guide off' : 'No thanks, I will look around myself'}</button>
  </section>
  if (!g) return <button type="button" className="getguide" aria-label="Pick a guide who shows you around" onClick={() => setOpen(true)}><Art id="cozy" /></button>
  if (invite || walking) return <div className="guide" ref={root}>
    <div className="gsay come" role="status">{walking ? <p>{fresh ? 'Follow me!' : `${g.name} here. Follow me to the front door!`}</p> : <><p>{fresh ? 'Hey! It starts here, tap me!' : `Hey, it is me, ${g.name}! Tap me and we go in.`}</p>
      <div><button type="button" className="btn note" onClick={start}>Let’s go</button>{!fresh && <button type="button" className="link" aria-label="Change guide" onClick={() => setOpen(true)}>Change</button>}</div></>}</div>
    <button type="button" className={`gme come ${g.move} hello wave`} aria-label="Start the tour" disabled={walking} onClick={start}><Art id={g.id} /></button>
  </div>
  return <div className="guide" ref={root}>
    {room && hidden && <button type="button" className="gstar" ref={star} aria-label="A star! Collect it" onClick={collect}><i>★</i></button>}
    {room && at && !quiet && !at.star && <span className="ghand" ref={hand} aria-hidden="true"><i dangerouslySetInnerHTML={{ __html: HAND }} /></span>}
    <div className="gsay" role="status" hidden={quiet}>{!quiet && <><p>{note ?? tip?.say}</p>
      <div>{!note && tip?.act && <button type="button" className="btn note" onClick={tip.act.run}>{tip.act.label}</button>}<button type="button" className="link" onClick={more}>Next</button><button type="button" className="link" aria-label="Change guide" onClick={() => setOpen(true)}>Change</button></div>
      <button type="button" className="gx" aria-label="Hide this message" onClick={() => setQuiet(true)}>×</button></>}</div>
    <button type="button" className={`gme ${g.move} ${note ? 'cheer' : at && !quiet ? 'point' : quiet ? '' : 'hello'} ${note && found === stars.length ? 'dance' : ''}`} aria-label={`${g.name}, your guide. Next hint`} onClick={more}><Art id={g.id} /></button>
    <span className="gcount" role="img" aria-label={`${found} of ${stars.length} stars found`}>★ {found}/{stars.length}</span>
  </div>
}
