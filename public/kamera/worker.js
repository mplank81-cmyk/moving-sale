// Findet den Artikel im Bild. Läuft neben der Oberfläche und nur auf diesem Gerät.
import * as ort from './vendor/ort.wasm.min.mjs'
ort.env.wasm.numThreads = 1
ort.env.wasm.wasmPaths = new URL('./vendor/', import.meta.url).href
const N = 320, MEAN = [.485, .456, .406], STD = [.229, .224, .225]
const ready = ort.InferenceSession.create(new URL('./vendor/u2netp.onnx', import.meta.url).href)
ready.then(() => postMessage({ ready: true }), e => postMessage({ failed: String(e) }))
onmessage = async ({ data: { id, px } }) => {
  try {
    const s = await ready, x = new Float32Array(3 * N * N)
    let max = 1; for (let i = 0; i < px.length; i++) if (i % 4 < 3 && px[i] > max) max = px[i]
    for (let i = 0; i < N * N; i++) for (let c = 0; c < 3; c++) x[c * N * N + i] = (px[i * 4 + c] / max - MEAN[c]) / STD[c]
    const out = await s.run({ [s.inputNames[0]]: new ort.Tensor('float32', x, [1, 3, N, N]) })
    const m = Float32Array.from(out[s.outputNames[0]].data)
    let lo = 1, hi = 0; for (const v of m) { if (v < lo) lo = v; if (v > hi) hi = v }
    for (let i = 0; i < m.length; i++) m[i] = (m[i] - lo) / Math.max(1e-6, hi - lo)
    postMessage({ id, mask: m, peak: hi }, [m.buffer])
  } catch (e) { postMessage({ id, error: String(e) }) }
}
