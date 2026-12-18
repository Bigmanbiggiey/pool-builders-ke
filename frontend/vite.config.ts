/// <reference types="vitest/config" />
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { resolve } from 'node:path'
import { defineConfig } from 'vite'

// Builds into backend/static/dist; django-vite reads the manifest.
export default defineConfig({
  base: '/static/dist/',
  plugins: [react(), tailwindcss()],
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
    rollupOptions: {
      input: { main: resolve(import.meta.dirname, 'src/main.ts') },
    },
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test-setup.ts'],
  },
})
