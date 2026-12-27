import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
// Relative Pfade: dieselbe Ausgabe läuft auf GitHub Pages, jedem Webspace und in einer Unterseite.
export default defineConfig({
  base: './', plugins: [react()],
  build: { chunkSizeWarningLimit: 1200, assetsInlineLimit: 0 },
  test: { include: ['src/**/*.test.ts'] },
})
