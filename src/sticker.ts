/* Zeichnet Fotos als "Sticker": das unveränderte Foto mit weißer Kontur. Die Kontur kennzeichnet Verkaufsware im Raum. */

const cache = new Map<string, Promise<HTMLImageElement>>()
export function loadImage(url: string): Promise<HTMLImageElement> {
  let p = cache.get(url)
  if (!p) {
    p = new Promise((res, rej) => {
      const i = new Image()
      i.decoding = 'async'
      i.onload = () => res(i)
      i.onerror = () => { cache.delete(url); rej(new Error('Photo failed to load')) }
      i.src = url
    })
    cache.set(url, p)
    if (cache.size > 240) cache.delete(cache.keys().next().value!)
  }
  return p
}

export interface Contact { x: number; y: number; w: number }
export interface Sticker { /** Aufstandspunkte, Rand rundherum in Pixeln. */ feet: Contact[]; m: number; canvas: HTMLCanvasElement; aspect: number; pad: number; hit: (u: number, v: number) => boolean }

export function makeSticker(img: HTMLImageElement, mode: 'cutout' | 'card', max = 440): Sticker {
  const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight))
  const w = Math.max(8, Math.round(img.naturalWidth * k)), h = Math.max(8, Math.round(img.naturalHeight * k))
  const r = Math.max(mode === 'card' ? 3 : 2, Math.round(Math.max(w, h) * (mode === 'card' ? .03 : .005)))
  const m = r + 2
  const c = document.createElement('canvas')
  c.width = w + 2 * m; c.height = h + 2 * m
  const g = c.getContext('2d', { willReadFrequently: true })!
  if (mode === 'card') {
    g.fillStyle = '#fff'
    g.beginPath(); g.roundRect(2, 2, c.width - 4, c.height - 4, r); g.fill()
  } else {
    const s = document.createElement('canvas')
    s.width = w; s.height = h
    const sg = s.getContext('2d')!
    sg.drawImage(img, 0, 0, w, h)
    sg.globalCompositeOperation = 'source-in'
    sg.fillStyle = '#fff'; sg.fillRect(0, 0, w, h)
    for (let i = 0; i < 24; i++) { const a = i / 24 * Math.PI * 2; g.drawImage(s, m + Math.cos(a) * r, m + Math.sin(a) * r) }
    g.drawImage(s, m, m); g.drawImage(s, m, m)
  }
  g.drawImage(img, m, m, w, h)
  // Grobe Trefferkarte: Klicks auf durchsichtige Ecken gehen durch.
  const N = 40, t = document.createElement('canvas')
  t.width = t.height = N
  const tg = t.getContext('2d', { willReadFrequently: true })!
  tg.drawImage(c, 0, 0, N, N)
  const d = tg.getImageData(0, 0, N, N).data
  return {
    canvas: c, aspect: c.width / c.height, feet: mode === 'card' ? [{ x: 0, y: 0, w: .9 }] : contacts(img), m: mode === 'card' ? 2 : m, pad: (mode === 'card' ? 2 : m) / c.height,
    hit: (u, v) => {
      // Etwas Toleranz: Lücken in Leitern oder Fahrrädern zählen zum Artikel.
      const cx = Math.floor(u * N), cy = Math.floor((1 - v) * N), R = 4
      for (let y = Math.max(0, cy - R); y <= Math.min(N - 1, cy + R); y++) for (let x = Math.max(0, cx - R); x <= Math.min(N - 1, cx + R); x++) if (d[(y * N + x) * 4 + 3]! > 60) return true
      return false
    },
  }
}

/** Wo der Gegenstand den Boden berührt: Räder, Beine, Füße. x von -.5 bis .5 der Breite, y als Anteil der Höhe über der Unterkante. */
function contacts(img: HTMLImageElement): Contact[] {
  const W = 72, H = Math.max(24, Math.min(160, Math.round(W * img.naturalHeight / img.naturalWidth))), c = document.createElement('canvas'); c.width = W; c.height = H
  const g = c.getContext('2d', { willReadFrequently: true })!; g.drawImage(img, 0, 0, W, H)
  const a = g.getImageData(0, 0, W, H).data, low = Array.from({ length: W }, (_, x) => { for (let y = H - 1; y >= 0; y--) if (a[(y * W + x) * 4 + 3]! > 128) return (H - 1 - y) / H; return 1 })
  const R = Math.round(W * .13), out: Contact[] = []
  // Tiefster Punkt in seiner Umgebung und nicht zu weit oben: Dort steht etwas auf.
  for (let x = 0; x < W; x++) {
    const y = low[x]!; if (y > .42 || low.slice(Math.max(0, x - R), x + R + 1).some(v => v < y - .004)) continue
    const l = out.at(-1), u = (x + .5) / W - .5
    if (l && u - (l.x + l.w / 2) < 2.5 / W) { l.w = u - (l.x - l.w / 2); l.x = u - l.w / 2 } else out.push({ x: u, y, w: 1 / W })
  }
  return out
}
/** Wo eine Halterung untergreift: zwei Punkte an der Unterkante des längsten freien, geraden Stücks, beim Fahrrad das Oberrohr. x von -.5 bis .5, y über der Bildmitte. */
export function grips(img: HTMLImageElement): { x: number; y: number }[] {
  const W = 140, H = Math.round(W * img.naturalHeight / img.naturalWidth), c = document.createElement('canvas'); c.width = W; c.height = H
  const g = c.getContext('2d', { willReadFrequently: true })!; g.drawImage(img, 0, 0, W, H)
  const a = g.getImageData(0, 0, W, H).data, full = (x: number, y: number) => a[(y * W + x) * 4 + 3]! > 128, gap = Math.round(H * .09)
  // Je Spalte die Unterkante des obersten Teils, wenn darunter Luft ist.
  const low = Array.from({ length: W }, (_, x) => { let y = 0; while (y < H && !full(x, y)) y++; while (y < H && full(x, y)) y++; for (let k = 0; k < gap; k++) if (y + k >= H || full(x, y + k)) return -9; return y })
  let from = 0, best = [0, 0]
  for (let x = Math.round(W * .2); x < W * .8; x++) { if (low[x]! < 0 || Math.abs(low[x]! - low[x - 1]!) > 1) from = x; if (low[x]! >= 0 && x - from > best[1]! - best[0]!) best = [from, x] }
  const [p, q] = best as [number, number]
  return q - p < W * .06 ? [] : [.25, .75].map(t => { const x = Math.round(p + (q - p) * t); return { x: (x + .5) / W - .5, y: .5 - low[x]! / H } })
}
/** Weicher Schatten auf der Wand dahinter, in der Form des Gegenstands. Rundherum ein Achtel Rand. */
export function castCanvas(img: HTMLImageElement): HTMLCanvasElement {
  const W = 256, H = Math.round(W * img.naturalHeight / img.naturalWidth), m = W / 8, c = document.createElement('canvas'); c.width = W + 2 * m; c.height = H + 2 * m
  const g = c.getContext('2d')!; g.shadowColor = 'rgba(38,32,34,.55)'; g.shadowBlur = 11; g.shadowOffsetX = 2000; g.drawImage(img, m - 2000, m, W, H); return c
}
/** Schatten in Bildkoordinaten des Fotos: Breite wie der Gegenstand plus Rand, Höhe von -.08 bis SHADE_TOP. */
export const SHADE_TOP = .5, SHADE_LOW = .08, SHADE_SIDE = .1
export function shadeCanvas(at: Contact[], ar: number): HTMLCanvasElement {
  const W = 256, H = Math.max(48, Math.round(W / (1 + 2 * SHADE_SIDE) / ar * (SHADE_TOP + SHADE_LOW))), c = document.createElement('canvas'); c.width = W; c.height = H
  const g = c.getContext('2d')!, sx = (x: number) => (x + .5 + SHADE_SIDE) / (1 + 2 * SHADE_SIDE) * W, sy = (y: number) => (SHADE_TOP - y) / (SHADE_TOP + SHADE_LOW) * H
  const spot = (x: number, y: number, rx: number, ry: number, k: number) => { g.save(); g.translate(sx(x), sy(y)); g.scale(rx * W, ry * W); const f = g.createRadialGradient(0, 0, 0, 0, 0, 1); f.addColorStop(0, `rgba(38,32,34,${k})`); f.addColorStop(.45, `rgba(38,32,34,${k * .55})`); f.addColorStop(1, 'rgba(38,32,34,0)'); g.fillStyle = f; g.fillRect(-1, -1, 2, 2); g.restore() }
  // Weicher Schatten von Aufstandspunkt zu Aufstandspunkt, darüber dunkler Kern direkt an der Berührung
  for (let i = 0; i + 1 < at.length; i++) { const p = at[i]!, q = at[i + 1]!; for (let t = 0; t <= 1; t += .125) spot(p.x + (q.x - p.x) * t, p.y + (q.y - p.y) * t, .15, .045, .1) }
  for (const p of at) { spot(p.x, p.y, Math.max(.11, p.w * .75), .05, .34); spot(p.x, p.y, Math.max(.05, p.w * .55), .02, .5) }
  return c
}

/** Weitere Zeilen nach \n: Zahl der Angebote, Countdown. */
export function noteCanvas(text: string): HTMLCanvasElement {
  const c = document.createElement('canvas'); c.width = c.height = 160
  const g = c.getContext('2d')!
  g.fillStyle = 'rgba(22,40,58,.22)'; g.fillRect(14, 16, 138, 138)
  g.fillStyle = '#ffe35c'; g.fillRect(8, 8, 138, 138)
  g.fillStyle = 'rgba(170,130,0,.16)'; g.fillRect(8, 8, 138, 24)
  g.fillStyle = '#16283a'; g.textAlign = 'center'; g.textBaseline = 'middle'
  const write = (t: string, y: number, max: number) => { let size = max; do { g.font = `700 ${size}px Kalam, cursive`; size -= 2 } while (g.measureText(t).width > 126 && size > 16); g.fillText(t, 77, y) }
  const [a, b, c3] = text.split('\n') as [string, string?, string?]
  if (c3) { write(a, 54, 44); write(b!, 88, 24); write(c3, 122, 42) } else if (!b) write(a, 90, 60); else { const timer = /^\d+:\d\d$/.test(b); write(a, timer ? 58 : 78, timer ? (a.startsWith('$') ? 46 : 34) : 54); write(b, timer ? 106 : 124, timer ? (a.startsWith('$') ? 44 : 54) : 30) }
  return c
}
/** Gelbes Preisschild wie beim Garagenverkauf: Was eins trägt, ist zu haben. */
export function priceCanvas(text: string): HTMLCanvasElement {
  const c = document.createElement('canvas'), g = c.getContext('2d')!, font = '700 46px "Figtree Variable", sans-serif'
  g.font = font; c.width = Math.ceil(g.measureText(text).width) + 74; c.height = 76
  g.beginPath(); g.moveTo(26, 4); g.lineTo(c.width - 12, 4); g.quadraticCurveTo(c.width - 4, 4, c.width - 4, 12); g.lineTo(c.width - 4, 64); g.quadraticCurveTo(c.width - 4, 72, c.width - 12, 72); g.lineTo(26, 72); g.lineTo(4, 38); g.closePath()
  g.fillStyle = '#ffe35c'; g.fill(); g.lineWidth = 4; g.strokeStyle = '#16283a'; g.stroke()
  g.beginPath(); g.arc(28, 38, 6, 0, 7); g.fillStyle = '#16283a'; g.fill()
  g.font = font; g.textBaseline = 'middle'; g.fillText(text, 46, 40)
  return c
}
/** Hinweis über einem Schrank, der sich öffnen lässt: Text und Pfeil nach unten. */
export function openCanvas(text: string): HTMLCanvasElement {
  const c = document.createElement('canvas'), g = c.getContext('2d')!, font = '700 40px "Figtree Variable", sans-serif'
  g.font = font; c.width = Math.ceil(g.measureText(text).width) + 56; c.height = 104; const m = c.width / 2
  g.fillStyle = '#1f5fd6'; g.strokeStyle = '#fff'; g.lineWidth = 6; g.beginPath(); g.roundRect(4, 4, c.width - 8, 68, 34); g.stroke(); g.fill()
  g.beginPath(); g.moveTo(m - 24, 68); g.lineTo(m + 24, 68); g.lineTo(m, 98); g.closePath(); g.fill()
  g.fillStyle = '#fff'; g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, m, 40)
  return c
}
export function badgeCanvas(item: string, color: string): HTMLCanvasElement {
  const c = document.createElement('canvas'); c.width = c.height = 160
  const g = c.getContext('2d')!
  g.fillStyle = '#fff'; g.beginPath(); g.arc(80, 80, 76, 0, 7); g.fill()
  g.fillStyle = color; g.beginPath(); g.arc(80, 80, 68, 0, 7); g.fill()
  g.fillStyle = '#fff'; g.font = '700 34px "Figtree Variable", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'
  g.fillText(item, 80, 82)
  return c
}
