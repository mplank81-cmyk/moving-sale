// „Improve photo“: ruhiger Hintergrund (Umriss vom Modell auf diesem Gerät) und mehr Licht, wenn das Foto wirklich zu dunkel ist.
// Am Artikel wird nichts erfunden, entfernt oder geglättet, Schäden bleiben sichtbar. Im Zweifel bleibt das Original: Beide Teile haben strenge Bedingungen.
// Kein Farbausgleich: gemessen machte er Fotos fast immer schlechter (docs/log/kamera.md).
import { N, judge, measure } from './check.js'
const toLin = Float32Array.from({ length: 256 }, (_, i) => i <= 10 ? i / 3294.6 : ((i / 255 + .055) / 1.055) ** 2.4)
const toS = v => v <= .0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - .055
export const SAFE = { dim: .3, target: .5, gain: 2.6, soft: .13, rest: .0004, odd: .004 }
const make = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c }

/** Wie stark aufhellen? 1 = gar nicht. Entscheidend sind die hellsten Stellen: Ein schwarzer Artikel allein macht ein Foto nicht dunkel. */
export function light({ px }) {
  const y = new Float32Array(N * N); for (let i = 0; i < N * N; i++) y[i] = .2126 * toLin[px[i * 4]] + .7152 * toLin[px[i * 4 + 1]] + .0722 * toLin[px[i * 4 + 2]]
  const top = y.sort()[Math.floor(.95 * N * N)]
  return top > SAFE.dim ? 1 : Math.min(SAFE.gain, SAFE.target * (1 - top) / Math.max(.01, top * (1 - SAFE.target)))
}
export function brighten(c, g) {
  const out = make(c.width, c.height), x = out.getContext('2d', { willReadFrequently: true }); x.drawImage(c, 0, 0)
  const T = Uint8ClampedArray.from(toLin, v => Math.round(255 * toS(g * v / (1 + (g - 1) * v)))) // Weiß bleibt Weiß, nichts frisst aus
  for (let y = 0; y < c.height; y += 256) { const d = x.getImageData(0, y, c.width, Math.min(256, c.height - y)), p = d.data; for (let i = 0; i < p.length; i++) if (i % 4 < 3) p[i] = T[p[i]]; x.putImageData(d, 0, y) }
  return out
}

/** Ist der Umriss so eindeutig, dass man danach ausschneiden darf? */
export function sure({ px, mask, ar }) {
  if (!mask) return false
  const { m, areas } = measure({ px, mask, ar }); if (!m.found || m.edges.some(v => v > .004)) return false
  let soft = 0, on = 0, rest = 0; for (let i = 0; i < N * N; i++) { if (mask[i] > .15 && mask[i] < .85) soft++; if (mask[i] > .5) on++; if (mask[i] > .3 && !areas.near[i]) rest++ }
  return soft / on < SAFE.soft && rest / N / N < SAFE.rest && m.oddMax < SAFE.odd
}
const box = (a, w, h, r) => { // gleitender Mittelwert
  const t = new Float32Array(w * h), o = new Float32Array(w * h), k = 2 * r + 1, cl = (v, m) => v < 0 ? 0 : v > m ? m : v
  for (let y = 0; y < h; y++) { let s = 0; for (let x = -r; x <= r; x++) s += a[y * w + cl(x, w - 1)]; for (let x = 0; x < w; x++) { t[y * w + x] = s / k; s += a[y * w + cl(x + r + 1, w - 1)] - a[y * w + cl(x - r, w - 1)] } }
  for (let x = 0; x < w; x++) { let s = 0; for (let y = -r; y <= r; y++) s += t[cl(y, h - 1) * w + x]; for (let y = 0; y < h; y++) { o[y * w + x] = s / k; s += t[cl(y + r + 1, h - 1) * w + x] - t[cl(y - r, h - 1) * w + x] } }
  return o
}
/** Zieht den groben Umriss an die echten Kanten im Foto heran (Guided Filter, He u. a.). */
export function edge(c, mask) {
  const k = Math.min(1, 800 / Math.max(c.width, c.height)), w = Math.round(c.width * k), h = Math.round(c.height * k), n = w * h, R = 10
  const s = make(w, h).getContext('2d', { willReadFrequently: true }); s.imageSmoothingQuality = 'high'; s.drawImage(c, 0, 0, w, h); const d = s.getImageData(0, 0, w, h).data
  const m = make(N, N), mx = m.getContext('2d'), md = mx.createImageData(N, N); for (let i = 0; i < N * N; i++) { md.data[i * 4] = mask[i] * 255; md.data[i * 4 + 3] = 255 } mx.putImageData(md, 0, 0); s.drawImage(m, 0, 0, w, h); const g = s.getImageData(0, 0, w, h).data
  const P = Float32Array.from({ length: n }, (_, i) => g[i * 4] / 255), I = [0, 1, 2].map(j => Float32Array.from({ length: n }, (_, i) => d[i * 4 + j] / 255)), mul = (a, b) => a.map((v, i) => v * b[i]), B = a => box(a, w, h, R)
  const mi = I.map(B), mp = B(P), ip = I.map(a => B(mul(a, P))), v = {}; for (const [a, b] of [[0, 0], [0, 1], [0, 2], [1, 1], [1, 2], [2, 2]]) v[`${a}${b}`] = B(mul(I[a], I[b]))
  const A = [0, 1, 2].map(() => new Float32Array(n)), b0 = new Float32Array(n), E = .001
  for (let i = 0; i < n; i++) {
    const [r, q, b] = [mi[0][i], mi[1][i], mi[2][i]], a = v['00'][i] - r * r + E, e = v['01'][i] - r * q, f = v['02'][i] - r * b, o = v['11'][i] - q * q + E, l = v['12'][i] - q * b, t = v['22'][i] - b * b + E, x = ip[0][i] - r * mp[i], y = ip[1][i] - q * mp[i], z = ip[2][i] - b * mp[i]
    const c0 = o * t - l * l, c1 = f * l - e * t, c2 = e * l - f * o, D = a * c0 + e * c1 + f * c2
    A[0][i] = (c0 * x + c1 * y + c2 * z) / D; A[1][i] = (c1 * x + (a * t - f * f) * y + (e * f - a * l) * z) / D; A[2][i] = (c2 * x + (e * f - a * l) * y + (a * o - e * e) * z) / D
    b0[i] = mp[i] - A[0][i] * r - A[1][i] * q - A[2][i] * b
  }
  const mA = A.map(B), mb = B(b0), out = s.createImageData(w, h)
  for (let i = 0; i < n; i++) { const q = mA[0][i] * I[0][i] + mA[1][i] * I[1][i] + mA[2][i] * I[2][i] + mb[i]; out.data[i * 4 + 3] = 255 * Math.max(0, Math.min(1, (q - .12) / .76)) }
  s.clearRect(0, 0, w, h); s.putImageData(out, 0, 0); return s.canvas
}
export function backdrop(c, alpha) {
  const top = make(c.width, c.height), t = top.getContext('2d'); t.drawImage(c, 0, 0); t.globalCompositeOperation = 'destination-in'; t.imageSmoothingQuality = 'high'; t.drawImage(alpha, 0, 0, c.width, c.height)
  const out = make(c.width, c.height), x = out.getContext('2d'); x.fillStyle = '#ece9e6'; x.fillRect(0, 0, c.width, c.height); x.drawImage(top, 0, 0); return out
}
const breath = () => new Promise(r => setTimeout(r, 30)) // damit die Anzeige zeichnen kann
/** look: aus look.js. step(n): 1 Artikel suchen, 2 bearbeiten, 3 mit dem Original vergleichen. Ergebnis { canvas } oder { why } mit dem Grund, beim Original zu bleiben. */
export async function improve(c, view, look, step) {
  step(1); const a = await look(c, c.width, c.height, !view.near), first = judge(measure(a), view).map(o => o.id)
  if (first.includes('dark') || first.includes('blur')) return { why: first.includes('dark') ? 'dark' : 'blur' }
  step(2); await breath()
  const g = light(a), cut = !view.near && sure(a); let out = c
  if (g > 1) out = brighten(c, g)
  if (g > 1) { // Sicherung: kein neuer Mangel, nicht unschärfer
    step(3); const b = { ...await look(out, c.width, c.height, false), mask: a.mask }, A = measure(a), B = measure(b)
    if (judge(B, view).some(o => !first.includes(o.id)) || B.m.sharp < A.m.sharp * .97) out = c
  }
  if (cut) { step(2); await breath(); out = backdrop(out, edge(c, a.mask)) }
  step(3); await breath()
  return out === c ? { why: !view.near && !cut ? 'unsure' : 'good' } : { canvas: out, light: g > 1, cut }
}
