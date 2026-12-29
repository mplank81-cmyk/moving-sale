// Alle Prüfungen. measure() misst, judge() entscheidet. Die Seite und tests/messen.mjs benutzen genau diese Datei.
// px: RGBA, 320 x 320 (Bild auf ein Quadrat gestaucht). mask: 0..1, 320 x 320, oder null. fine: ImageData, lange Seite 1000.
export const N = 320

const blobs = on => { // zusammenhängende Flächen
  const id = new Int32Array(N * N), out = [], st = []
  for (let s = 0; s < N * N; s++) if (on[s] && !id[s]) {
    const b = { id: out.length + 1, n: 0, x0: N, y0: N, x1: 0, y1: 0, sx: 0, sy: 0 }
    st.push(s); id[s] = b.id
    while (st.length) {
      const p = st.pop(), x = p % N, y = (p / N) | 0
      b.n++; b.sx += x; b.sy += y
      if (x < b.x0) b.x0 = x; if (x > b.x1) b.x1 = x; if (y < b.y0) b.y0 = y; if (y > b.y1) b.y1 = y
      if (x && on[p - 1] && !id[p - 1]) { id[p - 1] = b.id; st.push(p - 1) }
      if (x < N - 1 && on[p + 1] && !id[p + 1]) { id[p + 1] = b.id; st.push(p + 1) }
      if (y && on[p - N] && !id[p - N]) { id[p - N] = b.id; st.push(p - N) }
      if (y < N - 1 && on[p + N] && !id[p + N]) { id[p + N] = b.id; st.push(p + N) }
    }
    out.push(b)
  }
  return { id, list: out }
}
const grow = (on, r) => { // Fläche um r Punkte vergrößern
  const a = new Uint8Array(N * N), b = new Uint8Array(N * N)
  for (let y = 0; y < N; y++) for (let x = 0, last = -99; x < N + r; x++) { if (x < N && on[y * N + x]) last = x; if (x >= r && x - last <= 2 * r) a[y * N + x - r] = 1 }
  for (let x = 0; x < N; x++) for (let y = 0, last = -99; y < N + r; y++) { if (y < N && a[y * N + x]) last = y; if (y >= r && y - last <= 2 * r) b[(y - r) * N + x] = 1 }
  return b
}
const q = (arr, p) => { if (!arr.length) return 0; const s = Float32Array.from(arr).sort(); return s[Math.min(s.length - 1, Math.floor(p * s.length))] }
const lin = Float32Array.from({ length: 256 }, (_, i) => i <= 10 ? i / 3294.6 : ((i / 255 + .055) / 1.055) ** 2.4)
const lab = px => {
  const L = new Float32Array(N * N), A = new Float32Array(N * N), B = new Float32Array(N * N)
  for (let i = 0; i < N * N; i++) {
    const r = lin[px[i * 4]], g = lin[px[i * 4 + 1]], b = lin[px[i * 4 + 2]]
    const x = Math.cbrt((.4124 * r + .3576 * g + .1805 * b) / .9505), y = Math.cbrt(.2126 * r + .7152 * g + .0722 * b), z = Math.cbrt((.0193 * r + .1192 * g + .9505 * b) / 1.089)
    L[i] = Math.max(0, 116 * y - 16); A[i] = 500 * (x - y); B[i] = 200 * (y - z)
  }
  return { L, A, B }
}

/** Schärfe: Wie viel steiler sind die kräftigsten Kanten als nach zusätzlichem Weichzeichnen? Scharf um 2, unscharf nahe 1. */
export function sharpness(img, box = [0, 0, 1, 1]) {
  const { data, width: w, height: h } = img, g = new Float32Array(w * h), b = new Float32Array(w * h), t = new Float32Array(w * h)
  for (let i = 0; i < w * h; i++) g[i] = .3 * data[i * 4] + .59 * data[i * 4 + 1] + .11 * data[i * 4 + 2]
  for (let y = 0; y < h; y++) for (let x = 2; x < w - 2; x++) { const i = y * w + x; t[i] = (g[i - 2] + g[i - 1] + g[i] + g[i + 1] + g[i + 2]) / 5 }
  for (let y = 2; y < h - 2; y++) for (let x = 2; x < w - 2; x++) { const i = y * w + x; b[i] = (t[i - 2 * w] + t[i - w] + t[i] + t[i + w] + t[i + 2 * w]) / 5 }
  const x0 = Math.max(4, Math.floor(box[0] * w)), x1 = Math.min(w - 4, Math.ceil(box[2] * w)), y0 = Math.max(4, Math.floor(box[1] * h)), y1 = Math.min(h - 4, Math.ceil(box[3] * h))
  // Waagerecht und senkrecht getrennt, die schlechtere Richtung zählt: Verwackeln verwischt meist nur eine
  const dir = s => {
    const gb = [], at = []
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const i = y * w + x; gb.push(Math.abs(b[i + s] - b[i - s])); at.push(i) }
    const cut = q(gb, .98); let a = 0, c = 0
    for (let k = 0; k < gb.length; k++) if (gb[k] >= cut) { const i = at[k]; a += Math.abs(g[i + s] - g[i - s]); c += gb[k] }
    return [c ? a / c : 0, cut]
  }
  const X = dir(1), Y = dir(w), ok = [X, Y].filter(d => d[1] > 6)
  return { ratio: ok.length ? Math.min(...ok.map(d => d[0])) : 0, edge: Math.max(X[1], Y[1]) } // edge: gibt es überhaupt kräftige Kanten?
}

export function measure({ px, mask, fine, ar = 1 }) {
  const { L, A, B } = lab(px), m = { ar }, areas = {}
  m.p50 = q(L, .5); m.p90 = q(L, .9)
  let main = null, on = null
  if (mask) {
    on = Uint8Array.from(mask, v => v > .5 ? 1 : 0)
    const { id, list } = blobs(on)
    const mid = b => 1 - .8 * Math.hypot(b.sx / b.n / N - .5, b.sy / b.n / N - .5)
    main = list.sort((a, b) => b.n * mid(b) - a.n * mid(a))[0]
    if (main && main.n > .004 * N * N) {
      const obj = Uint8Array.from(id, v => v === main.id ? 1 : 0), cover = grow(obj, 7)
      areas.item = on; areas.near = cover
      m.area = main.n / N / N; m.box = [main.x0 / N, main.y0 / N, (main.x1 + 1) / N, (main.y1 + 1) / N]
      // Abgeschnitten: Anteil jeder Bildkante, den der Artikel berührt (links, oben, rechts, unten)
      const e = [0, 0, 0, 0]
      for (let k = 0; k < N; k++) { e[0] += obj[k * N + 1] | obj[k * N + 2]; e[1] += obj[N + k] | obj[2 * N + k]; e[2] += obj[k * N + N - 2] | obj[k * N + N - 3]; e[3] += obj[(N - 2) * N + k] | obj[(N - 3) * N + k] }
      m.edges = e.map(v => v / N)
      // Weitere Flächen neben dem Artikel, die das Modell auch für wichtig hält
      const more = list.filter(b => b !== main && b.n > .0015 * N * N)
      m.more = more.reduce((s, b) => Math.max(s, b.n / N / N), 0)
      // Auffälliges im Hintergrund: Farben, die nicht zu den großen Hintergrundflächen passen
      const bg = []; for (let i = 0; i < N * N; i++) if (!cover[i] && !on[i]) bg.push(i)
      m.bg = bg.length / N / N
      const odd = new Uint8Array(N * N)
      if (m.bg > .05) {
        const step = Math.max(1, Math.floor(bg.length / 3000)), s = bg.filter((_, k) => k % step === 0).sort((a, b) => L[a] - L[b])
        let C = [.1, .37, .63, .9].map(p => { const i = s[Math.floor(p * (s.length - 1))]; return [L[i], A[i], B[i], 0] })
        const near = i => { let best = 0, d = 1e9; C.forEach((c, k) => { const e = Math.hypot(L[i] - c[0], A[i] - c[1], B[i] - c[2]); if (e < d) { d = e; best = k } }); return [best, d] }
        for (let r = 0; r < 8; r++) { const S = C.map(() => [0, 0, 0, 0]); for (const i of s) { const k = near(i)[0]; S[k][0] += L[i]; S[k][1] += A[i]; S[k][2] += B[i]; S[k][3]++ } C = S.map((v, k) => v[3] ? [v[0] / v[3], v[1] / v[3], v[2] / v[3], v[3] / s.length] : C[k]) }
        C = C.filter(c => c[3] > .18)
        // Schatten zählen nicht: dunkler werden kostet wenig, eine andere Farbe viel
        for (const i of bg) { let d = 1e9; for (const c of C) { const l = L[i] - c[0]; d = Math.min(d, Math.hypot(l < 0 ? l * .45 : l * .8, 1.3 * (A[i] - c[1]), 1.3 * (B[i] - c[2]))) } if (d > 24) odd[i] = 1 }
      }
      const odds = blobs(odd), big = odds.list.filter(b => b.n > .004 * N * N && b.n / ((b.x1 - b.x0 + 1) * (b.y1 - b.y0 + 1)) > .25)
      m.odd = big.reduce((s, b) => s + b.n / N / N, 0); m.oddMax = big.reduce((s, b) => Math.max(s, b.n / N / N), 0)
      const keepM = new Set(more.map(b => b.id)), keepO = new Set(big.map(b => b.id))
      areas.extra = Uint8Array.from(id, (v, i) => keepM.has(v) || keepO.has(odds.id[i]) ? 1 : 0)
      // Viereck für Schachteln und Bücher: laufen die Seiten zusammen, steht es schief?
      const P = [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([a, b]) => { let best = 1e9, p = null; for (let y = main.y0; y <= main.y1; y++) for (let x = main.x0; x <= main.x1; x++) if (obj[y * N + x]) { const v = a * x * ar + b * y; if (v < best) { best = v; p = [x * ar, y] } } return p })
      const len = (a, b) => Math.hypot(P[a][0] - P[b][0], P[a][1] - P[b][1])
      let sq = 0; P.forEach((p, k) => { const n = P[(k + 1) % 4]; sq += p[0] * n[1] - n[0] * p[1] })
      const r = (a, b) => Math.max(a, b) / Math.max(1, Math.min(a, b))
      m.fill = main.n * ar / Math.max(1, Math.abs(sq) / 2); m.skew = Math.max(r(len(0, 1), len(3, 2)), r(len(0, 3), len(1, 2)))
      m.turn = Math.abs(Math.atan2(P[1][1] - P[0][1] + P[2][1] - P[3][1], P[1][0] - P[0][0] + P[2][0] - P[3][0]) * 57.3)
    } else main = null
  }
  m.found = mask ? !!main : null
  // Ausgefressene Glanzstellen: weiße Flecken mit weichem Rand auf dem Artikel
  const hot = new Uint8Array(N * N), where = main ? grow(on, 2) : null
  for (let i = 0; i < N * N; i++) if (Math.min(px[i * 4], px[i * 4 + 1], px[i * 4 + 2]) >= 247 && (!where || where[i])) hot[i] = 1
  const H = blobs(hot), base = main ? main.n : N * N; m.hot = []
  areas.glare = new Uint8Array(N * N)
  for (const b of H.list) {
    if (b.n < Math.max(12, .0015 * base)) continue
    const x0 = Math.max(0, b.x0 - 12), y0 = Math.max(0, b.y0 - 12), x1 = Math.min(N - 1, b.x1 + 12), y1 = Math.min(N - 1, b.y1 + 12)
    const one = new Uint8Array(N * N); for (let y = b.y0; y <= b.y1; y++) for (let x = b.x0; x <= b.x1; x++) if (H.id[y * N + x] === b.id) one[y * N + x] = 1
    const g2 = grow(one, 2), g5 = grow(one, 5), g9 = grow(one, 9); let a = 0, an = 0, c = 0, cn = 0, off = 0
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const i = y * N + x; if (g2[i] && !one[i]) { a += L[i]; an++ } if (g9[i] && !g5[i]) { c += L[i]; cn++; if (where && !where[i]) off++ } }
    const near = a / Math.max(1, an), far = c / Math.max(1, cn)
    m.hot.push({ n: b.n / base, near, far, off: off / Math.max(1, cn), id: b.id })
  }
  m.hot.sort((a, b) => b.n - a.n)
  m.glareIds = H.id
  if (fine) { const s = sharpness(fine, m.box || [.15, .15, .85, .85]); m.sharp = s.ratio; m.edge = s.edge }
  return { m, areas }
}

export const LIMIT = { sharp: 1.12, edge: 6, dark: 45, cut: .02, small: .3, more: .006, odd: .03, skew: 1.13, turn: 7, hot: .004, hotBox: .002, hotFar: 88, hotSoft: .35 }
/** Nur das ist sicher genug für Rot. Alles andere ist ein gelber Tipp, das Foto gilt trotzdem als gut. */
export const SURE = ['dark', 'blur', 'cut']
/** Reihenfolge = Wichtigkeit. Die Seite zeigt immer nur den ersten Punkt groß. */
export function judge({ m, areas }, { near = false, box = false } = {}, T = LIMIT) {
  const out = [], add = (id, area) => out.push({ id, area })
  if (m.p90 < T.dark) add('dark')
  if (m.sharp != null && m.edge > T.edge && m.sharp < T.sharp) add('blur')
  if (!near && m.found === false) add('none')
  if (!near && m.found) {
    const sides = m.edges.map(v => v > T.cut)
    if (sides.some(Boolean)) add('cut', sides)
    else if (Math.max(m.box[2] - m.box[0], m.box[3] - m.box[1]) < T.small) add('small')
  }
  const hot = m.hot.filter(b => b.n > (box ? T.hotBox : T.hot) && b.far < T.hotFar && b.off < .4 && (b.near - b.far) / (100 - b.far) > T.hotSoft)
  if (hot.length) { const s = new Set(hot.map(b => b.id)); add('glare', Uint8Array.from(m.glareIds, v => s.has(v) ? 1 : 0)) }
  if (!near && m.found) {
    if (m.more > T.more || m.oddMax > T.odd) add('extra', areas.extra)
    if (box && m.fill > .93 && m.fill < 1.08 && !out.some(o => o.id === 'cut')) { if (m.skew > T.skew) add('skew'); else if (m.turn > T.turn) add('turn') }
  }
  out.sort((a, b) => SURE.includes(b.id) - SURE.includes(a.id))
  return out
}
