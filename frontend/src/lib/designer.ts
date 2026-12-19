/** "Draw your pool": options and plan geometry. The plan is an SVG in a 160 × 100 box. */
import type { QuoteGroup, QuoteSelection } from '../kit'

export const VIEW_W = 160
export const VIEW_H = 100

export const SIZES = {
  plunge: { label: 'Plunge', len: 4, wid: 3, w: 34, h: 42 },
  family: { label: 'Family', len: 8, wid: 4, w: 56, h: 46 },
  large: { label: 'Large', len: 10, wid: 5, w: 66, h: 56 },
} as const
export type SizeId = keyof typeof SIZES

export const SHAPES = {
  rectangle: 'Rectangle',
  'l-shape': 'L-shape',
  freeform: 'Freeform',
  infinity: 'Infinity edge',
} as const
export type ShapeId = keyof typeof SHAPES

export const EXTRAS = { jacuzzi: 'Jacuzzi', steps: 'Steps', lights: 'Lights', deck: 'Deck' } as const
export type ExtraId = keyof typeof EXTRAS

/** The kit's InstantQuote selection model: one shape, one size, any extras. */
export const GROUPS: QuoteGroup[] = [
  { id: 'shape', label: 'Shape', pick: 'one', options: Object.entries(SHAPES).map(([id, label]) => ({ id, label })) },
  {
    id: 'size',
    label: 'Size',
    pick: 'one',
    options: Object.entries(SIZES).map(([id, s]) => ({ id, label: s.label, note: `~${s.len} × ${s.wid} m` })),
  },
  { id: 'extras', label: 'Extras', pick: 'many', options: Object.entries(EXTRAS).map(([id, label]) => ({ id, label })) },
]

export const INITIAL: QuoteSelection = { shape: ['rectangle'], size: ['family'], extras: ['steps', 'deck'] }

export interface Plan {
  shape: ShapeId
  size: SizeId
  extras: Set<ExtraId>
  /** pool box, in viewBox units */
  x: number; y: number; w: number; h: number
  poolPath: string
  deck: { x: number; y: number; w: number; h: number } | null
  infinityEdge: { x: number; y: number; w: number; h: number } | null
  jacuzzi: { cx: number; cy: number; r: number } | null
  steps: { x: number; y: number; w: number; h: number }[]
  lamps: { cx: number; cy: number }[]
  lengthLabel: string
  widthLabel: string
  dims: string
}

const px = (pct: number) => (pct / 100) * VIEW_W
const py = (pct: number) => (pct / 100) * VIEW_H

export function readSelection(sel: QuoteSelection): { shape: ShapeId; size: SizeId; extras: ExtraId[] } {
  const shape = (sel.shape?.[0] ?? 'rectangle') as ShapeId
  const size = (sel.size?.[0] ?? 'family') as SizeId
  // Always in the same order as the options, whatever order they were picked in.
  const picked = new Set(sel.extras ?? [])
  const extras = (Object.keys(EXTRAS) as ExtraId[]).filter((e) => picked.has(e))
  return { shape, size, extras }
}

function poolOutline(shape: ShapeId, x: number, y: number, w: number, h: number): string {
  const r = 3
  if (shape === 'l-shape') {
    const armW = w * 0.42
    return `M${x} ${y} H${x + w} V${y + h / 2} H${x + armW} V${y + h} H${x} Z`
  }
  if (shape === 'freeform') {
    // A soft kidney-like blob inside the pool box.
    return [
      `M${x + w * 0.5} ${y}`,
      `C${x + w * 0.85} ${y - h * 0.04} ${x + w * 1.02} ${y + h * 0.25} ${x + w} ${y + h * 0.52}`,
      `C${x + w * 0.98} ${y + h * 0.86} ${x + w * 0.7} ${y + h * 1.02} ${x + w * 0.46} ${y + h}`,
      `C${x + w * 0.18} ${y + h * 0.98} ${x - w * 0.02} ${y + h * 0.8} ${x} ${y + h * 0.5}`,
      `C${x + w * 0.02} ${y + h * 0.18} ${x + w * 0.2} ${y + h * 0.02} ${x + w * 0.5} ${y} Z`,
    ].join(' ')
  }
  return `M${x + r} ${y} H${x + w - r} Q${x + w} ${y} ${x + w} ${y + r} V${y + h - r} Q${x + w} ${y + h} ${x + w - r} ${y + h} H${x + r} Q${x} ${y + h} ${x} ${y + h - r} V${y + r} Q${x} ${y} ${x + r} ${y} Z`
}

export function computePlan(sel: QuoteSelection): Plan {
  const { shape, size, extras: extraList } = readSelection(sel)
  const extras = new Set(extraList)
  const s = SIZES[size]
  const leftPct = 18
  const topPct = (88 - s.h) / 2 - 2
  const x = px(leftPct), y = py(topPct), w = px(s.w), h = py(s.h)
  const jr = px(13) / 2
  const steps = extras.has('steps') && shape !== 'freeform'
    ? [16, 11, 6].map((up) => ({ x: x + px(3), y: y + h - py(up), w: px(8), h: py(4) }))
    : []
  return {
    shape, size, extras, x, y, w, h,
    poolPath: poolOutline(shape, x, y, w, h),
    deck: extras.has('deck') ? { x: x - px(6), y: y - py(8), w: w + px(12), h: h + py(16) } : null,
    infinityEdge: shape === 'infinity' ? { x: x + w, y, w: px(2.5), h } : null,
    jacuzzi: extras.has('jacuzzi') ? { cx: px(2) + jr, cy: y - py(6) + jr, r: jr } : null,
    steps,
    lamps: extras.has('lights')
      ? [
          { cx: x + w * 0.25, cy: y + py(5) },
          { cx: x + w * 0.6, cy: y + py(5) },
          { cx: x + w * 0.85, cy: y + h * 0.5 },
        ]
      : [],
    lengthLabel: `${s.len} m`,
    widthLabel: `${s.wid} m`,
    dims: `${s.len} × ${s.wid} m`,
  }
}

/** Where the metre labels sit, as % of the plan box. They are HTML over the SVG so they keep a
 *  readable size (12 px+) on phones, where SVG text would shrink with the drawing. */
export function labelPositions(plan: Plan): { length: { left: number; top: number }; width: { left: number; top: number } } {
  const dimY = plan.y + plan.h + 9
  return {
    length: { left: ((plan.x + plan.w / 2) / VIEW_W) * 100, top: ((dimY + 6.5) / VIEW_H) * 100 },
    width: { left: ((plan.x + plan.w + 15.5) / VIEW_W) * 100, top: ((plan.y + plan.h / 2) / VIEW_H) * 100 },
  }
}

export function describePlan(plan: Plan): string {
  const extras = [...plan.extras].map((e) => EXTRAS[e])
  return `Plan view: ${SHAPES[plan.shape]} pool, about ${plan.dims}${extras.length ? `, with ${extras.join(', ')}` : ''}.`
}
