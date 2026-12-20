/** Editing a custom pool shape: start from a preset, move, add and delete corners, round them,
 *  type an exact side length, and undo / redo. Pure functions; every result is checked with
 *  problem() by the editor before it is kept. Ships in the free-form editor's chunk only. */

import { CUSTOM, normalise, type CustomShape } from './custom'
import type { Design } from './designer'
import { L_ARM, type Pt } from './shape'

export const SNAP = 0.25
/** Without snapping, corners still land on the 5 cm grid (keyboard moves are 10 cm). */
export const FINE = 0.05
export const NUDGE = 0.1

export const snapTo = (v: number, grid: number) => Math.round(v / grid) * grid

/* ---------- Starting from a preset ---------- */

/** The freeform preset's curve, as eight corners in a 1 × 1 box (the plan's Bézier ends and middles). */
const FREEFORM_CORNERS: Pt[] = [[0.5, 0], [0.89, 0.12], [1, 0.52], [0.79, 0.92], [0.46, 1], [0.12, 0.88], [0, 0.5], [0.14, 0.13]]

/** A preset as corners, so "an L-shape, but with a curved end" starts from the L-shape. */
export function fromDesign(d: Pick<Design, 'shape' | 'len' | 'wid' | 'custom'>): CustomShape {
  if (d.shape === 'custom' && d.custom) return d.custom
  const { len: l, wid: w } = d
  if (d.shape === 'l-shape') {
    const a = L_ARM * l
    return normalise({ pts: [[0, 0], [l, 0], [l, w / 2], [a, w / 2], [a, w], [0, w]], round: [0, 0, 0, 0, 0, 0], steps: 5 })
  }
  if (d.shape === 'freeform') {
    const pts: Pt[] = FREEFORM_CORNERS.map(([u, v]) => [u * l, v * w])
    // Round each corner so the curves meet near the middle of each side: it stays a soft shape.
    const round = pts.map((p, i) => {
      const a = pts[(i + 7) % 8], b = pts[(i + 1) % 8]
      const la = Math.hypot(a[0] - p[0], a[1] - p[1]), lb = Math.hypot(b[0] - p[0], b[1] - p[1])
      const cos = ((a[0] - p[0]) * (b[0] - p[0]) + (a[1] - p[1]) * (b[1] - p[1])) / (la * lb)
      const half = Math.acos(Math.max(-1, Math.min(1, cos))) / 2
      return Math.min(CUSTOM.maxRound, Math.round(((Math.min(la, lb) / 2) * Math.tan(half)) * 10) / 10)
    })
    return normalise({ pts, round, steps: 5 })
  }
  // Rectangle and infinity edge: the steps on the x = 0 wall, as on the presets.
  return normalise({ pts: [[0, 0], [l, 0], [l, w], [0, w]], round: [0, 0, 0, 0], steps: 3 })
}

/* ---------- Edits (results are not normalised: the editor does that, keeping its view still) ---------- */

export function moveCorner(c: CustomShape, i: number, p: Pt, snap: boolean): CustomShape {
  const g = snap ? SNAP : FINE
  const q: Pt = [Math.round(snapTo(p[0], g) * 100) / 100, Math.round(snapTo(p[1], g) * 100) / 100]
  return { ...c, pts: c.pts.map((o, k) => (k === i ? q : o)) }
}

/** A new corner in the middle of edge i; it becomes corner i + 1. */
export function addCorner(c: CustomShape, edge: number): CustomShape {
  const n = c.pts.length, a = c.pts[edge], b = c.pts[(edge + 1) % n]
  const mid: Pt = [Math.round(((a[0] + b[0]) / 2) * 100) / 100, Math.round(((a[1] + b[1]) / 2) * 100) / 100]
  const pts = [...c.pts.slice(0, edge + 1), mid, ...c.pts.slice(edge + 1)]
  const round = [...c.round.slice(0, edge + 1), 0, ...c.round.slice(edge + 1)]
  return { pts, round, steps: c.steps > edge ? c.steps + 1 : c.steps }
}

/** Removes corner i: its two edges become one (edge i - 1). */
export function deleteCorner(c: CustomShape, i: number): CustomShape {
  const n = c.pts.length
  const pts = c.pts.filter((_, k) => k !== i), round = c.round.filter((_, k) => k !== i)
  const m = n - 1
  const steps = c.steps === i || c.steps === (i - 1 + n) % n ? (i - 1 + m) % m : c.steps > i ? c.steps - 1 : c.steps
  return { pts, round, steps }
}

export const setRound = (c: CustomShape, i: number, r: number): CustomShape => ({
  ...c,
  round: c.round.map((o, k) => (k === i ? Math.round(Math.min(CUSTOM.maxRound, Math.max(0, r)) * 10) / 10 : o)),
})

/** Sets edge i to `metres` long by moving its far corner (i + 1) along the edge. */
export function setEdgeLength(c: CustomShape, i: number, metres: number): CustomShape {
  const n = c.pts.length, a = c.pts[i], b = c.pts[(i + 1) % n]
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
  const k = metres / l
  const q: Pt = [Math.round((a[0] + (b[0] - a[0]) * k) * 100) / 100, Math.round((a[1] + (b[1] - a[1]) * k) * 100) / 100]
  return { ...c, pts: c.pts.map((o, j) => (j === (i + 1) % n ? q : o)) }
}

export const edgeLength = (c: CustomShape, i: number): number => {
  const a = c.pts[i], b = c.pts[(i + 1) % c.pts.length]
  return Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) * 100) / 100
}

/** The edge nearest a point (for dropping the steps onto a side). */
export function nearestEdge(c: CustomShape, p: Pt): number {
  let best = 0, bestD = Infinity
  c.pts.forEach((a, i) => {
    const b = c.pts[(i + 1) % c.pts.length]
    const ex = b[0] - a[0], ey = b[1] - a[1]
    const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * ex + (p[1] - a[1]) * ey) / (ex * ex + ey * ey || 1)))
    const d = Math.hypot(p[0] - a[0] - ex * t, p[1] - a[1] - ey * t)
    if (d < bestD) [best, bestD] = [i, d]
  })
  return best
}

/* ---------- Undo / redo ---------- */

export interface History {
  past: CustomShape[]
  now: CustomShape
  future: CustomShape[]
}

const KEEP = 50

export const historyOf = (now: CustomShape): History => ({ past: [], now, future: [] })
export const record = (h: History, next: CustomShape): History => ({ past: [...h.past, h.now].slice(-KEEP), now: next, future: [] })
export const undo = (h: History): History =>
  h.past.length ? { past: h.past.slice(0, -1), now: h.past[h.past.length - 1], future: [h.now, ...h.future] } : h
export const redo = (h: History): History =>
  h.future.length ? { past: [...h.past, h.now], now: h.future[0], future: h.future.slice(1) } : h
