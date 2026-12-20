/** The custom-shape code (`custom.ts`) loads only when someone needs it: on picking *Draw your own
 *  shape*, or before the designer mounts when a shared link carries a custom shape. Every design
 *  with `custom` set was made through it, so code that meets one can rely on customKit(). */

import type * as Custom from './custom'

export type CustomKit = typeof Custom

let loaded: CustomKit | null = null

export const customKit = (): CustomKit | null => loaded
export const kit = (): CustomKit => {
  if (!loaded) throw new Error('custom.ts is not loaded')
  return loaded
}
export const loadCustom = (): Promise<CustomKit> => import('./custom').then((m) => (loaded = m))
