import type { Kit } from './decor'

/**
 * Einfache 3D-Modelle der großen und frei stehenden Artikel, aus Grundkörpern und nach den Fotos gebaut.
 * Maße in Metern. Ursprung: Mitte der Standfläche auf dem Boden. Die Vorderseite zeigt nach +z.
 * Ein Modell zeigt nur, was zum Artikel gehört, und nie einen besseren Zustand als das Foto.
 */
export interface Model { w: number; d: number; h: number; /** Steht frei im Raum, man geht darum herum. Alles andere hat eine Rückseite und steht gerade vor einer Wand. */ free?: boolean; /** Liegt flach, die Höhe am Artikel meint dann die Länge. */ lies?: boolean; /** Unterkante des sichtbaren Artikels über dem Boden, wenn er an der Wand hängt (Halterung nicht mitgerechnet). Dort sitzt das Preisschild. */ base?: number; /** Höhe der Fläche, auf der etwas liegen kann, wenn sie unter der Gesamthöhe liegt: beim Bett die Matratze. */ seat?: number; build(k: Kit): void }

const BLACK = '#2a2c2f', STEEL = '#b9bec3'
type P3 = readonly [number, number, number]

/** Rad mit Achse quer (x). */
function wheel(k: Kit, x: number, z: number, r: number, t = .05, tire = '#26282b', hub = STEEL) {
  k.cyl(r, r, t, x, r, z, tire, 0, Math.PI / 2, 20); k.cyl(r * .55, r * .55, t + .008, x, r, z, hub, 0, Math.PI / 2, 14)
}

function fluted(k: Kit, h: number, n: number) {
  const c = '#cdc2b4', f = '#d6ccbf', step = (h - .08) / n
  k.box(.8, h, .375, 0, 0, -.0125, c, .004)
  for (let i = 0; i < n; i++) {
    const y = .05 + i * step; k.box(.75, step - .012, .012, 0, y, .18, f, .002)
    for (let x = -.35; x <= .351; x += .035) k.box(.016, step - .016, .008, x, y + .002, .187, '#dfd6ca', .003)
    k.box(.1, .012, .014, 0, y + step - .022, .193, '#c8a24a', .003)
  }
}

/** Fahrrad von der Seite an einer Holzwand mit zwei Armen (Wand und Arme sind Kulisse). Vorderrad links. */
function bikeOnWall(k: Kit, o: { frame: string; drop?: boolean; fender?: boolean; line?: string; bag?: boolean; cages?: boolean; ends?: boolean; tyre?: number }) {
  const H = .9, g = o.frame, blk = '#232528', R: P3 = [.5, H, 0], F: P3 = [-.53, H, 0], BB: P3 = [.07, H - .07, 0], S: P3 = [.22, H + .42, 0], HT: P3 = [-.38, H + .46, 0], HB: P3 = [-.42, H + .33, 0], t = o.tyre ?? .021
  for (let i = 0; i < 6; i++) k.box(1.9, .193, .02, 0, .46 + i * .2, -.238, ['#dcc6a2', '#d3bb95', '#d8c19b'][i * 2 % 3]!, .004)
  for (const x of [-.2, .1]) { const y = H + .435 - (x + .38) / .6 * .04; k.box(.03, .03, .3, x, y - .05, -.09, '#4a5560', .006); k.box(.05, .16, .016, x, y - .16, -.222, '#4a5560', .004) }
  for (const [x] of [R, F]) { k.torus(.335, t, x, H, 0, blk); k.torus(.31, .01, x, H, 0, '#2f3236'); k.cyl(.02, .02, .09, x, H, 0, '#8d9399', Math.PI / 2)
    for (let i = 0; i < 8; i++) { const a = i * Math.PI / 8; k.rod([x + Math.cos(a) * .31, H + Math.sin(a) * .31, 0], [x - Math.cos(a) * .31, H - Math.sin(a) * .31, 0], .002, '#9aa0a5', 4) } }
  k.rod(BB, S, .017, g); k.rod(S, HT, .017, g); k.rod(BB, HB, .022, g, 8); k.rod(HB, HT, .021, g); k.rod(BB, R, .012, g); k.rod(S, R, .01, g); k.rod(HB, F, .014, o.line ? blk : g)
  if (o.line) { k.rod([BB[0] - .1, BB[1] + .08, .024], [HB[0] + .12, HB[1] - .1, .024], .006, o.line, 4); k.rod([S[0] - .1, S[1] + .008, .019], [HT[0] + .12, HT[1] - .006, .019], .005, o.line, 4) }
  k.rod(S, [.25, H + .57, 0], .012, blk); k.box(.25, .03, .13, .27, H + .565, 0, blk, .014)
  if (o.bag) k.box(.14, .07, .08, .33, H + .49, 0, blk, .02)
  if (o.cages) { k.box(.02, .16, .07, -.12, H + .12, 0, blk, 0, 0, .75); k.box(.02, .15, .07, .15, H + .12, 0, blk, 0, 0, -.3) }
  k.rod(HT, [-.48, H + .5, 0], .013, blk); k.rod([-.48, H + .5, -.2], [-.48, H + .5, .2], .012, o.drop ? blk : '#8d9399')
  if (o.drop) for (const z of [-.2, .2]) k.tube([[-.48, H + .5, z], [-.58, H + .5, z], [-.62, H + .43, z], [-.57, H + .36, z], [-.5, H + .36, z]], .012, blk)
  else for (const z of [-.25, .25]) { k.rod([-.48, H + .5, z * .8], [-.48, H + .5, z], .016, blk, 6); if (o.ends) k.rod([-.48, H + .5, z], [-.6, H + .56, z], .011, '#8d9399', 5) }
  k.cyl(.09, .09, .008, BB[0], BB[1], .05, blk, Math.PI / 2); k.rod([BB[0], BB[1], .06], [BB[0] + .12, BB[1] - .12, .07], .009, blk); k.rod([BB[0], BB[1], -.06], [BB[0] - .12, BB[1] + .12, -.07], .009, blk)
  k.cyl(.05, .05, .03, R[0], H, .03, '#55595e', Math.PI / 2)
  if (o.fender) k.torus(.375, .016, R[0], H, 0, blk, 0, 0, 1.9, .5)
}

/** Punkte auf einer liegenden Ellipse in der Höhe y, für ovale Ringe. */
function E(a: number, b: number, y: number, z: number, n = 14): [number, number, number][] { return Array.from({ length: n }, (_, i) => [Math.cos(i / n * Math.PI * 2) * a, y, z + Math.sin(i / n * Math.PI * 2) * b]) }

export const MODELS: Record<string, Model> = {
  /** 161: schwarze Heißluftfritteuse, zwei Körbe übereinander mit hellen Griffen, Bedienleiste rechts. */
  ninja: { w: 0.29, d: 0.49, h: 0.38, build(k) {
    k.box(.28, .385, .47, 0, 0, 0, BLACK, .035)
    for (const y of [.03, .2]) {
      k.box(.185, .16, .02, -.035, y, .232, '#35383c', .018)
      for (const a of [.035, .125]) k.rod([-.085, y + a, .24], [-.085, y + a, .292], .011, '#1d1e20')
      k.box(.03, .135, .026, -.085, y + .0125, .298, '#e9e5da', .012)
    }
    k.box(.062, .34, .012, .098, .022, .232, '#141517', .006)
    k.box(.042, .04, .004, .098, .285, .238, '#4a5c72', .003)
    for (const [y, c] of [[.245, '#c9ccd0'], [.215, '#c9ccd0'], [.17, '#8e9297'], [.14, '#8e9297'], [.11, '#8e9297'], [.07, '#c9ccd0']] as const) k.cyl(.009, .009, .004, .098, y, .239, c, Math.PI / 2, 0, 10)
    k.box(.07, .003, .016, -.03, .384, .19, '#8d9196', 0)
    for (const y of [.06, .23]) k.box(.004, .09, .06, .14, y, -.05, '#18191b', 0)
    k.scale(0.29 / 0.28, 0.38 / 0.385, 0.49 / 0.47)
  } },

  /** 105: Kinderwagen in Jeansblau mit Verdeck, Schiebebügel mit Schaumgriff, Bügel vorn, Korb unten, vier Räder. */
  stroller: { w: 0.54, d: 0.98, h: 1.1, free: true, build(k) {
    const denim = '#5d6d85', dark = '#46546a', pipe = '#d6d1c2'
    for (const s of [-1, 1]) {
      wheel(k, s * .26, -.3, .14); wheel(k, s * .22, .36, .1)
      k.rod([s * .2, .1, .36], [s * .25, 1.03, -.46], .013, BLACK); k.rod([s * .25, .14, -.3], [s * .235, .55, -.03], .013, BLACK)
      k.rod([s * .2, .62, .2], [s * .22, .5, .04], .012, BLACK)
    }
    k.rod([-.26, .14, -.3], [.26, .14, -.3], .012, BLACK); k.rod([-.22, .1, .36], [.22, .1, .36], .012, BLACK)
    k.rod([-.25, 1.03, -.46], [.25, 1.03, -.46], .022, '#74787e', 10)
    // Korb, Sitz, Rückenlehne, Beinstütze, Fußbrett
    k.box(.36, .13, .42, 0, .2, -.06, '#3a4352', .03)
    k.box(.38, .1, .34, 0, .42, .06, denim, .03); k.box(.36, .46, .07, 0, .46, -.17, denim, .03, 0, 0, -.3)
    k.box(.34, .28, .05, 0, .2, .29, dark, .02, 0, 0, .4); k.box(.34, .025, .14, 0, .15, .41, BLACK, .01)
    for (const s of [-1, 1]) k.box(.03, .2, .3, s * .19, .44, .05, dark, .012)
    // Verdeck: außen Stoff, innen dunkel, heller Keder an der Kante
    k.hood(.27, 0, .78, -.12, dark, '#2c3545', -.5, .9, 1, 1.05)
    k.torus(.245, .009, 0, .78, -.12, pipe, -.5, 0, Math.PI); k.box(.4, .3, .03, 0, .5, -.3, dark, .012, 0, 0, -.3)
    // Bügel vor dem Sitz
    k.tube([[-.2, .56, .1], [-.2, .63, .22], [0, .64, .25], [.2, .63, .22], [.2, .56, .1]], .014, BLACK)
    k.scale(0.54 / 0.58, 1.1 / 1.09, 0.98 / 0.98)
  } },

  /** 140: Sideboard mit geriffelter Front in Taupe, drei Türen, schwarze Metallfüße. */
  sideboard: { w: 1.57, d: .4, h: .74, build(k) {
    const body = '#9d9080', rib = '#b5a897', W = 1.57
    k.box(W, .57, .385, 0, .15, -.005, body, .004); k.box(W + .01, .022, .4, 0, .718, 0, '#ada091', .004)
    const n = 63, step = (W - .02) / n
    for (let i = 0; i < n; i++) { if (i === 21 || i === 42) continue; k.box(step * .55, .55, .012, -W / 2 + .01 + (i + .5) * step, .16, .192, rib, 0) }
    for (const x of [-W / 2 + .07, W / 2 - .07]) for (const z of [-.15, .15]) k.box(.022, .15, .022, x, 0, z, '#1f2022', 0)
  } },

  /** 113: weißes Würfelregal, 2 breit und 4 hoch, offen und leer. */
  cubeshelf: { w: .77, d: .39, h: 1.47, build(k) {
    const c = '#f6f6f2', in_ = '#e6e8e4', W = .77, H = 1.47, D = .39, T = .038
    for (const s of [-1, 1]) k.box(T, H, D, s * (W - T) / 2, 0, 0, c, .003)
    for (const y of [0, H - T]) k.box(W - 2 * T, T, D, 0, y, 0, c, .003)
    k.box(.016, H - 2 * T, D - .004, 0, T, 0, in_, 0)
    for (let i = 1; i < 4; i++) k.box(W - 2 * T, .016, D - .004, 0, T + i * (H - 2 * T) / 4 - .008, 0, in_, 0)
  } },

  /** 171: runder Seilkorb in Creme mit Bärengesicht und zwei Ohren. */
  basket: { w: .3, d: .3, h: .32, free: true, build(k) {
    const rope = '#ece3cf', line = '#e2d8c2'
    k.lathe([[0, 0], [.125, 0], [.15, .28], [.138, .28], [.116, .022], [0, .022]], 0, 0, 0, rope, 32)
    for (let i = 1; i < 13; i++) { const y = i * .0215; k.torus(.125 + .025 * y / .28, .0018, 0, y, 0, line, Math.PI / 2) }
    for (const s of [-1, 1]) { k.cyl(.04, .04, .016, s * .075, .282, .122, rope, Math.PI / 2, 0, 18); k.cyl(.022, .022, .018, s * .075, .284, .123, line, Math.PI / 2, 0, 14) }
    k.cyl(.03, .03, .004, 0, .1, .1345, '#b38d62', Math.PI / 2 - .09, 0, 18); k.ball(.007, 0, .108, .138, '#2f2a26')
    for (const s of [-1, 1]) k.torus(.014, .0028, s * .055, .135, .1255, '#2f2a26', 0, s * .4, Math.PI, Math.PI)
  } },

  /** 101: künstlicher Christbaum mit Lichterkette und Ständer, ohne Schmuck. */
  tree: { w: 1, d: 1, h: 2.1, free: true, build(k) {
    for (const a of [0, Math.PI / 2]) k.box(.52, .025, .045, 0, 0, 0, '#2b4a36', .005, a)
    k.cyl(.025, .03, .4, 0, .2, 0, '#5a4632')
    const n = 8; for (let i = 0; i < n; i++) { const t = i / (n - 1), y = .3 + t * 1.5, r = .5 - t * .38, h = .42 - t * .12; k.cyl(r * .2, r, h, 0, y + h / 2, 0, i % 2 ? '#2f6b47' : '#3a7a52', 0, 0, 11) }
    k.cyl(.001, .09, .25, 0, 1.975, 0, '#3a7a52', 0, 0, 8)
    for (let i = 0; i < 46; i++) { const t = (i + .5) / 46, y = .36 + t * 1.6, r = (.5 * (2.1 - y) / 1.8 + .03) * .93, a = i * 2.4; k.ball(.014, Math.cos(a) * r, y, Math.sin(a) * r, '#fff0b8', 1, 1, 1, 0) }
  } },

  /** 102: E-Gravelbike in Pistaziengrün mit Rennlenker und hinterem Schutzblech, hängt an einer Wandhalterung (Holzwand und Arme gehören nicht dazu). */
  ebike: { w: 1.9, d: .5, h: 1.66, base: 0.55, build(k) {
    const H = .9, g = '#b7d2ae', blk = '#232528', R: P3 = [.5, H, 0], F: P3 = [-.53, H, 0], BB: P3 = [.07, H - .07, 0], S: P3 = [.22, H + .42, 0], HT: P3 = [-.38, H + .46, 0], HB: P3 = [-.42, H + .33, 0]
    // Holzwand und zwei Arme, in den ruhigen Farben der Kulisse
    for (let i = 0; i < 6; i++) k.box(1.9, .193, .02, 0, .46 + i * .2, -.238, ['#dcc6a2', '#d3bb95', '#d8c19b'][i * 2 % 3]!, .004)
    for (const x of [-.2, .1]) { const y = H + .435 - (x + .38) / .6 * .04; k.box(.03, .03, .3, x, y - .05, -.09, '#4a5560', .006); k.box(.05, .16, .016, x, y - .16, -.222, '#4a5560', .004) }
    for (const [x] of [R, F]) { k.torus(.335, .021, x, H, 0, blk); k.torus(.31, .008, x, H, 0, '#3d4044'); k.cyl(.02, .02, .09, x, H, 0, '#8d9399', Math.PI / 2); k.cyl(.08, .08, .004, x, H, -.035, STEEL, Math.PI / 2, 0, 16)
      for (let i = 0; i < 8; i++) { const a = i * Math.PI / 8; k.rod([x + Math.cos(a) * .31, H + Math.sin(a) * .31, 0], [x - Math.cos(a) * .31, H - Math.sin(a) * .31, 0], .002, '#9aa0a5', 4) } }
    k.rod(BB, S, .017, g); k.rod(S, HT, .016, g); k.rod(BB, HB, .03, g, 10); k.rod(HB, HT, .021, g); k.rod(BB, R, .012, g); k.rod(S, R, .01, g); k.rod(HB, F, .014, g)
    k.rod(S, [.25, H + .57, 0], .012, blk); k.box(.25, .03, .13, .27, H + .565, 0, blk, .014)
    k.rod(HT, [-.48, H + .5, 0], .013, blk); k.rod([-.48, H + .5, -.2], [-.48, H + .5, .2], .012, blk)
    for (const z of [-.2, .2]) k.tube([[-.48, H + .5, z], [-.58, H + .5, z], [-.62, H + .43, z], [-.57, H + .36, z], [-.5, H + .36, z]], .012, blk)
    k.cyl(.09, .09, .008, BB[0], BB[1], .05, blk, Math.PI / 2); k.rod([BB[0], BB[1], .06], [BB[0] + .12, BB[1] - .12, .07], .009, blk); k.rod([BB[0], BB[1], -.06], [BB[0] - .12, BB[1] + .12, -.07], .009, blk)
    k.box(.09, .016, .06, BB[0] + .12, BB[1] - .13, .1, blk, .004); k.box(.09, .016, .06, BB[0] - .12, BB[1] + .11, -.1, blk, .004); k.cyl(.05, .05, .03, R[0], H, .03, '#55595e', Math.PI / 2)
    k.torus(.37, .012, R[0], H, 0, blk, 0, 0, 1.9, .5)
  } },

  /** 103: Fahrradanhänger für zwei Kinder, schwarz und oliv, große Räder, kleine Buggyräder vorn, Deichsel. */
  trailer: { w: .82, d: 1.5, h: .95, free: true, build(k) {
    const blk = '#26282b', tan = '#8c8368'
    for (const s of [-1, 1]) { k.torus(.24, .022, s * .38, .26, -.3, blk, 0, Math.PI / 2); k.cyl(.03, .03, .05, s * .38, .26, -.3, STEEL, 0, Math.PI / 2); for (let i = 0; i < 6; i++) { const a = i * Math.PI / 6; k.rod([s * .38, .26 + Math.sin(a) * .23, -.3 + Math.cos(a) * .23], [s * .38, .26 - Math.sin(a) * .23, -.3 - Math.cos(a) * .23], .003, '#9aa0a5', 4) }
      wheel(k, s * .2, .32, .09, .04) }
    k.box(.62, .22, .8, 0, .2, -.2, blk, .05); k.box(.62, .32, .56, 0, .42, -.32, tan, .05); k.box(.6, .42, .03, 0, .4, .1, '#3b3f44', .01, 0, 0, -.5); k.box(.62, .05, .5, 0, .74, -.36, blk, .02)
    k.tube([[-.3, .7, -.62], [-.3, .95, -.74], [.3, .95, -.74], [.3, .7, -.62]], .014, STEEL)
    k.tube([[-.3, .24, .15], [-.34, .2, .5], [-.1, .22, .7], [0, .28, .74]], .016, STEEL)
  } },

  /** 106: Kaufladen aus Holz: hohes Regal mit Preistafel links, Kasse mit Laufband und Kartenleser rechts, grüne Kanten. */
  grocery: { w: 0.89, d: 0.7, h: 1.1, build(k) {
    const wood = '#d2a970', green = '#2f5d45', white = '#f5f4f0'
    for (const x of [-.43, .09]) for (const z of [-.29, .01]) k.box(.022, .95, .022, x + (x < 0 ? .011 : -.011), 0, z, green, .003)
    for (const x of [-.424, .084]) k.box(.012, .93, .28, x, 0, -.14, wood, 0)
    for (const y of [.36, .6, .84]) k.box(.5, .014, .3, -.17, y, -.14, white, 0)
    for (const y of [.06, .2]) k.box(.5, .014, .3, -.17, y, -.13, white, 0, 0, 0, .28)
    k.box(.54, .22, .014, -.17, .95, -.14, white, .006); k.box(.54, .028, .016, -.17, 1.142, -.14, green, .004)
    for (let i = 0; i < 16; i++) k.box(.03, .03, .004, -.38 + (i % 8) * .06, i < 8 ? 1.07 : 1.0, -.131, ['#d64a3a', '#e9a23b', '#6fa85a', '#e6cf4f', '#c8402f', '#8a5a3c', '#e07a3a', '#b0423a'][(i * 3) % 8]!, .01)
    // Kasse
    k.box(.012, .6, .6, .424, 0, 0, wood, 0); k.box(.012, .6, .3, .096, 0, .15, wood, 0)
    for (const y of [.1, .34]) k.box(.32, .014, .56, .26, y, 0, white, 0)
    k.box(.36, .04, .62, .26, .59, 0, '#b6bbc0', .01); k.box(.22, .006, .4, .26, .63, .08, '#34373b', 0); k.box(.36, .07, .012, .26, .52, .3, white, 0); k.box(.14, .03, .004, .26, .54, .307, '#c8402f', 0)
    k.box(.004, .1, .3, .432, .26, .02, '#c8402f', 0)
    k.rod([.3, .63, -.2], [.3, .78, -.2], .01, '#1f2022'); k.box(.13, .09, .016, .3, .76, -.19, '#1f2022', .006, 0, 0, -.5)
    k.scale(0.89 / 0.86, 1.1 / 1.17, 0.7 / 0.6)
  } },

  /** 107: Spielküche in Holzoptik mit weißer Platte, weißem Spülbecken, goldenem Hahn und Knöpfen, Mikrowelle oben links. */
  playkitchen: { w: 1.07, d: .36, h: 1.14, seat: .58, build(k) {
    const oak = '#d3b07c', white = '#f6f5f1', gold = '#c9a548', dark = '#4a3f35', mint = '#9fd0b6'
    k.box(.38, .55, .35, -.345, 0, 0, oak, .03); k.box(.69, .55, .33, .19, 0, -.01, oak, .02)
    k.box(1.08, .03, .36, 0, .55, 0, white, .008)
    // Spender links, zwei Türen mit Fenster, Bedienleiste mit Uhr und Knöpfen
    k.box(.1, .13, .02, -.36, .16, .172, gold, .012); k.box(.07, .1, .024, -.36, .175, .172, white, .01); k.box(.12, .014, .02, -.33, .44, .178, gold, .006)
    for (const [x, w] of [[.0, .26], [.34, .3]] as const) { k.box(w, .3, .012, x, .08, .156, '#dcbd8c', .03); k.box(w - .1, .18, .014, x, .14, .157, dark, .02) }
    k.box(.012, .16, .02, .11, .15, .168, gold, .005); k.box(.2, .014, .02, .34, .36, .168, gold, .006)
    k.box(.42, .12, .014, .3, .43, .158, white, .006); k.box(.09, .05, .016, .15, .465, .159, '#2a2c2f', .004); for (const x of [.28, .37, .46]) k.cyl(.022, .022, .02, x, .49, .172, gold, Math.PI / 2, 0, 14)
    k.box(.24, .14, .06, -.045, .43, .17, white, .01); k.box(.2, .03, .2, -.045, .555, .06, '#e9e8e3', .008)
    k.tube([[-.045, .58, -.1], [-.045, .76, -.1], [-.045, .8, -.03], [-.045, .72, .02]], .013, gold); k.box(.03, .05, .03, -.09, .58, -.1, gold, .008)
    for (const [x, z] of [[.24, .0], [.42, .0]] as const) { k.cyl(.055, .055, .006, x, .585, z, '#3a3d41'); k.cyl(.03, .03, .012, x, .59, z, '#1f2022') }
    // Aufsatz links mit Mikrowelle und mintgrünem Aufsatz, rechts Rückwand mit kleinem Bord
    for (const x of [-.515, -.205]) k.box(.02, .42, .2, x, .58, -.07, oak, .004)
    k.box(.33, .014, .2, -.36, .78, -.07, oak, 0); k.box(.33, .2, .22, -.36, .8, -.06, oak, .02); k.box(.19, .12, .012, -.4, .84, .052, dark, .02); k.box(.07, .12, .012, -.25, .84, .052, white, .006)
    k.box(.2, .14, .02, -.36, 1.0, -.1, '#efe8d2', .03); k.box(.15, .09, .024, -.36, 1.03, -.1, mint, .02)
    k.box(.07, .08, .05, -.15, .66, -.12, '#b9b47c', .008)
    k.box(.56, .3, .014, .25, .58, -.17, white, .004); k.box(.26, .014, .07, .32, .74, -.135, oak, 0); k.box(.2, .014, .07, .35, .84, -.135, oak, 0)
  } },

  /** 123: Schaukelpferd aus dunkelbraunem Plüsch mit weißer Mähne und Schnauze, Holzgriffe, cremefarbene Kunststoffwippe. */
  rockinghorse: { w: .4, d: 1.04, h: .69, free: true, build(k) {
    const cream = '#ebe2c8', fur = '#3d2b22', white = '#f3f0ea'
    for (const s of [-1, 1]) k.tube([-.5, -.36, -.18, 0, .18, .36, .5].map(z => [s * .15, .03 + .13 * (z / .5) ** 2, z] as const), .028, cream)
    k.box(.36, .03, .5, 0, .055, 0, cream, .012); for (const z of [-.44, .44]) k.box(.3, .025, .06, 0, .13, z, cream, .01)
    k.ball(.15, 0, .37, -.03, fur, .85, .8, 1.5)
    for (const x of [-.07, .07]) for (const z of [-.17, .15]) { k.cyl(.04, .042, .22, x, .19, z, fur); k.ball(.047, x, .1, z + .01, white, .7) }
    k.rod([0, .42, .13], [0, .57, .25], .07, fur, 10); k.ball(.088, 0, .6, .29, fur, 1, 1, 1.15); k.ball(.05, 0, .555, .375, white); for (const s of [-1, 1]) k.ball(.012, s * .055, .625, .355, '#14100e')
    for (const [y, z, r] of [[.69, .27, .06], [.655, .2, .065], [.59, .13, .06], [.52, .08, .05]] as const) k.ball(r, 0, y - .025, z, white, 1, .8)
    for (const s of [-1, 1]) k.ball(.022, s * .06, .675, .3, fur, 1.4)
    k.rod([-.15, .615, .27], [.15, .615, .27], .013, '#b08a5e'); k.torus(.064, .006, 0, .565, .345, '#d9c9a2'); k.ball(.05, 0, .42, -.27, white, 1.3, .8)
  } },

  /** 125: Puppenwagen aus orange lackiertem Holz mit Buchengriff, roten Rädern mit Gummireifen und gelbem Bettzeug mit Punkten. */
  dollpram: { w: .38, d: .6, h: .56, free: true, build(k) {
    const o = '#f08a1c', beech = '#dcbd8e'
    for (const s of [-1, 1]) { k.box(.014, .2, .5, s * .15, .09, 0, o, .004); k.box(.014, .16, .24, s * .15, .27, -.13, o, .03); k.cyl(.045, .045, .016, s * .15, .34, -.14, '#f7b05a', 0, Math.PI / 2, 18)
      for (const z of [-.18, .19]) { k.cyl(.062, .062, .028, s * .178, .062, z, '#1f2022', 0, Math.PI / 2, 18); k.cyl(.045, .045, .032, s * .178, .062, z, '#d2322d', 0, Math.PI / 2, 16) }
      k.rod([s * .15, .3, -.24], [s * .15, .55, -.3], .012, beech) }
    k.rod([-.17, .55, -.3], [.17, .55, -.3], .014, beech)
    k.box(.3, .014, .5, 0, .09, 0, o, 0); k.box(.3, .09, .014, 0, .09, .245, o, .004); k.box(.3, .32, .014, 0, .09, -.245, o, .004)
    k.box(.27, .05, .42, 0, .105, .01, '#f6c531', .02); k.box(.24, .045, .15, 0, .15, -.14, '#f8cf4a', .02)
    for (let i = 0; i < 12; i++) k.cyl(.008, .008, .002, -.09 + (i % 4) * .06, .157, -.02 + Math.floor(i / 4) * .08 + (i % 2) * .02, '#ef9a2a', 0, 0, 8)
  } },

  /** 131: schwarzes Metall-Türgitter, lehnt an der Wand. */
  gate: { w: .92, d: .16, h: .76, build(k) {
    const c = '#1f2022', z = (y: number) => .06 - y * .15
    for (const y of [.02, .74]) k.rod([-.45, y, z(y)], [.45, y, z(y)], .011, c)
    for (const x of [-.45, .45]) k.rod([x, 0, z(0)], [x, .75, z(.75)], .012, c)
    for (let i = 1; i < 14; i++) { const x = -.45 + i * .9 / 14; k.rod([x, .02, z(.02)], [x, .74, z(.74)], .006, c, 6) }
    k.box(.1, .05, .03, .3, .36, z(.38), '#34373b', .006)
  } },

  /** 111: Herrendiener aus weißem Metallrohr mit bügelförmigem Kopf, Querstange und rundem Fuß. Am Fuß schwarzes Klebeband wie auf dem Foto. */
  valet: { w: .46, d: .36, h: 1.02, free: true, build(k) {
    const c = '#f4f4f1', R = .17
    k.torus(R, .014, 0, .014, 0, c, Math.PI / 2, 0, 5.3); k.torus(R, .0165, 0, .014, 0, '#2a2a2a', Math.PI / 2, 0, .45, 1.6); k.torus(R, .0165, 0, .014, 0, '#2a2a2a', Math.PI / 2, 0, .3, 3.6)
    k.tube([[R, .014, 0], [R, .08, 0], [R, .3, 0], [.03, .52, 0], [0, .62, 0], [0, .8, 0]], .014, c, false, .2)
    k.rod([-.18, .7, 0], [.18, .7, 0], .012, c)
    k.tube([[-.2, .8, 0], [-.225, .86, 0], [-.1, .95, 0], [0, 1.005, 0], [.1, .95, 0], [.225, .86, 0], [.2, .8, 0], [0, .8, 0]], .014, c, true, .3)
  } },

  /** 141: kleiner Treteimer in Taupe mit Edelstahldeckel und schwarzem Pedal. */
  bin: { w: .21, d: .26, h: .28, free: true, build(k) {
    k.cyl(.1, .1, .02, 0, .01, 0, '#26282b'); k.cyl(.1, .1, .21, 0, .125, 0, '#bdb3a6', 0, 0, 24); k.cyl(.102, .102, .02, 0, .238, 0, '#c7cacc', 0, 0, 24); k.ball(.1, 0, .248, 0, '#c7cacc', .32)
    k.box(.07, .012, .05, 0, .022, .12, '#26282b', .005); k.box(.03, .03, .04, 0, .01, .095, '#26282b', .005)
  } },

  /** 112: runder Schminkspiegel zum Schwenken auf Chromfuß. */
  mirror: { w: .22, d: .15, h: .34, build(k) {
    const ch = '#c9cdd0'
    k.cyl(.07, .075, .012, 0, .006, 0, ch, 0, 0, 24); k.cyl(.008, .008, .13, 0, .075, 0, ch, 0, 0, 8); k.torus(.1, .006, 0, .24, 0, ch, 0, 0, Math.PI, Math.PI)
    k.cyl(.094, .094, .014, 0, .24, 0, ch, Math.PI / 2 - .12, 0, 28); k.cyl(.086, .086, .017, 0, .24, 0, '#e3eef2', Math.PI / 2 - .12, 0, 28)
  } },

  /** 155: Toaster für zwei Scheiben, Chrom, Hebel und Knöpfe an der Schmalseite. */
  toaster: { w: 0.16, d: 0.29, h: 0.19, build(k) {
    const ch = '#c9cdd0', blk = '#26282b'
    k.box(.16, .02, .26, 0, 0, 0, blk, .008); k.box(.17, .175, .27, 0, .015, 0, ch, .03)
    for (const x of [-.035, .035]) k.box(.022, .004, .16, x, .1875, 0, '#3a3d41', 0)
    k.box(.012, .09, .004, 0, .07, .134, '#3a3d41', 0); k.box(.05, .018, .022, 0, .125, .143, blk, .005)
    for (const x of [-.05, -.025, 0]) k.cyl(.008, .008, .006, x, .04, .136, '#8d96b8', Math.PI / 2, 0, 10)
    k.cyl(.016, .016, .016, .045, .042, .14, blk, Math.PI / 2, 0, 14); k.cyl(.01, .01, .018, .045, .042, .141, ch, Math.PI / 2, 0, 12)
    k.scale(0.16 / 0.17, 0.19 / 0.19, 0.29 / 0.27)
  } },

  /** 156: Wasserkocher aus Edelstahl mit schwarzem Deckel, Griff und Sockel, Wasserstandsfenster. */
  kettle: { w: .24, d: .17, h: .25, build(k) {
    const st = '#c4c8cb', blk = '#26282b'
    k.cyl(.082, .084, .02, 0, .01, 0, blk, 0, 0, 24); k.cyl(.06, .08, .19, 0, .115, 0, st, 0, 0, 24); k.cyl(.052, .06, .022, 0, .221, 0, blk, 0, 0, 20); k.ball(.014, 0, .238, 0, blk)
    k.box(.05, .03, .045, -.07, .185, 0, st, .01, 0, .5); k.torus(.062, .012, .075, .125, 0, blk, 0, 0, Math.PI, -Math.PI / 2)
    k.box(.022, .1, .004, 0, .07, .07, '#dfe8ea', .002, 0, 0, -.105)
  } },

  /** 232: Messerblock aus dunklem Holz in Stufen, schwarze Griffe mit Stahlkappen, vorn zwei Reihen Steakmesser. */
  knives: { w: .15, d: .27, h: .36, build(k) {
    const wood = '#6b2f24', blk = '#1f2124', dir = [0, .78, .626] as const
    const handle = (x: number, y: number, z: number, l: number, r: number, cap = true) => {
      const to = (t: number): P3 => [x, y + dir[1] * t, z + dir[2] * t]
      k.rod(to(-.01), to(l), r, blk, 10); if (cap) k.rod(to(l), to(l + .008), r * 1.04, '#c4c8cb', 10)
    }
    k.box(.12, .1, .19, 0, 0, -.02, wood, .008); k.box(.12, .07, .125, 0, .095, -.0525, wood, .006); k.box(.12, .07, .065, 0, .16, -.0825, wood, .006)
    k.box(.02, .02, .003, 0, .035, .0755, '#c4c8cb', 0)
    for (const x of [-.048, -.017, .017, .048]) { handle(x, .1, .055, .07, .0085); handle(x, .1, .025, .07, .0085) }
    for (const [x, l] of [[-.042, .085], [.042, .085]] as const) handle(x, .165, -.005, l, .0105)
    k.torus(.02, .006, -.021, .2, .015, blk, -.9); k.torus(.02, .006, .021, .2, .015, blk, -.9)
    for (const z of [-.035]) for (const x of [-.042, .042]) handle(x, .165, z, .09, .0105)
    for (const [x, z] of [[-.042, -.065], [.042, -.065], [.042, -.09], [-.042, -.09], [.014, -.075], [-.014, -.1]] as const) handle(x, .23, z, x === -.014 ? .11 : .1, .0115, x !== -.014)
  } },

  /** 233: Wickeltasche aus Baumwollseil mit Regenbogen vorn und hinten, zwei Griffe, innen Fächer. */
  caddy: { w: .36, d: .24, h: .27, free: true, build(k) {
    const cols = ['#a9712c', '#a9712c', '#a9712c', '#b79c7f', '#b79c7f', '#b79c7f', '#b79c7f', '#e2dcd8', '#e2dcd8', '#e2dcd8', '#e2dcd8', '#e2dcd8']
    for (const z of [-.105, .105]) { cols.forEach((c, i) => { const r = .014 + i * .0137; k.tube(Array.from({ length: 9 }, (_, n): P3 => { const t = n / 8 * Math.PI; return [Math.cos(t) * r * 1.03, .008 + Math.sin(t) * r * 1.22, z] }), .0082, c) })
      k.tube([[-.09, .17, z], [-.07, .235, z * .8], [0, .262, z * .6], [.07, .235, z * .8], [.09, .17, z]], .009, '#b79c7f') }
    for (const x of [-.168, .168]) k.box(.012, .13, .2, x, .004, 0, '#e2dcd8', .005)
    k.box(.32, .01, .2, 0, .004, 0, '#efece8', 0); k.box(.31, .11, .006, 0, .012, .01, '#f3f1ee', 0); k.box(.006, .11, .1, 0, .012, -.045, '#f3f1ee', 0)
  } },

  /** 236: gehäkelter Stubenwagen mit Verdeck auf einem Schaukelgestell aus Holz, Spielbogen quer darüber. */
  moses: { w: .56, d: .9, h: 1.22, free: true, build(k) {
    const wool = '#c9a88b', dark = '#b8967a', wood = '#d9b48c'
    const oval = (y: number, a: number, b: number): P3[] => Array.from({ length: 16 }, (_, i) => { const t = i / 16 * Math.PI * 2; return [Math.cos(t) * a, y, Math.sin(t) * b] })
    k.ball(.2, 0, .53, 0, dark, .12, 1, 1.75)
    for (let i = 0; i < 8; i++) k.tube(oval(.52 + i * .034, .19 + i * .007, .37 + i * .006), .021, i % 2 ? wool : dark, true)
    k.ball(.2, 0, .6, 0, '#efe6dc', .14, 1.02, 1.8)
    // Verdeck am Kopfende, nach vorn offen
    for (let i = 0; i < 5; i++) { const z = -.4 + i * .042, h = .05 + i * .048, w = .13 + i * .025; k.tube([[-w, .76, z], [-w * .85, .76 + h * .75, z], [0, .76 + h, z], [w * .85, .76 + h * .75, z], [w, .76, z]], .021, i % 2 ? wool : dark) }
    k.tube(oval(.64, .262, .435), .014, wood, true)
    for (const x of [-.255, .255]) {
      for (const z of [-1, 1]) k.rod([x, .66, z * .08], [x, .05, z * .27], .019, wood)
      k.tube([[x, .05, -.42], [x, .018, -.2], [x, .014, 0], [x, .018, .2], [x, .05, .42]], .016, wood)
    }
    for (const z of [-.27, .27]) k.rod([-.255, .06, z], [.255, .06, z], .013, wood)
    k.tube([[-.27, .62, .03], [-.255, .98, .03], [-.2, 1.17, .03], [0, 1.205, .03], [.2, 1.17, .03], [.255, .98, .03], [.27, .62, .03]], .016, wood)
    for (const x of [-.12, 0, .12]) { for (let i = 0; i < 6; i++) k.ball(.012, x, 1.165 - i * .034, .03, '#e3c7a2', 1, 1, 1, 1); k.torus(.026, .008, x, .945, .03, '#e3c7a2') }
  } },

  /** 237: blaues Tretauto von Ferbedo mit cremefarbener Tür, Weißwandreifen, hellem Grill und offenem Sitz. Fährt nach +z. */
  pedalcar: { w: .48, d: 1.1, h: .56, free: true, build(k) {
    const blue = '#2f5f93', deep = '#274f7c', cream = '#ece7da', chrome = '#c9d2d0', mint = '#a9cdc6'
    k.box(.34, .17, .92, 0, .14, 0, blue, .06)
    // Motorhaube, Heck und die vier Kotflügel
    k.ball(.2, 0, .27, .27, blue, .68, .86, 1.25); k.ball(.2, 0, .27, -.32, blue, .66, .88, 1.05)
    for (const x of [-.165, .165]) { k.ball(.12, x, .26, .32, blue, .95, .52, 1.55); k.ball(.12, x, .25, -.33, deep, .9, .52, 1.6) }
    // Offener Sitz, Türen, Fensterkante
    k.box(.25, .05, .3, 0, .285, -.05, '#3a332c', .02); k.box(.24, .16, .04, 0, .28, -.2, cream, .02, 0, 0, -.2)
    for (const x of [-.176, .176]) { k.box(.014, .19, .27, x, .14, -.01, cream, .006); k.box(.03, .022, .34, x * .92, .325, -.03, cream, .01); k.box(.008, .012, .06, x * 1.05, .28, -.08, chrome, 0) }
    // Lenkrad
    k.rod([0, .33, .13], [0, .42, .05], .008, chrome); k.torus(.085, .009, 0, .435, .035, cream, -.75); k.ball(.018, 0, .432, .038, chrome); k.rod([-.08, .435, .035], [.08, .435, .035], .005, chrome)
    // Grill mit Stern, Scheinwerfer, Stoßstangen, Zierleisten
    k.ball(.075, 0, .25, .5, mint, .72, 1.1, .34); k.torus(.024, .003, 0, .25, .53, chrome); k.rod([0, .25, .53], [0, .274, .53], .002, chrome); k.rod([0, .25, .53], [.02, .238, .53], .002, chrome); k.rod([0, .25, .53], [-.02, .238, .53], .002, chrome)
    for (const x of [-.15, .15]) { k.ball(.042, x, .285, .475, chrome, 1.15, .9, .7); k.ball(.034, x, .285, .487, '#eef4f2', 1.15, .9, .7); k.box(.008, .012, .16, x * 1.5, .285, .3, chrome, 0); k.box(.008, .012, .16, x * 1.5, .27, -.33, chrome, 0) }
    k.tube([[-.225, .165, .44], [-.17, .165, .525], [0, .165, .54], [.17, .165, .525], [.225, .165, .44]], .013, chrome); k.tube([[-.2, .17, -.46], [-.13, .17, -.525], [0, .17, -.535], [.13, .17, -.525], [.2, .17, -.46]], .013, chrome)
    for (const x of [-.2, .2]) for (const z of [-.33, .33]) { const o = Math.sign(x); wheel(k, x, z, .1, .04, '#26282b', cream); k.cyl(.08, .08, .046, x, .1, z, '#f1eee6', 0, Math.PI / 2, 20); k.cyl(.05, .05, .052, x + o * .001, .1, z, deep, 0, Math.PI / 2, 16); k.cyl(.026, .026, .058, x + o * .001, .1, z, chrome, 0, Math.PI / 2, 14) }
  } },

  /** 117: Thermobecher mit Griff in Salbeigrün, Stahlring und heller Deckel. */
  tumbler: { w: .16, d: .1, h: .25, free: true, build(k) {
    const sage = '#8fb9ae'
    k.cyl(.036, .034, .075, -.02, .0375, 0, sage, 0, 0, 20); k.cyl(.047, .043, .125, -.02, .1375, 0, sage, 0, 0, 20); k.cyl(.0475, .0475, .012, -.02, .206, 0, '#b9bec3', 0, 0, 20); k.cyl(.049, .048, .034, -.02, .229, 0, '#e3d5e4', 0, 0, 20)
    k.torus(.045, .009, .03, .14, 0, sage, 0, 0, Math.PI, -Math.PI / 2)
  } },

  /** 154: zwei flache runde Servierschalen mit fünf Fächern und grünem Rand, nebeneinander. */
  dipbowls: { w: .64, d: .31, h: .04, free: true, lies: true, build(k) {
    for (const x of [-.165, .165]) {
      k.lathe([[0, 0], [.13, 0], [.15, .035], [.143, .035], [.125, .008], [0, .008]], x, 0, 0, '#f4f2ec', 28); k.torus(.1465, .004, x, .035, 0, '#4f7a5c', Math.PI / 2)
      k.torus(.05, .004, x, .03, 0, '#f4f2ec', Math.PI / 2); for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + .6; k.box(.09, .024, .006, x + Math.cos(a) * .096, .008, Math.sin(a) * .096, '#f4f2ec', 0, -a) }
    }
  } },

  /** 146: zehn dünne Mappen mit Reitern, flach gestapelt und leicht versetzt. Farben wie auf dem Foto. */
  folders: { w: .3, d: .25, h: .05, free: true, lies: true, build(k) {
    const c = ['#efe6b4', '#efe6b4', '#c9c2ae', '#c9c2ae', '#3f7f8c', '#3f7f8c', '#3f7f8c', '#7a2f48', '#7a2f48', '#7d5aa6']
    c.forEach((col, i) => { const x = ((i * 7) % 5 - 2) * .006, z = ((i * 3) % 4 - 1.5) * .004, a = ((i * 5) % 3 - 1) * .03; k.box(.29, .0045, .225, x, i * .005, z, col, 0, a); k.box(.07, .0045, .014, x - .09 + (i % 3) * .09, i * .005, z - .118, col, 0, a) })
  } },

  /** 108: kleine Lampe in der blauen Originalschachtel, steht gerade. */
  echoglow: { w: .11, d: .11, h: .13, free: true, build(k) {
    k.box(.11, .13, .11, 0, 0, 0, '#1ea5dc', .004); k.cyl(.034, .034, .004, 0, .055, .056, '#f3ead2', Math.PI / 2, 0, 20); k.box(.07, .012, .003, 0, .105, .056, '#ffffff', 0)
  } },

  /** 145: kleine schwarze Hantel mit sechseckigen Köpfen, liegt auf dem Boden. */
  dumbbell: { w: .17, d: .075, h: .075, free: true, lies: true, build(k) {
    for (const s of [-1, 1]) k.cyl(.0375, .0375, .05, s * .06, .0375, 0, '#232528', 0, Math.PI / 2, 6)
    k.cyl(.014, .014, .08, 0, .0375, 0, '#2f3134', 0, Math.PI / 2, 10)
  } },

  /** 217: Zeltbett aus hellem Holz mit cremefarbenem Tuch, grünem Bogenrand oben, Matratze. */
  teepee: { w: 2, d: 1.02, h: 1.47, build(k) {
    const wood = '#cf9a5f', cloth = '#efe6d6', green = '#40684a'
    k.box(1.9, .2, .92, 0, .1, 0, '#f3f2ef', .04)
    for (const z of [-.48, .48]) k.box(1.94, .1, .03, 0, .06, z, wood, .008)
    for (const s of [-1, 1]) {
      for (const y of [.06, .3]) k.box(.03, .05, .96, s * .97, y, 0, wood, .008); for (const z of [-.3, -.1, .1, .3]) k.box(.025, .22, .04, s * .97, .09, z, wood, .005)
      k.rod([s * .97, 0, .5], [s * .97, 1.46, -.07], .022, wood); k.rod([s * .97, 0, -.5], [s * .97, 1.46, .07], .022, wood)
      for (const z of [-1, 1]) k.box(.01, 1.3, .1, s * .94, .08, z * .24, cloth, 0, 0, 0, -z * .372)
    }
    k.rod([-1, 1.31, 0], [1, 1.31, 0], .018, wood)
    // Tuch auf der Rückseite, vorn offen
    k.box(1.9, 1.32, .01, 0, .05, -.245, cloth, 0, 0, 0, .372)
    for (const z of [-1, 1]) { k.box(1.94, .2, .014, 0, 1.13, z * .05, green, 0, 0, 0, -z * .372); for (let i = 0; i < 6; i++) k.cyl(.155, .155, .014, -.81 + i * .324, 1.13, z * .095, green, Math.PI / 2 - z * .372, 0, 18) }
  } },

  /** 218: schwarzer runder Lautsprecher mit Glasfläche oben. */
  speaker: { w: .19, d: .19, h: .23, free: true, build(k) {
    k.cyl(.093, .088, .18, 0, .09, 0, '#1f2022', 0, 0, 28); k.cyl(.095, .095, .045, 0, .2, 0, '#2b2c2f', 0, 0, 28); k.cyl(.078, .078, .006, 0, .226, 0, '#0c0d0f', 0, 0, 28); k.box(.05, .006, .003, 0, .2, .094, '#d9dcdf', 0)
  } },

  /** 219: breite schwarzbraune Kommode, sechs Schubladen ohne Griffe. */
  dresser6: { w: 1.6, d: .48, h: .78, build(k) {
    const c = '#35312f', f = '#3f3a38'; k.box(1.6, .78, .45, 0, 0, -.015, c, .006)
    for (const s of [-1, 1]) for (let i = 0; i < 3; i++) k.box(.765, .215, .02, s * .389, .06 + i * .235, .222, f, .004)
  } },

  /** 284, 285: beige Kommoden mit Rillenfronten und goldenen Griffen. */
  fluted5: { w: .8, d: .4, h: 1.19, build(k) { fluted(k, 1.19, 5) } },
  fluted3: { w: .8, d: .4, h: .79, build(k) { fluted(k, .79, 3) } },

  /** 282: roter Elmo-Plüschsessel. */
  elmo: { w: .56, d: .5, h: .55, free: true, build(k) {
    const c = '#d0281e'
    k.box(.36, .22, .42, 0, 0, .02, c, .05); k.box(.5, .5, .15, 0, 0, -.17, c, .07); k.ball(.17, 0, .39, -.17, c, .95, 1.25, .5)
    for (const s of [-1, 1]) { k.box(.13, .33, .42, s * .21, 0, .02, c, .06); k.ball(.034, s * .036, .455, -.075, '#fbfaf6', 1, 1, .6); k.ball(.011, s * .032, .455, -.054, '#161616', 1, 1, .6) }
    k.ball(.03, 0, .405, -.07, '#f0932b', 1.15, .95, .8); k.ball(.06, 0, .345, -.088, '#1a1010', .55, 1.1, .25)
  } },

  /** 240: Küchenrollenhalter, runder Holzfuß und zwei schwarze Bügel. */
  rollholder: { w: .17, d: .17, h: .33, free: true, build(k) {
    k.cyl(.082, .085, .018, 0, 0, 0, '#17181a'); k.cyl(.078, .078, .003, 0, .018, 0, '#a37a4e')
    k.tube([[-.018, .02, 0], [-.018, .3, 0], [0, .322, 0], [.018, .3, 0], [.018, .02, 0]], .005, '#17181a')
    k.tube([[.058, .015, -.03], [.058, .15, -.03], [.058, .17, -.012], [.058, .15, .006], [.058, .015, .006]], .004, '#17181a')
  } },

  /** 283: weißer Tritthocker mit zwei Stufen. */
  stepstool: { w: .43, d: .39, h: .5, free: true, build(k) {
    const c = '#f4f3ef'
    k.box(.4, .022, .22, 0, .478, -.08, c, .006); k.box(.1, .003, .025, 0, .4985, -.08, '#8a6a4a', 0); k.box(.43, .022, .17, 0, .24, .11, c, .006)
    for (const s of [-1, 1]) { for (const z of [-.17, .01]) k.box(.03, .48, .03, s * .175, 0, z, c, .004); k.box(.03, .24, .03, s * .19, 0, .175, c, .004); k.box(.022, .04, .33, s * .182, .2, 0, c, .003) }
    k.box(.33, .04, .02, 0, .2, -.17, c, .003)
  } },

  /** 221: Kinderrutsche aus Holz, mintgrüne Seiten, weiße Bahn, gemalte Sonnenblume. */
  slide: { w: .42, d: 1.25, h: .56, free: true, build(k) {
    const mint = '#9fcdb9', a = Math.atan2(.36, 1.05)
    k.box(.36, .015, 1.12, 0, .21, .06, '#f4f4f6', 0, 0, 0, a)
    for (const s of [-1, 1]) {
      k.box(.022, .15, 1.16, s * .195, .16, .05, mint, .01, 0, 0, a); k.cyl(.15, .15, .022, s * .195, .41, -.46, mint, 0, Math.PI / 2, 24); k.box(.022, .36, .16, s * .195, 0, -.52, mint, .01)
      k.cyl(.075, .075, .003, s * .208, .36, -.46, '#e9bd3c', 0, Math.PI / 2, 14); k.cyl(.032, .032, .005, s * .209, .36, -.46, '#6b2f22', 0, Math.PI / 2, 14)
    }
    k.box(.38, .02, .14, 0, .4, -.52, '#f4f4f6', .004)
  } },

  /** 222: U-förmiges Stillkissen in Rosa, liegt auf dem Bett. */
  nursing: { w: .78, d: .9, h: .17, free: true, lies: true, build(k) {
    const c = '#ecd0cd'; k.tube([[-.27, .085, .36], [-.3, .085, 0], [-.22, .085, -.27], [0, .085, -.36], [.22, .085, -.27], [.3, .085, 0], [.27, .085, .36]], .085, c)
    for (const s of [-1, 1]) k.ball(.085, s * .27, .085, .36, c)
  } },

  /** 224: Bügelbrett, zusammengeklappt an die Wand gelehnt, blauer Bezug mit hellen Faltern. */
  ironing: { w: .4, d: .14, h: 1.4, build(k) {
    k.box(.36, 1.02, .03, 0, .16, 0, '#7f9bbd', .012); k.cyl(.18, .18, .03, 0, .18, 0, '#7f9bbd', Math.PI / 2, 0, 24)
    for (const [x, y] of [[-.1, .35], [.08, .5], [-.05, .68], [.1, .82], [-.1, .98], [.06, .24], [.05, 1.08]] as const) for (const s of [-1, 1]) k.ball(.02, x + s * .015, y, .016, '#eef1ea', 1.3, .8, .15, 1)
    for (const s of [-1, 1]) k.rod([s * .1, .02, -.045], [s * .14, 1.3, -.045], .011, '#d6d9dc')
    k.box(.26, .2, .03, 0, 1.19, -.02, '#e4e4e0', .01); k.tube([[.08, 1.2, .02], [-.05, 1, .024], [.05, .8, .024], [.02, .6, .024]], .005, '#f2f2ee')
  } },

  /** 290: King-Size-Bettgestell aus schwarzem Metallrohr, Kopfteil mit zwei Querstreben, niedriges Fußteil. Matratze und Kissen in Weiß sind nur Kulisse und gehören nicht dazu. */
  kingbed: { w: 1.95, d: 2.06, h: 1.1, seat: .56, build(k) {
    const X = .95, Z = 1.0
    for (const s of [-1, 1]) { k.box(.045, 1.1, .045, s * X, 0, -Z, BLACK, .004); k.box(.045, .44, .045, s * X, 0, Z, BLACK, .004); k.box(.04, .3, .04, s * X, 0, 0, BLACK, .004); k.box(.035, .09, 2 * Z, s * X, .26, 0, BLACK, .003) }
    for (const y of [.26, .8, 1.04]) k.box(2 * X, y < .5 ? .09 : .04, .035, 0, y, -Z, BLACK, .003)
    k.box(2 * X, .09, .035, 0, .26, Z, BLACK, .003); k.box(.04, .3, .04, 0, 0, Z, BLACK, .004); k.box(.035, .05, 2 * Z, 0, .27, 0, BLACK, .003)
    // Kulisse: Matratze und zwei Kissen
    k.box(1.86, .24, 1.96, 0, .32, 0, '#f7f5f1', .05); for (const s of [-1, 1]) k.box(.62, .12, .38, s * .43, .54, -.72, '#fbfaf7', .05)
  } },

  /** 291: schmale Kommode mit schwarzem Metallrahmen, brauner Platte und vier Stoffschubladen in dunklem Braun. */
  fabricdresser: { w: .46, d: .3, h: .95, build(k) {
    const brown = '#6b4630'
    for (const x of [-.215, .215]) for (const z of [-.135, .135]) k.box(.022, .92, .022, x, 0, z, BLACK, .003)
    k.box(.44, .82, .27, 0, .08, -.005, '#2e2a28', .004); k.box(.47, .025, .31, 0, .925, 0, '#7a5236', .004)
    for (let i = 0; i < 4; i++) { const y = .1 + i * .2; k.box(.4, .185, .014, 0, y, .135, brown, .006); k.box(.12, .012, .014, 0, y + .11, .146, '#1f2022', .004) }
  } },

  /** 299: Rennrad, weißer Rahmen mit roten Linien, schwarze Laufräder, Rennlenker, zwei Flaschenhalter, Satteltasche. Hängt an einer Wandhalterung. */
  roadbike: { w: 1.9, d: .5, h: 1.66, base: 0.55, build(k) { bikeOnWall(k, { frame: '#f2f2ef', drop: true, line: '#c8352b', bag: true, cages: true, tyre: .016 }) } },

  /** 300: gelbes Mountainbike mit geradem Lenker und Hörnchen, schwarzes Schutzblech hinten. Hängt an einer Wandhalterung. */
  mtb: { w: 1.9, d: .56, h: 1.66, base: 0.55, build(k) { bikeOnWall(k, { frame: '#e9c81f', fender: true, ends: true, tyre: .028 }) } },

  /** 301: Kinderroller in Mintgrün in Vespa-Form mit drei weißen Rädern, schwarzem Sitz und gelber Ente am Lenker. */
  scooter: { w: .34, d: .78, h: .52, free: true, build(k) {
    const m = '#7fcfc6', blk = '#232528'
    k.box(.27, .2, .36, 0, .09, -.17, m, .07); k.box(.2, .035, .28, 0, .09, .09, m, .012); k.box(.24, .3, .05, 0, .1, .25, m, .03, 0, 0, -.25); k.box(.2, .05, .28, 0, .29, -.17, blk, .02)
    k.rod([0, .1, .3], [0, .47, .2], .016, m, 6); k.rod([-.15, .47, .2], [.15, .47, .2], .013, '#b9bec3', 6); for (const s of [-1, 1]) k.rod([s * .1, .47, .2], [s * .16, .47, .2], .017, blk, 6)
    k.ball(.035, .04, .51, .2, '#f2cf3a'); k.ball(.02, .04, .55, .215, '#f2cf3a')
    for (const [x, z] of [[0, .33], [-.11, -.22], [.11, -.22]] as const) { k.cyl(.075, .075, .05, x, .075, z, blk, 0, Math.PI / 2, 14); k.cyl(.05, .05, .054, x, .075, z, '#f2f2ef', 0, Math.PI / 2, 12) }
  } },

  /** 302: Dreirad mit rosa Rahmen, schwarzem Sitz und Reifen, lange Schiebestange aus Chrom. */
  trike: { w: .5, d: 1.0, h: .85, free: true, build(k) {
    const p = '#d9567f', blk = '#232528', ch = '#c3c8cc'
    k.cyl(.13, .13, .045, 0, .13, .32, blk, 0, Math.PI / 2, 16); k.cyl(.05, .05, .05, 0, .13, .32, ch, 0, Math.PI / 2, 10)
    for (const s of [-1, 1]) { k.cyl(.1, .1, .045, s * .21, .1, -.12, blk, 0, Math.PI / 2, 14); k.cyl(.04, .04, .05, s * .21, .1, -.12, ch, 0, Math.PI / 2, 10); k.rod([s * .03, .13, .32], [s * .03, .36, .27], .012, p, 5) }
    k.rod([-.21, .1, -.12], [.21, .1, -.12], .012, p, 5); k.rod([0, .36, .27], [0, .12, -.12], .018, p, 6); k.rod([0, .36, .27], [0, .52, .24], .014, p, 6); k.rod([-.2, .52, .24], [.2, .52, .24], .013, p, 6); for (const s of [-1, 1]) k.rod([s * .14, .52, .24], [s * .21, .52, .24], .018, blk, 6)
    k.box(.2, .04, .2, 0, .25, -.05, blk, .015); k.box(.2, .13, .03, 0, .28, -.16, blk, .012)
    k.rod([0, .12, -.14], [0, .84, -.47], .011, ch, 6); k.rod([-.07, .84, -.47], [.07, .84, -.47], .013, blk, 6)
  } },

  /** 303: rotes Bobby Car mit weißem Lenkrad und schwarzen Reifen. */
  bobbycar: { w: .31, d: .6, h: .38, free: true, build(k) {
    const r = '#d9261c', blk = '#232528'
    k.box(.28, .14, .58, 0, .06, 0, r, .06); k.box(.24, .08, .22, 0, .17, .16, r, .04); k.box(.24, .07, .14, 0, .17, -.2, r, .035)
    k.rod([0, .2, .12], [0, .31, .06], .014, blk, 6); k.torus(.075, .014, 0, .32, .055, '#f4f4f0', -1.05); k.cyl(.025, .025, .02, 0, .32, .055, r, .52, 0, 10)
    for (const x of [-.135, .135]) for (const z of [-.19, .19]) { k.cyl(.065, .065, .05, x, .065, z, blk, 0, Math.PI / 2, 14); k.cyl(.04, .04, .054, x, .065, z, '#f4f4f0', 0, Math.PI / 2, 12); k.cyl(.02, .02, .058, x, .065, z, r, 0, Math.PI / 2, 8) }
  } },

  /** 304: zwei Dachträger-Stangen in Silber mit schwarzen Füßen, liegen auf zwei Wandhaltern. Die Halter sind Kulisse. */
  roofrack: { w: 1.3, d: .2, h: 1.5, base: 1.18, lies: true, build(k) {
    for (const x of [-.4, .4]) { k.box(.03, .3, .02, x, 1.12, -.09, '#4a5560', 0); for (const y of [1.2, 1.38]) k.box(.03, .02, .16, x, y, -.02, '#4a5560', 0) }
    for (const [y, z] of [[1.22, .0], [1.4, -.02]] as const) { k.box(1.2, .03, .07, 0, y, z, '#c3c8cc', .012); for (const s of [-1, 1]) k.box(.08, .06, .08, s * .57, y - .015, z, '#232528', .012) }
  } },

  /** 241: Spannungswandler, weißer Kasten mit schwarzer Anzeige und grünem Aufkleber, vier Füße. */
  converter: { w: .27, d: .16, h: .3, free: true, build(k) {
    k.box(.27, .28, .16, 0, .02, 0, '#f1f1ee', .02); for (const x of [-.1, .1]) for (const z of [-.05, .05]) k.box(.03, .02, .03, x, 0, z, '#3a3d41', 0)
    k.box(.15, .05, .006, 0, .2, .081, '#17181a', .008); k.box(.03, .012, .004, -.035, .22, .085, '#7fd0a0', 0); k.box(.03, .012, .004, .03, .22, .085, '#e2b45a', 0)
    k.cyl(.04, .04, .005, 0, .1, .081, '#2f7d5b', Math.PI / 2, 0, 6); k.box(.05, .01, .004, 0, .095, .085, '#f1f1ee', 0)
  } },

  /** 306: runde Grill- und Kühltasche, grau mit schwarzem Unterteil, Grillrost oben, silberner Deckel aufgeklappt. */
  bbqtote: { w: .46, d: .46, h: .44, free: true, build(k) {
    const blk = '#232528', X = 1.18
    k.lathe([[0, 0], [.175, 0], [.185, .09], [.19, .09], [.195, .24], [.18, .24], [.175, .1], [0, .1]], 0, 0, 0, '#a9adb1', 24, X); k.lathe([[.176, 0], [.186, .09], [.191, .09], [.192, .0]], 0, 0, 0, blk, 24, X * 1.004, 1.004)
    k.lathe([[.178, .12], [.182, .236]], 0, 0, 0, '#d5d9dc', 24, X * .99, .99)
    // Runder schwarzer Rost mit dünnen gekreuzten Stäben, leicht nach vorn geneigt
    k.cyl(.165, .165, .008, 0, .2, .0, blk, .16, 0, 24); k.torus(.165, .007, 0, .2, 0, '#8d9399', Math.PI / 2 + .16)
    for (let i = -4; i <= 4; i++) { const l = 2 * Math.sqrt(.16 ** 2 - (i * .036) ** 2); k.box(.005, .005, l, i * .036, .205, 0, '#b9bec3', 0, 0, 0, .16); k.box(l, .005, .005, 0, .205 - i * .036 * Math.sin(.16), i * .036 * Math.cos(.16), '#b9bec3', 0) }
    // Weicher silberner Deckel nach hinten geklappt, Trageband an der Seite
    k.cyl(.2, .2, .035, 0, .36, -.215, '#c9cdd0', Math.PI / 2 - .3, 0, 24); k.torus(.2, .009, 0, .36, -.215, blk, -.3)
    k.tube([[.225, .2, -.06], [.27, .15, 0], [.225, .2, .06]], .01, blk)
  } },

  /** 307: Gartenschlauch, grau, aufgerollt an einem Wandhalter, grüne Spritzdüse. Der Halter ist Kulisse. */
  hosecoil: { w: .38, d: .14, h: 1.35, base: 0.76, lies: true, build(k) {
    k.box(.06, .16, .1, 0, 1.2, -.02, '#4a5560', .01)
    for (let i = 0; i < 4; i++) k.torus(.15 - (i % 2) * .012, .018, 0, 1.13, -.03 + i * .022, i % 2 ? '#5a5f64' : '#4a4e52')
    k.rod([.1, 1.02, .05], [.17, .9, .06], .014, '#4a4e52', 6); k.box(.035, .09, .035, .18, .8, .06, '#3f9a6b', .01); k.box(.03, .03, .08, .18, .87, .09, '#3f9a6b', .008)
  } },

  /** 316: Kinderwagen mit Wanne. Wanne unten schwarz, oben grau kariert, graues Verdeck am Griffende, brauner Griff, silbernes Gestell. */
  pram316: { w: .58, d: 1.02, h: 1.1, free: true, build(k) {
    const sil = '#c3c8cc', gr = '#a9abad', ln = '#74777b', lt = '#d9dadb', br = '#8a5a3c'
    for (const s of [-1, 1]) {
      wheel(k, s * .27, -.3, .15); wheel(k, s * .23, .38, .11)
      k.rod([s * .22, .11, .38], [s * .26, 1.02, -.5], .013, sil); k.rod([s * .26, .15, -.3], [s * .24, .5, -.02], .013, sil)
    }
    k.rod([-.27, .15, -.3], [.27, .15, -.3], .012, sil); k.rod([-.23, .11, .38], [.23, .11, .38], .012, sil)
    k.rod([-.26, 1.02, -.5], [.26, 1.02, -.5], .024, br, 10); for (const s of [-1, 1]) k.rod([s * .255, .9, -.42], [s * .26, 1.02, -.5], .02, BLACK, 8)
    k.box(.38, .12, .46, 0, .2, .0, '#2b2d31', .03)
    // Wanne: schwarze Schale, darüber der karierte Stoff, vorn die Decke mit Karo
    k.box(.42, .2, .8, 0, .46, -.02, '#232528', .09); k.box(.435, .13, .815, 0, .63, -.02, gr, .05); k.box(.36, .02, .72, 0, .745, -.02, '#c9d1d0', .01)
    k.box(.4, .03, .44, 0, .752, .17, gr, .012); k.box(.41, .05, .03, 0, .745, -.055, lt, .01); k.box(.07, .012, .035, .08, .79, -.055, br, .004)
    for (const x of [-.13, 0, .13]) k.box(.012, .004, .43, x, .782, .17, ln, 0); for (const z of [.03, .17, .31]) k.box(.39, .004, .012, 0, .782, z, ln, 0)
    for (const s of [-1, 1]) for (const z of [-.28, -.08, .12, .32]) k.box(.004, .12, .012, s * .219, .635, z, ln, 0)
    for (const s of [-1, 1]) k.box(.004, .012, .8, s * .219, .7, -.02, lt, 0)
    // Verdeck am Griffende, heller Rand, brauner Tragegriff oben
    k.hood(.27, 0, .76, -.2, gr, '#b4bbba', -.35, .85, 1, 1.05); k.torus(.246, .011, 0, .76, -.2, lt, -.35, 0, Math.PI); k.box(.12, .02, .035, 0, 1.0, -.27, br, .008)
  } },

  /** 339: Stapel aus acht schwarzen Gummimatten mit hellen Sprenkeln. */
  mats339: { w: .62, d: .62, h: .11, lies: true, free: true, build(k) {
    for (let i = 0; i < 8; i++) k.box(.6, .0125, .6, (i % 3 - 1) * .006, i * .0135, ((i * 2) % 3 - 1) * .006, i % 2 ? '#1d1e20' : '#26272a', 0)
    for (let i = 0; i < 26; i++) k.box(.012, .002, .009, ((i * 37) % 53) / 53 * .54 - .27, .1075, ((i * 23) % 47) / 47 * .54 - .27, i % 3 ? '#cfc8b4' : '#8f8a7c', 0)
  } },

  /** 338: brauner Karton, darin stehen graue Puzzlematten aus Schaumstoff mit Zackenrand. */
  matsbox338: { w: .66, d: .3, h: .62, free: true, build(k) {
    const c = '#b8976a'
    k.box(.66, .4, .3, 0, 0, 0, c, .006); k.box(.64, .012, .28, 0, .392, 0, '#8a6d48', 0); k.box(.2, .06, .004, 0, .22, .151, '#d9c4a3', 0)
    for (let i = 0; i < 6; i++) { k.box(.6, .6, .024, (i % 2) * .008, .02, -.1 + i * .04, i % 2 ? '#8f9396' : '#a2a6a9', 0); for (let j = 0; j < 7; j++) k.box(.04, .015, .024, -.27 + j * .09 + (i % 2) * .045, .62 - .015, -.1 + i * .04, i % 2 ? '#8f9396' : '#a2a6a9', 0) }
  } },

  /** 326: vier Hula-Hoop-Reifen an einem Wandhaken: zwei blaue, ein rosa-gelber, ein gelbgrüner. Der Haken ist Kulisse. */
  hoops326: { w: .78, d: .12, h: 1.72, base: .95, lies: true, build(k) {
    k.box(.05, .1, .02, 0, 1.64, -.05, '#4a5560', 0); k.rod([0, 1.69, -.05], [0, 1.7, .06], .012, '#4a5560', 6)
    for (const [i, R, c, c2] of [[0, .375, '#3aa7cf', '#8fd3e6'], [1, .36, '#e8668f', '#f0cf4a'], [2, .345, '#b6cf3a', '#f0cf4a'], [3, .33, '#3aa7cf', '#8fd3e6']] as const) {
      const y = 1.69 - R, z = -.03 + i * .022, rz = (i - 1.5) * .05
      for (let s = 0; s < 12; s++) k.torus(R, .011, Math.sin(rz) * R * .3, y, z, s % 2 ? c : c2, 0, 0, Math.PI / 6, rz + s * Math.PI / 6)
    }
  } },

  /** 317: Fußsack für den Kinderwagen, grau meliert, hängt am Wandhaken. Oben die dunklere Öffnung, Reißverschluss in der Mitte, schwarzes Etikett unten. Der Haken ist Kulisse. */
  footmuff317: { w: .46, d: .14, h: 1.8, base: .86, lies: true, build(k) {
    const g = '#8b8b88', d = '#6a6b69'
    k.box(.05, .1, .02, 0, 1.72, -.06, '#4a5560', 0); k.rod([0, 1.76, -.06], [0, 1.77, .04], .012, '#4a5560', 6); k.box(.1, .14, .03, 0, 1.63, -.02, g, .012)
    k.box(.44, .62, .1, 0, .88, 0, g, .05); k.box(.4, .3, .09, 0, 1.38, -.005, g, .06); k.ball(.15, 0, 1.45, .03, d, 1.15, 1, .3)
    k.box(.008, .56, .004, 0, .9, .052, d, 0); for (const y of [1.02, 1.2, 1.36]) k.box(.42, .006, .004, 0, y, .051, d, 0); k.box(.05, .07, .004, -.12, .93, .053, '#17181a', 0)
  } },

  /** 325: gerollte Picknickdecke, rot, blau und weiß kariert, zwei dunkelblaue Gurte und Tragegriff. */
  blanket325: { w: .5, d: .24, h: .24, lies: true, free: true, build(k) {
    const cs = ['#c8453f', '#f1efe8', '#3d5a8f', '#f1efe8', '#c8453f', '#3d5a8f', '#f1efe8', '#c8453f']
    cs.forEach((c, i) => k.cyl(.105 + (i % 2) * .004, .105 + (i % 2) * .004, .062, -.217 + i * .062, .11, 0, c, 0, Math.PI / 2, 16))
    for (const x of [-.1, .1]) k.cyl(.113, .113, .03, x, .11, 0, '#22305a', 0, Math.PI / 2, 16)
    k.tube([[-.1, .22, 0], [-.05, .255, .0], [.05, .255, .0], [.1, .22, 0]], .01, '#22305a')
  } },

  /** 340: Toilettenglocke, schwarze Gummiglocke, heller Holzgriff. */
  plunger340: { w: .15, d: .15, h: .55, free: true, build(k) {
    k.lathe([[0, 0], [.07, 0], [.075, .03], [.06, .09], [.035, .13], [.018, .15], [0, .15]], 0, 0, 0, '#1d1e20', 16); k.cyl(.011, .012, .4, 0, .35, 0, '#d9c49a', 0, 0, 8)
  } },

  /** 319: Spielherd für den Tisch aus hellem Holz: zwei rote Kochfelder, vier bunte Drehknöpfe, Rückwand mit roter Leiste, daran zwei Pfannen, ein Topf auf dem Herd. */
  playstove319: { w: .5, d: .3, h: .45, free: true, build(k) {
    const wd = '#e3cfa2', st = '#c3c8cc'
    k.box(.5, .1, .3, 0, 0, 0, wd, .008); k.box(.52, .015, .31, 0, .1, 0, '#ecdcb6', .004); k.box(.44, .33, .015, 0, .115, -.135, wd, .004); k.box(.46, .045, .02, 0, .4, -.13, '#b23a34', .004)
    for (const s of [-1, 1]) k.box(.015, .3, .1, s * .225, .115, -.1, wd, .004)
    for (const [x, c] of [[-.18, '#3a4fa0'], [-.06, '#e2c23b'], [.06, '#4f9a4a'], [.18, '#e2c23b']] as const) { k.cyl(.035, .035, .012, x, .05, .152, c, Math.PI / 2, 0, 14); k.box(.012, .03, .012, x, .035, .158, '#22305a', 0) }
    for (const x of [-.12, .12]) { k.cyl(.075, .075, .004, x, .117, .03, '#17181a', 0, 0, 18); k.torus(.055, .006, x, .12, .03, '#d9483b', Math.PI / 2); k.torus(.03, .006, x, .12, .03, '#d9483b', Math.PI / 2) }
    // Topf mit Deckel rechts, Pfanne links, zwei Pfannen an der Leiste
    k.cyl(.055, .055, .08, .12, .162, .03, st, 0, 0, 16); k.cyl(.058, .058, .008, .12, .206, .03, '#aeb4b9', 0, 0, 16); k.ball(.01, .12, .218, .03, '#8d9399')
    k.cyl(.06, .045, .025, -.12, .135, .03, st, 0, 0, 16); k.rod([-.07, .14, .03], [.02, .15, .06], .005, st, 5)
    for (const [x, r] of [[-.1, .045], [.03, .055]] as const) { k.cyl(r, r, .012, x, .28, -.115, st, Math.PI / 2, 0, 16); k.rod([x, .28 + r, -.115], [x, .385, -.115], .004, st, 5) }
  } },

  /** 321: Spielzeug-Espressomaschine aus Holz: heller Sockel, türkiser Körper, grauer Bogen oben mit drei Knöpfen, rosa Tasse. */
  espresso321: { w: .17, d: .24, h: .28, free: true, build(k) {
    const tq = '#6fc4cf', gy = '#a39f99'
    k.box(.15, .015, .24, 0, 0, 0, '#e3cfa2', .006); k.box(.13, .2, .05, 0, .015, -.09, tq, .006); k.box(.15, .06, .17, 0, .2, -.035, gy, .025); k.box(.16, .02, .18, 0, .255, -.035, tq, .01)
    for (const x of [-.04, 0, .04]) k.cyl(.013, .013, .012, x, .23, .054, tq, Math.PI / 2, 0, 10)
    k.cyl(.022, .016, .04, 0, .17, -.02, '#232528', 0, 0, 10); k.rod([0, .18, -.02], [-.08, .185, .02], .008, '#e3cfa2', 6)
    k.cyl(.035, .028, .05, 0, .04, .05, '#d670b0', 0, 0, 14); k.torus(.016, .005, .04, .042, .05, '#d670b0')
  } },

  /** 320: Spielessen: Pizza aus Filz auf dem Brett, Korb mit Gemüse, blaue Kiste mit Eis, Spiegelei. */
  playfood320: { w: .46, d: .32, h: .14, lies: true, free: true, build(k) {
    k.box(.2, .01, .2, -.11, 0, .04, '#b9b7b0', .004); k.cyl(.09, .09, .012, -.11, .016, .04, '#e5c77a', 0, 0, 18); k.cyl(.075, .075, .006, -.11, .025, .04, '#d9372c', 0, 0, 6)
    k.cyl(.07, .055, .05, -.02, .025, -.09, '#c9a15e', 0, 0, 14); k.ball(.028, -.04, .07, -.09, '#4f9a4a'); k.ball(.024, 0, .075, -.1, '#e2c23b'); k.ball(.022, -.01, .07, -.065, '#e07a2c'); k.cyl(.012, .016, .07, -.05, .09, -.11, '#3f7a3a', .2, 0, 8)
    k.box(.12, .05, .08, .14, 0, .02, '#2f62b0', .01); k.cyl(.001, .02, .05, .115, .07, .02, '#e0a23b', 0, 0, 8); k.ball(.02, .115, .1, .02, '#f0e2c0'); k.cyl(.022, .018, .04, .16, .06, .02, '#e0723b', 0, 0, 10)
    k.cyl(.04, .04, .006, .1, .003, .12, '#f4f1ea', 0, 0, 12); k.ball(.014, .1, .008, .12, '#e8b93b', .6); k.box(.13, .008, .07, .0, 0, .13, '#e8d5a8', .003)
  } },

  /** 310: Lerntoilette wie eine kleine echte Toilette: cremeweiß, Spülkasten mit Chromknopf, ovale Brille ohne Deckel. */
  potty310: { w: .27, d: .38, h: .38, free: true, build(k) {
    const w = '#f1ede2', in_ = '#e2ddd0'
    k.lathe([[0, 0], [.105, 0], [.11, .02], [.075, .06], [.08, .12], [.115, .2], [.12, .215], [0, .215]], 0, 0, .05, w, 20, 1, 1.25)
    k.tube(E(.085, .115, .23, .05), .03, w, true); k.cyl(.075, .06, .012, 0, .222, .05, in_, 0, 0, 18)
    k.box(.26, .17, .11, 0, .2, -.135, w, .02); k.box(.27, .025, .12, 0, .355, -.135, w, .01); k.cyl(.02, .02, .008, 0, .384, -.135, '#b9bec3', 0, 0, 14); k.box(.06, .003, .04, .08, .38, -.135, in_, 0)
  } },

  /** 311: Töpfchen mit hoher Lehne, cremeweiß, vier Füße mit grauem Rand, grüner Dino auf der Lehne. */
  potty311: { w: .32, d: .36, h: .3, free: true, build(k) {
    const w = '#f1ede2', g = '#b9b9b4', dino = '#4f9a4a'
    k.lathe([[0, 0], [.1, 0], [.125, .03], [.12, .15], [.125, .17], [0, .17]], 0, 0, .03, w, 20, 1, 1.2)
    k.tube(E(.095, .115, .17, .03), .022, w, true); k.cyl(.085, .065, .012, 0, .168, .03, '#e2ddd0', 0, 0, 18)
    k.box(.2, .2, .04, 0, .1, -.125, w, .02, 0, 0, -.22); k.ball(.1, 0, .25, -.145, w, .55, 1, .22)
    for (const x of [-1, 1]) for (const z of [-1, 1]) { k.box(.07, .016, .09, x * .125, 0, .03 + z * .125, g, .006); k.box(.06, .03, .08, x * .115, .012, .03 + z * .115, w, .012) }
    // Dino vorn auf der Lehne: Körper, Kopf, Schwanz, blaue Bauchfläche, bunte Punkte
    k.ball(.022, 0, .235, -.118, dino, 1.25, 1, .3); k.ball(.014, .02, .265, -.122, dino, 1, 1.2, .3); k.cyl(.001, .012, .035, -.028, .228, -.118, dino, 0, 1.2, 6); k.ball(.011, .003, .23, -.113, '#4d78b8', 1.2, 1, .3)
    for (const [x, y, c] of [[-.045, .27, '#d9483b'], [.05, .24, '#e2b93b'], [-.01, .285, '#3f7fc0'], [.045, .29, '#d9483b']] as const) k.ball(.005, x, y, -.125, c, 1, 1, .4)
  } },

  /** 312: Toilettenaufsatz für Kinder, weiß mit hellgrünem Rand, Griffloch hinten, Spritzschutz vorn. Liegt auf dem Deckel der Toilette. */
  seat312: { w: .31, d: .37, h: .5, base: .43, lies: true, free: true, build(k) {
    const y = .44
    k.tube(E(.125, .155, y, 0), .016, '#a5c93a', true); k.tube(E(.105, .135, y + .022, 0), .038, '#f6f5f0', true)
    k.box(.12, .035, .05, 0, y + .01, -.15, '#f6f5f0', .015); k.box(.06, .012, .02, 0, y + .042, -.152, '#cfd3d2', .005); k.ball(.045, 0, y + .04, .135, '#f6f5f0', .6, 1.3, .5)
  } },

  /** 314: Strandschirm zusammengelegt in blauer Tasche, an die Wand gelehnt, weißer Sandanker mit Schraube außen dran, Tragegurt. */
  umbrella314: { w: .26, d: .3, h: 1.2, build(k) {
    const b = '#3f8fc4', d = '#2f5f9a', wt = '#eeeeea', A = [0, .0, .08] as const, B = [0, 1.14, -.1] as const
    const on = (f: number, x = 0, out = 0): [number, number, number] => [x, A[1] + (B[1] - A[1]) * f + out * .17, A[2] + (B[2] - A[2]) * f + out]
    k.rod(on(.02), on(.93), .058, b, 12); k.ball(.058, ...on(.02), b, .5); k.rod(on(.93), on(1), .045, d, 12); k.rod(on(.5), on(.56), .061, d, 12)
    k.rod(on(.62, 0, .0), on(.88, 0, .0), .062, '#dfe9ee', 12)
    // Sandanker: weißer Stab mit Schraubengang, steckt außen im Netz
    k.rod(on(.5, .075, .03), on(.98, .075, .03), .016, wt, 8); for (let i = 0; i < 5; i++) k.torus(.034 - i * .003, .008, ...on(.56 + i * .05, .075, .03), wt, Math.PI / 2 - .15, 0, Math.PI * 2, .35)
    k.ball(.022, ...on(1, .075, .03), wt)
    k.tube([on(.25, -.05, .03), on(.45, -.1, .1), on(.7, -.05, .03)], .008, d)
  } },

  /** 315: kleiner Puppenschlitten aus hellem Holz mit gebogener Lehne und grüner Zugschnur. Der kleine Pinguin darauf ist Kulisse und gehört nicht dazu. */
  dollsled: { w: .24, d: .5, h: .33, free: true, build(k) {
    const wd = '#e6cfa3', w2 = '#d9bf8f', gr = '#2f8f7a'
    for (const x of [-.1, .1]) { k.tube([[x, .012, -.22], [x, .012, .12], [x, .03, .2], [x, .085, .235]], .012, w2); for (const z of [-.15, .08]) k.box(.016, .075, .016, x, .02, z, wd, 0); k.box(.018, .016, .36, x, .09, -.04, wd, 0) }
    for (const z of [-.15, .08]) k.box(.22, .014, .02, 0, .078, z, w2, 0)
    for (const x of [-.066, -.022, .022, .066]) k.box(.034, .01, .34, x, .106, -.04, wd, 0)
    k.box(.2, .014, .016, 0, .085, .232, w2, 0)
    // Gebogene Lehne hinten und an den Seiten
    k.tube([[-.1, .1, .0], [-.105, .19, -.1], [-.09, .27, -.2], [0, .31, -.225], [.09, .27, -.2], [.105, .19, -.1], [.1, .1, .0]], .009, wd); for (const x of [-.1, .1]) k.rod([x, .1, -.15], [x * 1.02, .235, -.16], .007, wd, 6)
    k.tube([[-.1, .085, .235], [-.07, .02, .3], [0, .008, .34], [.06, .008, .29], [0, .008, .27], [.07, .02, .3], [.1, .085, .235]], .005, gr)
    // Stofftier als Kulisse: kleiner Pinguin, sitzt hinten auf den Latten
    k.ball(.045, 0, .16, -.1, '#3b4a63', 1.25, 1, .9); k.ball(.034, 0, .155, -.075, '#f4f1ea', 1.2, .9, .6); k.ball(.032, 0, .228, -.098, '#3b4a63'); k.ball(.008, 0, .222, -.064, '#e89a3b', .7, 1, 1.4)
    for (const x of [-.012, .012]) k.ball(.004, x, .236, -.07, '#17181a'); for (const x of [-1, 1]) { k.ball(.018, x * .047, .16, -.1, '#3b4a63', 1.6, .45, .8); k.ball(.014, x * .02, .115, -.07, '#e89a3b', .4, 1, 1.5) }
  } },

  /** 184: Schneekugel als rotes Geschenk mit goldener Schleife, in der Mitte der klare Block mit Tanne. */
  snowglobe: { w: .16, d: .12, h: .23, free: true, build(k) {
    k.box(.16, .05, .12, 0, 0, 0, '#c8352b', .006); k.box(.14, .09, .1, 0, .05, 0, '#dcecf0', .004); k.box(.16, .05, .12, 0, .14, 0, '#c8352b', .006)
    k.box(.03, .19, .124, 0, 0, 0, '#c9a548', 0); for (const s of [-1, 1]) k.torus(.025, .008, s * .028, .21, 0, '#c9a548', 0, 0, Math.PI * 2, 0)
    k.cyl(.001, .02, .05, .03, .085, .052, '#2f6b47', 0, 0, 8); k.ball(.012, -.03, .07, .052, '#c8352b')
  } },

  /** 185: Lebkuchendorf in einer weißen Schneehöhle auf rotem Sockel: braunes Haus, Schneemann, Tanne. */
  gingerbread: { w: .18, d: .15, h: .25, free: true, build(k) {
    k.cyl(.075, .08, .06, 0, .03, 0, '#c8352b', 0, 0, 18); k.ball(.09, 0, .15, -.01, '#f4f1ea', 1.15, 1, .8); k.cyl(.065, .065, .01, 0, .15, .055, '#9fc9d6', Math.PI / 2, 0, 18)
    k.box(.05, .06, .02, .005, .12, .06, '#6b4630', 0); k.box(.06, .015, .024, .005, .18, .06, '#f4f1ea', 0, 0, .3); k.ball(.016, -.035, .1, .068, '#ffffff'); k.ball(.011, -.035, .123, .068, '#ffffff'); k.cyl(.001, .014, .04, .04, .105, .068, '#2f6b47', 0, 0, 8)
  } },

  /** 130: Echo Dot, Kugel mit Regenbogenstoff auf schwarzem Fuß. */
  echodot: { w: .1, d: .1, h: .095, free: true, build(k) {
    k.cyl(.035, .038, .012, 0, .006, 0, '#17181a', 0, 0, 16); k.ball(.047, 0, .05, 0, '#e0a23b')
    for (const [y, c] of [[.022, '#7d5aa6'], [.034, '#3f7fc0'], [.046, '#3f9a6b'], [.058, '#e2c23b'], [.07, '#e0723b'], [.08, '#c8352b']] as const) k.torus(Math.sqrt(Math.max(.0001, .0475 ** 2 - (y - .05) ** 2)), .0065, 0, y, 0, c, Math.PI / 2)
  } },

  /** 223: Munddusche, weißes Gerät mit klarem Wassertank, Handstück an der Seite, Schlauch. */
  waterpik: { w: .2, d: .14, h: .25, free: true, build(k) {
    k.box(.14, .11, .13, -.02, 0, 0, '#f4f4f1', .02); k.box(.13, .11, .12, -.02, .11, 0, '#dfeaee', .015); k.box(.14, .02, .13, -.02, .22, 0, '#f4f4f1', .008); k.cyl(.02, .02, .01, -.05, .05, .067, '#c9cdd0', Math.PI / 2, 0, 12)
    k.cyl(.014, .016, .13, .075, .085, .02, '#f4f4f1', 0, 0, 8); k.rod([.075, .15, .02], [.085, .21, .02], .004, '#c9cdd0', 4); k.tube([[.075, .03, .02], [.09, .0, .05], [.03, .0, .075], [.0, .03, .066]], .005, '#e6e6e2')
  } },
}

/** Standfläche nach der Drehung um r (Bogenmaß): Breite in x und Tiefe in z. */
export function footprint(m: { w: number; d: number }, r = 0) { const c = Math.abs(Math.cos(r)), s = Math.abs(Math.sin(r)); return { w: m.w * c + m.d * s, d: m.w * s + m.d * c } }
export type { P3 }
