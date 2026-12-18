import { useId, useState, type CSSProperties } from 'react'

export interface BeforeAfterImage {
  src: string
  alt: string
}

export interface BeforeAfterProps {
  before: BeforeAfterImage
  after: BeforeAfterImage
  /** Starting divider position, 0–100. */
  initial?: number
  labels?: { before: string; after: string }
  /** CSS aspect ratio; both images should share it. */
  aspectRatio?: string
  accent?: string
  className?: string
}

/**
 * Drag-to-compare slider for redesign case studies.
 * Built on a native range input, so it works with mouse, touch and keyboard (arrow keys,
 * Home/End) and is announced by screen readers. Vertical page scrolling still works on phones.
 */
export function BeforeAfter({
  before,
  after,
  initial = 50,
  labels = { before: 'Before', after: 'After' },
  aspectRatio = '16 / 9',
  accent = '#ffffff',
  className = '',
}: BeforeAfterProps) {
  const [position, setPosition] = useState(initial)
  const id = useId()

  return (
    <figure
      className={`relative overflow-hidden rounded-2xl select-none ${className}`}
      style={{ aspectRatio, '--pos': `${position}%`, '--accent': accent } as CSSProperties}
    >
      <img src={after.src} alt={after.alt} draggable={false} className="absolute inset-0 h-full w-full object-cover" />
      <img
        src={before.src}
        alt={before.alt}
        draggable={false}
        className="absolute inset-0 h-full w-full object-cover [clip-path:inset(0_calc(100%-var(--pos))_0_0)]"
      />

      <span className="absolute top-3 left-3 rounded-full bg-black/60 px-3 py-1 text-xs font-medium text-white">
        {labels.before}
      </span>
      <span className="absolute top-3 right-3 rounded-full bg-black/60 px-3 py-1 text-xs font-medium text-white">
        {labels.after}
      </span>

      <div aria-hidden className="pointer-events-none absolute inset-y-0 left-(--pos) w-0.5 -translate-x-1/2 bg-(--accent)">
        <div className="absolute top-1/2 left-1/2 grid size-10 -translate-1/2 place-items-center rounded-full bg-(--accent) text-black shadow-lg">
          <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M9 6l-6 6 6 6M15 6l6 6-6 6" />
          </svg>
        </div>
      </div>

      <label htmlFor={id} className="sr-only">
        Drag to compare {labels.before.toLowerCase()} and {labels.after.toLowerCase()}
      </label>
      <input
        id={id}
        type="range"
        min={0}
        max={100}
        step={0.5}
        value={position}
        onChange={(e) => setPosition(Number(e.target.value))}
        className="absolute inset-0 h-full w-full cursor-ew-resize touch-pan-y opacity-0"
      />
    </figure>
  )
}
