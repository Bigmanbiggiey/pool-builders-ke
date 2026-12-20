/** Custom pool shapes (the free-form editor's output): the corner list, rounding, the share-link
 *  value and the rules a shape must keep. Loads with the designer, since a shared link with a custom
 *  shape draws at once; the editing tools are in `outline.ts`, in the editor's own chunk.
 *  `core/pool_metrics.py` mirrors rounded() and the link format: keep the two in step.
 *
 *  Metres, x along the length, y across (growing towards the viewer, as in the plan). A stored shape
 *  is normalised: its box starts at 0, 0 and its corners run the same way round as the presets. */

import type { Pt } from './shape'

export interface CustomShape {
  pts: Pt[]
  /** Rounding radius per corner, metres; 0 is a sharp corner. */
  round: number[]
  /** The edge the steps sit on (edge i runs from corner i to corner i + 1). */
  steps: number
}

export const CUSTOM = { minCorners: 3, maxCorners: 16, minEdge: 0.5, maxLen: 25, maxWid: 12, maxRound: 5 } as const

const r2 = (n: number) => Math.round(n * 100) / 100
export const sub = (a: Pt, b: Pt): Pt => [a[0] - b[0], a[1] - b[1]]
const dist = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1])

export function boxSize(pts: readonly Pt[]): { len: number; wid: number } {
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1])
  return { len: r2(Math.max(...xs) - Math.min(...xs)), wid: r2(Math.max(...ys) - Math.min(...ys)) }
}

/** Twice the signed area: positive when the corners run the presets' way round. */
export const area2 = (pts: readonly Pt[]) => pts.reduce((a, p, i) => { const q = pts[(i + 1) % pts.length]; return a + p[0] * q[1] - q[0] * p[1] }, 0)

/** Box at 0, 0; corners the presets' way round (positive signed area); values to the centimetre. */
export function normalise(c: CustomShape): CustomShape {
  const x0 = Math.min(...c.pts.map((p) => p[0])), y0 = Math.min(...c.pts.map((p) => p[1]))
  let pts: Pt[] = c.pts.map((p) => [r2(p[0] - x0), r2(p[1] - y0)])
  let round = c.round.map(r2)
  let steps = c.steps
  if (area2(pts) < 0) {
    // Reversed: corner i becomes n-1-i, and edge i (i → i+1) becomes edge n-2-i.
    const n = pts.length
    pts = pts.reverse()
    round = round.reverse()
    steps = (2 * n - 2 - steps) % n
  }
  return { pts, round, steps: ((steps % pts.length) + pts.length) % pts.length }
}

/** The rounded outline: each rounded corner becomes a curve (quadratic, tangent to both edges) that
 *  stops at most halfway along each edge, so neighbouring curves never overlap. */
export function rounded(c: CustomShape, samples = 6): Pt[] {
  const n = c.pts.length
  const out: Pt[] = []
  c.pts.forEach((p, i) => {
    const r = c.round[i] ?? 0
    const a = c.pts[(i - 1 + n) % n], b = c.pts[(i + 1) % n]
    const la = dist(a, p), lb = dist(b, p)
    if (r <= 0 || !la || !lb) return void out.push(p)
    const ua = sub(a, p), ub = sub(b, p)
    const cos = (ua[0] * ub[0] + ua[1] * ub[1]) / (la * lb)
    const half = Math.acos(Math.max(-1, Math.min(1, cos))) / 2
    if (half > Math.PI / 2 - 0.01) return void out.push(p) // a straight corner: nothing to round
    const t = Math.min(r / Math.tan(half), la / 2, lb / 2)
    const s: Pt = [p[0] + (ua[0] / la) * t, p[1] + (ua[1] / la) * t]
    const e: Pt = [p[0] + (ub[0] / lb) * t, p[1] + (ub[1] / lb) * t]
    for (let k = 0; k <= samples; k++) {
      const u = k / samples, m = 1 - u
      out.push([m * m * s[0] + 2 * m * u * p[0] + u * u * e[0], m * m * s[1] + 2 * m * u * p[1] + u * u * e[1]])
    }
  })
  // Two curves that meet halfway along a side share that point: keep it once.
  return out.filter((p, i) => {
    const q = out[(i - 1 + out.length) % out.length]
    return out.length < 2 || Math.abs(p[0] - q[0]) > 1e-9 || Math.abs(p[1] - q[1]) > 1e-9
  })
}

/** Do segments ab and cd cross (touching counts)? */
function crosses(a: Pt, b: Pt, c: Pt, d: Pt): boolean {
  const o = (p: Pt, q: Pt, r: Pt) => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]))
  const on = (p: Pt, q: Pt, r: Pt) => Math.min(p[0], q[0]) - 1e-9 <= r[0] && r[0] <= Math.max(p[0], q[0]) + 1e-9 && Math.min(p[1], q[1]) - 1e-9 <= r[1] && r[1] <= Math.max(p[1], q[1]) + 1e-9
  const o1 = o(a, b, c), o2 = o(a, b, d), o3 = o(c, d, a), o4 = o(c, d, b)
  if (o1 !== o2 && o3 !== o4 && o1 && o2 && o3 && o4) return true
  return (!o1 && on(a, b, c)) || (!o2 && on(a, b, d)) || (!o3 && on(c, d, a)) || (!o4 && on(c, d, b))
}

/** No edge touches another, except its two neighbours at the shared corner. */
export function isSimple(pts: readonly Pt[]): boolean {
  const n = pts.length
  for (let i = 0; i < n; i++) {
    const a = pts[i], b = pts[(i + 1) % n]
    for (let j = i + 1; j < n; j++) {
      const c = pts[j], d = pts[(j + 1) % n]
      if (j === i + 1 || (i === 0 && j === n - 1)) {
        // Neighbours: only a fold right back on itself is a problem.
        const [p, q, r] = j === i + 1 ? [a, b, d] : [c, a, b]
        const u = sub(p, q), v = sub(r, q)
        const cross = u[0] * v[1] - u[1] * v[0], dot = u[0] * v[0] + u[1] * v[1]
        if (Math.abs(cross) < 1e-9 && dot > 0) return false
        continue
      }
      if (crosses(a, b, c, d)) return false
    }
  }
  return true
}

/** Why a shape breaks the rules, or null when it keeps them all. */
export function problem(c: CustomShape): string | null {
  const n = c.pts.length
  if (n < CUSTOM.minCorners) return `A pool needs at least ${CUSTOM.minCorners} corners`
  if (n > CUSTOM.maxCorners) return `Up to ${CUSTOM.maxCorners} corners`
  if (c.round.length !== n || c.round.some((r) => !(r >= 0 && r <= CUSTOM.maxRound))) return 'Rounding is 0 to 5 m'
  if (c.pts.some((p, i) => dist(p, c.pts[(i + 1) % n]) < CUSTOM.minEdge - 1e-9)) return 'Each side is at least 0.5 m'
  const { len, wid } = boxSize(c.pts)
  if (len > CUSTOM.maxLen + 1e-9 || wid > CUSTOM.maxWid + 1e-9) return 'It must fit inside 25 × 12 m'
  if (!isSimple(c.pts)) return 'The sides can’t cross'
  if (c.round.some((r) => r > 0) && !isSimple(rounded(c, 4))) return 'The rounded corners would touch'
  return null
}

/* ---------- Share link: c=0,0;8,0r1.5;8,4;0,4;s3 ---------- */

const num = (n: number) => String(r2(n))

export const customParam = (c: CustomShape): string =>
  [...c.pts.map((p, i) => `${num(p[0])},${num(p[1])}${c.round[i] ? `r${num(c.round[i])}` : ''}`), `s${c.steps}`].join(';')

const CORNER = /^(\d{1,2}(?:\.\d{1,2})?),(\d{1,2}(?:\.\d{1,2})?)(?:r(\d(?:\.\d{1,2})?))?$/

export function parseCustom(v: string | null): CustomShape | undefined {
  if (!v || v.length > 400) return undefined
  const parts = v.split(';')
  const last = /^s(\d{1,2})$/.exec(parts[parts.length - 1])
  const corners = last ? parts.slice(0, -1) : parts
  const pts: Pt[] = [], round: number[] = []
  for (const part of corners) {
    const m = CORNER.exec(part)
    if (!m) return undefined
    pts.push([Number(m[1]), Number(m[2])])
    round.push(m[3] ? Number(m[3]) : 0)
  }
  const steps = last ? Number(last[1]) : 0
  if (steps >= pts.length) return undefined
  const c = normalise({ pts, round, steps })
  return problem(c) ? undefined : c
}

/** Area of the rounded shape, m². */
export const customArea = (c: CustomShape): number => Math.abs(area2(rounded(c, 12))) / 2

/** "about 46 m², fits in 10 × 6 m" */
export function customText(c: CustomShape): string {
  const { len, wid } = boxSize(c.pts)
  return `about ${Math.round(customArea(c))} m², fits in ${len} × ${wid} m`
}

/* ---------- Steps and lamps on a custom shape ---------- */

/** How far the rounding at corner i eats into each of its two edges. */
function tangentAt(c: CustomShape, i: number): number {
  const n = c.pts.length, p = c.pts[i], r = c.round[i] ?? 0
  const a = c.pts[(i - 1 + n) % n], b = c.pts[(i + 1) % n]
  const la = dist(a, p), lb = dist(b, p)
  if (r <= 0 || !la || !lb) return 0
  const ua = sub(a, p), ub = sub(b, p)
  const half = Math.acos(Math.max(-1, Math.min(1, (ua[0] * ub[0] + ua[1] * ub[1]) / (la * lb)))) / 2
  return half > Math.PI / 2 - 0.01 ? 0 : Math.min(r / Math.tan(half), la / 2, lb / 2)
}

/** Edge i: its middle (of the straight part), direction along it, and the inward normal. */
export function edgeFrame(c: CustomShape, i: number): { mid: Pt; along: Pt; inward: Pt; straight: number } {
  const n = c.pts.length, a = c.pts[i], b = c.pts[(i + 1) % n]
  const l = dist(a, b) || 1
  const along: Pt = [(b[0] - a[0]) / l, (b[1] - a[1]) / l]
  const ta = tangentAt(c, i), tb = tangentAt(c, (i + 1) % n)
  const m = (ta + (l - tb)) / 2
  // Corners run with positive signed area, so the inside is to the left of each edge.
  return { mid: [a[0] + along[0] * m, a[1] + along[1] * m], along, inward: [-along[1], along[0]], straight: l - ta - tb }
}

/** Underwater lamps: the middles of the three longest edges (not the steps edge), on the wall. */
export function customLamps(c: CustomShape): Pt[] {
  const n = c.pts.length
  return c.pts
    .map((_, i) => ({ i, l: edgeFrame(c, i).straight }))
    .filter((e) => e.i !== c.steps || n <= 3)
    .sort((a, b) => b.l - a.l)
    .slice(0, 3)
    .sort((a, b) => a.i - b.i)
    .map((e) => edgeFrame(c, e.i).mid)
}
