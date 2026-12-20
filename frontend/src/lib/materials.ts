/** Material studio (PLAN-3D.md, phase J): the catalogue the page sends, the visitor's picks, looks,
 *  and the swatch pictures. The catalogue comes from Studio (catalog.MaterialOption / Look); an
 *  empty catalogue hides the studio. Swatches are drawn in CSS from each option's colour and
 *  pattern until SPBK adds real photos. */

export const LAYERS = ['finish', 'waterline', 'coping', 'decking', 'glow'] as const
export type Layer = (typeof LAYERS)[number]

export const LAYER_NAMES: Record<Layer, string> = {
  finish: 'Pool finish',
  waterline: 'Waterline tile',
  coping: 'Coping',
  decking: 'Deck',
  glow: 'Light colour',
}

export const LAYER_HINTS: Record<Layer, string> = {
  finish: 'Sets the water colour.',
  waterline: 'Where the water meets the wall.',
  coping: 'The stone edge round the pool.',
  decking: 'The ground round the pool.',
  glow: 'Shows at night, with Lights.',
}

export type Pattern =
  | 'plaster' | 'quartz' | 'pebble' | 'mosaic' | 'tile' | 'stone' | 'brick' | 'plank' | 'grass' | 'smooth' | 'light' | 'none'

export interface MaterialOption {
  key: string
  name: string
  line: string
  colour: string
  /** Pool finishes: the colour the water takes. Empty for other layers. */
  water: string
  pattern: Pattern
}

export interface Look extends MaterialPick {
  key: string
  name: string
  line: string
  dusk: boolean
}

export type MaterialPick = Record<Layer, string>

export interface Catalogue {
  layers: Record<Layer, MaterialOption[]>
  looks: Look[]
}

/** The picks as option objects, for drawing. */
export type ResolvedMaterials = Record<Layer, MaterialOption>

export const pickOf = (look: Look): MaterialPick => ({
  finish: look.finish, waterline: look.waterline, coping: look.coping, decking: look.decking, glow: look.glow,
})

/** Picks that all still exist in the catalogue, or null (an old link, or options since hidden). */
export function validPick(pick: MaterialPick | undefined, cat: Catalogue | null): MaterialPick | undefined {
  if (!pick || !cat) return undefined
  return LAYERS.every((l) => cat.layers[l].some((o) => o.key === pick[l])) ? pick : undefined
}

export function resolve(pick: MaterialPick | undefined, cat: Catalogue | null): ResolvedMaterials | null {
  const ok = validPick(pick, cat)
  if (!ok || !cat) return null
  return Object.fromEntries(LAYERS.map((l) => [l, cat.layers[l].find((o) => o.key === ok[l])!])) as ResolvedMaterials
}

/** The look these picks match exactly, if any. */
export const lookOf = (pick: MaterialPick | undefined, cat: Catalogue | null): Look | undefined =>
  pick ? cat?.looks.find((l) => LAYERS.every((layer) => l[layer] === pick[layer])) : undefined

/** "m=finish,waterline,coping,deck,light" for share links. */
export const pickParam = (pick: MaterialPick): string => LAYERS.map((l) => pick[l]).join(',')

export function parsePick(value: string | null): MaterialPick | undefined {
  const keys = (value ?? '').split(',')
  if (keys.length !== LAYERS.length || !keys.every((k) => /^[a-z0-9-]{1,40}$/.test(k))) return undefined
  return Object.fromEntries(LAYERS.map((l, i) => [l, keys[i]])) as MaterialPick
}

/** WhatsApp lines for the picks. Lights only matter when the pool has lights. */
export function materialLines(m: ResolvedMaterials | null, lookName: string | undefined, lights: boolean): string[] {
  if (!m) return []
  return [
    `Look: ${lookName ?? 'my own mix'}`,
    `Finish: ${m.finish.name}`,
    `Waterline: ${m.waterline.name}`,
    `Coping: ${m.coping.name}`,
    `Deck: ${m.decking.name}`,
    ...(lights ? [`Light colour: ${m.glow.name}`] : []),
  ]
}

/* ---------- Swatches (CSS) ---------- */

const hex = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16))
/** Mix a colour towards white (t > 0) or black (t < 0). */
export function shade(h: string, t: number): string {
  const target = t > 0 ? 255 : 0
  return `#${hex(h).map((v) => Math.round(v + (target - v) * Math.abs(t)).toString(16).padStart(2, '0')).join('')}`
}
const rgba = (h: string, a: number) => `rgba(${hex(h).join(',')},${a})`

const grid = (px: number, line: string, base: string) =>
  `linear-gradient(${line} 1px,transparent 1px) 0 0/${px}px ${px}px,linear-gradient(90deg,${line} 1px,transparent 1px) 0 0/${px}px ${px}px,${base}`
const dots = (a: string, b: string, size: number, base: string) =>
  `radial-gradient(circle,${a} ${size}px,transparent ${size + 1}px) 0 0/8px 8px,radial-gradient(circle,${b} ${size + 0.5}px,transparent ${size + 1.5}px) 4px 4px/8px 8px,${base}`

/** A CSS background that suggests the material. */
export function swatchBackground(o: Pick<MaterialOption, 'colour' | 'pattern'>): string {
  const c = o.colour, light = shade(c, 0.35), dark = shade(c, -0.35)
  switch (o.pattern) {
    case 'plaster': return dots(rgba(dark, 0.25), rgba(light, 0.4), 0.6, c)
    case 'quartz': return dots(rgba('#FFFFFF', 0.45), rgba(dark, 0.45), 0.8, c)
    case 'pebble': return dots(light, dark, 2, c)
    case 'mosaic': return grid(10, 'rgba(255,255,255,.6)', `linear-gradient(135deg,${light},${dark})`)
    case 'tile': return grid(30, rgba(dark, 0.45), c)
    case 'stone': return `radial-gradient(circle,${rgba(dark, 0.3)} 1.5px,transparent 2.2px) 0 0/11px 13px,radial-gradient(circle,${rgba(dark, 0.2)} 1px,transparent 2px) 5px 6px/7px 9px,${c}`
    case 'brick': return `linear-gradient(90deg,${rgba(dark, 0.5)} 1px,transparent 1px) 0 0/22px 22px,linear-gradient(${rgba(dark, 0.5)} 1px,transparent 1px) 0 0/22px 11px,${c}`
    case 'plank': return `repeating-linear-gradient(0deg,${rgba(dark, 0.55)} 0 1px,transparent 1px 12px),linear-gradient(90deg,${light},${c})`
    case 'grass': return `radial-gradient(circle,rgba(255,255,255,.14) 1px,transparent 1.6px) 0 0/5px 5px,linear-gradient(${light},${dark})`
    case 'light': return `radial-gradient(circle at 50% 58%,${c} 0,${rgba(c, 0.5)} 22%,transparent 62%),linear-gradient(#0B1D2C,#16294A)`
    case 'none': return 'repeating-linear-gradient(135deg,#E6ECEE 0 6px,#F6F8F9 6px 12px)'
    default: return `linear-gradient(${light},${dark})`
  }
}

/** The look card's little cross-section: deck, coping, waterline, water. */
export function lookStack(m: ResolvedMaterials) {
  return {
    deck: swatchBackground(m.decking),
    coping: swatchBackground(m.coping),
    band: m.waterline.pattern === 'none' ? swatchBackground(m.finish) : swatchBackground(m.waterline),
    water: `linear-gradient(180deg,${m.finish.water},${shade(m.finish.water, -0.35)})`,
  }
}
