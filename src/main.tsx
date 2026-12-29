import { createRoot } from 'react-dom/client'
import '@fontsource-variable/bricolage-grotesque/wght.css'
import '@fontsource-variable/figtree/wght.css'
import '@fontsource/kalam/latin-700.css'
import './styles.css'
import { App } from './App'
import { Safe } from './Safe'
import { connect } from './api'
import type { Item, Plan, Sale } from './types'
import { withPlaces } from './placement'
import { removed, type Edit } from './pics'

const root = createRoot(document.getElementById('root')!)
const get = async <T,>(f: string): Promise<T> => { const r = await fetch(`./data/${f}.json`, { cache: 'no-cache' }); if (!r.ok) throw new Error(f); return r.json() as Promise<T> }

function start() {
  root.render(<p className="boot">Opening the apartment…</p>)
  // Die Handschrift der Post-its muss vor dem ersten Zeichnen geladen sein.
  const font = Promise.race([document.fonts.load('700 40px Kalam'), new Promise(r => setTimeout(r, 1500))]).catch(() => null)
  Promise.all([get<Sale>('sale'), get<Item[]>('items'), get<Plan>('plan'), font])
    .then(async ([sale, raw, given]) => {
      // So heißt der Raum für Besucher. Die Kennung bleibt.
      const plan: Plan = { ...given, rooms: given.rooms.map(r => (r.id === 'bedroom2' ? { ...r, name: 'Kids’ room' } : r)) }
      const items = withPlaces(raw, plan), api = connect(sale.backend); if (location.hash !== '#seller') api?.visit()
      // Vor dem ersten Bild wissen, was gelöscht ist. Höchstens zwei Sekunden warten, danach kommt es von selbst nach.
      const edits = await Promise.race([api?.photos().catch(() => null), new Promise<null>(r => setTimeout(() => r(null), 2000))]) ?? [], off = removed(edits)
      root.render(<Safe sale={sale} items={items.filter(i => !off.has(i.id))}><App first={edits as Edit[]} sale={sale} items={items} plan={plan} api={api} /></Safe>) })
    .catch(() => root.render(<div className="boot"><p>The item list could not be loaded.</p><button className="btn" onClick={start}>Try again</button></div>))
}
start()
