import type { CustomShape } from './custom'
import { customKit, kit } from './customKit'
import { gardenParam, parseGarden, type Garden } from './garden'
import { parsePick, pickParam, type MaterialPick } from './materials'

/** "Draw your pool": options, the design state, its share link and the plan geometry.
 *  The plan is an SVG in a 160 × 100 box. `core/designer.py` reads the same link on the server:
 *  keep the two in step (option ids, limits, wording). */

export const VIEW_W = 160
export const VIEW_H = 100

export const SIZES = {
  plunge: { label: 'Plunge', len: 4, wid: 3 },
  family: { label: 'Family', len: 8, wid: 4 },
  large: { label: 'Large', len: 10, wid: 5 },
} as const
export type SizeId = keyof typeof SIZES

export const SHAPES = {
  rectangle: 'Rectangle',
  'l-shape': 'L-shape',
  freeform: 'Freeform',
  infinity: 'Infinity edge',
  custom: 'Custom shape',
} as const
export type ShapeId = keyof typeof SHAPES

/** For share titles: "An L-shape pool, about 8 × 4 m". */
const SHAPE_PHRASE: Record<ShapeId, string> = {
  rectangle: 'A rectangle',
  'l-shape': 'An L-shape',
  freeform: 'A freeform',
  infinity: 'An infinity-edge',
  custom: 'A custom-shape',
}

export const EXTRAS = { jacuzzi: 'Jacuzzi', steps: 'Steps', lights: 'Lights', deck: 'Deck' } as const
export type ExtraId = keyof typeof EXTRAS

/** Metres. Width never exceeds length. */
export const LIMITS = { len: { min: 2, max: 25 }, wid: { min: 2, max: 12 }, step: 0.5 } as const

/* ---------- Depth ---------- */

export type DepthMode = 'same' | 'slope' | 'deep'

/** Depth in metres. `same`: one depth all over. `slope`: shallow at the steps end down to deep at
 *  the far end. `deep`: shallow for half the pool, then a drop to a deep end. */
export interface Depth {
  mode: DepthMode
  shallow: number
  deep: number
}

export const DEPTH_LIMITS = { min: 0.6, max: 3, step: 0.1 } as const

export const DEPTH_MODES: Record<DepthMode, { label: string; start: Depth }> = {
  same: { label: 'Same depth', start: { mode: 'same', shallow: 1.2, deep: 1.2 } },
  slope: { label: 'Shallow to deep', start: { mode: 'slope', shallow: 1, deep: 1.8 } },
  deep: { label: 'Deep end', start: { mode: 'deep', shallow: 1.2, deep: 2.4 } },
}

const tenth = (n: number) => Math.round(n * 10) / 10

/** Keeps depths on the 0.1 m grid, inside the limits, deep never shallower than shallow;
 *  `same` has one depth. */
export function fitDepth(d: Depth): Depth {
  const clampD = (n: number) => tenth(Math.min(DEPTH_LIMITS.max, Math.max(DEPTH_LIMITS.min, n)))
  const shallow = clampD(d.shallow)
  const deep = d.mode === 'same' ? shallow : Math.max(shallow, clampD(d.deep))
  return { mode: d.mode, shallow, deep }
}

export const depthText = (d: Depth): string =>
  d.mode === 'same' || d.shallow === d.deep ? `${d.shallow.toFixed(1)} m all over` : `${d.shallow.toFixed(1)} m to ${d.deep.toFixed(1)} m`

/* ---------- Use ---------- */

export type Use = 'home' | 'hotel'
export const USES: Record<Use, string> = { home: 'Home', hotel: 'Hotel or business' }
/** A hotel's pool starts bigger and slopes to a deeper end; a home's starts as a family pool. */
export const USE_START: Record<Use, { len: number; wid: number; depth: Depth }> = {
  home: { len: 8, wid: 4, depth: DEPTH_MODES.same.start },
  hotel: { len: 12, wid: 6, depth: DEPTH_MODES.slope.start },
}

export interface Design {
  shape: ShapeId
  len: number
  wid: number
  /** always in option order */
  extras: ExtraId[]
  /** Material studio picks; absent until the visitor picks a look or a surface. */
  materials?: MaterialPick
  /** Absent means the starting depth for the use (1.2 m all over for a home). */
  depth?: Depth
  /** Absent means a home. */
  use?: Use
  /** The garden sketch; absent until the visitor opens it. */
  garden?: Garden
  /** The free-form editor's shape, when `shape` is 'custom'; len and wid are then its box. */
  custom?: CustomShape
}

export const INITIAL: Design = { shape: 'rectangle', len: 8, wid: 4, extras: ['steps', 'deck'] }

export const depthOf = (d: Design): Depth => d.depth ?? USE_START[d.use ?? 'home'].depth
export const useOf = (d: Design): Use => d.use ?? 'home'

const isShape = (v: string): v is ShapeId => v in SHAPES
const isSize = (v: string): v is SizeId => v in SIZES
const isExtra = (v: string): v is ExtraId => v in EXTRAS
const ordered = (picked: Iterable<string>): ExtraId[] => {
  const set = new Set(picked)
  return (Object.keys(EXTRAS) as ExtraId[]).filter((e) => set.has(e))
}

/** The preset these metres match, or null for a custom size. */
export function presetOf(d: Pick<Design, 'len' | 'wid'>): SizeId | null {
  return (Object.keys(SIZES) as SizeId[]).find((id) => SIZES[id].len === d.len && SIZES[id].wid === d.wid) ?? null
}

export const sizeLabel = (d: Design): string => {
  const preset = presetOf(d)
  return preset ? SIZES[preset].label : 'Custom'
}

export const metres = (n: number): string => `${n} m`
export const dimsText = (d: Pick<Design, 'len' | 'wid'>): string => `${d.len} × ${d.wid} m`
export const isCustom = (d: Design): d is Design & { custom: CustomShape } => d.shape === 'custom' && !!d.custom
/** "about 8 × 4 m", or for a custom shape "about 46 m², fits in 10 × 6 m". */
export const aboutText = (d: Design): string => (isCustom(d) ? kit().customText(d.custom) : `about ${dimsText(d)}`)
export const shareTitle = (d: Design): string => `${SHAPE_PHRASE[d.shape]} pool, ${aboutText(d)}`

const roundHalf = (n: number) => Math.round(n / LIMITS.step) * LIMITS.step
const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n))

/** Keeps metres on the 0.5 m grid, inside the limits, width ≤ length. */
export function fitDims(len: number, wid: number): { len: number; wid: number } {
  const l = clamp(roundHalf(len), LIMITS.len.min, LIMITS.len.max)
  const w = clamp(roundHalf(wid), LIMITS.wid.min, Math.min(LIMITS.wid.max, l))
  return { len: l, wid: w }
}

/** The − / + steppers. Shortening below the width takes the width down with it. */
export function stepDims(d: Design, dim: 'len' | 'wid', delta: number): Design {
  if (dim === 'len') return { ...d, ...fitDims(d.len + delta, d.wid) }
  return { ...d, ...fitDims(d.len, d.wid + delta) }
}

export function canStep(d: Design, dim: 'len' | 'wid', delta: number): boolean {
  const next = stepDims(d, dim, delta)
  return dim === 'len' ? next.len !== d.len : next.wid !== d.wid
}

/* ---------- Share link: ?shape=l-shape&size=family&x=steps,deck (or l=9.5&w=4 for a custom size),
   plus m=finish,waterline,coping,deck,light for the material studio ---------- */

export const DESIGN_KEYS = ['shape', 'size', 'x', 'l', 'w', 'm', 'd', 'u', 'g', 'c'] as const

/** d=slope-1-1.8 */
export const depthParam = (d: Depth): string => `${d.mode}-${d.shallow}-${d.deep}`
export function parseDepth(v: string | null): Depth | undefined {
  const m = /^(same|slope|deep)-(\d+(?:\.\d+)?)-(\d+(?:\.\d+)?)$/.exec(v ?? '')
  return m ? fitDepth({ mode: m[1] as DepthMode, shallow: Number(m[2]), deep: Number(m[3]) }) : undefined
}

/** Unknown or missing values fall back to the defaults; `shared` says the link carried a design. */
export function parseDesign(search: string): { design: Design; shared: boolean } {
  const q = new URLSearchParams(search)
  const shared = DESIGN_KEYS.some((k) => q.has(k))
  const shapeParam = q.get('shape') ?? ''
  const sizeParam = q.get('size') ?? ''
  // A custom shape needs its corners (c=…) and custom.ts loaded first; otherwise the default shape.
  const custom = shapeParam === 'custom' ? customKit()?.parseCustom(q.get('c')) : undefined
  const shape = isShape(shapeParam) && (shapeParam !== 'custom' || custom) ? shapeParam : INITIAL.shape
  let dims: { len: number; wid: number } = isSize(sizeParam) ? { ...SIZES[sizeParam] } : { len: INITIAL.len, wid: INITIAL.wid }
  const l = Number(q.get('l')), w = Number(q.get('w'))
  if (q.has('l') && q.has('w') && Number.isFinite(l) && Number.isFinite(w) && l > 0 && w > 0) dims = fitDims(l, w)
  if (custom) dims = kit().boxSize(custom.pts)
  const extras = q.has('x') ? ordered((q.get('x') ?? '').split(',').filter(isExtra)) : INITIAL.extras
  // The picks' keys are checked against the catalogue by the designer, which has it.
  const materials = parsePick(q.get('m'))
  const depth = parseDepth(q.get('d'))
  const use: Use | undefined = q.get('u') === 'hotel' ? 'hotel' : undefined
  const garden = parseGarden(q.get('g'))
  return {
    design: {
      shape, len: dims.len, wid: dims.wid, extras,
      ...(materials ? { materials } : {}), ...(depth ? { depth } : {}), ...(use ? { use } : {}), ...(garden ? { garden } : {}),
      ...(custom ? { custom } : {}),
    },
    shared,
  }
}

/** Plain ids and numbers only, so nothing needs escaping and the commas stay readable. */
export function designQuery(d: Design): string {
  const preset = presetOf(d)
  const size = isCustom(d) ? `c=${kit().customParam(d.custom)}` : preset ? `size=${preset}` : `l=${d.len}&w=${d.wid}`
  return [
    `shape=${d.shape}&${size}&x=${d.extras.join(',')}`,
    d.materials ? `&m=${pickParam(d.materials)}` : '',
    d.depth ? `&d=${depthParam(d.depth)}` : '',
    d.use === 'hotel' ? '&u=hotel' : '',
    d.garden ? `&g=${gardenParam(d.garden)}` : '',
  ].join('')
}

/** The current URL with the design swapped in, keeping any other params (UTM tags) and the hash. */
export function urlWithDesign(loc: Pick<Location, 'pathname' | 'search' | 'hash'>, d: Design): string {
  const rest = new URLSearchParams(loc.search)
  DESIGN_KEYS.forEach((k) => rest.delete(k))
  const other = rest.toString()
  return `${loc.pathname}?${other ? `${other}&` : ''}${designQuery(d)}${loc.hash}`
}

/* ---------- Plan geometry ---------- */

export interface Plan {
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
}

const px = (pct: number) => (pct / 100) * VIEW_W
const py = (pct: number) => (pct / 100) * VIEW_H

/** Room for the pool inside the plan, leaving space for the deck, jacuzzi and the metre labels. */
const MAX_W = 100, MAX_H = 56, MIN_W = 30, MIN_H = 22

/** Viewbox units for a pool in metres. Up to 10 × 5 m one scale fits all, so a plunge pool looks
 *  smaller than a large one; bigger pools shrink to fit. Very long or narrow pools are kept to a
 *  drawable minimum (the plan says "not to scale"; the labels give the real metres). */
export function poolBox(len: number, wid: number): { w: number; h: number } {
  const scale = Math.min(MAX_W / Math.max(len, 10), MAX_H / Math.max(wid, 5))
  return { w: clamp(len * scale, MIN_W, MAX_W), h: clamp(wid * scale, MIN_H, MAX_H) }
}

/** The custom shape scaled into the plan's pool box. */
function customPath(c: CustomShape, len: number, wid: number, x: number, y: number, w: number, h: number): string {
  return kit().rounded(c).map((p, i) => `${i ? 'L' : 'M'}${(x + (p[0] / len) * w).toFixed(2)} ${(y + (p[1] / wid) * h).toFixed(2)}`).join(' ') + ' Z'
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

export function computePlan(d: Design): Plan {
  const extras = new Set(d.extras)
  const { w, h } = poolBox(d.len, d.wid)
  const x = px(18)
  const y = (88 - h) / 2 - 2
  const jr = px(13) / 2
  const steps = extras.has('steps') && d.shape !== 'freeform' && d.shape !== 'custom'
    ? [16, 11, 6].map((up) => ({ x: x + px(3), y: y + h - py(up), w: px(8), h: py(4) }))
    : []
  return {
    x, y, w, h,
    poolPath: isCustom(d) ? customPath(d.custom, d.len, d.wid, x, y, w, h) : poolOutline(d.shape, x, y, w, h),
    deck: extras.has('deck') ? { x: x - px(6), y: y - py(8), w: w + px(12), h: h + py(16) } : null,
    infinityEdge: d.shape === 'infinity' ? { x: x + w, y, w: px(2.5), h } : null,
    jacuzzi: extras.has('jacuzzi') ? { cx: px(2) + jr, cy: y - py(6) + jr, r: jr } : null,
    steps,
    lamps: extras.has('lights') && isCustom(d)
      ? kit().customLamps(d.custom).map((l) => ({ cx: x + (l[0] / d.len) * w, cy: y + (l[1] / d.wid) * h }))
      : extras.has('lights')
      ? [
          { cx: x + w * 0.25, cy: y + py(5) },
          { cx: x + w * 0.6, cy: y + py(5) },
          { cx: x + w * 0.85, cy: y + h * 0.5 },
        ]
      : [],
    lengthLabel: metres(d.len),
    widthLabel: metres(d.wid),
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

export function describePlan(d: Design, view: 'plan' | '3d' = 'plan'): string {
  const extras = d.extras.map((e) => EXTRAS[e])
  const depth = view === '3d' && d.depth ? `, ${depthText(d.depth)} deep` : ''
  return `${view === '3d' ? '3D view' : 'Plan view'}: ${SHAPES[d.shape]} pool, ${aboutText(d)}${depth}${extras.length ? `, with ${extras.join(', ')}` : ''}.`
}
