/** Records a WhatsApp lead (intent only: no name or phone) and counts it in Plausible. */

export type LeadSource =
  | 'designer' | 'price_row' | 'project' | 'garden_photo' | 'cta' | 'sticky' | 'area_page'

export interface LeadPayload {
  source: LeadSource
  pool_type?: string
  shape?: string
  size?: string
  extras?: string[]
  county_text?: string
  message_text?: string
  /** defaults to the current path; the designer adds `?shared=1` when opened from a shared link */
  page_url?: string
  /** The saved design the message links to (/d/<code>/). */
  design_code?: string
  /** For Plausible only (not stored): was the 3D view showing when they sent it? */
  view?: 'plan' | '3d'
}

/** Plausible events (no personal data, ever). */
export type TrackEvent = 'Designer opened' | '3D opened' | '3D view' | 'Look picked' | 'Custom shape' | 'Design saved' | 'PDF' | '3D picture shared'

export function track(event: TrackEvent, props?: Record<string, string>): void {
  window.plausible?.(event, props ? { props } : undefined)
}

declare global {
  interface Window {
    plausible?: (event: string, options?: { props?: Record<string, string> }) => void
  }
}

const LEAD_URL = '/api/leads/'

export function utmParams(search: string): Record<string, string> {
  const params = new URLSearchParams(search)
  const out: Record<string, string> = {}
  for (const key of ['utm_source', 'utm_medium', 'utm_campaign']) {
    const v = params.get(key)
    if (v) out[key] = v.slice(0, 80)
  }
  return out
}

/**
 * UTM tags from the landing page (e.g. the TikTok bio link to /design/), kept for this tab so a
 * lead sent from a later page is still credited. A newer tagged visit replaces them.
 */
const UTM_KEY = 'spbk-utm'

export function rememberUtm(search: string, storage: Pick<Storage, 'setItem'> = sessionStorage): void {
  const utm = utmParams(search)
  if (!Object.keys(utm).length) return
  try {
    storage.setItem(UTM_KEY, JSON.stringify(utm))
  } catch {
    // storage off (private mode, quota): leads still log, just without the platform
  }
}

export function storedUtm(storage: Pick<Storage, 'getItem'> = sessionStorage): Record<string, string> {
  try {
    const saved: unknown = JSON.parse(storage.getItem(UTM_KEY) ?? '{}')
    if (!saved || typeof saved !== 'object') return {}
    const out: Record<string, string> = {}
    for (const [k, v] of Object.entries(saved)) {
      if (k.startsWith('utm_') && typeof v === 'string') out[k] = v.slice(0, 80)
    }
    return utmParams(new URLSearchParams(out).toString())
  } catch {
    return {}
  }
}

export function buildLeadBody({ view: _view, ...lead }: LeadPayload, location: Pick<Location, 'pathname' | 'search'>): string {
  const page_url = (lead.page_url ?? location.pathname).slice(0, 300)
  const fromUrl = utmParams(location.search)
  const utm = Object.keys(fromUrl).length ? fromUrl : storedUtm()
  return JSON.stringify({ ...lead, page_url, ...utm })
}

/** Fire-and-forget: survives the page opening WhatsApp. Never blocks the click. */
export function logLead(lead: LeadPayload, url: string = LEAD_URL): void {
  showWhatsAppToast()
  const body = buildLeadBody(lead, window.location)
  try {
    const blob = new Blob([body], { type: 'application/json' })
    if (!navigator.sendBeacon?.(url, blob)) {
      void fetch(url, { method: 'POST', body, headers: { 'Content-Type': 'application/json' }, keepalive: true })
    }
  } catch {
    // Logging must never stop the visitor reaching WhatsApp.
  }
  window.plausible?.('WhatsApp', {
    props: { source: lead.source, ...(lead.pool_type ? { pool_type: lead.pool_type } : {}), ...(lead.view ? { view: lead.view } : {}) },
  })
}

/** Plain links in the Django templates opt in with data-lead="<source>" (+ optional data-lead-pool). */
const bound = new WeakSet<ParentNode>()

export function bindLeadLinks(root: ParentNode = document): void {
  if (bound.has(root)) return // one listener per root, or every click would log twice
  bound.add(root)
  root.addEventListener('click', (event) => {
    const link = (event.target as Element | null)?.closest?.('a[data-lead]') as HTMLAnchorElement | null
    if (!link) return
    const text = new URL(link.href).searchParams.get('text') ?? ''
    logLead({
      source: link.dataset.lead as LeadSource,
      pool_type: link.dataset.leadPool ?? '',
      message_text: text.slice(0, 1000),
    })
  })
}

/* ---------- "Opening WhatsApp…" toast ----------
 * Every WhatsApp click shows it, so a visitor whose WhatsApp didn't open still has the number.
 * base.html holds the region (with the phone number) and a live region, present from page load.
 * The toast is a manual popover (top layer: above the sticky bars, never light-dismissed). */

const TOAST_MS = 6000
let toastTimer: ReturnType<typeof setTimeout> | undefined
let lastAnnouncement = ''

function toastRegion(): HTMLElement {
  let region = document.getElementById('toasts')
  if (!region) {
    region = Object.assign(document.createElement('div'), { id: 'toasts' })
    region.setAttribute('role', 'region')
    region.setAttribute('aria-label', 'Notifications')
    document.body.append(region)
  }
  return region
}

function announce(region: HTMLElement, text: string): void {
  // VoiceOver skips a message identical to the last one: a no-break space makes it differ.
  const message = text === lastAnnouncement ? `${text}\u00A0` : text
  lastAnnouncement = message
  const doc = document as Document & { ariaNotify?: (m: string) => void }
  if (typeof doc.ariaNotify === 'function') {
    doc.ariaNotify(message)
    return
  }
  const live = region.querySelector<HTMLElement>('[aria-live]')
  if (live) {
    live.textContent = ''
    requestAnimationFrame(() => (live.textContent = message))
  }
}

export function hideToast(): void {
  clearTimeout(toastTimer)
  const toast = document.getElementById('wa-toast')
  if (!toast) return
  const hadFocus = toast.contains(document.activeElement)
  try {
    if (toast.matches(':popover-open')) toast.hidePopover()
  } catch {
    // no popover support: removing it is enough
  }
  toast.remove()
  if (hadFocus) returnFocus?.focus({ preventScroll: true })
}

let returnFocus: HTMLElement | null = null

export function showWhatsAppToast(): void {
  try {
    const region = toastRegion()
    hideToast() // one at a time: a second click replaces it
    returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const { phone = '', tel = '' } = region.dataset

    const toast = document.createElement('div')
    toast.id = 'wa-toast'
    toast.className = 'toast'
    toast.setAttribute('popover', 'manual')
    const text = document.createElement('p')
    const lead = Object.assign(document.createElement('strong'), { textContent: 'Opening WhatsApp…' })
    text.append(lead)
    if (phone && tel) {
      const call = Object.assign(document.createElement('a'), { href: `tel:+${tel}`, textContent: phone })
      text.append(' Didn’t open? Call ', call)
    }
    const close = Object.assign(document.createElement('button'), { type: 'button', textContent: '×' })
    close.setAttribute('aria-label', 'Close')
    close.addEventListener('click', hideToast)
    toast.append(text, close)

    // Wait while the visitor is reading or using it (focus or pointer inside).
    const pause = () => clearTimeout(toastTimer)
    const resume = () => {
      if (!toast.matches(':hover') && !toast.contains(document.activeElement)) toastTimer = setTimeout(hideToast, TOAST_MS)
    }
    toast.addEventListener('focusin', pause)
    toast.addEventListener('pointerenter', pause)
    toast.addEventListener('focusout', () => setTimeout(resume))
    toast.addEventListener('pointerleave', resume)

    region.append(toast)
    if (typeof toast.showPopover === 'function') toast.showPopover()
    announce(region, phone ? `Opening WhatsApp… Didn’t open? Call ${phone}.` : 'Opening WhatsApp…')
    toastTimer = setTimeout(hideToast, TOAST_MS)
  } catch {
    // The toast is a courtesy: never let it stop the visitor reaching WhatsApp.
  }
}
