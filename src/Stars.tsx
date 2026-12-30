import { useEffect, useRef, useState, type RefObject } from 'react'
import type { Item } from './types'
import type { Scene } from './scene'
import { KIDS_OFF, collected, setHunt, totalOf, useHunt } from './stars'

export const starsWord = (n: number) => (n === 1 ? 'the star' : `all ${n} stars`)
/** Der Spruch. Ein Tipp darauf startet das Spiel. short: nur eine Zeile, für die Übersicht. */
export function Spruch({ short, start }: { short?: boolean; start: () => void }) {
  const n = totalOf(useHunt()); if (!n) return null
  return <button type="button" className={`spruch ${short ? 'short' : ''}`} onClick={start}><i aria-hidden="true">★</i> <span>{short ? <>Kids: find {starsWord(n)}, get {KIDS_OFF}% off</> : <><b>Let your kid lead the tour!</b> Find {starsWord(n)}, get {KIDS_OFF}% off. <small>(Grown-ups: no cheating!)</small></>}</span></button>
}

const YAY = ['A star!', 'You have sharp eyes!', 'Another star!', 'Wow, well done!']
export const pickStar = (i: Pick<Item, 'id' | 'room'>) => setHunt(h => collected(h, i))

/** Sterne im Raum, Zähler und Jubel. Liegt über dem Bild und läuft auch während der Tour, zählt aber nur, was angetippt wird. */
export function Stars({ mute, scene, items, room, reel }: { /** Auswahl offen oder unterwegs zur Haustür: nichts zeigen. */ mute: boolean; scene: RefObject<Scene | null>; items: Item[]; room: string | null; reel: boolean }) {
  const h = useHunt(), here = h.on && room && !reel ? items.filter(i => i.room === room && i.place !== 'closet' && h.hide.includes(i.id)) : [], ids = here.map(i => i.id).join(), dots = useRef(new Map<string, HTMLElement>())
  const [say, setSay] = useState(''), was = useRef(h), n = h.found.length, total = totalOf(h)
  useEffect(() => {
    const old = was.current; was.current = h
    if (h.on && !old.on && !h.won) setSay(`I hid ${total === 1 ? 'a star' : `${total} stars`} near kids’ things. Look around and tap them!`)
    else if (n > old.found.length || (h.won && !old.won)) setSay(h.won ? `You found all the stars! ${KIDS_OFF}% off your pickup.` : `${YAY[(n - 1) % YAY.length]} ${total - n} more to go.`)
  }, [h, n, total])
  useEffect(() => { if (!say) return; const t = setTimeout(() => setSay(''), h.won ? 9000 : 4500); return () => clearTimeout(t) }, [say, h.won])
  useEffect(() => {
    if (!ids) return
    let raf = 0; const f = () => {
      raf = requestAnimationFrame(f); const s = scene.current; if (!s) return
      for (const [id, e] of dots.current) {
        const v = s.spotOf('item', id), W = e.parentElement!.clientWidth, H = e.parentElement!.clientHeight
        // Steht der Artikel direkt vor den Füßen, läge der Stern unter dem Bild. Dann schwebt er am unteren Rand, sobald man in seine Richtung schaut.
        const far = v && s.dot(v.v.x, 1.2, v.v.z), p = v && far && far.ahead && (!v.ahead || v.y > H - 40) ? { x: far.x, y: H - 60, ahead: true } : v, ok = !!p && p.ahead && p.x > 8 && p.x < W - 8 && p.y > 8 && p.y < H - 8; e.style.visibility = ok ? 'visible' : 'hidden'; if (ok) e.style.transform = `translate(${p.x}px,${p.y}px)`
      }
    }
    raf = requestAnimationFrame(f); return () => cancelAnimationFrame(raf)
  }, [ids, scene])
  if (!h.on || mute) return null
  return <div className={`stars ${reel ? 'over1' : ''}`}>
    {here.map(i => <button key={i.id} type="button" className="gstar" data-item={i.id} ref={e => { if (e) dots.current.set(i.id, e); else dots.current.delete(i.id) }} aria-label="A star! Collect it" onClick={() => pickStar(i)}><i>★</i></button>)}
    {!reel && <span className="gcount" role="img" aria-label={`${n} of ${total} stars found${h.won ? `, ${KIDS_OFF}% off` : ''}`}>★ {n}/{total}{h.won && ` · ${KIDS_OFF}% off`}</span>}
    {say && <p className={`tip yay ${h.won ? 'won' : ''}`} role="status">{say}</p>}
    {say && h.won && <span className="party" aria-hidden="true">{Array.from({ length: 14 }, (_, k) => <i key={k} style={{ left: `${(k * 37 + 9) % 96}%`, animationDelay: `${(k % 7) * .22}s` }}>★</i>)}</span>}
  </div>
}
