// Bilder aller 3D-Modelle zum Prüfen: node tests/models.mjs [name,name]   Ergebnis: tests/output/models-<blick>.png
import { chromium } from 'playwright'
import { createServer } from 'vite'
import { mkdirSync } from 'node:fs'
mkdirSync('tests/output', { recursive: true })
const server = await createServer({ server: { port: 4398 }, logLevel: 'silent' }); await server.listen(); const U = server.resolvedUrls.local[0]
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }), only = process.argv[2]
let bad = 0
for (const [n, a] of [.6, -2.4].entries()) {
  const p = await browser.newPage({ viewport: { width: 1700, height: 1300 } }); p.on('pageerror', e => { bad++; console.log('FEHL', e.message) })
  await p.goto(`${U}tests/models.html?a=${a}${only ? `&m=${only}` : ''}`); await p.waitForFunction(() => document.title === 'fertig', null, { timeout: 60000 })
  await p.locator('canvas').screenshot({ path: `tests/output/models-${n}.png` }); await p.close()
}
await browser.close(); await server.close(); process.exit(bad ? 1 : 0)
