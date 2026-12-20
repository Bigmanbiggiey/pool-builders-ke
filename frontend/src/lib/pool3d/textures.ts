/** Surface textures for the material studio, painted in code: a colour map and a normal map per
 *  option, from its colour and pattern. Nothing is downloaded, and every render matches (seeded).
 *  When SPBK adds real texture photos in Studio, they replace these. */

import { CanvasTexture, LinearSRGBColorSpace, RepeatWrapping, SRGBColorSpace, type Texture } from 'three'
import type { MaterialOption, Pattern } from '../materials'

const SIZE = 512

/** Metres covered by one repeat of each pattern (UVs are in metres). */
export const TILE_METRES: Record<Pattern, number> = {
  plaster: 2, quartz: 1.5, pebble: 1, mosaic: 0.5, tile: 1.2, stone: 2, brick: 1.2, plank: 2.4, grass: 2, smooth: 2, light: 1, none: 1,
}

/** How strongly each pattern's bumps show. */
const RELIEF: Record<Pattern, number> = {
  plaster: 1, quartz: 1.2, pebble: 4, mosaic: 3, tile: 2.5, stone: 2, brick: 3, plank: 2.5, grass: 2, smooth: 0.5, light: 0, none: 0,
}

/** Small seeded random numbers (mulberry32). */
export function rng(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const seedOf = (s: string) => [...s].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0, 7)

const hexRgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16))
/** The colour, lighter (t > 0) or darker (t < 0). */
const tone = (h: string, t: number) => {
  const target = t > 0 ? 255 : 0
  return `rgb(${hexRgb(h).map((v) => Math.round(v + (target - v) * Math.abs(t))).join(',')})`
}
const grey = (v: number) => `rgb(${v},${v},${v})`

type Paint = (c: CanvasRenderingContext2D, h: CanvasRenderingContext2D, colour: string, r: () => number) => void

/** Each pattern paints the colour canvas `c` and a height canvas `h` (white = raised). */
const PAINT: Record<Pattern, Paint> = {
  plaster: (c, h, col, r) => speckle(c, h, col, r, 9000, 1.2, 0.06),
  quartz: (c, h, col, r) => {
    speckle(c, h, col, r, 7000, 1.4, 0.12)
    for (let i = 0; i < 900; i++) dot(c, r() * SIZE, r() * SIZE, 1 + r(), r() < 0.5 ? 'rgba(255,255,255,.7)' : tone(col, -0.5))
  },
  pebble: (c, h, col, r) => {
    fill(c, tone(col, -0.35))
    fill(h, grey(40))
    for (let i = 0; i < 1400; i++) {
      const x = r() * SIZE, y = r() * SIZE, rx = 5 + r() * 9, ry = rx * (0.6 + r() * 0.4), a = r() * Math.PI
      ellipse(c, x, y, rx, ry, a, tone(col, (r() - 0.5) * 0.5))
      const g = h.createRadialGradient(x, y, 0, x, y, rx)
      g.addColorStop(0, grey(255))
      g.addColorStop(1, grey(90))
      h.fillStyle = g
      h.beginPath()
      h.ellipse(x, y, rx, ry, a, 0, Math.PI * 2)
      h.fill()
    }
  },
  mosaic: (c, h, col, r) => tiles(c, h, col, r, 20, 2, 0.18, tone(col, 0.55)),
  tile: (c, h, col, r) => tiles(c, h, col, r, 2, 3, 0.05, tone(col, -0.25)),
  stone: (c, h, col, r) => {
    speckle(c, h, col, r, 3000, 3, 0.1)
    for (let i = 0; i < 1600; i++) {
      const x = r() * SIZE, y = r() * SIZE, s = 0.8 + r() * 2.2
      dot(c, x, y, s, tone(col, -0.3))
      dot(h, x, y, s, grey(60))
    }
    // Large slabs with thin joints.
    joints(c, h, col, [0, 256], [0, 200, 330], 2)
  },
  brick: (c, h, col, r) => {
    fill(c, tone(col, -0.3))
    fill(h, grey(50))
    const bw = 128, bh = 64
    for (let row = 0; row < SIZE / bh; row++) {
      const off = (row % 2) * (bw / 2)
      for (let x = -bw; x < SIZE + bw; x += bw) {
        c.fillStyle = tone(col, (r() - 0.5) * 0.18)
        c.fillRect(x + off + 3, row * bh + 3, bw - 6, bh - 6)
        h.fillStyle = grey(230)
        h.fillRect(x + off + 3, row * bh + 3, bw - 6, bh - 6)
      }
    }
  },
  plank: (c, h, col, r) => {
    const ph = SIZE / 8
    for (let i = 0; i < 8; i++) {
      c.fillStyle = tone(col, (r() - 0.5) * 0.2)
      c.fillRect(0, i * ph, SIZE, ph)
      h.fillStyle = grey(220)
      h.fillRect(0, i * ph + 2, SIZE, ph - 4)
      // Grain.
      for (let g = 0; g < 14; g++) {
        c.strokeStyle = tone(col, -0.15 - r() * 0.15)
        c.globalAlpha = 0.35
        c.beginPath()
        const y = i * ph + r() * ph
        c.moveTo(0, y)
        for (let x = 0; x <= SIZE; x += 32) c.lineTo(x, y + Math.sin(x * 0.02 + g) * 2)
        c.stroke()
        c.globalAlpha = 1
      }
      c.fillStyle = tone(col, -0.6)
      c.fillRect(0, i * ph, SIZE, 2)
    }
  },
  grass: (c, h, col, r) => {
    fill(c, tone(col, -0.15))
    fill(h, grey(120))
    for (let i = 0; i < 14000; i++) {
      const x = r() * SIZE, y = r() * SIZE, len = 3 + r() * 5
      c.strokeStyle = tone(col, (r() - 0.4) * 0.5)
      c.beginPath()
      c.moveTo(x, y)
      c.lineTo(x + (r() - 0.5) * 3, y - len)
      c.stroke()
      h.strokeStyle = grey(140 + Math.floor(r() * 115))
      h.beginPath()
      h.moveTo(x, y)
      h.lineTo(x, y - len)
      h.stroke()
    }
  },
  smooth: (c, h, col, r) => speckle(c, h, col, r, 1500, 6, 0.04),
  light: (c, h, col) => { fill(c, col); fill(h, grey(128)) },
  none: (c, h, col) => { fill(c, col); fill(h, grey(128)) },
}

function fill(c: CanvasRenderingContext2D, style: string) {
  c.fillStyle = style
  c.fillRect(0, 0, SIZE, SIZE)
}
function dot(c: CanvasRenderingContext2D, x: number, y: number, r: number, style: string) {
  c.fillStyle = style
  c.beginPath()
  c.arc(x, y, r, 0, Math.PI * 2)
  c.fill()
}
function ellipse(c: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, a: number, style: string) {
  c.fillStyle = style
  c.beginPath()
  c.ellipse(x, y, rx, ry, a, 0, Math.PI * 2)
  c.fill()
}
function speckle(c: CanvasRenderingContext2D, h: CanvasRenderingContext2D, col: string, r: () => number, n: number, size: number, spread: number) {
  fill(c, tone(col, 0))
  fill(h, grey(128))
  for (let i = 0; i < n; i++) {
    const x = r() * SIZE, y = r() * SIZE, s = size * (0.4 + r())
    const t = (r() - 0.5) * 2 * spread
    dot(c, x, y, s, tone(col, t))
    dot(h, x, y, s, grey(Math.round(128 + t * 600)))
  }
}
function tiles(c: CanvasRenderingContext2D, h: CanvasRenderingContext2D, col: string, r: () => number, n: number, grout: number, spread: number, groutColour: string) {
  fill(c, groutColour)
  fill(h, grey(40))
  const s = SIZE / n
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      c.fillStyle = tone(col, (r() - 0.5) * 2 * spread)
      c.fillRect(i * s + grout / 2, j * s + grout / 2, s - grout, s - grout)
      h.fillStyle = grey(235)
      h.fillRect(i * s + grout / 2, j * s + grout / 2, s - grout, s - grout)
    }
  }
}
function joints(c: CanvasRenderingContext2D, h: CanvasRenderingContext2D, col: string, xs: number[], ys: number[], w: number) {
  c.fillStyle = tone(col, -0.3)
  h.fillStyle = grey(30)
  for (const x of xs) { c.fillRect(x, 0, w, SIZE); h.fillRect(x, 0, w, SIZE) }
  for (const y of ys) { c.fillRect(0, y, SIZE, w); h.fillRect(0, y, SIZE, w) }
}

/** A normal map from a height canvas (Sobel), so light catches the grout, pebbles and grain. */
function normals(h: CanvasRenderingContext2D, strength: number): HTMLCanvasElement {
  const src = h.getImageData(0, 0, SIZE, SIZE).data
  const out = document.createElement('canvas')
  out.width = out.height = SIZE
  const o = out.getContext('2d')!
  const img = o.createImageData(SIZE, SIZE)
  const at = (x: number, y: number) => src[(((y + SIZE) % SIZE) * SIZE + ((x + SIZE) % SIZE)) * 4] / 255
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const dx = (at(x + 1, y - 1) + 2 * at(x + 1, y) + at(x + 1, y + 1) - at(x - 1, y - 1) - 2 * at(x - 1, y) - at(x - 1, y + 1)) * strength
      const dy = (at(x - 1, y + 1) + 2 * at(x, y + 1) + at(x + 1, y + 1) - at(x - 1, y - 1) - 2 * at(x, y - 1) - at(x + 1, y - 1)) * strength
      const len = Math.hypot(dx, dy, 1)
      const i = (y * SIZE + x) * 4
      img.data[i] = (-dx / len) * 127.5 + 127.5
      img.data[i + 1] = (dy / len) * 127.5 + 127.5
      img.data[i + 2] = (1 / len) * 127.5 + 127.5
      img.data[i + 3] = 255
    }
  }
  o.putImageData(img, 0, 0)
  return out
}

export interface SurfaceTextures {
  map: Texture
  normalMap: Texture | null
}

/** Recently used textures. About 2.7 MB of graphics memory each (512 px colour and normal maps
 *  with mipmaps), so at most 12 are kept: well under the Phone tier's 40 MB. The five in use are
 *  always the most recent, so they are never the ones let go. */
const cache = new Map<string, SurfaceTextures>()
const KEEP = 12

/** Textures for an option, made once and kept for the life of the page. */
export function surfaceTextures(o: Pick<MaterialOption, 'key' | 'colour' | 'pattern'>, anisotropy = 4): SurfaceTextures | null {
  const id = `${o.pattern}|${o.colour}|${o.key}`
  const hit = cache.get(id)
  if (hit) {
    cache.delete(id)
    cache.set(id, hit) // most recent last
    return hit
  }
  const make = () => {
    const el = document.createElement('canvas')
    el.width = el.height = SIZE
    return el
  }
  const colourCanvas = make(), heightCanvas = make()
  const c = colourCanvas.getContext('2d'), h = heightCanvas.getContext('2d', { willReadFrequently: true })
  if (!c || !h) return null
  PAINT[o.pattern](c, h, o.colour, rng(seedOf(id)))
  const metres = TILE_METRES[o.pattern]
  const setUp = (t: Texture, srgb: boolean) => {
    t.wrapS = t.wrapT = RepeatWrapping
    t.repeat.set(1 / metres, 1 / metres)
    t.anisotropy = anisotropy
    t.colorSpace = srgb ? SRGBColorSpace : LinearSRGBColorSpace
    return t
  }
  const relief = RELIEF[o.pattern]
  const out: SurfaceTextures = {
    map: setUp(new CanvasTexture(colourCanvas), true),
    normalMap: relief > 0 ? setUp(new CanvasTexture(normals(h, relief)), false) : null,
  }
  cache.set(id, out)
  while (cache.size > KEEP) {
    const [oldest, t] = cache.entries().next().value!
    t.map.dispose()
    t.normalMap?.dispose()
    cache.delete(oldest)
  }
  return out
}

export function disposeTextures(): void {
  for (const t of cache.values()) {
    t.map.dispose()
    t.normalMap?.dispose()
  }
  cache.clear()
}
