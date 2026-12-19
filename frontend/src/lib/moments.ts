/**
 * Phase E "signature moments" that need a few lines of script. The motion itself is CSS
 * (site.css, "Signature moments"); these only wire up what CSS can't know.
 */

/** County marquee: the pause button toggles a lasting pause (hover and focus pause it in CSS). */
export function bindCountyBand(root: ParentNode = document): void {
  root.querySelectorAll<HTMLElement>('[data-county-band]').forEach((band) => {
    const button = band.querySelector<HTMLButtonElement>('[data-county-pause]')
    button?.addEventListener('click', () => {
      const paused = button.getAttribute('aria-pressed') !== 'true'
      button.setAttribute('aria-pressed', String(paused))
      band.toggleAttribute('data-paused', paused)
    })
  })
}

export const MORPH_NAME = 'project-photo'

/** The card photo that links to `url` (a project page), if this page has one. */
export function cardPhotoFor(url: string | undefined, root: ParentNode = document): HTMLElement | null {
  if (!url) return null
  let path: string
  try {
    path = new URL(url, 'http://x').pathname
  } catch {
    return null
  }
  return root.querySelector<HTMLElement>(`[data-vt-photo][href="${CSS.escape(path)}"]`)
}

function clearNames(root: ParentNode) {
  root.querySelectorAll<HTMLElement>('[data-vt-photo]').forEach((el) => (el.style.viewTransitionName = ''))
}

/** Just the parts of PageSwapEvent / PageRevealEvent used here (not in every TS DOM lib yet). */
interface MorphEvent extends Event {
  viewTransition: { finished: Promise<void> } | null
  activation?: { entry?: { url?: string } } | null
}

/**
 * Page transition (#25): the tapped card's photo grows into the project page's photo, which has the
 * same name in CSS (.vt-project-photo). Names are set from script, only on the one card, only for
 * this navigation: two elements with one name would cancel the whole transition, and no inline
 * style attribute is needed in the HTML. Back from a project (a restored page) morphs the other way.
 */
export function bindProjectMorph(win: Window = window): void {
  const doc = win.document
  win.addEventListener('pageswap', (event) => {
    const e = event as MorphEvent
    clearNames(doc)
    if (!e.viewTransition) return
    const card = cardPhotoFor(e.activation?.entry?.url, doc)
    if (card) card.style.viewTransitionName = MORPH_NAME
  })
  win.addEventListener('pagereveal', (event) => {
    const e = event as MorphEvent
    clearNames(doc)
    if (!e.viewTransition) return
    const nav = (win as Window & { navigation?: { activation?: { from?: { url?: string } | null } } }).navigation
    const card = cardPhotoFor(nav?.activation?.from?.url, doc)
    if (!card) return
    card.style.viewTransitionName = MORPH_NAME
    e.viewTransition.finished.finally(() => clearNames(doc)).catch(() => {})
  })
}
