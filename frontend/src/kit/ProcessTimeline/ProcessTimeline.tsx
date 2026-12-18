import { useEffect, useRef, type CSSProperties, type ReactNode } from 'react'
import { usePrefersReducedMotion } from '../hooks/useDeviceTier'
import { useScrollProgress } from '../hooks/useScrollProgress'

export interface ProcessStep {
  title: string
  description?: ReactNode
  /** Optional image, illustration or small demo shown beside the step on wide screens. */
  media?: ReactNode
}

export interface ProcessTimelineProps {
  steps: ProcessStep[]
  /** Colour of the numbered markers and the progress line. */
  accent?: string
  className?: string
}

/**
 * Numbered "how it works" story (e.g. "From seed to bottle", or order → pickup → delivered).
 * The line fills as the reader scrolls and each step fades in when it reaches the screen.
 * Pure CSS + IntersectionObserver — no animation library, and fully static when the user
 * prefers reduced motion.
 */
export function ProcessTimeline({ steps, accent = '#0f766e', className = '' }: ProcessTimelineProps) {
  const reducedMotion = usePrefersReducedMotion()
  const animate = !reducedMotion
  const listRef = useRef<HTMLOListElement>(null)

  useScrollProgress(listRef, (p) => listRef.current?.style.setProperty('--line', String(p)), {
    mode: 'pass',
    enabled: animate,
  })

  // Reveal steps via a data attribute rather than state, so scrolling never re-renders React.
  useEffect(() => {
    const items = listRef.current?.querySelectorAll<HTMLElement>('[data-step]')
    if (!items) return
    if (!animate) {
      items.forEach((el) => (el.dataset.visible = 'true'))
      return
    }
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue
          ;(entry.target as HTMLElement).dataset.visible = 'true'
          observer.unobserve(entry.target)
        }
      },
      { rootMargin: '0px 0px -15% 0px' },
    )
    items.forEach((el) => observer.observe(el))
    return () => observer.disconnect()
  }, [animate, steps.length])

  return (
    <ol
      ref={listRef}
      className={`relative ${className}`}
      style={{ '--line': animate ? 0 : 1, '--accent': accent } as CSSProperties}
    >
      <div aria-hidden className="absolute top-5 bottom-5 left-5 w-0.5 -translate-x-1/2 bg-current/15">
        <div className="h-full w-full origin-top scale-y-(--line) bg-(--accent)" />
      </div>

      {steps.map((step, i) => (
        <li
          key={step.title}
          data-step
          className={`relative grid gap-6 pb-16 pl-16 last:pb-0 md:grid-cols-2 md:items-center ${
            animate
              ? 'translate-y-6 opacity-0 transition duration-700 ease-out data-visible:translate-y-0 data-visible:opacity-100'
              : ''
          }`}
        >
          <span className="absolute top-0 left-0 grid size-10 place-items-center rounded-full bg-(--accent) text-sm font-semibold text-white tabular-nums">
            {String(i + 1).padStart(2, '0')}
          </span>
          <div>
            <h3 className="text-xl font-semibold tracking-tight md:text-2xl">{step.title}</h3>
            {step.description && <div className="mt-2 text-current/70">{step.description}</div>}
          </div>
          {step.media && <div>{step.media}</div>}
        </li>
      ))}
    </ol>
  )
}
