import { fireEvent, render, screen, waitFor } from '@testing-library/preact'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { customArea, customParam, isSimple, normalise, parseCustom, problem, rounded, type CustomShape } from '../lib/custom'
import { loadCustom } from '../lib/customKit'
import { aboutText, designQuery, INITIAL, parseDesign, type Design } from '../lib/designer'
import { designerMessage } from '../lib/messages'
import { poolMetrics } from '../lib/metrics'
import { addCorner, deleteCorner, fromDesign, historyOf, record, redo, setEdgeLength, setRound, undo } from '../lib/outline'
import { offsetOutline, poolModel } from '../lib/pool3d/geometry'
import type { Pt } from '../lib/shape'
import { ShapeEditor } from '../islands/ShapeEditor'
import { PoolDesigner } from '../islands/PoolDesigner'
import { sentText, toStep } from './designer-steps'

const shape = (pts: Pt[], steps = 0): CustomShape => ({ pts, round: pts.map(() => 0), steps })
const RECT = shape([[0, 0], [8, 0], [8, 4], [0, 4]], 3)
const U = shape([[0, 0], [9, 0], [9, 6], [6, 6], [6, 2], [3, 2], [3, 6], [0, 6]], 7)
const custom = (c: CustomShape, d: Partial<Design> = {}): Design => ({ ...INITIAL, shape: 'custom', custom: c, len: 0, wid: 0, ...d })

beforeAll(async () => {
  await loadCustom()
})
afterEach(() => window.history.replaceState(null, '', '/'))

describe('custom shape rules', () => {
  it('refuses a shape whose sides cross', () => {
    const bowtie = shape([[0, 0], [4, 4], [4, 0], [0, 4]])
    expect(isSimple(bowtie.pts)).toBe(false)
    expect(problem(bowtie)).toMatch(/cross/)
    expect(problem(U)).toBeNull()
  })

  it('keeps corners, side lengths and the 25 × 12 m box in limits', () => {
    expect(problem(shape([[0, 0], [4, 0]]))).toMatch(/at least 3/)
    expect(problem(shape([[0, 0], [4, 0], [4, 0.3], [0, 4]]))).toMatch(/0\.5 m/)
    expect(problem(shape([[0, 0], [26, 0], [26, 4], [0, 4]]))).toMatch(/25 × 12/)
    expect(problem(shape([[0, 0], [10, 0], [10, 13], [0, 13]]))).toMatch(/25 × 12/)
    const many = shape(Array.from({ length: 17 }, (_, i): Pt => [5 + 4 * Math.cos(i / 2.7), 5 + 4 * Math.sin(i / 2.7)]))
    expect(problem(many)).toMatch(/16/)
  })

  it('normalises: box at 0, 0 and the presets’ way round, steps edge following', () => {
    // Clockwise the other way, offset: edge 0 (top side) must still be the top side afterwards.
    const raw = shape([[2, 1], [2, 5], [10, 5], [10, 1]], 3)
    const n = normalise(raw)
    expect(Math.min(...n.pts.map((p) => p[0]))).toBe(0)
    expect(Math.min(...n.pts.map((p) => p[1]))).toBe(0)
    expect(n.pts).toContainEqual([8, 4])
    const a = n.pts[n.steps], b = n.pts[(n.steps + 1) % 4]
    expect([a[1], b[1]]).toEqual([0, 0]) // raw edge 3 ran along y = 1, the top
  })

  it('rounds a corner into a curve that stays inside the corner', () => {
    const r = rounded(setRound(RECT, 1, 1), 6)
    expect(r.length).toBe(4 + 6)
    expect(r.every(([x, y]) => x <= 8 + 1e-9 && y >= -1e-9)).toBe(true)
    expect(customArea(setRound(RECT, 1, 1))).toBeLessThan(32)
  })
})

describe('editing', () => {
  it('sets a side to a typed length', () => {
    const c = setEdgeLength(RECT, 0, 6.5)
    expect(Math.hypot(c.pts[1][0] - c.pts[0][0], c.pts[1][1] - c.pts[0][1])).toBeCloseTo(6.5)
  })

  it('adds and deletes corners, keeping the steps on their side', () => {
    const added = addCorner(RECT, 1)
    expect(added.pts).toHaveLength(5)
    expect(added.pts[2]).toEqual([8, 2])
    expect(added.steps).toBe(4)
    const back = deleteCorner(added, 2)
    expect(back.pts).toEqual(RECT.pts)
    expect(back.steps).toBe(3)
  })

  it('undoes and redoes', () => {
    let h = historyOf(RECT)
    h = record(h, addCorner(RECT, 0))
    h = record(h, addCorner(h.now, 0))
    expect(h.now.pts).toHaveLength(6)
    h = undo(undo(h))
    expect(h.now).toBe(RECT)
    expect(undo(h)).toBe(h)
    h = redo(h)
    expect(h.now.pts).toHaveLength(5)
    expect(record(h, RECT).future).toEqual([])
  })

  it('starts from the preset that is showing', () => {
    const l = fromDesign({ shape: 'l-shape', len: 10, wid: 5 })
    expect(l.pts).toHaveLength(6)
    expect(problem(l)).toBeNull()
    const f = fromDesign({ shape: 'freeform', len: 8, wid: 4 })
    expect(problem(f)).toBeNull()
    expect(f.round.every((r) => r > 0)).toBe(true)
    expect(fromDesign({ shape: 'infinity', len: 8, wid: 4 }).pts).toEqual(RECT.pts)
  })
})

describe('custom shape in the design', () => {
  it('round-trips through the share link', () => {
    const c = setRound(U, 1, 1.5)
    expect(customParam(c)).toBe('0,0;9,0r1.5;9,6;6,6;6,2;3,2;3,6;0,6;s7')
    expect(parseCustom(customParam(c))).toEqual(c)
    const { design } = parseDesign(`?shape=custom&c=${customParam(c)}&x=steps`)
    expect(design).toMatchObject({ shape: 'custom', len: 9, wid: 6, custom: c })
    expect(designQuery(design)).toBe(`shape=custom&c=${customParam(c)}&x=steps`)
  })

  it('falls back to the default for a broken or crossing shape', () => {
    expect(parseDesign('?shape=custom&c=0,0;4,4;4,0;0,4').design.shape).toBe('rectangle')
    expect(parseDesign('?shape=custom&c=oops').design.shape).toBe('rectangle')
    expect(parseDesign('?shape=custom').design.shape).toBe('rectangle')
  })

  it('works out the same volume as the preset it was drawn from', () => {
    expect(poolMetrics(custom(RECT, { len: 8, wid: 4 })).litres).toBe(38_400)
    // U: 9 × 6 minus the 3 × 4 notch = 42 m² × 1.2 m = 50,400 L, to within the 100 L rounding.
    expect(Math.abs(poolMetrics(custom(U, { len: 9, wid: 6 })).litres - 50_400)).toBeLessThanOrEqual(100)
  })

  it('gives the same figures as the server (backend/tests/test_custom_shape.py)', () => {
    const d = parseDesign('?shape=custom&c=0,0;10,0r2;10,2.5;4.2,2.5r0.8;4.2,5;0,5;s5&d=deep-1.2-2.4').design
    expect(poolMetrics(d).litres).toBe(52_600)
    expect(poolMetrics(parseDesign(`?shape=custom&c=${customParam(U)}`).design).litres).toBe(50_300)
    expect(designerMessage({ shape: 'Custom shape', size: '', dims: '', about: aboutText(d), extras: [], location: '' })).toContain('Size: about 35 m², fits in 10 × 5 m')
  })

  it('builds the 3D pool from it: turned steps, coping that never crosses on L and U shapes', () => {
    const m = poolModel(custom(U, { len: 9, wid: 6, extras: ['steps', 'deck', 'lights'] }))
    expect(m.steps).toHaveLength(3)
    // Steps on edge 7, the x = 0 wall running upwards: turned a quarter turn.
    expect(Math.abs(Math.abs(m.steps[0].angle ?? 0) - Math.PI / 2)).toBeLessThan(1e-9)
    expect(m.lamps).toHaveLength(3)
    for (const c of [U, fromDesign({ shape: 'l-shape', len: 10, wid: 5 })]) {
      expect(isSimple(offsetOutline(rounded(c), 0.3))).toBe(true)
      // The deck is the box round the pool plus a margin, so it holds the whole outline.
      const d = poolModel(custom(c, { len: 10, wid: 6, extras: ['deck'] })).deck!
      expect(rounded(c).every(([x, y]) => x > d.x0 && x < d.x1 + 1e-9 && y > d.y0 && y < d.y1)).toBe(true)
    }
  })

  it('says it in the message: area and the box it fits in', () => {
    const text = designerMessage({ shape: 'Custom shape', size: 'Custom', dims: '9 × 6 m', about: 'about 42 m², fits in 9 × 6 m', extras: [], location: '' })
    expect(text).toContain('Shape: Custom shape\nSize: about 42 m², fits in 9 × 6 m')
  })
})

describe('free-form editor', () => {
  const setup = (value = RECT) => {
    const seen: CustomShape[] = []
    const utils = render(<ShapeEditor value={value} start={RECT} startName="Rectangle" steps onChange={(c) => seen.push(c)} />)
    return { ...utils, seen }
  }

  it('moves a corner 10 cm with the arrow keys and lists it for screen readers', () => {
    const { seen } = setup()
    const corner = screen.getByRole('button', { name: /^Corner 3, 8\.0 m from the left, 4\.0 m from the top/ })
    fireEvent.keyDown(corner, { key: 'ArrowRight' })
    expect(seen.at(-1)!.pts[2]).toEqual([8.1, 4])
    expect(screen.getByRole('button', { name: /^Corner 3, 8\.1 m from the left/ })).toBeTruthy()
  })

  it('takes a typed side length', () => {
    const { seen } = setup()
    fireEvent.click(screen.getByRole('button', { name: /Side 1: 8 m/ }))
    const input = screen.getByRole('textbox', { name: 'Side 1 length in metres' })
    fireEvent.input(input, { target: { value: '6.5' } })
    fireEvent.keyDown(input, { key: 'Enter' })
    fireEvent.focusOut(input)
    expect(seen).toHaveLength(1) // Enter set it; leaving the box doesn't set it twice
    expect(seen.at(-1)!.pts[1]).toEqual([6.5, 0])
  })

  it('refuses a move that would cross, and says why', () => {
    const { seen } = setup(shape([[0, 0], [1, 0], [1, 0.5], [0, 0.5]], 3))
    const corner = screen.getByRole('button', { name: /^Corner 3,/ })
    fireEvent.keyDown(corner, { key: 'ArrowUp' })
    expect(seen).toHaveLength(0)
    expect(screen.getByRole('status').textContent).toMatch(/0\.5 m/)
  })

  it('adds a corner, deletes one, and undoes', () => {
    const { seen } = setup()
    fireEvent.click(screen.getByRole('button', { name: 'Add a corner in the middle of side 2' }))
    expect(seen.at(-1)!.pts).toHaveLength(5)
    fireEvent.click(screen.getByRole('button', { name: 'Delete corner' }))
    expect(seen.at(-1)!.pts).toHaveLength(4)
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
    expect(seen.at(-1)!.pts).toHaveLength(5)
  })

  it('moves the steps to the next side from the keyboard', () => {
    const { seen } = setup()
    fireEvent.keyDown(screen.getByRole('button', { name: /^Steps, on side 4/ }), { key: 'ArrowRight' })
    expect(seen.at(-1)!.steps).toBe(0)
  })
})

describe('designer with a custom shape', () => {
  it('opens the editor from the showing shape and puts the shape in the message', async () => {
    window.history.replaceState(null, '', '/design/?shape=l-shape&size=large&x=steps')
    render(<PoolDesigner whatsapp="254700000000" />)
    fireEvent.click(screen.getByLabelText(/Draw your own shape/))
    await waitFor(() => screen.getByRole('group', { name: /Your pool shape: 6 corners, fits in 10 × 5 m/ }))
    await waitFor(() => expect(window.location.search).toContain('shape=custom&c=0,0;10,0;10,2.5;4.2,2.5;4.2,5;0,5;s5'))
    // Size presets give way to the editor.
    toStep('Size')
    expect(screen.queryByRole('button', { name: 'Longer' })).toBeNull()
    expect(sentText()).toContain('Size: about 36 m², fits in 10 × 5 m')
  })
})
