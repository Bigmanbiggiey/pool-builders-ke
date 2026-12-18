import { useId, useRef, type CSSProperties, type ReactNode } from 'react'
import { usePrefersReducedMotion } from '../hooks/useDeviceTier'
import { useScrollProgress } from '../hooks/useScrollProgress'

export interface BlueprintLabel {
  x: number
  y: number
  text: string
}

export interface BlueprintRevealProps {
  /** SVG path data for each line of the plan (walls, rooms, furniture), drawn in order. */
  paths: string[]
  viewBox: string
  /** Room names etc. that fade in once the lines are mostly drawn. */
  labels?: BlueprintLabel[]
  color?: string
  /** Describes the drawing for screen readers. */
  label: string
  className?: string
  children?: ReactNode
}

/**
 * Glowing architectural plan whose lines draw themselves as you scroll (the dark "blueprint /
 * X-ray floor plan" style). Lines use `pathLength="1"`, so no measuring is needed; the glow is a
 * single SVG filter. With reduced motion the finished plan is shown.
 */
export function BlueprintReveal({
  paths,
  viewBox,
  labels = [],
  color = '#38bdf8',
  label,
  className = '',
  children,
}: BlueprintRevealProps) {
  const reducedMotion = usePrefersReducedMotion()
  const ref = useRef<HTMLDivElement>(null)
  const glowId = useId()
  const n = paths.length

  useScrollProgress(ref, (p) => ref.current?.style.setProperty('--draw', String(Math.min(1, p * 1.6))), {
    mode: 'pass',
    enabled: !reducedMotion,
  })

  return (
    <div ref={ref} className={`relative ${className}`} style={{ '--draw': reducedMotion ? 1 : 0 } as CSSProperties}>
      <svg viewBox={viewBox} role="img" aria-label={label} className="w-full">
        <defs>
          <filter id={glowId} x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation="3" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
          <pattern id={`${glowId}-grid`} width="40" height="40" patternUnits="userSpaceOnUse">
            <path d="M40 0H0V40" fill="none" stroke={color} strokeOpacity=".08" />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill={`url(#${glowId}-grid)`} />
        <g filter={`url(#${glowId})`} fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
          {paths.map((d, i) => (
            <path
              key={i}
              d={d}
              pathLength={1}
              strokeDasharray="1 1"
              // Each line starts 0.6 "steps" after the previous one and takes 3 steps to draw,
              // so the plan draws in sequence and the last line finishes exactly at --draw = 1.
              style={{ strokeDashoffset: `clamp(0, calc(1 - (var(--draw) * ${0.6 * (n - 1) + 3} - ${i * 0.6}) / 3), 1)` }}
            />
          ))}
        </g>
        {labels.map((l) => (
          <text
            key={l.text}
            x={l.x}
            y={l.y}
            textAnchor="middle"
            fontSize={14}
            letterSpacing={2}
            fill={color}
            style={{ opacity: 'clamp(0, calc((var(--draw) - 0.7) * 4), 1)', textTransform: 'uppercase' }}
          >
            {l.text}
          </text>
        ))}
      </svg>
      {children}
    </div>
  )
}
