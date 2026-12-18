import { useEffect, useState, type ReactNode, type RefObject } from 'react'

export interface CTAAction {
  label: string
  /** Link target, e.g. `whatsappHref('0712345678', 'Hi, I want to order')` or `#book`. */
  href?: string
  /** For actions such as starting an M-Pesa STK push. */
  onClick?: () => void
  variant?: 'primary' | 'secondary'
  icon?: ReactNode
}

export interface StickyCTAProps {
  actions: CTAAction[]
  /** Pixels scrolled before the bar appears — keep it out of the way of the hero's own CTA. */
  showAfter?: number
  /** Hide while this element is on screen (usually the contact section or footer). */
  hideWhileVisible?: RefObject<HTMLElement | null>
  /** Accessible name of the bar. */
  label?: string
  accent?: string
  className?: string
}

/**
 * Keeps the money action (WhatsApp, M-Pesa, booking) one tap away while visitors scroll
 * through the visual sections. Full-width bar on phones, floating pill on desktop.
 */
export function StickyCTA({
  actions,
  showAfter = 400,
  hideWhileVisible,
  label = 'Quick actions',
  accent = '#16a34a',
  className = '',
}: StickyCTAProps) {
  const [scrolledPast, setScrolledPast] = useState(false)
  const [targetVisible, setTargetVisible] = useState(false)

  useEffect(() => {
    let frame = 0
    const update = () => {
      frame = 0
      setScrolledPast(window.scrollY > showAfter)
    }
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update)
    }
    update()
    window.addEventListener('scroll', schedule, { passive: true })
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('scroll', schedule)
    }
  }, [showAfter])

  useEffect(() => {
    const el = hideWhileVisible?.current
    if (!el) return
    const observer = new IntersectionObserver(([entry]) => setTargetVisible(entry.isIntersecting))
    observer.observe(el)
    return () => observer.disconnect()
  }, [hideWhileVisible])

  const visible = scrolledPast && !targetVisible

  return (
    <div
      role="region"
      aria-label={label}
      inert={!visible}
      className={`fixed inset-x-0 bottom-0 z-50 flex gap-2 border-t border-black/10 bg-white/90 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur transition duration-300 md:inset-x-auto md:right-6 md:bottom-6 md:rounded-full md:border md:p-2 md:shadow-xl ${
        visible ? 'translate-y-0 opacity-100' : 'pointer-events-none translate-y-full opacity-0 md:translate-y-4'
      } ${className}`}
    >
      {actions.map((action) => {
        const classes = `flex flex-1 items-center justify-center gap-2 rounded-full px-5 py-3 text-sm font-semibold whitespace-nowrap transition hover:brightness-110 active:scale-95 md:flex-none ${
          action.variant === 'secondary' ? 'bg-black/5 text-black hover:bg-black/10' : 'text-white'
        }`
        const style = action.variant === 'secondary' ? undefined : { background: accent }
        const content = (
          <>
            {action.icon}
            {action.label}
          </>
        )
        return action.href ? (
          <a
            key={action.label}
            href={action.href}
            onClick={action.onClick}
            className={classes}
            style={style}
            {...(/^https?:/.test(action.href) ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
          >
            {content}
          </a>
        ) : (
          <button key={action.label} type="button" onClick={action.onClick} className={classes} style={style}>
            {content}
          </button>
        )
      })}
    </div>
  )
}
