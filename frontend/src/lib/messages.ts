/** WhatsApp message text for every kind of lead. Links are built with the kit's whatsappHref. */

export interface DesignerChoice {
  shape: string
  size: string
  dims: string
  extras: string[]
  location: string
  /** Material studio lines ("Look: Diani", "Finish: …"), from materialLines(). */
  materials?: string[]
  use?: 'home' | 'hotel'
  /** "1.0 m to 1.8 m" */
  depth?: string
  /** "38,400 litres" */
  water?: string
  /** "20 × 18 m plot, house, 1 tree, gate, boundary wall" */
  garden?: string
  /** A custom shape's size line instead of size and dims: "about 46 m², fits in 10 × 6 m". */
  about?: string
  /** The saved design's page, https://…/d/<code>/ */
  link?: string
}

export function designerMessage(c: DesignerChoice): string {
  return [
    c.use === 'hotel' ? 'Hi SPBK! I designed a pool for a hotel or business on your website.' : 'Hi SPBK! I designed a pool on your website.',
    `Shape: ${c.shape}`,
    c.about ? `Size: ${c.about}` : `Size: ${c.size}, about ${c.dims}`,
    ...(c.depth ? [`Depth: ${c.depth}`] : []),
    ...(c.water ? [`Water: about ${c.water}`] : []),
    `Extras: ${c.extras.length ? c.extras.join(', ') : 'none'}`,
    ...(c.materials ?? []),
    ...(c.garden ? [`Garden sketch: ${c.garden}`] : []),
    `Location: ${c.location.trim() || '(not given yet)'}`,
    ...(c.link ? [`My design: ${c.link}`] : []),
    'Please send me a free quote.',
  ].join('\n')
}

export const gardenPhotoMessage = (): string =>
  'Hi SPBK! Here is a photo of where I would like a pool. Location: '

export const poolTypeMessage = (poolType: string): string =>
  `Hi SPBK! I would like to know more about: ${poolType}`

export const projectMessage = (project: string): string =>
  `Hi SPBK! I saw ${project} on your website and I want a pool like it.`

export const generalMessage = (): string => 'Hi SPBK! I would like a free quote for a swimming pool.'
