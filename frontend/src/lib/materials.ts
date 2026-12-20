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
