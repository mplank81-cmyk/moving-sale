/** Kleine Rechenhilfen für das Rondell. */
export const mod = (k: number, n: number) => ((k % n) + n) % n

/** Fortlaufende Position, die Artikel i zeigt und möglichst nah bei `from` liegt. Ohne Ring immer innerhalb der Reihe. */
export function near(from: number, i: number, n: number, loop: boolean, now = mod(Math.round(from), n)) {
  if (!loop) return Math.round(from) - now + i
  const d = mod(i - now, n); return Math.round(from) + (d > n / 2 ? d - n : d)
}

/**
 * Erkennt gedrehte Kreise. Liefert den Winkel seit dem letzten Aufruf (im Uhrzeigersinn positiv), aber erst,
 * wenn der Zeiger deutlich mehr als eine Kurve gemacht hat. Gerade Wege und kleine Bögen ergeben 0.
 */
export function circleTurn(start = 3.6, step = 5) {
  let x = NaN, y = 0, dx = 0, dy = 0, sum = 0, t = 0, on = false
  return (px: number, py: number, now: number) => {
    if (now - t > 260) { sum = 0; on = false; dx = dy = 0; x = NaN }
    if (Number.isNaN(x)) { x = px; y = py; t = now; return 0 }
    const ax = px - x, ay = py - y; if (Math.hypot(ax, ay) < step) return 0
    const a = dx || dy ? Math.atan2(dx * ay - dy * ax, dx * ax + dy * ay) : 0
    x = px; y = py; dx = ax; dy = ay; t = now
    if (Math.abs(a) > 1.3 || (sum && Math.sign(a) !== Math.sign(sum) && Math.abs(a) > .25)) { sum = 0; on = false; return 0 }
    sum += a; if (!on && Math.abs(sum) > start) on = true
    return on ? a : 0
  }
}
