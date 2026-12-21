// Size budgets for the 3D pool view (PLAN-3D.md). Run after `npm run build`; CI fails over a limit.
// Sizes are gzip (level 9). The 3D view counts its chunk plus every chunk it pulls in that the page
// hasn't already loaded by the time of the tap (main and the designer). The designer counts its own chunk.
import { readFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const dist = resolve(dirname(fileURLToPath(import.meta.url)), '../../backend/static/dist')
const manifest = JSON.parse(readFileSync(resolve(dist, 'manifest.json'), 'utf8'))

const KB = 1024
const BUDGETS = [
  // G1 measured 136 KB. The sky, water shaders and final pass (G3) are expected to take it to
  // 200–250 KB. It loads only after the 3D tap, so page speed and Lighthouse don't change.
  { entry: 'src/islands/pool3d/Pool3D.tsx', label: '3D view (Three.js)', max: 250 * KB, after: ['src/main.ts', 'src/islands/PoolDesigner.tsx'] },
  // Was 4.6 KB before the 3D work. Now also holds Home / Hotel, depth (with its side cut), the
  // volume readout and reading shared garden sketches, which the message needs at once. The 3D view,
  // material studio and garden editor are separate chunks. Raised from 9.6 KB in phase H.
  // Studio's PoolViewer (phase L) reads designs and opens 3D through this chunk's exports, so
  // designer.ts stays in it rather than splitting into shared chunks that this count would miss.
  // Raised from 10.5 KB (2026-12-21, at 10.4 KB) for the configurator layout: five steps with tabs
  // and Back / Next, the phone's start card and full-screen designer, and the view that follows the
  // step (11.9 KB). The peek bar it replaces is gone. The step panels stay in this chunk so moving
  // between steps never waits on a download.
  { entry: 'src/islands/PoolDesigner.tsx', label: 'Designer island', max: 12.25 * KB, after: null },
  // Phase I: the free-form editor, with the custom-shape code and its outline tools. Loads when
  // *Draw your own shape* is picked. PLAN-3D.md sets 25 KB.
  { entry: 'src/islands/ShapeEditor.tsx', label: 'Free-form editor', max: 25 * KB, after: ['src/main.ts', 'src/islands/PoolDesigner.tsx'] },
]

/** Chunks reachable through static imports. */
function reach(key, seen = new Set()) {
  if (seen.has(key) || !manifest[key]) return seen
  seen.add(key)
  for (const dep of manifest[key].imports ?? []) reach(dep, seen)
  return seen
}

const gz = (key) => gzipSync(readFileSync(resolve(dist, manifest[key].file)), { level: 9 }).length
let failed = false

for (const b of BUDGETS) {
  if (!manifest[b.entry]) {
    console.error(`✗ ${b.label}: ${b.entry} is not in the build manifest`)
    failed = true
    continue
  }
  const loaded = new Set((b.after ?? []).flatMap((k) => [...reach(k)]))
  const own = b.after ? [...reach(b.entry)].filter((k) => k === b.entry || !loaded.has(k)) : [b.entry]
  const size = own.reduce((sum, k) => sum + gz(k), 0)
  const ok = size <= b.max
  failed ||= !ok
  console.log(`${ok ? '✓' : '✗'} ${b.label}: ${(size / KB).toFixed(1)} KB gzip (limit ${(b.max / KB).toFixed(1)} KB)`)
}

process.exit(failed ? 1 : 0)
