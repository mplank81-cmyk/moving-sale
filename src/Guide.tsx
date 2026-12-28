import { useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import type { Item, Plan } from './types'
import type { Scene } from './scene'
import { GUIDES, HAND, avatar } from './avatars'
import { Leader, TALL } from './leader'

const KEY = 'moving-sale-guide-v1'
/** id: gewählte Figur, null: ausgeschaltet, undefined: noch nicht gefragt. game: Sternensuche für Kinder, undefined: noch nicht gefragt. stars: Räume, deren Stern gefunden ist. */
interface Saved { id?: string | null; game?: boolean; stars: string[] }
const load = (): Saved => { try { const v = JSON.parse(localStorage.getItem(KEY) ?? '') as Saved; return { id: v.id === null || GUIDES.some(g => g.id === v.id) ? v.id : undefined, game: typeof v.game === 'boolean' ? v.game : undefined, stars: Array.isArray(v.stars) ? v.stars.map(String) : [] } } catch { return { stars: [] } } }
const Art = ({ id }: { id: string }) => { const h = useMemo(() => avatar(id), [id]); return <span className="art" dangerouslySetInnerHTML={{ __html: h }} /> }
interface Act { label: string; run: () => void }
interface Tip { say: string; at?: { item?: string; closet?: string; star?: string }; act?: Act; no?: Act }
const LOOK = ['Have you seen this?', 'Look over here!', 'This one is nice:', 'And what about this?']
const YAY = ['A star! Four more to go.', 'You have sharp eyes! Three to go.', 'Another star! Only two left.', 'Almost there, just one more!']
const short = (t: string) => t.split(',')[0]!
/** Letzter Tag, zum Beispiel „January 10“. null: Der Verkauf ist vorbei. */
export const until = (day: string, now = new Date()) => { const [y, m, d] = day.split('-').map(Number), t = new Date(y!, m! - 1, d! + 1); return t > now ? new Date(y!, m! - 1, d).toLocaleDateString('en-US', { month: 'long', day: 'numeric' }) : null }
/** Räume, in denen ein Stern steckt: nur solche mit Artikeln, höchstens fünf, die wichtigsten zuerst. */
const starRooms = (rooms: Plan['rooms'], items: Item[]) => { const rank = ['living', 'bedroom', 'kitchen', 'garage', 'balcony', 'bath']; return rooms.filter(r => r.name && rank.includes(r.type) && items.some(i => i.room === r.id)).sort((a, b) => rank.indexOf(a.type) - rank.indexOf(b.type)).slice(0, 5).map(r => r.id) }

/** Figur, die durch die Wohnung führt: läuft im Raum mit und zeigt auf Artikel und Schränke. Lädt zum Schauen ein, nie zum Reservieren. Die Sternensuche gibt es nur auf Wunsch. */
export function Guide({ scene, rooms, room, busy, walking, enter, items, seen, closet, lastDay, go, toggle }: { scene: RefObject<Scene | null>; rooms: Plan['rooms']; room: string | null; /** Artikel oder Schrank offen: Platz machen. */ busy: boolean; /** Läuft gerade von der Übersicht zur Eingangstür. */ walking: boolean; /** Zur Eingangstür und dann in diesen Raum. */ enter: (room: string) => void; items: Item[]; /** Artikel, die gerade frei im Raum stehen. */ seen: Item[]; closet: { n: number; what: string; /** Hat Türen, lässt sich also auch leer öffnen. */ doored: boolean; open: boolean }; lastDay: string; go: (h: string) => void; toggle: (room: string) => boolean }) {
  const [me, setMe] = useState(load), [open, setOpen] = useState(false), [step, setStep] = useState(0), [note, setNote] = useState<string | null>(null), [quiet, setQuiet] = useState(false), [greeted, setGreeted] = useState(false), [full, setFull] = useState(false)
  useEffect(() => { try { localStorage.setItem(KEY, JSON.stringify(me)) } catch { /* nur Komfort */ } }, [me])
  // Vor der Auswahl winkt die erste Figur.
  const fresh = me.id === undefined, g = GUIDES.find(x => x.id === me.id) ?? (fresh && !room ? GUIDES[0] : undefined), game = !!me.game
  const stars = useMemo(() => starRooms(rooms, items), [rooms, items]), found = stars.filter(s => me.stars.includes(s)).length, hidden = game && !!room && stars.includes(room) && !me.stars.includes(room)
  const visited = useRef(new Set<string>()); if (room) visited.current.add(room)
  // Rundgang: erst die wichtigsten Räume.
  const tour = [...stars.map(s => rooms.find(r => r.id === s)!), ...rooms.filter(r => !stars.includes(r.id))]
  const next = tour.find(r => r.name && r.id !== room && !visited.current.has(r.id) && items.some(i => i.room === r.id && i.status === 'available')) ?? (game ? tour.find(r => r.id !== room && stars.includes(r.id) && !me.stars.includes(r.id)) : undefined)
  const onward: Tip = next ? { say: room ? `Next stop: ${next.name}!` : `Tap any room to walk right in. Shall we start in the ${next.name.toLowerCase()}?`, act: { label: 'Let’s go', run: () => go(next.id) } }
    : { say: game ? 'You have seen it all! Did you like something? Show it to a grown-up.' : 'You have seen it all! Tap anything you like for a closer look.', ...(room && { act: { label: 'Whole apartment', run: () => go('') } }) }
  const play = (yes: boolean) => { setMe(m => ({ ...m, game: yes })); setOpen(false); setStep(0); setQuiet(false); setNote(yes ? `Yay! I hid ${stars.length === 1 ? 'a star' : `${stars.length} stars`} in these rooms. Look around and tap them!` : null) }
  const ask: Tip[] = me.game === undefined && stars.length ? [{ say: 'For kids: do you want to play a game? Find the hidden stars!', act: { label: 'Yes, let’s play', run: () => play(true) }, no: { label: 'No, just looking', run: () => play(false) } }] : []
  const tips: Tip[] = !g ? [] : !room ? [onward, { say: 'You can open closets and cabinets, too. Tap them and peek inside!' }, ...(game && found < stars.length ? [{ say: `${stars.length - found} of my stars ${stars.length - found === 1 ? 'is' : 'are'} still hiding. Can you help me look?` }] : [])]
    : [...ask, ...(closet.n && !closet.open ? [{ say: closet.doored ? `Let’s open the ${closet.what}! ${closet.n} ${closet.n === 1 ? 'thing' : 'things'} inside.` : `Let’s look through the ${closet.what}! ${closet.n} ${closet.n === 1 ? 'thing' : 'things'} here.`, at: { closet: room }, act: { label: closet.doored ? 'Open it' : 'Show me', run: () => void toggle(room) } }] : []), ...seen.slice(0, 1).map(look), ...(hidden ? [{ say: 'A star is hiding in this room. Drag to look around!', at: { star: room } }] : []), ...seen.slice(1, 5).map((i, k) => look(i, k + 1)), ...(!closet.n && closet.doored && !closet.open ? [{ say: `This ${closet.what} opens, too. Try it!`, at: { closet: room }, act: { label: 'Open it', run: () => { toggle(room); setNote('Nothing in here yet. We are still adding things!') } } }] : []), onward]
  function look(i: Item, k: number): Tip { return { say: `${LOOK[k % LOOK.length]} ${short(i.title)}`, at: { item: i.id }, act: { label: 'Show me', run: () => go(`item-${i.id}`) } } }
  const invite = !room && !greeted && !walking, start = () => { if (fresh) setOpen(true); else enter(next?.id ?? stars[0] ?? rooms[0]!.id) }
  const tip = tips[step % (tips.length || 1)], at = note || !room ? undefined : tip?.at
  useEffect(() => { setStep(0); setNote(null); setQuiet(false); setFull(false); if (room) setGreeted(true) }, [room])
  // Nach dem Schließen eines Artikels geht es mit dem nächsten Hinweis weiter.
  const was = useRef(false)
  useEffect(() => { if (was.current && !busy) { setQuiet(false); setNote('Nice, right? There is more to see!') } was.current = busy }, [busy])
  const asking = !!tip?.no && !note
  // Dezent: Die Sprechblase geht bald von selbst zu, außer man liest oder bedient sie gerade. Danach zeigt die Figur still weiter, ein Ding nach dem anderen, und bleibt dann stehen.
  const ahead = !!room && step + 1 < tips.length
  useEffect(() => {
    if (busy || invite || walking || asking || (quiet && !ahead)) return
    const t = setInterval(() => { if (!quiet) { if (say.current?.matches(':hover, :focus-within')) return; setQuiet(true); setFull(false); setNote(null) } else setStep(s => s + 1) }, quiet ? 7000 : 8000)
    return () => clearInterval(t)
  }, [quiet, ahead, busy, invite, walking, asking, step, note, room])
  const more = () => { if (invite) return start(); if (walking) return; setFull(true); if (quiet) return setQuiet(false); if (note) return setNote(null); if (tip?.no) return play(false); setStep(s => s + 1) }

  // Figur, Hand und Stern folgen der Kamera, ohne React neu zu zeichnen.
  const root = useRef<HTMLDivElement>(null), body = useRef<HTMLButtonElement>(null), say = useRef<HTMLDivElement>(null), hand = useRef<HTMLSpanElement>(null), star = useRef<HTMLButtonElement>(null), lead = useRef(new Leader()), blend = useRef(0)
  const now = useRef({ at, room, walking }); now.current = { at, room, walking }
  const on = !!g && !busy
  useEffect(() => {
    if (!on) return
    const L = lead.current, still = matchMedia('(prefers-reduced-motion: reduce)').matches; let raf = 0, last = performance.now()
    const f = (t: number) => {
      raf = requestAnimationFrame(f)
      const s = scene.current, r = root.current, b = body.current, dt = Math.min(.25, Math.max(0, (t - last) / 1000)); last = t
      if (!s || !r || !b) return
      const { at: a, room, walking } = now.current, W = r.clientWidth, H = r.clientHeight, base = b.offsetWidth
      const aim = a?.item ? s.spotOf('item', a.item) : a?.closet ? s.spotOf('closet', a.closet) : a?.star ? s.spotOf('star', a.star) : null, front = walking ? s.frontAt : null, door = front?.here ? front : null
      if (!room && !door) L.corner()
      else if (room || door) { const free = say.current && !say.current.hidden ? say.current.offsetTop - 12 : H - 14; L.step(dt, t, { busy: s.flying, aim: aim?.v ?? null, key: door ? `door${door.open}` : `${room} ${a?.item ?? a?.closet ?? a?.star ?? ''}`, foot: free, still, fixed: door && (door.open ? { x: door.x + 3.9, z: door.z - .3 } : { x: door.x - .7, z: door.z - .72 }) }, () => s.world()) }
      const p = L.at && s.dot(L.at.x, 0, L.at.z), up = !!L.at; blend.current = still ? (up ? 1 : 0) : Math.max(0, Math.min(1, blend.current + (up ? dt : -dt) / .9))
      const k = blend.current * blend.current * (3 - 2 * blend.current), c = { x: base / 2 + 6, y: room && say.current && !say.current.hidden ? say.current.offsetTop - 12 : H - 8, k: room ? .78 : 1 }, q = p?.ahead ? { x: p.x, y: p.y, k: Math.min(p.scale * TALL * 300 / 290 / base, H * .26 / base) } : null
      const at2 = !up || !q ? c : { x: c.x + (q.x - c.x) * k, y: c.y + (q.y - c.y) * k, k: c.k + (q.k - c.k) * k }
      b.style.visibility = up && !q ? 'hidden' : 'visible'; b.style.transform = `translate(${at2.x - base / 2}px,${at2.y - H}px) scale(${at2.k})`
      const goal = L.goal && s.dot(L.goal.x, 0, L.goal.z), dx = aim ? (aim.ahead ? aim.x - at2.x : aim.side * W) : null; L.turn(s.heading, dt, goal && p ? goal.x - p.x : null, dx)
      b.classList.toggle('walk', L.walking || (walking && !still)); b.style.setProperty('--face', String(up ? L.face : 1))
      const dy = aim ? aim.y - (at2.y - base * at2.k * .42) : 0; r.style.setProperty('--aim', `${dx === null ? 58 : Math.max(-80, Math.min(30, Math.atan2(aim!.ahead ? dy : -20, Math.abs(dx)) * 180 / Math.PI))}deg`)
      say.current?.style.setProperty('--tail', `${Math.max(16, Math.min(say.current.offsetWidth - 38, at2.x - say.current.offsetLeft - 11))}px`)
      const put = (e: HTMLElement | null, p: { x: number; y: number; ahead: boolean } | null) => { if (!e) return; const ok = !!p && p.ahead && p.x > 8 && p.x < W - 8 && p.y > 8 && p.y < H - 8; e.style.visibility = ok ? 'visible' : 'hidden'; if (ok) e.style.transform = `translate(${p!.x}px,${p!.y}px)` }
      put(hand.current, a?.star ? null : aim); if (star.current && room) put(star.current, s.spotOf('star', room))
    }
    raf = requestAnimationFrame(f); return () => cancelAnimationFrame(raf)
  }, [on, scene])
  const collect = () => { if (!room) return; const n = found + 1; setMe(m => ({ ...m, stars: [...m.stars, room] })); setQuiet(false); setNote(n >= stars.length ? 'You found all the stars! Now you know this home by heart.' : YAY[n - 1 + (5 - stars.length)] ?? 'A star!') }
  const pick = (id: string | null) => { setMe(m => ({ ...m, id })); setOpen(false); setQuiet(false); setNote(null); setStep(0); if (id && !room && !greeted) enter(next?.id ?? stars[0] ?? rooms[0]!.id) }

  if (busy) return null
  if (open) return <section className="guides" aria-labelledby="guides">
    <h2 id="guides">Pick your guide</h2><p>Your new friend shows you around.</p>
    <ul>{GUIDES.map(x => <li key={x.id}><button type="button" className={x.move} onClick={() => pick(x.id)}><Art id={x.id} /><b>{x.name}</b></button></li>)}</ul>
    {!fresh && !!stars.length && <button type="button" className="link" onClick={() => play(!game)}>{game ? 'Stop the star game' : 'For kids: play the star game'}</button>}
    <button type="button" className="link" onClick={() => pick(null)}>{g && !fresh ? 'Turn the guide off' : 'No thanks, I will look around myself'}</button>
  </section>
  if (!g) return <button type="button" className="getguide" aria-label="Pick a guide who shows you around" onClick={() => setOpen(true)}><Art id="cozy" /></button>
  const day = until(lastDay), text = walking ? (fresh ? 'Follow me!' : `${g.name} here. Follow me to the front door!`) : invite ? (fresh ? `Hey! ${day ? `Everything has to go by ${day}, so be quick! ` : ''}Tap me and we start at the front door.` : `Hey, it is me, ${g.name}! ${day ? `Everything has to go by ${day}. ` : ''}Tap me and we go in.`) : note ?? tip?.say
  const act: Act | undefined = invite ? { label: 'Let’s go', run: start } : note || walking ? undefined : tip?.act, shy = quiet && !invite && !walking
  return <div className={`guide ${room ? 'in' : ''}`} ref={root}>
    {hidden && <button type="button" className="gstar" ref={star} aria-label="A star! Collect it" onClick={collect}><i>★</i></button>}
    <button type="button" className="gme" ref={body} aria-label={invite ? 'Start the tour' : `${g.name}, your guide. Next hint`} disabled={walking} onClick={more}>
      <span className={`turn ${invite ? 'come' : ''}`}><span className={`${g.move} ${invite || walking ? 'hello wave' : note ? 'cheer' : at ? 'point' : quiet ? '' : 'hello'} ${note && game && found === stars.length ? 'dance' : ''}`}><Art id={g.id} /></span></span></button>
    {at && !at.star && <span className="ghand" ref={hand} aria-hidden="true"><i dangerouslySetInnerHTML={{ __html: HAND }} /></span>}
    <div className={`gsay ${invite ? 'come' : walking ? 'going' : ''}`} role="status" ref={say} hidden={shy}>{!shy && <><p>{text}</p>
      {!walking && <div>{act && <button type="button" className="btn note" onClick={act.run}>{act.label}</button>}{asking && !invite ? <button type="button" className="link" onClick={tip!.no!.run}>{tip!.no!.label}</button> : <>{!invite && (full || !room) && <button type="button" className="link" onClick={more}>Next</button>}{!(invite && fresh) && (full || !room) && <button type="button" className="link" aria-label="Change guide" onClick={() => setOpen(true)}>Change</button>}</>}</div>}
      {!invite && !walking && <button type="button" className="gx" aria-label="Hide this message" onClick={() => { if (asking) play(false); setQuiet(true) }}>×</button>}</>}</div>
    {game && !invite && !walking && <span className="gcount" role="img" aria-label={`${found} of ${stars.length} stars found`}>★ {found}/{stars.length}</span>}
  </div>
}
