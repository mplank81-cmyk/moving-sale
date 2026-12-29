import { storeKey } from './keys'
import { useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import type { Item, Plan } from './types'
import type { Scene } from './scene'
import { GUIDES, HAND, avatar } from './avatars'
import { Leader, TALL } from './leader'
import { GROUPS, groupOf, minutes, route, type Group, type Stop } from './tour'
import { money } from './message'

const KEY = storeKey('moving-sale-guide-v1')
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
export function Guide({ more: unseen, scene, rooms, room, busy, walking, items, seen, closet, lastDay, go, toggle, open, setOpen, play: tourOn }: { /** Es gibt noch Räume, die man nicht gesehen hat. Dahin führt der Hinweis am rechten Rand, die Figur sagt es nicht auch noch. */ more: boolean; /** Auswahl offen: Was suchst du, und wer führt? */ open: boolean; setOpen: (o: boolean) => void; play: (want: Group[]) => void; scene: RefObject<Scene | null>; rooms: Plan['rooms']; room: string | null; /** Artikel oder Schrank offen: Platz machen. */ busy: boolean; /** Läuft gerade von der Übersicht zur Eingangstür. */ walking: boolean; items: Item[]; /** Artikel, die gerade frei im Raum stehen. */ seen: Item[]; closet: { n: number; what: string; /** Hat Türen, lässt sich also auch leer öffnen. */ doored: boolean; open: boolean }; lastDay: string; go: (h: string) => void; toggle: (room: string) => boolean }) {
  const [me, setMe] = useState(load), [want, setWant] = useState<Group[]>([]), [step, setStep] = useState(0), [note, setNote] = useState<string | null>(null), [quiet, setQuiet] = useState(false), [greeted, setGreeted] = useState(false), [full, setFull] = useState(false), [tap, setTap] = useState(false)
  useEffect(() => { try { localStorage.setItem(KEY, JSON.stringify(me)) } catch { /* nur Komfort */ } }, [me])
  // Am Eingang begrüßt immer die Hauptfigur Roombye (GUIDES[0]), danach führt die gewählte Figur.
  const fresh = me.id === undefined, invite = !room && !greeted && !walking, g = me.id === null ? undefined : !room && (fresh || invite) ? GUIDES[0] : GUIDES.find(x => x.id === me.id), game = !!me.game
  const stars = useMemo(() => starRooms(rooms, items), [rooms, items]), found = stars.filter(s => me.stars.includes(s)).length, hidden = game && !!room && stars.includes(room) && !me.stars.includes(room)
  const visited = useRef(new Set<string>()); if (room) visited.current.add(room)
  // Rundgang: erst die wichtigsten Räume.
  const tour = [...stars.map(s => rooms.find(r => r.id === s)!), ...rooms.filter(r => !stars.includes(r.id))]
  const next = tour.find(r => r.name && r.id !== room && !visited.current.has(r.id) && items.some(i => i.room === r.id && i.status === 'available')) ?? (game ? tour.find(r => r.id !== room && stars.includes(r.id) && !me.stars.includes(r.id)) : undefined)
  const onward: Tip = next ? { say: room ? `Next stop: ${next.name}!` : `Tap any room to walk right in. Shall we start in the ${next.name.toLowerCase()}?`, act: { label: 'Take me there', run: () => go(next.id) } }
    : { say: game ? 'You have seen it all! Did you like something? Show it to a grown-up.' : 'You have seen it all! Tap anything you like for a closer look.', ...(room && { act: { label: 'Whole apartment', run: () => go('') } }) }
  const play = (yes: boolean) => { setMe(m => ({ ...m, game: yes })); setOpen(false); setGreeted(true); setStep(0); setQuiet(false); setNote(yes ? `Yay! I hid ${stars.length === 1 ? 'a star' : `${stars.length} stars`} in these rooms. Look around and tap them!` : null) }
  const ask: Tip[] = me.game === undefined && stars.length ? [{ say: 'For kids: do you want to play a game? Find the hidden stars!', act: { label: 'Yes, let’s play', run: () => play(true) }, no: { label: 'No, just looking', run: () => play(false) } }] : []
  const tips: Tip[] = !g ? [] : !room ? [onward, { say: 'You can open closets and cabinets, too. Tap them and peek inside!' }, ...(game && found < stars.length ? [{ say: `${stars.length - found} of my stars ${stars.length - found === 1 ? 'is' : 'are'} still hiding. Can you help me look?` }] : [])]
    : [...ask, ...(closet.n && !closet.open ? [{ say: closet.doored ? `Let’s open the ${closet.what}! ${closet.n} ${closet.n === 1 ? 'thing' : 'things'} inside.` : `Let’s look through the ${closet.what}! ${closet.n} ${closet.n === 1 ? 'thing' : 'things'} here.`, at: { closet: room }, act: { label: closet.doored ? 'Open it' : 'Show me', run: () => void toggle(room) } }] : []), ...seen.slice(0, 1).map(look), ...(hidden ? [{ say: 'A star is hiding in this room. Drag to look around!', at: { star: room } }] : []), ...seen.slice(1, 5).map((i, k) => look(i, k + 1)), ...(!closet.n && closet.doored && !closet.open ? [{ say: `This ${closet.what} opens, too. Try it!`, at: { closet: room }, act: { label: 'Open it', run: () => { toggle(room); setNote('Nothing in here yet. We are still adding things!') } } }] : []), game && !unseen && next ? onward : { say: 'Take your time. Tap anything you like for a closer look.' }]
  function look(i: Item, k: number): Tip { return { say: `${LOOK[k % LOOK.length]} ${short(i.title)}`, at: { item: i.id }, act: { label: 'Show me', run: () => go(`item-${i.id}`) } } }
  const start = () => setOpen(true), skipped = useRef(false)
  const tip = tips[step % (tips.length || 1)], at = note || !room ? undefined : tip?.at
  useEffect(() => { setStep(0); setNote(null); setQuiet(skipped.current); setFull(false); if (room) { setGreeted(true); setTap(false); skipped.current = false } }, [room])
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
  const pick = (id: string | null) => { setMe(m => ({ ...m, id })); if (id === null) { setOpen(false); if (invite) { setGreeted(true); setTap(true) } } setQuiet(false); setNote(null); setStep(0) }
  // Ohne Auswahl führt die erste Figur.
  const own = () => { setMe(m => ({ ...m, id: m.id ?? GUIDES[0]!.id })); setOpen(false) }
  /** Begrüßung ohne Tour verlassen: Man bleibt in der Übersicht und sucht sich selbst einen Raum. still: Die Figur schweigt auch im ersten Raum, bis man sie antippt. */
  const leave = (still = false) => { setMe(m => ({ ...m, id: m.id === undefined ? GUIDES[0]!.id : m.id })); setOpen(false); if (room || greeted) return; setGreeted(true); setQuiet(true); setTap(true); skipped.current = still }
  useEffect(() => { if (!tap) return; const t = setTimeout(() => setTap(false), 7600); return () => clearTimeout(t) }, [tap])
  const waiting = open || (invite && !!g && !busy), quit = useRef(leave); quit.current = leave
  useEffect(() => { if (!waiting) return; const f = (e: KeyboardEvent) => { if (e.key === 'Escape' && !document.querySelector('dialog[open]')) quit.current(true) }; addEventListener('keydown', f); return () => removeEventListener('keydown', f) }, [waiting])
  const tapHint = tap && !room && !walking && !busy && <p className="tip" role="status">Tap a room to step inside.</p>
  const groups = GROUPS.map(x => ({ ...x, n: items.filter(i => i.status === 'available' && groupOf(i) === x.id).length })).filter(x => x.n), wish = want.filter(w => groups.some(x => x.id === w))

  if (open) return <section className="guides" aria-labelledby="guides">
    <button type="button" className="gx" aria-label="Close" onClick={() => leave(true)}>×</button>
    <h2 id="guides">What are you looking for?</h2><p>Pick as many as you like, or none to see it all.</p>
    <div className="cats">{groups.map(x => <button type="button" key={x.id} aria-pressed={wish.includes(x.id)} onClick={() => setWant(w => (w.includes(x.id) ? w.filter(y => y !== x.id) : [...w, x.id]))}><i aria-hidden="true">{x.icon}</i> {x.name} <span>{x.n}</span></button>)}</div>
    <h3>Who shows you around?</h3>
    <ul>{GUIDES.map((x, k) => <li key={x.id}><button type="button" className={x.move} aria-pressed={me.id ? me.id === x.id : !k} onClick={() => pick(x.id)}><Art id={x.id} /><b>{x.name}</b></button></li>)}</ul>
    {!fresh && !!stars.length && <button type="button" className="link" onClick={() => play(!game)}>{game ? 'Stop the star game' : 'For kids: play the star game'}</button>}
    {me.id !== null && <button type="button" className="link" onClick={() => pick(null)}>{g && !fresh ? 'Turn the guide off' : 'No guide, thanks'}</button>}
    <div className="goes"><button type="button" className="btn note play" disabled={!groups.length} onClick={() => { own(); tourOn(wish) }}>▶ Play the tour <small>about {minutes(route(rooms, items, wish))} min</small></button>
      <button type="button" className="link" onClick={() => leave()}>Look around on my own</button></div>
  </section>
  if (busy) return null
  if (!g) return <>{tapHint}<button type="button" className="getguide" aria-label="Pick a guide who shows you around" onClick={() => setOpen(true)}><Art id="cozy" /></button></>
  const day = until(lastDay), text = walking ? (fresh ? 'Follow me!' : `${g.name} here. Follow me to the front door!`) : invite ? `Hi, I am ${g.name}! ${day ? `Everything has to go by ${day}. ` : ''}Shall I show you around?` : note ?? tip?.say
  const act: Act | undefined = invite ? { label: '▶ Start the tour', run: start } : note || walking ? undefined : tip?.act, shy = quiet && !invite && !walking
  return <>{tapHint}<div className={`guide ${room ? 'in' : ''}`} ref={root}>
    {hidden && <button type="button" className="gstar" ref={star} aria-label="A star! Collect it" onClick={collect}><i>★</i></button>}
    <button type="button" className="gme" ref={body} aria-label={invite ? 'Start the tour' : `${g.name}, your guide. Next hint`} disabled={walking} onClick={more}>
      <span className={`turn ${invite ? 'come' : ''}`}><span className={`${g.move} ${invite || walking ? 'hello wave' : note ? 'cheer' : at ? 'point' : quiet ? '' : 'hello'} ${note && game && found === stars.length ? 'dance' : ''}`}><Art id={g.id} /></span></span></button>
    {at && !at.star && <span className="ghand" ref={hand} aria-hidden="true"><i dangerouslySetInnerHTML={{ __html: HAND }} /></span>}
    <div className={`gsay ${invite ? 'come' : walking ? 'going' : ''}`} role="status" ref={say} hidden={shy}>{!shy && <><p>{text}</p>
      {!walking && <div>{act && <button type="button" className="btn note" onClick={act.run}>{act.label}</button>}{asking && !invite ? <button type="button" className="link" onClick={tip!.no!.run}>{tip!.no!.label}</button> : <>{!invite && (full || !room) && <button type="button" className="link" onClick={more}>Next</button>}{invite ? <button type="button" className="link" onClick={() => leave(true)}>Skip and explore</button> : (full || !room) && <button type="button" className="link" aria-label="Guided tour and change guide" onClick={() => setOpen(true)}>▶ Tour</button>}</>}</div>}
      {!invite && !walking && <button type="button" className="gx" aria-label="Hide this message" onClick={() => { if (asking) play(false); setQuiet(true) }}>×</button>}</>}</div>
    {game && !invite && !walking && <span className="gcount" role="img" aria-label={`${found} of ${stars.length} stars found`}>★ {found}/{stars.length}</span>}
  </div></>
}

export interface Playing { stops: Stop[]; at: number; on: boolean }
/** Leiste unter dem Bild, während die Führung läuft: Figur, was gerade zu sehen ist, Pause, nächster Raum, beenden. */
export function TourBar({ real, tour, set, rooms, items, what, show, again }: { /** Das echte Foto liegt gerade über dem Modell. */ real: boolean; tour: Playing; set: (t: Playing | null) => void; rooms: Plan['rooms']; items: Item[]; what: (room: string) => { name: string; doored: boolean }; show: (id: string) => void; again: () => void }) {
  const [id] = useState(() => load().id ?? GUIDES[0]!.id), g = GUIDES.find(x => x.id === id) ?? GUIDES[0]!, s = tour.stops[tour.at]!, i = 'id' in s ? items.find(x => x.id === s.id) : undefined
  const things = (n: number) => `${n} ${n === 1 ? 'thing' : 'things'}`, room = 'room' in s ? rooms.find(r => r.id === s.room)?.name ?? '' : '', w = 'room' in s ? what(s.room) : null
  const inside = tour.stops.flatMap((x, k) => (x.kind === 'room' ? [k] : [])), next = tour.stops.findIndex((x, k) => k > tour.at && (x.kind === 'room' || x.kind === 'end')), end = s.kind === 'end', back = inside.filter(k => k < tour.at).at(-1) ?? 0
  const text = s.kind === 'room' ? `${room}! ${things(s.n)} for you here.` : s.kind === 'open' ? (w!.doored ? `Let’s open the ${w!.name}: ${things(s.n)} inside.` : `Let’s look through the ${w!.name}: ${things(s.n)}.`) : s.kind === 'close' ? 'On to the next one!' : s.kind === 'end' ? 'That was the tour! Now look around on your own, tap anything you like.' : ''
  return <section className={`tour ${tour.on ? 'on' : ''}`} aria-label="Guided tour">
    <span className={`face ${g.move} ${tour.on ? 'hello' : ''} ${end ? 'dance cheer' : s.kind === 'open' ? 'wave' : ''}`} aria-hidden="true"><Art id={g.id} /></span>
    <div className="said"><p key={tour.at} role={i ? undefined : 'status'}>{i ? <><strong>{i.title}</strong> <b>{money(i.price)}</b></> : text}</p>
      <small>{end ? '' : <>{tour.on ? '' : 'Paused. '}{i && room}{s.kind === 'item' && real ? ' · this is the actual photo' : ''}{i && 'rest' in s && s.rest ? `, ${s.rest} more in the ${w!.name}` : ''}{!i && `Room ${inside.filter(k => k <= tour.at).length} of ${inside.length}`}</>}</small></div>
    <div className="keys">{end ? <><button type="button" className="btn note" onClick={() => set(null)}>Look around</button><button type="button" className="btn" onClick={again}>Play again</button></> : <>
      {i && <button type="button" className="btn see" onClick={() => show(i.id)}>See details</button>}
      <button type="button" className="btn" aria-label="Room before" disabled={tour.at === 0} onClick={() => set({ ...tour, at: back })}>⏮</button>
      <button type="button" className="btn note pp" onClick={() => set({ ...tour, on: !tour.on })}>{tour.on ? <>❚❚ <span>Pause</span></> : <>▶ <span>Continue</span></>}</button>
      <button type="button" className="btn" aria-label="Next room" onClick={() => set({ ...tour, at: next })}>⏭</button>
      <button type="button" className="btn" aria-label="Stop the tour" onClick={() => set(null)}>✕ <span>Stop</span></button></>}</div>
    <i className="far" style={{ transform: `scaleX(${tour.at / Math.max(1, tour.stops.length - 1)})` }} />
  </section>
}
