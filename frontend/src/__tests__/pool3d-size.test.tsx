import { fireEvent, render, screen } from '@testing-library/preact'
import { Box3, Vector3 } from 'three'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { INITIAL, type Design } from '../lib/designer'
import { CORNER_ELEVATION, direction, fitDistance, UP } from '../lib/pool3d/camera'
import { poolModel } from '../lib/pool3d/geometry'
import { cutLine, loungers, nearSides, spansAt, spots } from '../lib/pool3d/props'
import type { Label, PoolScene } from '../lib/pool3d/scene'

const design = (d: Partial<Design>): Design => ({ ...INITIAL, ...d })

describe('size check props', () => {
  it('draws the person exactly 1.7 m tall', async () => {
    const { buildPool } = await import('../lib/pool3d/scene')
    const m = poolModel(design({}))
    const person = buildPool(m, { centre: { x: 4, y: 2 }, cutY: 2 }).getObjectByName('person')!
    const box = new Box3().setFromObject(person)
    expect(box.max.y).toBeCloseTo(1.7, 3)
    expect(box.min.y).toBeCloseTo(0, 2)
  })

  it('puts loungers on the deck only where there is room', () => {
    expect(loungers(poolModel(design({ len: 4, wid: 3, extras: ['deck'] })))).toHaveLength(0)
    expect(loungers(poolModel(design({ len: 5, wid: 3, extras: ['deck'] })))).toHaveLength(1)
    expect(loungers(poolModel(design({ len: 8, wid: 4, extras: ['deck'] })))).toHaveLength(2)
    expect(loungers(poolModel(design({ len: 8, wid: 4, extras: [] })))).toHaveLength(0)
    // Each lounger sits on the deck, clear of the pool.
    const m = poolModel(design({ len: 8, wid: 4, extras: ['deck'] }))
    for (const l of loungers(m)) {
      expect(l.y0).toBeGreaterThan(m.wid)
      expect(l.y1).toBeLessThanOrEqual(m.deck!.y1)
      expect(l.x1 - l.x0).toBe(2)
    }
  })

  it('offers "Stand here" spots that match the pool', () => {
    const big = spots(poolModel(design({ len: 8, wid: 4, extras: ['steps', 'deck'] }))).map((s) => s.label)
    expect(big).toEqual(['At the steps', 'On the lounger', 'Far side'])
    const plain = spots(poolModel(design({ len: 4, wid: 3, extras: [] }))).map((s) => s.label)
    expect(plain).toEqual(['At the shallow end', 'Far side'])
    for (const s of spots(poolModel(design({ extras: ['deck'] })))) expect(s.eye[2]).toBeGreaterThanOrEqual(1)
  })

  it('cuts across the middle, or through both parts of an L', () => {
    const rect = poolModel(design({ len: 8, wid: 4 }))
    expect(spansAt(rect.outline, cutLine(rect, 'rectangle'))).toEqual([[0, 8]])
    const l = poolModel(design({ shape: 'l-shape', len: 10, wid: 5 }))
    expect(spansAt(l.outline, cutLine(l, 'l-shape'))).toEqual([[0, 10]])
    expect(spansAt(l.outline, 4)).toEqual([[0, 4.2]])
  })

  it('puts the metre labels on the edges facing the camera', () => {
    const m = poolModel(design({ len: 8, wid: 4 }))
    expect(nearSides(m, [-5, 10])).toEqual({ lengthY: 4.55, widthX: -0.55 })
    expect(nearSides(m, [12, -6])).toEqual({ lengthY: -0.55, widthX: 8.55 })
  })
})

describe('camera fit', () => {
  it('fits a 25 × 12 m pool and a 4 × 3 m pool in the frame from every side', async () => {
    const { PerspectiveCamera } = await import('three')
    for (const [len, wid] of [[25, 12], [4, 3]]) {
      const m = poolModel(design({ len, wid, extras: ['deck', 'jacuzzi'] }))
      const b = m.bounds
      const cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2
      const pts: Vector3[] = []
      for (const x of [b.x0, b.x1]) for (const y of [b.y0, b.y1]) for (const z of [-m.depth, 1.8]) pts.push(new Vector3(x - cx, z, y - cy))
      for (const az of [0, 32, 90, 180, 270]) {
        const dir = direction(az, CORNER_ELEVATION)
        const dist = fitDistance(pts, new Vector3(), dir, UP, 40, 1.6)
        const cam = new PerspectiveCamera(40, 1.6, 0.05, 1000)
        cam.position.copy(dir).multiplyScalar(dist)
        cam.lookAt(0, 0, 0)
        cam.updateMatrixWorld()
        for (const p of pts) {
          const q = p.clone().project(cam)
          expect(Math.abs(q.x)).toBeLessThanOrEqual(0.95)
          expect(Math.abs(q.y)).toBeLessThanOrEqual(0.95)
        }
      }
    }
  })
})

describe('Pool3D controls', () => {
  afterEach(() => {
    vi.doUnmock('../lib/pool3d/scene')
    vi.resetModules()
  })

  async function mountWithFakeScene() {
    const calls: string[] = []
    let labelCb: ((l: Label[]) => void) | null = null
    const fake: PoolScene = {
      update: () => calls.push('update'),
      resize: () => {},
      setView: (v) => calls.push(`view:${v}`),
      turn: (d) => calls.push(`turn:${d}`),
      fling: () => {},
      spots: () => [
        { id: 'steps', label: 'At the steps', eye: [0, 0, 1.6], look: [0, 0, 0] },
        { id: 'far', label: 'Far side', eye: [0, 0, 1.6], look: [0, 0, 0] },
      ],
      goTo: (id) => calls.push(`spot:${id}`),
      onLabels: (cb) => (labelCb = cb),
      setHour: (h) => calls.push(`hour:${h}`),
      tap: () => false,
      setVisible: () => {},
      tier: () => 'phone',
      photo: async () => null,
      setMaterials: () => calls.push('materials'),
      closeUp: () => calls.push('closeUp'),
      showOff: () => calls.push('showOff'),
      dispose: () => calls.push('dispose'),
    }
    vi.doMock('../lib/pool3d/scene', () => ({ createPoolScene: () => fake }))
    const { Pool3D } = await import('../islands/pool3d/Pool3D')
    const utils = render(<Pool3D design={INITIAL} onFail={() => calls.push('fail')} />)
    return { ...utils, calls, labels: (l: Label[]) => labelCb!(l) }
  }

  it('switches camera views and turns from the buttons', async () => {
    const { calls } = await mountWithFakeScene()
    fireEvent.click(screen.getByRole('button', { name: 'Turn right' }))
    fireEvent.click(screen.getByRole('button', { name: 'Top' }))
    expect(screen.getByRole('button', { name: 'Top' }).getAttribute('aria-pressed')).toBe('true')
    // Top view matches the plan: no turning.
    expect(screen.queryByRole('button', { name: 'Turn right' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Side cut' }))
    expect(calls).toEqual(['hour:12.5', 'materials', 'update', 'materials', 'turn:20', 'view:top', 'view:cut'])
  })

  it('glides to a "Stand here" spot', async () => {
    const { calls } = await mountWithFakeScene()
    fireEvent.click(screen.getByRole('button', { name: 'At the steps' }))
    expect(calls).toContain('spot:steps')
    expect(screen.getByRole('button', { name: 'At the steps' }).getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByRole('button', { name: 'Corner' }).getAttribute('aria-pressed')).toBe('false')
  })

  it('turns with a sideways drag', async () => {
    const { calls, container } = await mountWithFakeScene()
    const surface = container.querySelector('[data-turnable]')!
    fireEvent.pointerDown(surface, { pointerId: 1, clientX: 100 })
    fireEvent.pointerMove(surface, { pointerId: 1, clientX: 150 })
    fireEvent.pointerUp(surface, { pointerId: 1, clientX: 150 })
    expect(calls).toContain('turn:-20')
  })

  it('keeps the metre labels inside the frame', async () => {
    const { container, labels } = await mountWithFakeScene()
    const canvas = container.querySelector('canvas')!
    Object.defineProperty(canvas, 'clientWidth', { value: 320 })
    Object.defineProperty(canvas, 'clientHeight', { value: 200 })
    labels([
      { id: 'length', text: '25 m', x: -40, y: 260, visible: true },
      { id: 'width', text: '12 m', x: 160, y: 100, visible: false },
      { id: 'person', text: '1.7 m', x: 30, y: 20, visible: true },
    ])
    const len = container.querySelector<HTMLElement>('[data-label="length"]')!
    expect(len.textContent).toBe('25 m')
    expect(len.hidden).toBe(false)
    const [, x, y] = len.style.transform.match(/translate\((-?\d+)px, (-?\d+)px\)/)!.map(Number)
    expect(x).toBeGreaterThanOrEqual(0)
    expect(y).toBeLessThanOrEqual(200)
    expect(container.querySelector<HTMLElement>('[data-label="width"]')!.hidden).toBe(true)
  })
})
