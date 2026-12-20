/** Swatch pictures for the material studio, drawn in CSS from each option's colour and pattern.
 *  Only the material studio's chunk loads this. */

import type { MaterialOption, ResolvedMaterials } from './materials'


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
