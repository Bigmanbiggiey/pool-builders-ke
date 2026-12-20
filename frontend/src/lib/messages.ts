/** WhatsApp message text for every kind of lead. Links are built with the kit's whatsappHref. */

export interface DesignerChoice {
  shape: string
  size: string
  dims: string
  extras: string[]
  location: string
  /** Material studio lines ("Look: Diani", "Finish: …"), from materialLines(). */
  materials?: string[]
}

export function designerMessage(c: DesignerChoice): string {
  return [
    'Hi SPBK! I designed a pool on your website.',
    `Shape: ${c.shape}`,
    `Size: ${c.size}, about ${c.dims}`,
    `Extras: ${c.extras.length ? c.extras.join(', ') : 'none'}`,
    ...(c.materials ?? []),
    `Location: ${c.location.trim() || '(not given yet)'}`,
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
