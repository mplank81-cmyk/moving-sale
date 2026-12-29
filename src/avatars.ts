// Eigene Figuren, als SVG gezeichnet. Nur feste Texte aus dieser Datei, nichts von außen: darf als HTML eingesetzt werden.
let n = 0
const rg = (id: string, a: string, b: string, c: string, x = .35, y = .25) => `<radialGradient id="${id}" cx="${x}" cy="${y}" r=".95"><stop offset="0" stop-color="${a}"/><stop offset=".5" stop-color="${b}"/><stop offset="1" stop-color="${c}"/></radialGradient>`
const glove = `<g><rect x="6" y="-7.5" width="33" height="13" rx="6.5" fill="#fff"/><rect x="-6" y="-13" width="27" height="28" rx="12" fill="#fff"/><path d="M4 -10Q5 -24 12 -23Q18 -21 14 -8Z" fill="#fff"/><path d="M12 5.5h9M11 10.5h7" stroke="#c3cdd9" stroke-width="2.4" stroke-linecap="round"/><path d="M-5 9Q2 17 14 14" stroke="#d5dde6" stroke-width="3" fill="none" stroke-linecap="round"/><rect x="-10" y="-10" width="8" height="22" rx="4" fill="#dfe6ee"/></g>`
const mitt = `<g><rect x="-6" y="-13" width="28" height="27" rx="13" fill="#fff"/><path d="M3 -9Q3 -23 10 -22Q17 -20 13 -7Z" fill="#fff"/><path d="M-4 9Q4 16 15 11" stroke="#d5dde6" stroke-width="3" fill="none" stroke-linecap="round"/><rect x="-10" y="-10" width="8" height="22" rx="4" fill="#dfe6ee"/></g>`
const arms = (lx: number, rx: number, y: number, c: string, len = 30) => { const a = (h: string) => `<path d="M0 0Q${len / 2} 5 ${len} 0" stroke="${c}" stroke-width="13" stroke-linecap="round" fill="none"/><g transform="translate(${len + 8} 0)">${h}</g>`; return `<g transform="translate(${lx} ${y}) scale(-1 1)"><g class="al">${a(mitt)}</g></g><g transform="translate(${rx} ${y})"><g class="ar">${a(glove)}</g></g>` }
const soft = (x: number, y: number, r: number, c: string) => `<g class="eye" style="transform-origin:${x}px ${y}px"><ellipse cx="${x}" cy="${y}" rx="${r * .88}" ry="${r}" fill="#33263a"/><g class="look half"><ellipse cx="${x}" cy="${y + r * .4}" rx="${r * .5}" ry="${r * .34}" fill="${c}" opacity=".85"/><circle cx="${x - r * .26}" cy="${y - r * .36}" r="${r * .31}" fill="#fff"/><circle cx="${x + r * .3}" cy="${y + r * .22}" r="${r * .15}" fill="#fff"/><circle cx="${x - r * .2}" cy="${y + r * .5}" r="${r * .09}" fill="#fff"/></g></g>`
const mouth = (x: number, y: number, w = 8, c = '#7a4656') => `<path d="M${x - w} ${y}q${w / 2} ${w * .8} ${w} 0q${w / 2} ${w * .8} ${w} 0" fill="none" stroke="${c}" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round"/>`
const blush = (x: number, y: number, d: number) => `<ellipse cx="${x - d}" cy="${y}" rx="13" ry="8" fill="#ff9aa8" opacity=".5"/><ellipse cx="${x + d}" cy="${y}" rx="13" ry="8" fill="#ff9aa8" opacity=".5"/>`
const feet = (c: string, d: number, w = 26) => `<ellipse cx="${150 - d}" cy="262" rx="${w}" ry="14" fill="${c}"/><ellipse cx="${150 + d}" cy="262" rx="${w}" ry="14" fill="${c}"/>`
const ART: Record<string, (u: string) => string> = {
  clover: u => `<defs>${rg(u + 'b', '#fffaf2', '#fbeadb', '#ecccb8')}${rg(u + 'e', '#ffdfe2', '#ffc6cd', '#f5a9b5')}</defs>
    <path class="earL" d="M122 82Q84 40 92 14Q112 0 132 34Q142 58 142 78Z" fill="url(#${u}b)"/><path d="M121 66Q100 40 103 24Q114 22 125 44Q131 56 131 68Z" fill="url(#${u}e)"/><path class="earR" d="M160 78Q164 40 190 18Q214 12 214 36Q234 54 244 78Q246 92 234 92Q214 82 206 58Q196 60 182 84Z" fill="url(#${u}b)"/><path d="M174 70Q180 44 196 32Q204 34 202 46Q190 54 182 74Z" fill="url(#${u}e)"/>
    ${feet('#f7ddca', 30)}<path d="M150 158Q204 160 200 214Q196 258 150 258Q104 258 100 214Q96 160 150 158Z" fill="url(#${u}b)"/><ellipse cx="150" cy="222" rx="30" ry="28" fill="#fff" opacity=".8"/>
    ${arms(108, 192, 200, '#f3d6c2', 24)}<ellipse cx="150" cy="122" rx="76" ry="62" fill="url(#${u}b)"/>
    <path d="M100 172Q150 194 200 172Q206 186 198 192Q150 210 102 192Q94 186 100 172Z" fill="#9fd8c6"/><path d="M182 190L200 224L184 226L172 194Z" fill="#86c9b4"/>
    ${soft(117, 124, 21, '#c78a9b')}${soft(183, 124, 21, '#c78a9b')}${blush(150, 148, 58)}<path d="M143 140h14l-7 8z" fill="#f28d9d"/>${mouth(150, 151)}`,
  honey: u => `<defs>${rg(u + 'b', '#ffe6b5', '#f6c987', '#dba15c')}</defs>
    <circle cx="92" cy="70" r="25" fill="url(#${u}b)"/><circle cx="208" cy="70" r="25" fill="#e8b474"/><circle cx="92" cy="72" r="13" fill="#ffd9c7"/><circle cx="208" cy="72" r="13" fill="#ffd0bb"/>
    ${feet('#e6b06d', 34, 28)}<circle cx="116" cy="261" r="8" fill="#ffd9c7"/><circle cx="184" cy="261" r="8" fill="#ffd9c7"/><path d="M150 150Q216 156 210 216Q204 260 150 260Q96 260 90 216Q84 156 150 150Z" fill="url(#${u}b)"/><path d="M112 196Q150 182 188 196L184 246Q150 260 116 246Z" fill="#b9d6f2"/><path d="M112 196L106 166M188 196L194 166" stroke="#b9d6f2" stroke-width="9"/><path d="M130 216h40v16q-20 10 -40 0z" fill="#d8e8f8"/><path d="M150 230c-9 -7 -9 -14 -4 -14q3 0 4 3q1 -3 4 -3c5 0 5 7 -4 14z" fill="#ff9aa8"/>
    ${arms(98, 202, 192, '#eab972', 28)}<ellipse cx="150" cy="116" rx="80" ry="66" fill="url(#${u}b)"/><ellipse cx="150" cy="144" rx="33" ry="24" fill="#fff3dd"/>
    ${soft(113, 116, 20, '#a8683c')}${soft(187, 116, 20, '#a8683c')}${blush(150, 142, 58)}<path d="M138 131q12 -8 24 0q-2 11 -12 11q-10 0 -12 -11z" fill="#6b4236"/>${mouth(150, 149, 9, '#6b4236')}`,
  fig: u => `<defs>${rg(u + 'b', '#dcf7e4', '#a9e2c4', '#74bfa2')}${rg(u + 'q', '#fff0d6', '#ffd9b0', '#f5b98e')}</defs>
    <path d="M196 232Q252 246 258 206Q276 214 268 236Q250 272 184 256Z" fill="#8fd0b2"/><path d="M258 206l-10 -14l20 -2z" fill="#ffc79a"/>
    <g class="wingL"><path d="M100 166Q48 116 30 152Q38 160 36 176Q52 174 58 188Q72 182 98 194Z" fill="url(#${u}q)"/></g><g class="wingR"><path d="M200 166Q252 116 270 152Q262 160 264 176Q248 174 242 188Q228 182 202 194Z" fill="url(#${u}q)"/></g>
    ${feet('#8fd0b2', 28, 23)}<path d="M150 152Q202 158 198 214Q194 256 150 256Q106 256 102 214Q98 158 150 152Z" fill="url(#${u}b)"/><path d="M150 170Q180 176 178 212Q174 246 150 246Q126 246 122 212Q120 176 150 170Z" fill="#fff4dc"/><path d="M126 198q24 8 48 0M124 216q26 8 52 0M130 233q20 6 40 0" stroke="#f3d9ab" stroke-width="3.500" fill="none" stroke-linecap="round"/>
    <path d="M106 66Q92 40 104 30Q122 38 126 60ZM194 66Q208 40 196 30Q178 38 174 60Z" fill="#ffd9b0"/><path d="M136 56q4 -20 14 -22q10 2 14 22z" fill="#ffc79a"/>
    ${arms(108, 192, 200, '#97d6b8', 24)}<ellipse cx="150" cy="114" rx="78" ry="62" fill="url(#${u}b)"/><ellipse cx="150" cy="142" rx="44" ry="25" fill="#d5f4df"/>
    ${soft(112, 108, 23, '#4c9a86')}${soft(188, 108, 23, '#4c9a86')}${blush(150, 138, 60)}<circle cx="142" cy="132" r="2.800" fill="#4d8f78"/><circle cx="158" cy="132" r="2.800" fill="#4d8f78"/>${mouth(150, 146, 10, '#3f7d68')}`,
  bubbles: u => `<defs>${rg(u + 'b', '#e3f1ff', '#b3d4f7', '#7fa9de')}</defs>
    <g class="spout"><path d="M150 66Q148 40 128 36M150 66Q152 38 174 34" stroke="#a9dcf5" stroke-width="8" fill="none" stroke-linecap="round"/><circle cx="122" cy="46" r="6" fill="#c4e9fb"/><circle cx="181" cy="44" r="6" fill="#c4e9fb"/><circle cx="150" cy="30" r="5" fill="#c4e9fb"/></g>
    <path class="tail" d="M216 190Q252 184 252 146Q232 142 230 122Q250 112 264 130Q280 116 294 132Q290 152 272 154Q274 214 212 226Z" fill="#8fb8e8"/>
    <path d="M150 66C218 66 246 118 240 168C234 222 196 244 150 244C104 244 66 222 60 168C54 118 82 66 150 66Z" fill="url(#${u}b)"/><path d="M70 186Q150 214 230 186Q214 244 150 244Q86 244 70 186Z" fill="#fff8ee"/><path d="M104 208q3 14 8 24M134 214q1 14 4 26M166 214q-1 14 -4 26M196 208q-3 14 -8 24" stroke="#e8dccb" stroke-width="3.500" stroke-linecap="round" fill="none"/>
    <path d="M92 88q-14 16 -16 38" stroke="#fff" stroke-width="8" stroke-linecap="round" fill="none" opacity=".7"/><g transform="translate(206 84) rotate(24)"><path d="M0 0q-20 -16 -22 2q2 16 22 -2q20 -16 22 2q-2 16 -22 -2z" fill="#ffb3bd"/><circle r="6" fill="#ff98a6"/></g>
    ${arms(76, 224, 192, '#9cc3ee', 22)}${soft(110, 144, 23, '#4a78b8')}${soft(190, 144, 23, '#4a78b8')}${blush(150, 174, 62)}${mouth(150, 166, 11, '#4a6490')}`,
  maple: u => `<defs>${rg(u + 'b', '#ffdcbc', '#fbb88b', '#e08d61')}</defs>
    <path class="tail" d="M196 238Q262 246 268 186Q270 146 244 128Q246 160 222 178Q200 196 190 220Z" fill="url(#${u}b)"/><path d="M268 186Q270 146 244 128Q246 148 236 162Q254 162 268 186Z" fill="#fff6e9"/>
    <path d="M84 100Q66 40 82 26Q108 32 130 66Z" fill="url(#${u}b)"/><path d="M216 100Q234 40 218 26Q192 32 170 66Z" fill="#eea376"/><path d="M92 76Q82 50 88 42Q102 48 114 66Z" fill="#fff0e2"/><path d="M208 76Q218 50 212 42Q198 48 186 66Z" fill="#ffe6d3"/>
    ${feet('#b9705a', 27, 22)}<path d="M150 154Q200 160 196 214Q192 256 150 256Q108 256 104 214Q100 160 150 154Z" fill="url(#${u}b)"/><path d="M150 176Q176 186 172 216Q168 242 150 242Q132 242 128 216Q124 186 150 176Z" fill="#fff6e9"/>
    ${arms(110, 190, 202, '#efa478', 24)}<path d="M150 58Q222 56 230 108Q222 150 150 178Q78 150 70 108Q78 56 150 58Z" fill="url(#${u}b)"/><path d="M71 112Q104 108 122 134Q136 152 150 152Q164 152 178 134Q196 108 229 112Q218 150 150 178Q82 150 71 112Z" fill="#fff6e9"/>
    <path d="M106 170Q150 192 194 170Q202 182 194 190Q150 206 106 190Q98 182 106 170Z" fill="#c3b1e6"/><circle cx="150" cy="198" r="9" fill="#ffd98a"/>
    ${soft(113, 116, 21, '#9a5b3c')}${soft(187, 116, 21, '#9a5b3c')}${blush(150, 140, 56)}<ellipse cx="150" cy="142" rx="9" ry="6.500" fill="#5b3a40"/>${mouth(150, 153, 8)}`,
  cozy: u => `<defs>${rg(u + 'b', '#fffaf0', '#fdebd2', '#efcfa9')}${rg(u + 'r', '#ffc9c4', '#f7a49f', '#dd7f80')}</defs>
    <rect x="188" y="40" width="24" height="48" rx="6" fill="#e9b7a0"/><rect x="183" y="34" width="34" height="12" rx="6" fill="#f3cdb9"/><g class="spout"><path d="M200 24c-10 -8 -10 -17 -4 -17q3 0 4 4q1 -4 4 -4c6 0 6 9 -4 17z" fill="#ffb3bd"/></g>
    ${feet('#e39a94', 34, 24)}<path d="M84 122H216V232Q216 252 196 252H104Q84 252 84 232Z" fill="url(#${u}b)"/>
    <path d="M150 34Q158 34 166 41L246 112Q256 126 240 132H60Q44 126 54 112L134 41Q142 34 150 34Z" fill="url(#${u}r)"/><path d="M76 118q12 10 24 0q12 10 24 0q12 10 24 0q12 10 24 0q12 10 24 0q12 10 24 0M112 84q12 9 24 0q12 9 26 0q12 9 24 0" stroke="#fff" stroke-width="4.500" fill="none" stroke-linecap="round" opacity=".55"/><circle cx="150" cy="66" r="13" fill="#fff3c9"/><path d="M150 54v24M138 66h24" stroke="#e58f8c" stroke-width="4"/>
    <path d="M136 252V232Q136 218 150 218Q164 218 164 232V252Z" fill="#a9d5c4"/><circle cx="158" cy="237" r="2.800" fill="#fff"/><g fill="#a5d7b2"><circle cx="98" cy="246" r="10"/><circle cx="112" cy="250" r="8"/><circle cx="202" cy="246" r="10"/><circle cx="188" cy="250" r="8"/></g><circle cx="98" cy="241" r="3.500" fill="#ffb3bd"/><circle cx="203" cy="241" r="3.500" fill="#fff0b8"/>
    ${arms(88, 212, 196, '#f3d5ae', 26)}${soft(118, 168, 22, '#b06f78')}${soft(182, 168, 22, '#b06f78')}${blush(150, 195, 50)}${mouth(150, 192, 10)}`,
  twinkle: u => `<defs>${rg(u + 'b', '#fff9d6', '#ffe99a', '#f5c966')}<radialGradient id="${u}g"><stop offset="0" stop-color="#fff0b0" stop-opacity=".9"/><stop offset="1" stop-color="#fff0b0" stop-opacity="0"/></radialGradient></defs><circle class="glow" cx="150" cy="160" r="128" fill="url(#${u}g)"/>
    ${arms(78, 222, 164, '#f8d880', 20)}
    <path d="M150 54Q160 54 166 68L184 108L228 114Q250 118 236 136L206 168L214 214Q216 238 194 228L150 208L106 228Q84 238 86 214L94 168L64 136Q50 118 72 114L116 108L134 68Q140 54 150 54Z" fill="url(#${u}b)" stroke="url(#${u}b)" stroke-width="22" stroke-linejoin="round"/>
    <path d="M112 84Q140 26 206 40Q236 50 240 88Q214 66 190 84Q152 66 112 84Z" fill="#c9b8ea"/><path d="M108 82Q150 60 194 82Q200 94 190 98Q150 80 114 98Q102 94 108 82Z" fill="#fff"/><circle cx="241" cy="94" r="13" fill="#fff"/><g fill="#fff6cf"><circle cx="166" cy="54" r="4.500"/><circle cx="196" cy="60" r="4"/><circle cx="142" cy="66" r="3.500"/></g>
    ${soft(121, 146, 22, '#b98235')}${soft(179, 146, 22, '#b98235')}${blush(150, 172, 52)}${mouth(150, 168, 10)}`
}
export interface Guide { id: string; name: string; what: string; move: string; hi: string }
export const GUIDES: Guide[] = [
  { id: 'cozy', name: 'Roombye', what: 'little house', move: 'wobble', hi: 'Welcome! I am Roombye. Shall I show you around?' },
  { id: 'clover', name: 'Clover', what: 'bunny', move: 'hop', hi: 'Hi, I am Clover! Hop along, I will show you around.' },
  { id: 'honey', name: 'Honey', what: 'bear', move: 'wobble', hi: 'Hello, I am Honey. Come on in and look around with me!' },
  { id: 'fig', name: 'Fig', what: 'baby dragon', move: 'fly', hi: 'Hi, I am Fig! I am small, but I know every corner.' },
  { id: 'bubbles', name: 'Bubbles', what: 'whale', move: 'float', hi: 'Hello, I am Bubbles. Let us float through the rooms!' },
  { id: 'maple', name: 'Maple', what: 'fox', move: 'hop', hi: 'Hi, I am Maple! I sniff out the nicest things.' },
  { id: 'twinkle', name: 'Twinkle', what: 'star', move: 'float', hi: 'Hello, I am Twinkle. Shall we find some stars?' }
]
export const HAND = `<svg viewBox="-14 -28 58 48" aria-hidden="true">${glove}</svg>`
export const avatar = (id: string) => `<svg viewBox="0 0 300 290" aria-hidden="true"><ellipse class="shade" cx="150" cy="278" rx="62" ry="8" fill="#0b1826" opacity=".18"/><g class="move">${ART[id]!(`av${n++}`)}</g></svg>`
