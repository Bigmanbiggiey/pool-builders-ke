/** Size-check props in metres: the 1.7 m person, loungers, "Stand here" spots, the side cut and
 *  where the metre labels go. Pure functions, no Three.js (scene.ts builds the meshes). */

import { ITEM_SIZE, type Garden } from '../garden'
import type { Pool3DModel, Pt } from './geometry'

export const PERSON_HEIGHT = 1.7
export const EYE_HEIGHT = 1.6
export const SEATED_EYE = 1.05
export const LOUNGER = { len: 2, wid: 0.7, height: 0.3, gap: 0.5, fromPool: 0.4 } as const
/** Free deck needed in front of the pool before loungers are drawn. */
export const LOUNGER_ROOM = 1.5

/** Where the person stands: the near corner of the deck at the shallow end (or the pool edge). */
export function personSpot(m: Pool3DModel): Pt {
  return m.deck ? [-0.85, m.wid + 0.8] : [-0.4, m.wid + 0.4]
}

export interface Lounger { x0: number; x1: number; y0: number; y1: number }

/** Loungers on the near deck, only where there is room: 2 from 6 m, 1 from 4.5 m, none smaller. */
export function loungers(m: Pool3DModel): Lounger[] {
  if (!m.deck || m.deck.y1 - m.wid < LOUNGER_ROOM) return []
  const n = m.len >= 6 ? 2 : m.len >= 4.5 ? 1 : 0
  if (!n) return []
  const total = n * LOUNGER.len + (n - 1) * LOUNGER.gap
  const x0 = Math.max(0.3, m.len * 0.55 - total / 2)
  const y0 = m.wid + LOUNGER.fromPool
  return Array.from({ length: n }, (_, i) => {
    const ax = x0 + i * (LOUNGER.len + LOUNGER.gap)
    return { x0: ax, x1: ax + LOUNGER.len, y0, y1: y0 + LOUNGER.wid }
  })
}

/** A camera spot: eye position and the point it looks at, both in pool metres (z up). */
export interface Spot {
  id: 'steps' | 'lounger' | 'far' | 'house'
  label: string
  eye: [number, number, number]
  look: [number, number, number]
}

/** "Stand here" spots: the phone version of walking round the pool. */
export function spots(m: Pool3DModel, garden?: Garden): Spot[] {
  const centre: [number, number, number] = [m.len / 2, m.wid / 2, -0.5]
  const out: Spot[] = []
  const stepSpan = m.steps.length ? (m.steps[0].y0 + m.steps[0].y1) / 2 : m.wid / 2
  if (m.stepsAt && m.steps.length) {
    // A custom shape: behind the steps edge, looking in over the steps.
    const { mid, inward } = m.stepsAt, back = m.deck ? 0.9 : 0.5
    out.push({
      id: 'steps',
      label: 'At the steps',
      eye: [mid[0] - inward[0] * back, mid[1] - inward[1] * back, EYE_HEIGHT],
      look: [mid[0] + inward[0] * 4, mid[1] + inward[1] * 4, -0.6],
    })
  } else {
    out.push({
      id: 'steps',
      label: m.steps.length ? 'At the steps' : 'At the shallow end',
      eye: [m.deck ? -0.9 : -0.5, stepSpan, EYE_HEIGHT],
      look: [m.len * 0.7, m.wid * 0.45, -0.6],
    })
  }
  const [first] = loungers(m)
  if (first) {
    out.push({
      id: 'lounger',
      label: 'On the lounger',
      eye: [first.x0 + 0.5, (first.y0 + first.y1) / 2, SEATED_EYE],
      look: centre,
    })
  }
  // With a garden sketch: from the house's door, looking at the pool.
  const house = garden?.items.find((i) => i.kind === 'house')
  if (garden && house) {
    const hx = house.x - garden.px, hy = house.y - garden.py
    const dx = m.len / 2 - hx, dy = m.wid / 2 - hy, d = Math.hypot(dx, dy) || 1
    const step = Math.min(d - 0.5, ITEM_SIZE.house.l / 2 + 0.8)
    out.push({ id: 'house', label: 'From the house', eye: [hx + (dx / d) * step, hy + (dy / d) * step, EYE_HEIGHT], look: centre })
  }
  out.push({
    id: 'far',
    label: 'Far side',
    eye: [m.len / 2, m.deck ? -1.1 : -0.5, EYE_HEIGHT],
    look: [m.len / 2, m.wid, -0.6],
  })
  return out
}

/** Where the side cut goes across the pool: the middle, or through both parts of an L. */
export function cutLine(m: Pool3DModel, shape: string): number {
  return shape === 'l-shape' ? m.wid * 0.25 : m.wid / 2
}

/** The pool's spans along the line y = c: pairs of x where the cut is inside the water. */
export function spansAt(outline: readonly Pt[], c: number): [number, number][] {
  const xs: number[] = []
  outline.forEach((a, i) => {
    const b = outline[(i + 1) % outline.length]
    // Half-open test so a vertex on the line counts once.
    if ((a[1] <= c && b[1] > c) || (b[1] <= c && a[1] > c)) xs.push(a[0] + ((c - a[1]) / (b[1] - a[1])) * (b[0] - a[0]))
  })
  xs.sort((p, q) => p - q)
  const spans: [number, number][] = []
  for (let i = 0; i + 1 < xs.length; i += 2) spans.push([xs[i], xs[i + 1]])
  return spans
}

/** Which side of the pool faces the camera, so the metre labels sit on the near edges.
 *  `eye` is the camera position in pool metres. */
export function nearSides(m: Pool3DModel, eye: Pt): { lengthY: number; widthX: number } {
  const off = 0.55
  return {
    lengthY: eye[1] >= m.wid / 2 ? m.wid + off : -off,
    widthX: eye[0] >= m.len / 2 ? m.len + off : -off,
  }
}
