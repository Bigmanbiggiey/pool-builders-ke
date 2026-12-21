import { act, render, waitFor } from '@testing-library/preact'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { PeekBar, peekViewBox } from '../islands/PeekBar'
import { PoolDesigner } from '../islands/PoolDesigner'
import { computePlan, INITIAL } from '../lib/designer'

describe('peek bar', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('crops the drawing to the pool, its deck and jacuzzi', () => {
    const plan = computePlan({ ...INITIAL, extras: ['deck', 'jacuzzi'] })
    const [x, y, w, h] = peekViewBox(plan).split(' ').map(Number)
    for (const b of [plan.deck!, { x: plan.x, y: plan.y, w: plan.w, h: plan.h }]) {
      expect(x).toBeLessThanOrEqual(b.x)
      expect(y).toBeLessThanOrEqual(b.y)
      expect(x + w).toBeGreaterThanOrEqual(b.x + b.w)
      expect(y + h).toBeGreaterThanOrEqual(b.y + b.h)
    }
    const j = plan.jacuzzi!
    expect(x + w).toBeGreaterThanOrEqual(j.cx + j.r)
  })

  it('loads on first use and shows only while the plan is above the screen and the controls are on it', async () => {
    let fire: ((entries: Partial<IntersectionObserverEntry>[]) => void) | null = null
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        cb: (e: Partial<IntersectionObserverEntry>[]) => void
        constructor(cb: (e: Partial<IntersectionObserverEntry>[]) => void) {
          this.cb = cb
        }
        // the peek bar's observer is the one watching the plan (other parts of the designer have their own)
        observe(el: Element) {
          if (el.tagName === 'FIGURE') fire = this.cb
        }
        disconnect() {}
      },
    )
    const { container } = render(<PoolDesigner whatsapp="254714855296" />)
    const bar = () => container.querySelector('[data-peek]')!
    const fig = container.querySelector('figure')!
    const controls = fig.nextElementSibling!
    // not loaded until the first scroll (its own chunk, outside the designer's size budget)
    expect(container.querySelector('[data-peek]')).toBeNull()
    act(() => void window.dispatchEvent(new Event('scroll')))
    await waitFor(() => expect(container.querySelector('[data-peek]')?.getAttribute('data-peek')).toBe('off'))
    await waitFor(() => expect(fire).not.toBeNull()) // its effect has started watching the plan

    const above = { top: -400 } as DOMRectReadOnly
    act(() => fire!([{ target: fig, isIntersecting: false, boundingClientRect: above }, { target: controls, isIntersecting: true }]))
    await waitFor(() => expect(container.querySelector('[data-peek]')?.getAttribute('data-peek')).toBe('on'))
    // the bar repeats the plan: hidden from screen readers, drawn with the same pool
    expect(bar().getAttribute('aria-hidden')).toBe('true')
    expect(bar().querySelector('svg path')).not.toBeNull()

    act(() => fire!([{ target: controls, isIntersecting: false }]))
    expect(bar().getAttribute('data-peek')).toBe('off')

    // plan below the screen (not scrolled to yet): no bar
    act(() => fire!([{ target: fig, isIntersecting: false, boundingClientRect: { top: 900 } as DOMRectReadOnly }, { target: controls, isIntersecting: true }]))
    expect(bar().getAttribute('data-peek')).toBe('off')
  })

  it('draws its children in the cropped view box', () => {
    const plan = computePlan(INITIAL)
    const { container } = render(
      <PeekBar figure={{ current: null }} controls={{ current: null }} plan={plan} title="Rectangle · 8 × 4 m" detail="1.2 m all over">
        <rect width={1} height={1} />
      </PeekBar>,
    )
    expect(container.querySelector('svg')!.getAttribute('viewBox')).toBe(peekViewBox(plan))
    expect(container.textContent).toContain('Rectangle · 8 × 4 m')
  })
})
