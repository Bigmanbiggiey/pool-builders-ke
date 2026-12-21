import { act, render } from '@testing-library/preact'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { PoolDesigner, peekViewBox } from '../islands/PoolDesigner'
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

  it('shows only while the plan is above the screen and the controls are on it', () => {
    let fire: (entries: Partial<IntersectionObserverEntry>[]) => void = () => {}
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor(cb: (e: Partial<IntersectionObserverEntry>[]) => void) {
          fire = cb
        }
        observe() {}
        disconnect() {}
      },
    )
    const { container } = render(<PoolDesigner whatsapp="254714855296" />)
    const bar = () => container.querySelector('[data-peek]')!
    const fig = container.querySelector('figure')!
    const controls = fig.nextElementSibling!
    expect(bar().getAttribute('data-peek')).toBe('off')

    const above = { top: -400 } as DOMRectReadOnly
    act(() => fire([{ target: fig, isIntersecting: false, boundingClientRect: above }, { target: controls, isIntersecting: true }]))
    expect(bar().getAttribute('data-peek')).toBe('on')
    // the bar repeats the plan: hidden from screen readers, drawn with the same pool
    expect(bar().getAttribute('aria-hidden')).toBe('true')
    expect(bar().querySelector('svg path')).not.toBeNull()

    act(() => fire([{ target: controls, isIntersecting: false }]))
    expect(bar().getAttribute('data-peek')).toBe('off')

    // plan below the screen (not scrolled to yet): no bar
    act(() => fire([{ target: fig, isIntersecting: false, boundingClientRect: { top: 900 } as DOMRectReadOnly }, { target: controls, isIntersecting: true }]))
    expect(bar().getAttribute('data-peek')).toBe('off')
  })
})
