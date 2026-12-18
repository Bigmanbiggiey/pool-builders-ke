import { useMemo } from 'react'
import { StickyCTA, whatsappHref } from '../kit'
import { logLead } from '../lib/leads'
import { generalMessage } from '../lib/messages'

export interface MobileCTAProps {
  whatsapp: string
  phoneDisplay: string
  /** ids of sections the bar must not cover (the designer, the closing CTA) */
  hideWhileVisibleIds?: string[]
}

/** The kit's StickyCTA as a phone-only Call + WhatsApp bar. */
export function MobileCTA({ whatsapp, phoneDisplay, hideWhileVisibleIds = [] }: MobileCTAProps) {
  // StickyCTA watches one element; use the first that exists on this page.
  const target = useMemo(() => {
    const el = hideWhileVisibleIds.map((id) => document.getElementById(id)).find(Boolean) ?? null
    return { current: el }
  }, [hideWhileVisibleIds])

  return (
    <StickyCTA
      label="Call or WhatsApp SPBK"
      accent="#0B1D2C"
      className="md:hidden"
      hideWhileVisible={target}
      actions={[
        {
          label: `Call ${phoneDisplay}`,
          href: `tel:+${whatsapp}`,
          variant: 'secondary',
          onClick: () => window.plausible?.('Call', { props: { source: 'sticky' } }),
        },
        {
          label: 'WhatsApp for a quote',
          href: whatsappHref(whatsapp, generalMessage()),
          onClick: () => logLead({ source: 'sticky', message_text: generalMessage() }),
        },
      ]}
    />
  )
}
