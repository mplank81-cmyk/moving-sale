import { chromium } from 'playwright'
import { preview } from 'vite'
const s = await preview({ preview: { port: 4391 }, logLevel: 'silent' }), b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
const p = await b.newPage({ viewport: { width: 1200, height: 630 }, reducedMotion: 'reduce' }); await p.goto(s.resolvedUrls.local[0])
await p.addStyleTag({ content: '.sample,.rooms,.zoom,header .btn{display:none!important}.view{--h:520px!important}header{height:110px}' })
await p.waitForFunction(() => { const i = window.__scene?.info; return i?.nodes > 0 && i.loaded === i.nodes }); await p.waitForTimeout(800)
await p.screenshot({ path: 'public/share.jpg', type: 'jpeg', quality: 86 }); await b.close(); await s.close()
