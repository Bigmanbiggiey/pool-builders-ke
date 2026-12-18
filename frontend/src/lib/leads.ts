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

export function buildLeadBody(lead: LeadPayload, location: Pick<Location, 'pathname' | 'search'>): string {
  return JSON.stringify({ ...lead, page_url: location.pathname.slice(0, 300), ...utmParams(location.search) })
}

/** Fire-and-forget: survives the page opening WhatsApp. Never blocks the click. */
export function logLead(lead: LeadPayload, url: string = LEAD_URL): void {
  const body = buildLeadBody(lead, window.location)
  try {
    const blob = new Blob([body], { type: 'application/json' })
    if (!navigator.sendBeacon?.(url, blob)) {
      void fetch(url, { method: 'POST', body, headers: { 'Content-Type': 'application/json' }, keepalive: true })
    }
  } catch {
    // Logging must never stop the visitor reaching WhatsApp.
  }
  window.plausible?.('WhatsApp', { props: { source: lead.source, ...(lead.pool_type ? { pool_type: lead.pool_type } : {}) } })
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
