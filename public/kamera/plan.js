// Welche Ansichten je Art nötig sind. Grundlage: was apartment-sale wirklich zeigt (freigestelltes Foto, Quader mit Foto vorn, flach liegend, 3D-Modell nach Fotos).
// aim: level = Handy aufrecht auf Höhe des Artikels, down = Handy flach darüber, square = eins von beiden, free = egal
// low: ab welchem Winkel von oben ein Tipp kommt (sonst 60 Grad). Haltung ist immer nur ein Tipp, nie ein Fehler.
// near: Nahaufnahme, dort gelten nur Schärfe, Licht und Glanz. opt: darf übersprungen werden.
const damage = { id: 'damage', name: 'Any damage?', say: 'Scratch, stain or missing part? Take an honest close-up.', aim: 'free', near: true, opt: true }
const front = { id: 'front', name: 'Front', say: 'Show the front, a little from above is fine. Leave space all around.', aim: 'level' }
const back = { id: 'back', name: 'Back or other side', say: 'Turn the item around. Same distance.', aim: 'level', opt: true }
// shape: Hilfsrahmen im Kamerabild, icon: Bild auf der Auswahl
export const KINDS = [
  { id: 'small', name: 'Small item', sub: 'toy, lamp, kettle', shape: 'M20 0h60q20 0 20 20v60q0 20-20 20H20Q0 100 0 80V20Q0 0 20 0z', icon: 'M22 30h44v40q0 12-12 12H34q-12 0-12-12zM66 40h8q10 0 10 11t-10 11h-8', views: [front, back, damage] },
  { id: 'box', name: 'Box or book', sub: 'game, puzzle box', shape: 'M0 0h76v100H0z', icon: 'M24 14h54v72H24zM34 14v72M44 32h24M44 44h16', views: [
    { id: 'front', name: 'Cover', say: 'Straight on: all four edges parallel to the frame.', aim: 'square', box: true },
    { id: 'side', name: 'Thickness', say: 'Show the spine or the narrow side. We need it for the 3D box.', aim: 'free' },
    { id: 'inside', name: 'Back or inside', say: 'Back cover, open pages or the contents.', aim: 'free', near: true, opt: true }, damage] },
  { id: 'big', name: 'Furniture', sub: 'or anything big', shape: 'M0 0h100v64H0z', icon: 'M14 26h72v44H14zM14 48h72M50 26v44M22 70v10M78 70v10', views: [
    { ...front, say: 'Straight from the front. Bend down to the middle of the item.', low: 40 },
    { id: 'corner', name: 'From the corner', say: 'Step to one side so that front and side both show.', aim: 'level' },
    { id: 'side', name: 'Side', say: 'Straight from the side. Note width, depth and height too.', aim: 'level' }, damage] },
  { id: 'wear', name: 'Clothes', sub: 'hung up or laid flat', shape: 'M34 0L0 20l12 26 17-7v61h42V39l17 7 12-26L66 0Q50 16 34 0z', icon: 'M36 16l-22 13 8 17 11-5v43h34V41l11 5 8-17-22-13q-14 11-28 0z', views: [
    { ...front, say: 'Smooth it out. Hang it up or lay it flat, sleeves visible.', aim: 'square' }, { ...back, aim: 'square' },
    { id: 'label', name: 'Size label', say: 'Close-up, so that the size can be read.', aim: 'free', near: true, opt: true }, damage] },
  { id: 'flat', name: 'Flat item', sub: 'tray, plate, puzzle', shape: 'M12 0h76q12 0 12 12v46q0 12-12 12H12Q0 70 0 58V12Q0 0 12 0z', icon: 'M22 30h56q8 0 8 8v24q0 8-8 8H22q-8 0-8-8V38q0-8 8-8zM28 40h44v20H28z', views: [
    { id: 'top', name: 'From above', say: 'Lay it down. Hold the phone flat above it.', aim: 'down' },
    { id: 'back', name: 'Underside', say: 'Turn it over. Same distance.', aim: 'down', opt: true }, damage] },
  { id: 'shiny', name: 'Shiny or glass', sub: 'mirror, vase, metal', shape: 'M10 0h50q10 0 10 10v80q0 10-10 10H10Q0 100 0 90V10Q0 0 10 0z', icon: 'M32 14h36l-4 32q-2 9-10 10v20h12v8H34v-8h12V56q-8-1-10-10z', self: true, views: [
    { ...front, say: 'Flash off. Stand a little to the side, away from lamps and windows.' },
    { ...back, name: 'Second angle', say: 'Another angle, so that reflections move away.' }, damage] },
]
// [kurz im Livebild, ausführlich nach dem Foto]
export const SAY = {
  dark: ['Too dark. Turn on a light or open the curtains.', 'The photo is too dark. Add light and try again.'],
  blur: ['Blurry. Hold still or tap the item to refocus.', 'The photo is blurry. Hold the phone with both hands and wait a moment.'],
  none: ['I can’t make out the item. Try a plain background.', 'I can’t make out the item. A plain background in a different color helps.'],
  cut: ['Touches the edge. Step back.', 'The item touches the edge of the photo (red). Step back so there is space all around.'],
  small: ['Come closer.', 'The item is quite small in the photo. Come closer.'],
  glare: ['Bright spot. Move a little to the side.', 'A bright spot hides part of the item (red). Turn off the flash or move a little to the side.'],
  extra: ['Red area: part of the item? If not, move it away.', 'Is the red area part of your item? If not, move it away and try again.'],
  skew: ['Tilted. Hold the phone parallel to the cover.', 'One side looks shorter than the other. Hold the phone parallel to the cover.'],
  turn: ['Turned. Line it up with the frame.', 'The item is turned. Line it up with the frame.'],
  high: ['Tip: go a little lower.'],
  low: ['Tip: hold the phone flat above the item.'],
  roll: ['Tip: straighten the phone.'],
}
// Knopf „Improve photo“
export const BETTER = {
  steps: ['Finding the item…', 'Working on background and light…', 'Comparing with the original…'],
  why: {
    good: 'This photo is already good. The original stays.',
    unsure: 'I can’t separate the item cleanly, so the original stays.',
    dark: 'Too dark to improve. Add light and take it again.',
    blur: 'Improving can’t fix a blurry photo. Please take it again.',
    failed: 'That didn’t work on this phone. The original stays.',
  },
}
