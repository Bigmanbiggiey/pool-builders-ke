import { track } from './leads'

/** Saving a design under its code, and its picture. Loaded just after the designer mounts (its own
 *  chunk), so it's ready by the time anyone taps WhatsApp, Share or Save as PDF. */

const SAVE_URL = '/api/designs/'
/** The page's picture: wide enough for a link preview and the A4 sheet. */
export const PICTURE_WIDTH = 1200

export interface SaveBody {
  code: string
  query: string
  /** data:image/jpeg;base64,… */
  picture?: string
}

/** Fire-and-forget, like a lead: survives the page handing over to WhatsApp. Small bodies only. */
export function beaconDesign(body: SaveBody, url = SAVE_URL): void {
  const json = JSON.stringify(body)
  try {
    if (!navigator.sendBeacon?.(url, new Blob([json], { type: 'application/json' }))) {
      void fetch(url, { method: 'POST', body: json, headers: { 'Content-Type': 'application/json' }, keepalive: true }).catch(() => {})
    }
  } catch {
    // Saving must never stop the visitor reaching WhatsApp.
  }
}

/** With the picture (too big for a beacon): the visitor is still on the page. */
export async function saveDesign(body: SaveBody, url = SAVE_URL): Promise<boolean> {
  try {
    const r = await fetch(url, { method: 'POST', body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } })
    return r.ok
  } catch {
    return false
  }
}

/** A PNG from photo mode as a JPEG data URL, `width` px wide. */
export async function jpegData(png: Blob, width = PICTURE_WIDTH, quality = 0.85): Promise<string | undefined> {
  try {
    const bmp = await createImageBitmap(png)
    const c = document.createElement('canvas')
    c.width = Math.min(width, bmp.width)
    c.height = Math.round((bmp.height * c.width) / bmp.width)
    c.getContext('2d')?.drawImage(bmp, 0, 0, c.width, c.height)
    bmp.close()
    return c.toDataURL('image/jpeg', quality)
  } catch {
    return undefined
  }
}

/* ---------- Saving from the designer ---------- */


export type SaveHow = 'whatsapp' | 'share' | 'pdf'
/** Photo mode while the 3D view is showing, else null. */
export type TakePhoto = ((width: number) => Promise<Blob | null>) | null

let savedAs: { code: string; picture: boolean } | null = null

/** Saves the design under its code once, with the 3D picture when there is one (and again, only to
 *  add the picture, if it was first saved without). One "Design saved" event per saved design. */
export async function saveFor(how: SaveHow, code: string, query: string, take: TakePhoto): Promise<void> {
  const done = savedAs?.code === code
  if (done && (savedAs!.picture || !take)) return
  if (!done) track('Design saved', { how })
  if (!take) {
    beaconDesign({ code, query })
    savedAs = { code, picture: false }
    return
  }
  const png = await take(PICTURE_WIDTH)
  const picture = png ? await jpegData(png) : undefined
  if (await saveDesign({ code, query, ...(picture ? { picture } : {}) })) savedAs = { code, picture: !!picture }
}

/** For tests. */
export const forgetSaved = () => (savedAs = null)
