/** The pool in metres, for the 3D view. Pure functions, no Three.js.
 *
 *  Same shape rules as `poolOutline` in `lib/designer.ts` (L-arm 42 % of the length, the same
 *  freeform curve, steps at the shallow end, jacuzzi beside the near corner, lamps on the walls),
 *  but at true scale: the 2D plan squashes sizes to fit its box, the 3D view must not.
 *
 *  Coordinates: x runs along the length (0 → len), y across the width (0 → wid), like the plan
 *  (y grows towards the viewer). Depths are negative z, in metres below the deck. */

import { depthOf, type Depth, type Design } from '../designer'

export type Pt = readonly [number, number]

export interface Box { x0: number; y0: number; x1: number; y1: number }

export interface Step { x0: number; x1: number; y0: number; y1: number; top: number }

export interface Pool3DModel {
  len: number
  wid: number
  outline: Pt[]
  /** The deepest point, metres. */
  depth: number
  /** The visitor's depth choice; depthAt() reads it along the length. */
  profile: Depth
  infinity: boolean
  steps: Step[]
  jacuzzi: { cx: number; cy: number; r: number; height: number } | null
  lamps: Pt[]
  deck: Box | null
  /** Everything that is drawn: pool, deck, jacuzzi. The camera frames this. */
  bounds: Box
}

export const DECK_MARGIN = 1.5
export const L_ARM = 0.42
const JACUZZI = { cx: -1.6, cy: 1.1, r: 1, height: 0.45 }

/** The freeform curve of the plan, as four cubic Bézier segments in a 1 × 1 box. */
const FREEFORM: [Pt, Pt, Pt, Pt][] = [
  [[0.5, 0], [0.85, -0.04], [1.02, 0.25], [1, 0.52]],
  [[1, 0.52], [0.98, 0.86], [0.7, 1.02], [0.46, 1]],
  [[0.46, 1], [0.18, 0.98], [-0.02, 0.8], [0, 0.5]],
  [[0, 0.5], [0.02, 0.18], [0.2, 0.02], [0.5, 0]],
]

const bezier = (s: [Pt, Pt, Pt, Pt], t: number): Pt => {
  const m = 1 - t
  const a = m * m * m, b = 3 * m * m * t, c = 3 * m * t * t, d = t * t * t
  return [a * s[0][0] + b * s[1][0] + c * s[2][0] + d * s[3][0], a * s[0][1] + b * s[1][1] + c * s[2][1] + d * s[3][1]]
}

/** Pool outline, counter-clockwise when y points down (as listed in the plan). */
export function outline(shape: Design['shape'], len: number, wid: number, samples = 16): Pt[] {
  if (shape === 'l-shape') {
    const arm = L_ARM * len
    return [[0, 0], [len, 0], [len, wid / 2], [arm, wid / 2], [arm, wid], [0, wid]]
  }
  if (shape === 'freeform') {
    const pts: Pt[] = []
    for (const seg of FREEFORM) for (let i = 0; i < samples; i++) {
      const [u, v] = bezier(seg, i / samples)
      pts.push([u * len, v * wid])
    }
    return pts
  }
  return [[0, 0], [len, 0], [len, wid], [0, wid]]
}

/** Three steps down from the shallow end (x = 0), near the y = wid side, like the plan. Freeform has
 *  none. Each step is a quarter of the shallow end's depth, so they fit any depth. */
export function steps(shape: Design['shape'], len: number, wid: number, shallow = 1.4): Step[] {
  if (shape === 'freeform') return []
  const arm = shape === 'l-shape' ? L_ARM * len : len
  const tread = Math.min(0.45, (arm * 0.8) / 3)
  const span = Math.min(1.8, shape === 'l-shape' ? wid * 0.45 : wid * 0.6)
  const rise = shallow / 4
  return [1, 2, 3].map((k) => ({ x0: 0, x1: tread * k, y0: wid - span, y1: wid, top: -Math.round(rise * k * 100) / 100 }))
}

/* ---------- Depth along the pool ---------- */

/** Where the deep end's drop starts and ends, as shares of the length. */
export const DROP = { from: 0.5, to: 0.8 } as const

/** Depth in metres at a point x along the length (the steps end is x = 0). */
export function depthAt(p: Depth, x: number, len: number): number {
  const t = Math.min(1, Math.max(0, x / len))
  if (p.mode === 'same' || p.shallow === p.deep) return p.shallow
  if (p.mode === 'slope') return p.shallow + (p.deep - p.shallow) * t
  if (t <= DROP.from) return p.shallow
  if (t >= DROP.to) return p.deep
  return p.shallow + ((p.deep - p.shallow) * (t - DROP.from)) / (DROP.to - DROP.from)
}

/** The x positions where the floor bends: between them the floor is flat or one straight slope. */
export const kneesOf = (p: Depth, len: number): number[] =>
  p.mode === 'deep' && p.shallow !== p.deep ? [DROP.from * len, DROP.to * len] : []

/** Adds points where the outline crosses each knee, so walls and floor bend there too. */
export function densify(pts: readonly Pt[], xs: readonly number[]): Pt[] {
  if (!xs.length) return pts.slice()
  const out: Pt[] = []
  pts.forEach((a, i) => {
    const b = pts[(i + 1) % pts.length]
    out.push(a)
    const cross = xs
      .filter((x) => (a[0] < x && b[0] > x) || (b[0] < x && a[0] > x))
      .map((x) => (x - a[0]) / (b[0] - a[0]))
      .sort((p, q) => p - q)
    for (const t of cross) out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t])
  })
  return out
}

/** The part of a polygon between x0 and x1 (Sutherland–Hodgman against two vertical lines). */
export function clipStrip(pts: readonly Pt[], x0: number, x1: number): Pt[] {
  const clip = (poly: Pt[], keep: (p: Pt) => boolean, cut: (a: Pt, b: Pt) => Pt): Pt[] => {
    const out: Pt[] = []
    poly.forEach((a, i) => {
      const b = poly[(i + 1) % poly.length]
      const ka = keep(a), kb = keep(b)
      if (ka) out.push(a)
      if (ka !== kb) out.push(cut(a, b))
    })
    return out
  }
  const at = (x: number) => (a: Pt, b: Pt): Pt => [x, a[1] + ((x - a[0]) / (b[0] - a[0])) * (b[1] - a[1])]
  return clip(clip(pts.slice(), (p) => p[0] >= x0, at(x0)), (p) => p[0] <= x1, at(x1))
}

/** Underwater lamps on the walls. */
export function lamps(shape: Design['shape'], len: number, wid: number): Pt[] {
  if (shape === 'freeform') return [[0.5 * len, 0.01 * wid], [0.82 * len, 0.1 * wid], [0.01 * wid, 0.5 * wid]]
  const endY = shape === 'l-shape' ? wid / 4 : wid / 2
  return [[0.25 * len, 0], [0.6 * len, 0], [len, endY]]
}

export function poolModel(d: Design): Pool3DModel {
  const extras = new Set(d.extras)
  const { len, wid, shape } = d
  const profile = depthOf(d)
  const infinity = shape === 'infinity'
  const jacuzzi = extras.has('jacuzzi') ? { ...JACUZZI } : null
  const hasDeck = extras.has('deck')
  // The deck surrounds the pool and the jacuzzi; an infinity edge has open water at the far end.
  const deck: Box | null = hasDeck
    ? {
        x0: jacuzzi ? Math.min(-DECK_MARGIN, jacuzzi.cx - jacuzzi.r - 0.5) : -DECK_MARGIN,
        y0: -DECK_MARGIN,
        x1: infinity ? len : len + DECK_MARGIN,
        y1: wid + DECK_MARGIN,
      }
    : null
  const pool: Box = { x0: 0, y0: 0, x1: len, y1: wid }
  const bounds = deck ?? {
    x0: jacuzzi ? jacuzzi.cx - jacuzzi.r : pool.x0,
    y0: pool.y0,
    x1: pool.x1,
    y1: pool.y1,
  }
  return {
    len,
    wid,
    outline: outline(shape, len, wid),
    depth: Math.max(profile.shallow, profile.deep),
    profile,
    infinity,
    steps: extras.has('steps') ? steps(shape, len, wid, profile.shallow) : [],
    jacuzzi,
    lamps: extras.has('lights') ? lamps(shape, len, wid) : [],
    deck,
    bounds,
  }
}

/** Bounding box of a list of points. */
export function boxOf(pts: readonly Pt[]): Box {
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1])
  return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) }
}

/** Signed area: positive when the points run anticlockwise (x right, y up). */
export function signedArea(pts: readonly Pt[]): number {
  let a = 0
  pts.forEach((p, i) => {
    const q = pts[(i + 1) % pts.length]
    a += p[0] * q[1] - q[0] * p[1]
  })
  return a / 2
}

/** The outline pushed outwards by `d` metres, with mitred corners (capped at 2·d so sharp corners
 *  don't spike). For the coping round the pool. */
export function offsetOutline(pts: readonly Pt[], d: number): Pt[] {
  const s = signedArea(pts) > 0 ? 1 : -1
  const n = pts.length
  const normal = (a: Pt, b: Pt): Pt => {
    const dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy) || 1
    return [(dy / len) * s, (-dx / len) * s]
  }
  return pts.map((p, i) => {
    const n1 = normal(pts[(i - 1 + n) % n], p), n2 = normal(p, pts[(i + 1) % n])
    let mx = n1[0] + n2[0], my = n1[1] + n2[1]
    const ml = Math.hypot(mx, my) || 1
    mx /= ml
    my /= ml
    const k = d * Math.min(2, 1 / Math.max(0.2, mx * n1[0] + my * n1[1]))
    return [p[0] + mx * k, p[1] + my * k] as Pt
  })
}
