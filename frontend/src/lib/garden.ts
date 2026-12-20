/** The garden sketch (PLAN-3D.md, phase H): a plot, where the pool sits on it, a house, trees, a
 *  gate, a boundary wall and which way is north (so the sun falls the right way in 3D). A sketch,
 *  not a survey: the visitor's idea of the site. Plot coordinates are metres from the top-left
 *  corner, x to the right and y down, like the plan. */

export type ItemKind = 'house' | 'tree' | 'gate'

export interface GardenItem {
  kind: ItemKind
  /** Centre, in metres from the plot's top-left corner. */
  x: number
  y: number
}

export interface Garden {
  /** Plot size in metres: across (x) and front to back (y). */
  w: number
  l: number
  /** Pool's top-left corner on the plot. */
  px: number
  py: number
  /** North, in degrees clockwise from the top of the sketch: 0, 45 … 315. */
  north: number
  /** A wall round the plot. */
  wall: boolean
  items: GardenItem[]
}

export const PLOT = { min: 6, max: 80 } as const
export const MAX_ITEMS = 8
/** Footprints, in metres (house: across × front to back; tree: canopy diameter; gate: opening). */
export const ITEM_SIZE: Record<ItemKind, { w: number; l: number }> = {
  house: { w: 10, l: 7 },
  tree: { w: 4, l: 4 },
  gate: { w: 3, l: 0.6 },
}
export const ITEM_NAMES: Record<ItemKind, string> = { house: 'House', tree: 'Tree', gate: 'Gate' }

const half = (n: number) => Math.round(n * 2) / 2
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n))

/** A first sketch round a pool: room on every side, the pool in the middle, the house behind it. */
export function startGarden(len: number, wid: number): Garden {
  const w = Math.max(20, half(len + 10)), l = Math.max(18, half(wid + 14))
  return {
    w, l,
    px: half((w - len) / 2), py: half(l - wid - 4),
    north: 0,
    wall: true,
    items: [
      { kind: 'house', x: half(w / 2), y: 4.5 },
      { kind: 'tree', x: w - 3, y: l - 3 },
      { kind: 'gate', x: 3, y: l },
    ],
  }
}

/** Keeps the plot big enough for the pool, the pool on the plot, and things on the plot (gates on
 *  its edge). Snaps to half metres. */
export function fitGarden(g: Garden, len: number, wid: number): Garden {
  const w = clamp(half(Math.max(g.w, len + 1)), PLOT.min, PLOT.max)
  const l = clamp(half(Math.max(g.l, wid + 1)), PLOT.min, PLOT.max)
  const items = g.items.slice(0, MAX_ITEMS).map((it) => {
    const s = ITEM_SIZE[it.kind]
    if (it.kind === 'gate') return onEdge(it, w, l)
    return { ...it, x: clamp(half(it.x), s.w / 2, w - s.w / 2), y: clamp(half(it.y), s.l / 2, l - s.l / 2) }
  })
  return {
    w, l,
    px: clamp(half(g.px), 0, w - len),
    py: clamp(half(g.py), 0, l - wid),
    north: ((Math.round(g.north / 45) * 45) % 360 + 360) % 360,
    wall: g.wall,
    items,
  }
}

/** A gate goes on the nearest side of the plot. */
function onEdge(it: GardenItem, w: number, l: number): GardenItem {
  const x = clamp(half(it.x), 1.5, w - 1.5), y = clamp(half(it.y), 1.5, l - 1.5)
  const d = [it.y, l - it.y, it.x, w - it.x]
  const side = d.indexOf(Math.min(...d))
  if (side === 0) return { ...it, x, y: 0 }
  if (side === 1) return { ...it, x, y: l }
  if (side === 2) return { ...it, x: 0, y }
  return { ...it, x: w, y }
}

const n = (v: number) => String(Math.round(v * 2) / 2)

/** g=20x18:6,9:45:1:h10,4.5;t17,15;g3,18 */
export const gardenParam = (g: Garden): string =>
  `${n(g.w)}x${n(g.l)}:${n(g.px)},${n(g.py)}:${g.north}:${g.wall ? 1 : 0}:${g.items.map((i) => `${i.kind[0]}${n(i.x)},${n(i.y)}`).join(';')}`

const KINDS: Record<string, ItemKind> = { h: 'house', t: 'tree', g: 'gate' }
const NUM = '(\\d{1,2}(?:\\.5)?)'

export function parseGarden(v: string | null): Garden | undefined {
  const m = new RegExp(`^${NUM}x${NUM}:${NUM},${NUM}:(\\d{1,3}):([01]):(.*)$`).exec(v ?? '')
  if (!m) return undefined
  const items: GardenItem[] = []
  for (const part of m[7] ? m[7].split(';') : []) {
    const im = new RegExp(`^([htg])${NUM},${NUM}$`).exec(part)
    if (!im) return undefined
    items.push({ kind: KINDS[im[1]], x: Number(im[2]), y: Number(im[3]) })
  }
  const g = { w: Number(m[1]), l: Number(m[2]), px: Number(m[3]), py: Number(m[4]), north: Number(m[5]), wall: m[6] === '1', items }
  return g.w >= PLOT.min && g.l >= PLOT.min && items.length <= MAX_ITEMS ? g : undefined
}

/** "20 × 18 m plot, house, 2 trees, gate, boundary wall" for the WhatsApp message. */
export function gardenSummary(g: Garden): string {
  const count = (k: ItemKind) => g.items.filter((i) => i.kind === k).length
  const trees = count('tree')
  return [
    `${n(g.w)} × ${n(g.l)} m plot`,
    ...(count('house') ? ['house'] : []),
    ...(trees ? [trees === 1 ? '1 tree' : `${trees} trees`] : []),
    ...(count('gate') ? [count('gate') === 1 ? 'gate' : `${count('gate')} gates`] : []),
    ...(g.wall ? ['boundary wall'] : []),
  ].join(', ')
}

