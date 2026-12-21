/** The share picture: one photo-mode frame, 1080 px wide, with a navy band under it holding the
 *  SPBK wordmark, the pool's size and the WhatsApp number. Shared as a file where the phone can
 *  (WhatsApp status, Instagram), downloaded everywhere else. Loaded only when someone asks for it. */

export const SHARE_WIDTH = 1080
const BAND = 150
const NAVY = '#0B1D2C'
const AQUA = '#66D4E8'

export interface ShareText {
  /** "An L-shape pool, about 10 × 5 m" */
  title: string
  /** "1.2 m all over · about 38,400 litres" */
  detail: string
  /** "0714 855 296" */
  phone: string
}

/** 254714855296 → 0714 855 296 (Kenyan numbers); anything else as given. */
export function localPhone(international: string): string {
  const m = /^254(\d{3})(\d{3})(\d{3})$/.exec(international)
  return m ? `0${m[1]} ${m[2]} ${m[3]}` : international
}

/** The page's own fonts, if they've loaded; the system's otherwise. */
const DISPLAY = '"Bricolage Grotesque", system-ui, sans-serif'
const BODY = 'Inter, system-ui, sans-serif'

export async function composeShare(photo: Blob, text: ShareText): Promise<Blob | null> {
  const bmp = await createImageBitmap(photo)
  const w = SHARE_WIDTH, h = Math.round((bmp.height * w) / bmp.width)
  const c = document.createElement('canvas')
  c.width = w
  c.height = h + BAND
  const ctx = c.getContext('2d')
  if (!ctx) return null
  ctx.drawImage(bmp, 0, 0, w, h)
  bmp.close()
  ctx.fillStyle = NAVY
  ctx.fillRect(0, h, w, BAND)
  ctx.textBaseline = 'alphabetic'
  ctx.fillStyle = '#FFFFFF'
  ctx.font = `800 34px ${DISPLAY}`
  ctx.fillText(text.title, 44, h + 60, w - 88)
  ctx.fillStyle = AQUA
  ctx.font = `500 24px ${BODY}`
  ctx.fillText(text.detail, 44, h + 100, w - 420)
  ctx.textAlign = 'right'
  ctx.fillStyle = '#FFFFFF'
  ctx.font = `800 26px ${DISPLAY}`
  ctx.fillText('SPBK · Swimming Pool Builders Kenya', w - 44, h + 100, 380)
  ctx.fillStyle = AQUA
  ctx.font = `500 22px ${BODY}`
  ctx.fillText(`WhatsApp ${text.phone}`, w - 44, h + 132)
  ctx.textAlign = 'left'
  ctx.fillStyle = 'rgba(255,255,255,0.55)'
  ctx.font = `500 16px ${BODY}`
  ctx.fillText('ILLUSTRATION · YOUR POOL IS DESIGNED WITH YOU', 44, h + 132)
  return new Promise((resolve) => c.toBlob(resolve, 'image/jpeg', 0.9))
}

type ShareNav = Pick<Navigator, 'share'> & { canShare?: Navigator['canShare'] }

/** Shares the picture as a file where the phone can; downloads it otherwise (and if sharing is refused). */
export async function sharePicture(file: File, text: string, nav: Partial<ShareNav> = navigator, doc: Document = document): Promise<'shared' | 'downloaded' | 'cancelled'> {
  const data = { files: [file], title: 'My pool design', text }
  if (typeof nav.share === 'function' && nav.canShare?.(data)) {
    try {
      await nav.share(data)
      return 'shared'
    } catch (err) {
      if ((err as DOMException)?.name === 'AbortError') return 'cancelled'
      // NotAllowedError (the tap's permission ran out while drawing) and others: download instead.
    }
  }
  const url = URL.createObjectURL(file)
  const a = Object.assign(doc.createElement('a'), { href: url, download: file.name })
  doc.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
  return 'downloaded'
}
