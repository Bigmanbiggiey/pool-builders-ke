// The designer's peek bar, in its own chunk: it loads on the first scroll, so the
// designer island stays inside its size budget (scripts/check-size.mjs).
import { useEffect, useState, type ReactNode, type RefObject } from 'react'
import type { computePlan } from '../lib/designer'

type Plan = ReturnType<typeof computePlan>

export interface PeekBarProps {
  /** The designer's plan and controls: the bar shows while the plan is above the screen and the
   *  controls are on it. */
  figure: RefObject<HTMLElement | null>
  controls: RefObject<HTMLElement | null>
  plan: Plan
  title: string
  detail: string
  children: ReactNode
}

/** The peek bar's drawing: the pool, its deck and jacuzzi, cropped close with a small margin. */
export function peekViewBox(plan: Plan): string {
  const boxes = [{ x: plan.x, y: plan.y, w: plan.w, h: plan.h }]
  if (plan.deck) boxes.push(plan.deck)
  if (plan.jacuzzi) {
    const { cx, cy, r } = plan.jacuzzi
    boxes.push({ x: cx - r, y: cy - r, w: 2 * r, h: 2 * r })
  }
  const m = 4
  const x0 = Math.min(...boxes.map((b) => b.x)) - m
  const y0 = Math.min(...boxes.map((b) => b.y)) - m
  const x1 = Math.max(...boxes.map((b) => b.x + b.w)) + m
  const y1 = Math.max(...boxes.map((b) => b.y + b.h)) + m
  return [x0, y0, x1 - x0, y1 - y0].map((n) => n.toFixed(1)).join(' ')
}

/** A slim bar under the site header (phones and tablets) with the pool as it is now, so every pick
 *  shows. It repeats what the plan says, so screen readers skip it; tapping it scrolls back up. */
export function PeekBar({ figure, controls, plan, title, detail, children }: PeekBarProps) {
  const [show, setShow] = useState(false)
  useEffect(() => {
    const fig = figure.current
    const ctl = controls.current
    if (!fig || !ctl || typeof IntersectionObserver === 'undefined') return
    let figAbove = false
    let controlsOn = false
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) {
        if (e.target === fig) figAbove = !e.isIntersecting && e.boundingClientRect.top < 0
        else controlsOn = e.isIntersecting
      }
      setShow(figAbove && controlsOn)
    })
    io.observe(fig)
    io.observe(ctl)
    return () => io.disconnect()
  }, [figure, controls])
  const viewBox = peekViewBox(plan)

  return (
    <div
      aria-hidden="true"
      data-peek={show ? 'on' : 'off'}
      className={`fixed inset-x-0 top-[57px] z-30 px-3 pt-2 transition-[translate,opacity] duration-200 md:top-0 wide:hidden ${
        show ? 'translate-y-0 opacity-100' : 'pointer-events-none invisible -translate-y-3 opacity-0'
      }`}
    >
      <button
        type="button"
        tabIndex={-1}
        onClick={() => figure.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
        className="blueprint-grid-fine mx-auto flex w-full max-w-[560px] cursor-pointer items-center gap-3 rounded-2xl border-0 bg-navy p-2 pr-4 text-left shadow-[0_10px_28px_rgba(11,29,44,.35)]"
      >
        <svg viewBox={viewBox} className="h-14 w-24 flex-none" preserveAspectRatio="xMidYMid meet">
          {children}
        </svg>
        <span className="min-w-0 flex-1 leading-snug">
          <b className="block truncate font-display text-[15px] text-white">{title}</b>
          <span className="block truncate text-[13px] text-mist">{detail}</span>
        </span>
        <span className="flex-none font-mono text-xs text-aqua">PLAN ↑</span>
      </button>
    </div>
  )
}
