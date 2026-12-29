// Bereitet ein Bild (Video, Foto, Canvas) für die Prüfungen auf und holt den Umriss vom Modell.
import { N } from './check.js'
const w = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' }), wait = new Map()
let n = 0
export const model = { state: 'loading' }
const dead = () => { model.state = 'failed'; wait.forEach(f => f(null)); wait.clear() }
w.onerror = dead
w.onmessage = ({ data: d }) => {
  if (d.ready) model.state = 'ready'
  else if (d.failed) dead()
  else { wait.get(d.id)?.(d.mask || null); wait.delete(d.id) }
}
const draw = (src, W, H) => { const c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d', { willReadFrequently: true }); x.imageSmoothingQuality = 'high'; x.drawImage(src, 0, 0, W, H); return x.getImageData(0, 0, W, H) }
export async function look(src, W, H, outline = true) {
  const k = Math.min(1, 1000 / Math.max(W, H)), fine = draw(src, Math.round(W * k), Math.round(H * k)), { data: px } = draw(src, N, N)
  const mask = outline && model.state !== 'failed' ? await new Promise(ok => { wait.set(++n, ok); w.postMessage({ id: n, px }) }) : null
  return { px, mask, fine, ar: W / H }
}
