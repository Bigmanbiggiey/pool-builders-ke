import { useRef, useState } from 'react'
import { designPath } from '../lib/designCode'
import { saveFor, type TakePhoto } from '../lib/designs'
import { track } from '../lib/leads'

export interface DesignShareProps {
  code: string
  query: string
  /** https://…/d/<code>/ */
  link: string
  /** "A rectangle pool, about 8 × 4 m" */
  title: string
  /** "1.2 m all over · about 38,400 litres", for the share picture */
  detail: string
  whatsapp: string
  /** Photo mode, while the 3D view is showing. */
  take: () => TakePhoto
}

/** Share this design · Save as PDF · Share a 3D picture. Its own chunk with the saving code, fetched
 *  right after the designer mounts. Every one of them saves the design under its code first. */
export function DesignShare({ code, query, link, title, detail, whatsapp, take }: DesignShareProps) {
  const [text, setText] = useState('')
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const note = (t: string, keep = false) => {
    clearTimeout(timer.current)
    setText(t)
    if (!keep) timer.current = setTimeout(() => setText(''), 4000)
  }

  const onShare = async () => {
    // The saved page's link: it shows the pool (3D picture, plan, spec) when pasted into WhatsApp.
    const saving = saveFor('share', code, query, take())
    const data = { title: 'My pool design', text: `${title}. Designed on the SPBK website.`, url: link }
    if (typeof navigator.share === 'function' && (!navigator.canShare || navigator.canShare(data))) {
      try {
        await navigator.share(data)
        return
      } catch (err) {
        if ((err as DOMException)?.name === 'AbortError') return // the visitor closed the share sheet
      }
    }
    try {
      await navigator.clipboard.writeText(link)
      note('Link copied')
    } catch {
      note(`Couldn’t copy. Your link: ${link}`, true)
    }
    await saving
  }

  const onPdf = () => {
    // Opened at once (a tab opened after waiting would be blocked); the page waits for the save.
    const tab = window.open(`${designPath(code)}?print=1&wait=0`, '_blank')
    if (!tab) note(`Your design: ${link}`, true)
    void saveFor('pdf', code, query, take())
  }

  const onPicture = async () => {
    const photo = take()
    if (!photo) return
    note('Making your picture…', true)
    const { composeShare, localPhone, sharePicture, SHARE_WIDTH } = await import('../lib/pool3d/snapshot')
    const png = await photo(SHARE_WIDTH)
    const blob = png && (await composeShare(png, { title, detail, phone: localPhone(whatsapp) }))
    if (!blob) return note('Couldn’t make the picture')
    const how = await sharePicture(new File([blob], 'my-spbk-pool.jpg', { type: 'image/jpeg' }), `${title}. ${link}`)
    if (how !== 'cancelled') track('3D picture shared', { how })
    note(how === 'downloaded' ? 'Picture saved to your downloads' : '')
  }

  const btn = 'btn min-h-11 px-3 text-[15px] font-semibold text-pool underline-offset-4 hover:underline'
  return (
    <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1">
      <button type="button" onClick={() => void onShare()} className={btn}>
        Share this design
      </button>
      <button type="button" onClick={onPdf} className={btn}>
        Save as PDF
      </button>
      {take() && (
        <button type="button" onClick={() => void onPicture()} className={btn}>
          Share a 3D picture
        </button>
      )}
      {/* The feedback is its own live region, outside the buttons, so it is announced. */}
      <span role="status" className="text-sm break-all text-slate">
        {text}
      </span>
    </div>
  )
}
