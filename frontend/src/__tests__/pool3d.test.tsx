import { fireEvent, render, screen, waitFor } from '@testing-library/preact'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { INITIAL, type Design } from '../lib/designer'
import { boxOf, DECK_MARGIN, L_ARM, outline, poolModel, steps } from '../lib/pool3d/geometry'
import { resetSupports3D, supports3D } from '../lib/pool3d/support'

const design = (d: Partial<Design>): Design => ({ ...INITIAL, ...d })
const near = (a: number, b: number) => Math.abs(a - b) < 1e-9

describe('pool3d geometry (metres)', () => {
  it('draws an 8 × 4 m rectangle as 8 × 4 units', () => {
    expect(outline('rectangle', 8, 4)).toEqual([[0, 0], [8, 0], [8, 4], [0, 4]])
  })

  it('makes the L-arm 42 % of the length, like the plan', () => {
    const pts = outline('l-shape', 10, 5)
    expect(pts).toContainEqual([L_ARM * 10, 5])
    expect(pts).toContainEqual([L_ARM * 10, 2.5])
  })

  it('keeps every shape inside its length × width (freeform within a hair)', () => {
    for (const shape of ['rectangle', 'l-shape', 'infinity', 'freeform'] as const) {
      for (const [len, wid] of [[4, 3], [8, 4], [25, 12]]) {
        const b = boxOf(outline(shape, len, wid))
        expect(b.x0).toBeGreaterThanOrEqual(-0.01 * len)
        expect(b.y0).toBeGreaterThanOrEqual(-0.04 * wid)
        expect(b.x1).toBeLessThanOrEqual(len * 1.01)
        expect(b.y1).toBeLessThanOrEqual(wid * 1.01)
      }
    }
  })

  it('puts the deck 1.5 m round the pool, open at an infinity edge', () => {
    const m = poolModel(design({ len: 8, wid: 4, extras: ['deck'] }))
    expect(m.deck).toEqual({ x0: -DECK_MARGIN, y0: -DECK_MARGIN, x1: 8 + DECK_MARGIN, y1: 4 + DECK_MARGIN })
    expect(poolModel(design({ shape: 'infinity', len: 8, wid: 4, extras: ['deck'] })).deck?.x1).toBe(8)
  })

  it('makes room on the deck for the jacuzzi, beside the shallow end like the plan', () => {
    const m = poolModel(design({ extras: ['jacuzzi', 'deck'] }))
    expect(m.jacuzzi!.cx).toBeLessThan(0)
    expect(m.deck!.x0).toBeLessThan(m.jacuzzi!.cx - m.jacuzzi!.r)
  })

  it('has three steps going down at the shallow end, and none on a freeform pool', () => {
    const s = steps('rectangle', 8, 4)
    expect(s).toHaveLength(3)
    expect(s.map((x) => x.top)).toEqual([-0.35, -0.7, -1.05])
    expect(s.every((x) => x.x0 === 0 && x.top > -1.4)).toBe(true)
    expect(steps('freeform', 8, 4)).toEqual([])
    expect(poolModel(design({ shape: 'freeform', extras: ['steps'] })).steps).toEqual([])
  })

  it('adds lamps only with Lights, on the walls', () => {
    expect(poolModel(design({ extras: [] })).lamps).toEqual([])
    const lamps = poolModel(design({ len: 8, wid: 4, extras: ['lights'] })).lamps
    expect(lamps).toHaveLength(3)
    expect(lamps.every(([x, y]) => near(y, 0) || near(x, 8))).toBe(true)
  })
})

describe('supports3D', () => {
  const getContext = HTMLCanvasElement.prototype.getContext
  beforeEach(() => resetSupports3D())
  afterEach(() => {
    HTMLCanvasElement.prototype.getContext = getContext
    document.documentElement.classList.remove('lite')
    resetSupports3D()
  })

  it('is false without WebGL', () => {
    expect(supports3D()).toBe(false)
  })

  it('is true with WebGL, and false on a lite phone', () => {
    HTMLCanvasElement.prototype.getContext = (() => ({ getExtension: () => null })) as never
    expect(supports3D()).toBe(true)
    document.documentElement.classList.add('lite')
    expect(supports3D()).toBe(false)
  })
})

describe('PoolDesigner: Plan / 3D switch', () => {
  const getContext = HTMLCanvasElement.prototype.getContext
  afterEach(() => {
    HTMLCanvasElement.prototype.getContext = getContext
    document.documentElement.classList.remove('lite')
    resetSupports3D()
    vi.doUnmock('../islands/pool3d/Pool3D')
    vi.resetModules()
  })
  const withWebGL = () => {
    resetSupports3D()
    HTMLCanvasElement.prototype.getContext = ((type: string) => (type.startsWith('webgl') ? { getExtension: () => null } : null)) as never
  }

  it('shows no switch without WebGL: the plan only', async () => {
    resetSupports3D()
    const { PoolDesigner } = await import('../islands/PoolDesigner')
    render(<PoolDesigner whatsapp="254714855296" />)
    expect(screen.queryByRole('button', { name: '3D' })).toBeNull()
    expect(screen.getByText('PLAN · NOT TO SCALE')).toBeTruthy()
  })

  it('shows no switch on a lite phone', async () => {
    withWebGL()
    document.documentElement.classList.add('lite')
    const { PoolDesigner } = await import('../islands/PoolDesigner')
    render(<PoolDesigner whatsapp="254714855296" />)
    expect(screen.queryByRole('button', { name: '3D' })).toBeNull()
  })

  it('loads the 3D view on the tap and describes the same design', async () => {
    withWebGL()
    vi.doMock('../islands/pool3d/Pool3D', () => ({
      Pool3D: ({ design, onReady }: { design: Design; onReady?: () => void }) => {
        onReady?.()
        return <canvas aria-hidden="true" data-pool3d data-shape={design.shape} />
      },
    }))
    const { PoolDesigner } = await import('../islands/PoolDesigner')
    const { container } = render(<PoolDesigner whatsapp="254714855296" />)
    expect(container.querySelector('[data-pool3d]')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '3D' }))
    await waitFor(() => expect(container.querySelector('[data-pool3d]')).toBeTruthy())
    expect(screen.getByRole('button', { name: '3D' }).getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(screen.getByLabelText('L-shape'))
    expect(container.querySelector('[data-pool3d]')?.getAttribute('data-shape')).toBe('l-shape')
    expect(screen.getByRole('img').getAttribute('aria-label')).toMatch(/^3D view: L-shape pool/)
    fireEvent.click(screen.getByRole('button', { name: 'Plan' }))
    expect(container.querySelector('[data-pool3d]')).toBeNull()
    expect(screen.getByRole('img').getAttribute('aria-label')).toMatch(/^Plan view/)
  })

  it('follows the step: the plan for shape and size, 3D from extras on', async () => {
    withWebGL()
    vi.doMock('../islands/pool3d/Pool3D', () => ({
      Pool3D: ({ onReady }: { onReady?: () => void }) => {
        onReady?.()
        return <canvas aria-hidden="true" data-pool3d />
      },
    }))
    const { PoolDesigner } = await import('../islands/PoolDesigner')
    const { container } = render(<PoolDesigner whatsapp="254714855296" />)
    fireEvent.click(screen.getByRole('button', { name: 'Next: Size' }))
    expect(container.querySelector('[data-pool3d]')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Next: Extras' }))
    await waitFor(() => expect(container.querySelector('[data-pool3d]')).toBeTruthy())
    // The switch still wins on this step…
    fireEvent.click(screen.getByRole('button', { name: 'Plan' }))
    expect(container.querySelector('[data-pool3d]')).toBeNull()
    // …until the step changes.
    fireEvent.click(screen.getByRole('button', { name: 'Finishes' }))
    expect(container.querySelector('[data-pool3d]')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Shape' }))
    expect(container.querySelector('[data-pool3d]')).toBeNull()
  })

  it('falls back to the plan with a quiet note when WebGL fails to start', async () => {
    withWebGL()
    const { PoolDesigner } = await import('../islands/PoolDesigner')
    const { container } = render(<PoolDesigner whatsapp="254714855296" />)
    fireEvent.click(screen.getByRole('button', { name: '3D' }))
    // jsdom has no real WebGL: the renderer throws, the designer goes back to the plan.
    await waitFor(() => expect(container.querySelector('[data-3d-note]')?.textContent).toContain('3D isn’t available on this phone'), { timeout: 15000 })
    expect(screen.queryByRole('button', { name: '3D' })).toBeNull()
    expect(container.querySelector('figure svg')?.closest('[hidden]')).toBeNull()
  }, 20000)
})
