/** Measurements worked out from the design: never estimated, never priced. Shown live under the
 *  designer's figure (water volume, surface) and, in phase L, in full for the builder.
 *  No Three.js here: this ships with the designer. Mirrors backend core/pool_metrics.py. */

import { depthOf, type Design } from './designer'
import { depthAt, outline, signedArea, type Pt } from './pool3d/geometry'

/** Total width of the pool along the line x = c (it may cross the outline more than twice). */
export function widthAt(pts: readonly Pt[], c: number): number {
  const ys: number[] = []
  pts.forEach((a, i) => {
    const b = pts[(i + 1) % pts.length]
    if ((a[0] <= c && b[0] > c) || (b[0] <= c && a[0] > c)) ys.push(a[1] + ((c - a[0]) / (b[0] - a[0])) * (b[1] - a[1]))
  })
  ys.sort((p, q) => p - q)
  let w = 0
  for (let i = 0; i + 1 < ys.length; i += 2) w += ys[i + 1] - ys[i]
  return w
}

const SLICES = 400

export interface PoolMetrics {
  /** Water surface, m². */
  surface: number
  /** Water volume, m³ (to the brim of the walls: the builder's figure, not a fill level). */
  volume: number
  litres: number
}

export function poolMetrics(d: Design): PoolMetrics {
  const pts = outline(d.shape, d.len, d.wid, 32)
  const profile = depthOf(d)
  // Slices across the length: width × depth × slice, at each slice's middle.
  const dx = d.len / SLICES
  let volume = 0
  for (let i = 0; i < SLICES; i++) {
    const x = (i + 0.5) * dx
    volume += widthAt(pts, x) * depthAt(profile, x, d.len) * dx
  }
  return { surface: Math.abs(signedArea(pts)), volume, litres: Math.round((volume * 1000) / 100) * 100 }
}

export const litresText = (l: number) => `${l.toLocaleString('en-US')} litres`
