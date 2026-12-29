import { judge, measure, N, SURE } from './check.js'
import { improve } from './improve.js'
import { look, model } from './look.js'
import { BETTER, KINDS, SAY } from './plan.js'

const app = document.getElementById('app'), file = document.getElementById('file')
const S = { kind: null, step: 0, shots: [], stream: null, tilt: null, live: 0, saved: true }
// Von der Verkäuferseite geöffnet (src/Camera.tsx): Fotos gehen direkt dorthin statt aufs Handy.
const HOST = parent !== window && new URLSearchParams(location.search).has('sale'), tell = m => parent.postMessage(m, location.origin)
const $ = s => app.querySelector(s)
const show = html => { app.innerHTML = html }
const on = (s, f) => { const e = $(s); if (e) e.onclick = f }
const view = () => S.kind.views[S.step]
const FOOT = `<p class="foot">${HOST ? 'Photos upload as soon as you accept them.' : 'Photos stay on this phone until you save or share them.'}<br>© 2026 Lisa Plank. All rights reserved.</p>`

/* Start */
function start() {
  stop(); Object.assign(S, { kind: null, step: 0, shots: [], saved: true, note: '' })
  show(`<div class="page">${HOST ? '<button class="line" id="x">✕ Close</button>' : ''}<h1>What are you photographing?</h1>
    <div class="kinds">${KINDS.map((k, i) => `<button data-k="${i}"><svg viewBox="0 0 100 100" aria-hidden="true"><path d="${k.icon}"/></svg>${k.name}<small>${k.sub}</small></button>`).join('')}</div>
    <ul class="tips"><li>Clear the space around the item.</li><li>Use a plain background in a different color.</li><li>Daylight is best. No flash.</li></ul>${FOOT}</div>`)
  if (HOST) on('#x', () => tell({ camera: 'end' }))
  app.querySelectorAll('[data-k]').forEach(b => { b.onclick = async () => { S.kind = KINDS[b.dataset.k]; b.disabled = true; await askTilt(); camera() } })
}

/* Neigung: am iPhone nur nach Erlaubnis, deshalb direkt beim Antippen fragen */
function askTilt() {
  if (S.tiltOn || !window.DeviceOrientationEvent) return
  const go = () => { S.tiltOn = true; addEventListener('deviceorientation', e => {
    if (e.beta == null || e.gamma == null) return
    const b = e.beta / 57.3, g = e.gamma / 57.3, x = Math.cos(b) * Math.sin(g), y = Math.sin(b), z = Math.cos(b) * Math.cos(g)
    const side = Math.abs(x) > Math.abs(y) // Handy quer gehalten
    S.tilt = { down: Math.asin(Math.max(-1, Math.min(1, z))) * 57.3, roll: Math.abs(Math.atan2(side ? y : x, Math.abs(side ? x : y))) * 57.3 }
  }) }
  if (!DeviceOrientationEvent.requestPermission) return go()
  return DeviceOrientationEvent.requestPermission().then(r => { if (r === 'granted') go() }, () => {})
}
function tiltIssue(t, v) {
  if (!t || v.aim === 'free') return null
  const flat = 90 - t.down
  if (v.aim === 'down') return flat > 25 ? 'low' : null
  if (v.aim === 'square' && t.down > 45) return flat > 25 ? 'low' : null
  return t.down > (v.low || 60) ? 'high' : t.down < 45 && t.roll > 12 ? 'roll' : null // etwas von oben ist normal
}

/* Kamera */
const stop = () => { S.live++; S.stream?.getTracks().forEach(t => t.stop()); S.stream = null }
const head = extra => `<div class="top"><button id="x" aria-label="Back to start">✕</button><div><b>${view().name}</b><small>${S.kind.name} · photo ${S.step + 1} of ${S.kind.views.length}${view().opt ? ' · optional' : ''}</small></div>${extra}</div>`
const leave = () => { if (HOST && S.shots.length) { stop(); tell({ camera: 'end' }) } else if (!S.shots.length || S.saved || confirm('Leave without saving your photos?')) start() }
async function camera() {
  const v = view(), run = ++S.live
  show(`<div class="cam">${head(v.opt ? '<button id="skip">Skip</button>' : '')}<div class="stage"><video playsinline muted autoplay></video><canvas id="over"></canvas></div>
    <div class="hint" id="hint" role="status"><span>${v.say}</span></div>
    <div class="bar"><button class="line" id="pick">Choose photo</button><button class="shut" id="shut" aria-label="Take photo" disabled></button>${S.shots.length ? `<button class="main" id="fin">Finish (${S.shots.length})</button>` : '<span></span>'}</div></div>`)
  on('#fin', done); if (S.note) { const n = document.createElement('p'); n.className = 'saved'; n.setAttribute('role', 'status'); n.textContent = S.note; $('.stage').append(n); S.note = ''; setTimeout(() => n.remove(), 6000) }
  on('#x', leave); on('#skip', next); on('#pick', pick)
  const video = $('video')
  try {
    if (!S.stream || S.stream.getVideoTracks()[0]?.readyState !== 'live') {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('no camera')
      const s = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 2560 }, height: { ideal: 1920 } } })
      if (run !== S.live) return s.getTracks().forEach(t => t.stop())
      S.stream = s
    }
    video.srcObject = S.stream; await video.play()
  } catch { if (run === S.live) noCamera(); return }
  if (run !== S.live) return
  const b = $('#shut'); b.disabled = false
  b.onclick = () => { const c = canvas(video, video.videoWidth, video.videoHeight); S.live++; check(c) }
  watch(video, run)
}
function noCamera() {
  stop()
  show(`<div class="cam">${head(view().opt ? '<button id="skip">Skip</button>' : '')}<div class="page"><h2>The camera is not available</h2>
    <p>${view().say}</p><p>Take the picture with your normal camera app or choose one you already have. It gets the same check here.</p>
    <button class="main" id="pick">Choose or take a photo</button><button class="line" id="again">Try the camera again</button>${S.shots.length ? `<button class="line" id="fin">Finish (${S.shots.length})</button>` : ''}<p>To allow the camera, open the website settings of your browser and set Camera to Allow.</p></div></div>`)
  on('#x', leave); on('#skip', next); on('#pick', pick); on('#again', camera); on('#fin', done)
}
function pick() { file.value = ''; file.click() }
file.onchange = async () => {
  const f = file.files[0]; if (!f) return
  const im = new Image(), u = URL.createObjectURL(f); im.src = u; S.live++
  try { await im.decode() } catch { URL.revokeObjectURL(u); alert('This photo can’t be opened here. Please choose a JPEG photo.'); return camera() }
  const c = canvas(im, im.naturalWidth, im.naturalHeight); URL.revokeObjectURL(u); check(c)
}
function canvas(src, w, h) { // höchstens 2400, mehr braucht der Verkauf nicht. Neu gezeichnet, also ohne Standort und Uhrzeit.
  const k = Math.min(1, 2400 / Math.max(w, h)), c = document.createElement('canvas'); c.width = Math.round(w * k); c.height = Math.round(h * k)
  const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(src, 0, 0, c.width, c.height); return c
}

/* Live: Licht, Schärfe, Neigung ständig. Der Umriss kommt nach, so schnell das Gerät kann. */
async function watch(video, run) {
  let last = '', seen = 0, slow = null, busy = false
  const outline = async () => {
    busy = true; const t = performance.now(), r = await look(video, video.videoWidth, video.videoHeight)
    if (run === S.live && r.mask) slow = { list: judge(measure({ ...r, fine: null }), view()), at: performance.now(), took: performance.now() - t }
    busy = false
  }
  while (run === S.live) {
    const w = video.videoWidth, h = video.videoHeight, v = view()
    if (w) {
      if (!v.near && !busy && !(slow?.took > 4000)) outline() // sehr langsame Handys: Umriss nur nach dem Foto
      const quick = judge(measure(await look(video, w, h, false)), { near: true }).filter(o => o.id !== 'glare' || v.near)
      if (run !== S.live) return
      const t = tiltIssue(S.tilt, v), fresh = slow && performance.now() - slow.at < 3500 + slow.took, old = fresh ? slow.list.filter(o => o.id !== 'dark') : []
      const hit = quick[0] || old[0] || (t && { id: t }), id = hit?.id || (fresh ? 'good' : '')
      if (id === last) seen++; else { last = id; seen = 1 }
      if (seen >= (id === 'blur' ? 5 : 2)) { // kein Flackern: erst wenn es zweimal hintereinander so ist
        const e = $('#hint'); e.className = 'hint' + (hit ? (SURE.includes(id) ? ' bad' : ' tip') : id === 'good' ? ' good' : '')
        const txt = hit ? SAY[id][0] : id === 'good' ? 'Looks good. Hold still and take the photo.' : v.say
        if (e.textContent !== txt) e.innerHTML = `<b>${txt}</b>`
      }
      paint($('#over'), w, h, seen >= (id === 'blur' ? 5 : 2) ? hit : null, v)
    }
    await new Promise(r => setTimeout(r, 250))
  }
}
/** Rahmen, rote Stellen und (nach dem Foto) der gefundene Umriss */
function paint(c, w, h, hit, guide, item) {
  const red = hit && SURE.includes(hit.id), k = 900 / Math.max(w, h), W = c.width = Math.round(w * k), H = c.height = Math.round(h * k), x = c.getContext('2d')
  if (item || hit?.area?.length === N * N) {
    const t = document.createElement('canvas'); t.width = t.height = N; const y = t.getContext('2d'), d = y.createImageData(N, N)
    for (let i = 0; i < N * N; i++) {
      if (hit?.area?.length === N * N && hit.area[i]) d.data.set(red ? [229, 32, 43, 150] : [255, 214, 60, 130], i * 4)
      else if (item?.[i] && !(item[i - 1] && item[i + 1] && item[i - N] && item[i + N])) d.data.set([60, 230, 140, 255], i * 4)
    }
    y.putImageData(d, 0, 0); x.drawImage(t, 0, 0, W, H)
  }
  if (hit?.id === 'glare') { // kleine Flecken übersieht man, deshalb ein Kreis darum
    let x0 = N, y0 = N, x1 = 0, y1 = 0; hit.area.forEach((v, i) => { if (v) { const a = i % N, b = (i / N) | 0; x0 = Math.min(x0, a); x1 = Math.max(x1, a); y0 = Math.min(y0, b); y1 = Math.max(y1, b) } })
    x.lineWidth = 9; x.strokeStyle = '#ffd63c'; x.beginPath(); x.ellipse((x0 + x1) / 2 / N * W, (y0 + y1) / 2 / N * H, (x1 - x0) / 2 / N * W + 34, (y1 - y0) / 2 / N * H + 34, 0, 0, 7); x.stroke()
  }
  if (hit?.area?.length === 4) { x.fillStyle = 'rgba(229,32,43,.75)'; const b = 26; hit.area.forEach((v, i) => { if (v) x.fillRect(...[[0, 0, b, H], [0, 0, W, b], [W - b, 0, b, H], [0, H - b, W, b]][i]) }) }
  if (guide && !guide.near) {
    const g = document.createElementNS('http://www.w3.org/2000/svg', 'path'), svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); g.setAttribute('d', S.kind.shape); svg.append(g); svg.style.cssText = 'position:absolute;width:0;height:0'; document.body.append(svg)
    const b = g.getBBox(), s = Math.min(W * .74 / b.width, H * .74 / b.height), p = new Path2D(); svg.remove()
    p.addPath(new Path2D(S.kind.shape), new DOMMatrix([s, 0, 0, s, (W - b.width * s) / 2, (H - b.height * s) / 2]))
    x.setLineDash([16, 12]); x.lineWidth = 7; x.strokeStyle = 'rgba(0,0,0,.45)'; x.stroke(p); x.lineWidth = 4; x.strokeStyle = red ? '#ff8a90' : '#fff'; x.stroke(p)
  }
}

/* Prüfung nach dem Foto */
async function check(c) {
  const run = S.live, v = view()
  show(`<div class="cam">${head('')}<div class="stage"><canvas id="pic"></canvas><canvas id="over"></canvas></div><div class="hint" id="hint" role="status"><b>Checking…</b></div><div class="bar" id="bar"></div></div>`)
  on('#x', leave); const pic = $('#pic'); pic.width = c.width; pic.height = c.height; pic.getContext('2d').drawImage(c, 0, 0)
  const timer = setTimeout(() => { if (run === S.live && model.state === 'loading' && $('#hint')) $('#hint').innerHTML = '<b>Getting ready. This takes longer the first time.</b>' }, 2500)
  const r = await look(c, c.width, c.height, !v.near); clearTimeout(timer)
  if (run !== S.live || !$('#bar')) return
  const res = measure(r), list = judge(res, v)
  const hit = list[0], more = list.length - 1, red = hit && SURE.includes(hit.id)
  paint($('#over'), c.width, c.height, hit, null, res.areas.item)
  $('#hint').className = 'hint ' + (red ? 'bad' : hit ? 'tip' : 'good')
  $('#hint').innerHTML = hit ? `<b>${red ? '' : 'Good photo. '}${SAY[hit.id][1]}</b>${red && more ? `<span>${more} more thing${more > 1 ? 's' : ''} to improve</span>` : ''}`
    : `<b>No problems found.</b><span>${S.kind.self ? 'Can you see yourself or a lamp in it? Then try again.' : res.areas.item ? 'Is the green line around your item?' : v.near ? 'Is everything easy to see?' : 'The outline could not be checked.'}</span>`
  $('#bar').innerHTML = `<button class="line wide" id="better">✨ Improve photo</button>${red ? '<button class="line" id="keep">Use anyway</button><button class="main" id="redo">Try again</button>' : '<button class="line" id="redo">Try again</button><button class="main" id="keep">Looks good</button>'}`
  on('#redo', camera); on('#keep', () => keep(c)); on('#better', () => better(c))
}
async function keep(c) {
  app.querySelectorAll('#bar button').forEach(b => { b.disabled = true })
  const v = view(), blob = await new Promise(ok => c.toBlob(ok, 'image/jpeg', .9)); S.shots = S.shots.filter(s => s.id !== v.id)
  S.shots.push({ id: v.id, name: v.name, blob, url: URL.createObjectURL(blob) }); S.saved = HOST; S.note = `✓ ${v.name}: ${HOST ? 'uploading' : 'kept'}. Same item again, or Finish.`; if (HOST) tell({ camera: 'photo', blob }); next()
}

/* Aufbereiten: nur auf Wunsch. Das Original bleibt daneben bestehen, die Person entscheidet. */
async function better(c) {
  const run = S.live, hint = $('#hint'), bar = $('#bar'), here = () => run === S.live && hint.isConnected
  app.querySelectorAll('#bar button').forEach(b => { b.disabled = true }); hint.className = 'hint work'
  hint.innerHTML = '<b id="say"></b><progress max="4" value="0" aria-label="Improving the photo"></progress><span>The original stays safe.</span>'
  const step = n => { if (here()) { $('#say').textContent = BETTER.steps[n - 1]; const p = hint.querySelector('progress'); p.value = Math.max(p.value, n) } }
  let r; try { r = await improve(c, view(), look, step) } catch { r = { why: 'failed' } }
  if (!here()) return
  if (!r.canvas) {
    hint.className = 'hint'; hint.innerHTML = `<b>${BETTER.why[r.why]}</b>`; $('#better').remove()
    return bar.querySelectorAll('button').forEach(b => { b.disabled = false })
  }
  const pic = $('#pic'), both = document.createElement('div'); both.className = 'both'; both.innerHTML = '<button data-v="0">Original</button><button data-v="1">Improved</button>'; $('.stage').append(both); $('#over').hidden = true
  const see = n => { const x = pic.getContext('2d'); x.drawImage(n ? r.canvas : c, 0, 0); both.querySelectorAll('button').forEach((b, i) => b.setAttribute('aria-pressed', i === n)) }
  both.onclick = e => { const n = e.target.dataset.v; if (n) see(+n) }; see(1)
  hint.className = 'hint'; hint.innerHTML = `<b>${[r.cut && 'Plain background', r.light && 'more light'].filter(Boolean).join(', ').replace(/^m/, 'M')}. Which one is better?</b><span>Tap above to compare. Is any part of the item missing?</span>`
  bar.innerHTML = '<button class="line" id="orig">Use original</button><button class="main" id="new">Use improved</button>'
  on('#orig', () => keep(c)); on('#new', () => keep(r.canvas))
}
function next() { if (S.step < S.kind.views.length - 1) { S.step++; camera() } else done() }

/* Ende */
function files() {
  const n = ($('#name').value.trim() || S.kind.name).toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'item'
  return S.shots.map((s, i) => new File([s.blob], `${n}-${i + 1}-${s.id}.jpg`, { type: 'image/jpeg' }))
}
function done() {
  stop(); if (HOST) return tell({ camera: 'end' })
  const share = !!navigator.canShare?.({ files: [new File(['x'], 'x.jpg', { type: 'image/jpeg' })] })
  show(`<div class="page"><h1>${S.shots.length ? 'All done' : 'No photos yet'}</h1>
    <div class="shots">${S.shots.map(s => `<figure><img src="${s.url}" alt="${s.name}"><figcaption>${s.name}</figcaption></figure>`).join('')}</div>
    ${S.shots.length ? `<label>Name of the item (optional)<input id="name" autocomplete="off" maxlength="40" placeholder="Red teapot"></label>
    ${share ? '<button class="main" id="share">Save or share photos</button><button class="line" id="down">Download instead</button>' : '<button class="main" id="down">Download photos</button>'}<p id="msg" role="status"></p>` : ''}
    <button class="text" id="new">Next item</button>${FOOT}</div>`)
  on('#new', leave)
  on('#share', async () => { try { await navigator.share({ files: files() }); S.saved = true; $('#msg').textContent = 'Shared. Please check that all photos arrived.' } catch (e) { if (e.name !== 'AbortError') $('#msg').textContent = 'Sharing did not work. Please use “Download instead”.' } })
  on('#down', async () => {
    for (const f of files()) { const a = document.createElement('a'), u = URL.createObjectURL(f); a.href = u; a.download = f.name; a.click(); setTimeout(() => URL.revokeObjectURL(u), 60000); await new Promise(r => setTimeout(r, 400)) }
    S.saved = true; $('#msg').textContent = 'Download started. Please check that all photos arrived.'
  })
}
addEventListener('beforeunload', e => { if (!S.saved) e.preventDefault() })
document.addEventListener('visibilitychange', () => { if (!document.hidden && $('video') && S.stream?.getVideoTracks()[0]?.readyState !== 'live') camera() })
start()
