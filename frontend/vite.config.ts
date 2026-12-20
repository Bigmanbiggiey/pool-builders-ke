/// <reference types="vitest/config" />
import tailwindcss from '@tailwindcss/vite'
import preact from '@preact/preset-vite'
import { resolve } from 'node:path'
import { defineConfig } from 'vite'

// Builds into backend/static/dist; django-vite reads the manifest.
// Islands are written against React's API but run on Preact (preact/compat, aliased by the preset):
// about 60 KB less JavaScript (gzipped) on every page, which matters on mobile data.
export default defineConfig({
  base: '/static/dist/',
  plugins: [preact(), tailwindcss()],
  server: {
    port: 5173,
    strictPort: true,
    origin: 'http://localhost:5173',
    cors: { origin: 'http://localhost:8000' },
  },
  build: {
    outDir: resolve(import.meta.dirname, '../backend/static/dist'),
    emptyOutDir: true,
    manifest: 'manifest.json',
    // The 3D view is one big lazy chunk (Three.js, ~560 KB raw, ~140 KB gzip), loaded only after the
    // 3D tap. Its real budget is gzip, checked by `npm run size` (scripts/check-size.mjs).
    chunkSizeWarningLimit: 700,
    rollupOptions: {
      input: { main: resolve(import.meta.dirname, 'src/main.ts') },
    },
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test-setup.ts'],
  },
})
