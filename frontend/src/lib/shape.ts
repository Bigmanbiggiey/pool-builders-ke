/** The pool's outline and depth in metres: the light part of the 3D geometry, which the designer
 *  needs at once for the volume readout. Everything else (walls, steps, deck) is in
 *  `pool3d/geometry.ts`, which only the 3D view loads. Coordinates as described there. */

import { kit } from './customKit'
import type { Depth, Design } from './designer'

export type Pt = readonly [number, number]


export const L_ARM = 0.42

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

/** The pool's outline for any design: a preset's, or the custom shape with its rounded corners. */
export const designOutline = (d: Pick<Design, 'shape' | 'len' | 'wid' | 'custom'>, samples = 16): Pt[] =>
  d.shape === 'custom' && d.custom ? kit().rounded(d.custom, Math.max(4, samples / 2)) : outline(d.shape, d.len, d.wid, samples)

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

/** Signed area: positive when the points run anticlockwise (x right, y up). */
export function signedArea(pts: readonly Pt[]): number {
  let a = 0
  pts.forEach((p, i) => {
    const q = pts[(i + 1) % pts.length]
    a += p[0] * q[1] - q[0] * p[1]
  })
  return a / 2
}

