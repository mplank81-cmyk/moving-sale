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

export interface Sticker { canvas: HTMLCanvasElement; aspect: number; pad: number; hit: (u: number, v: number) => boolean }

export function makeSticker(img: HTMLImageElement, mode: 'cutout' | 'card', max = 440): Sticker {
  const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight))
  const w = Math.max(8, Math.round(img.naturalWidth * k)), h = Math.max(8, Math.round(img.naturalHeight * k))
  const r = Math.max(3, Math.round(Math.max(w, h) * (mode === 'card' ? .035 : .018)))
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
    canvas: c, aspect: c.width / c.height, pad: 2 / c.height,
    hit: (u, v) => {
      // Etwas Toleranz: Lücken in Leitern oder Fahrrädern zählen zum Artikel.
      const cx = Math.floor(u * N), cy = Math.floor((1 - v) * N), R = 4
      for (let y = Math.max(0, cy - R); y <= Math.min(N - 1, cy + R); y++) for (let x = Math.max(0, cx - R); x <= Math.min(N - 1, cx + R); x++) if (d[(y * N + x) * 4 + 3]! > 60) return true
      return false
    },
  }
}

/** Blaue Silhouette etwas größer als der Sticker, als Markierung hinter dem Foto. */
export function haloCanvas(src: HTMLCanvasElement): { canvas: HTMLCanvasElement; m: number } {
  const r = Math.max(5, Math.round(Math.max(src.width, src.height) * .017)), m = r + 1
  const s = document.createElement('canvas'); s.width = src.width; s.height = src.height
  const sg = s.getContext('2d')!
  sg.drawImage(src, 0, 0); sg.globalCompositeOperation = 'source-in'; sg.fillStyle = '#1f5fd6'; sg.fillRect(0, 0, s.width, s.height)
  const c = document.createElement('canvas'); c.width = src.width + 2 * m; c.height = src.height + 2 * m
  const g = c.getContext('2d')!
  for (let i = 0; i < 24; i++) { const a = i / 24 * Math.PI * 2; g.drawImage(s, m + Math.cos(a) * r, m + Math.sin(a) * r) }
  return { canvas: c, m }
}

export function noteCanvas(text: string): HTMLCanvasElement {
  const c = document.createElement('canvas'); c.width = c.height = 160
  const g = c.getContext('2d')!
  g.fillStyle = 'rgba(22,40,58,.22)'; g.fillRect(14, 16, 138, 138)
  g.fillStyle = '#ffe35c'; g.fillRect(8, 8, 138, 138)
  g.fillStyle = 'rgba(170,130,0,.16)'; g.fillRect(8, 8, 138, 24)
  g.fillStyle = '#16283a'; g.textAlign = 'center'; g.textBaseline = 'middle'
  let size = 60
  do { g.font = `700 ${size}px Kalam, cursive`; size -= 4 } while (g.measureText(text).width > 124 && size > 18)
  g.fillText(text, 77, 90)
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
