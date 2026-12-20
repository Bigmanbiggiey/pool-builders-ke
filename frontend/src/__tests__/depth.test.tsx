import { fireEvent, render, screen } from '@testing-library/preact'
import { afterEach, describe, expect, it } from 'vitest'
import { designQuery, fitDepth, INITIAL, parseDesign, type Design } from '../lib/designer'
import { fitGarden, gardenParam, gardenSummary, parseGarden, startGarden } from '../lib/garden'
import { designerMessage } from '../lib/messages'
import { poolMetrics } from '../lib/metrics'
import { clipStrip, densify, depthAt, poolModel, signedArea } from '../lib/pool3d/geometry'
import { spots } from '../lib/pool3d/props'
import { sunAt } from '../lib/pool3d/sky'
import { PoolDesigner } from '../islands/PoolDesigner'

const design = (d: Partial<Design>): Design => ({ ...INITIAL, ...d })
afterEach(() => window.history.replaceState(null, '', '/'))

describe('depth', () => {
  it('keeps depths on the grid, in the limits, and deep never shallower', () => {
    expect(fitDepth({ mode: 'slope', shallow: 1.04, deep: 0.7 })).toEqual({ mode: 'slope', shallow: 1, deep: 1 })
    expect(fitDepth({ mode: 'deep', shallow: 0.2, deep: 9 })).toEqual({ mode: 'deep', shallow: 0.6, deep: 3 })
    expect(fitDepth({ mode: 'same', shallow: 1.5, deep: 2.5 })).toEqual({ mode: 'same', shallow: 1.5, deep: 1.5 })
  })

  it('follows each profile along the length', () => {
    const slope = { mode: 'slope' as const, shallow: 1, deep: 1.8 }
    expect(depthAt(slope, 4, 8)).toBeCloseTo(1.4)
    const drop = { mode: 'deep' as const, shallow: 1.2, deep: 2.4 }
    expect(depthAt(drop, 4, 10)).toBe(1.2)
    expect(depthAt(drop, 6.5, 10)).toBeCloseTo(1.8)
    expect(depthAt(drop, 9, 10)).toBe(2.4)
  })

  it('works out volume and surface (same figures as the server)', () => {
    expect(poolMetrics(design({})).litres).toBe(38_400)
    expect(poolMetrics(design({ depth: { mode: 'slope', shallow: 1, deep: 1.8 } })).litres).toBe(44_800)
    expect(poolMetrics(design({ len: 10, wid: 5, depth: { mode: 'deep', shallow: 1.2, deep: 2.4 } })).litres).toBe(81_000)
    const l = poolMetrics(design({ shape: 'l-shape', len: 10, wid: 5, depth: { mode: 'same', shallow: 1, deep: 1 } }))
    expect(l.surface).toBeCloseTo(35.5)
    expect(Math.abs(l.litres - 35_500)).toBeLessThanOrEqual(100)
  })

  it('splits the floor at the knees so a deep end bends where it should', () => {
    const rect: [number, number][] = [[0, 0], [10, 0], [10, 5], [0, 5]]
    const strips = [[0, 5], [5, 8], [8, 10]].map(([a, b]) => clipStrip(rect, a, b))
    expect(strips.map((s) => Math.abs(signedArea(s)))).toEqual([25, 15, 10])
    expect(densify(rect, [5, 8])).toHaveLength(8)
    // Steps fit any depth: a quarter of the shallow end each.
    const m = poolModel(design({ depth: { mode: 'same', shallow: 0.8, deep: 0.8 } }))
    expect(m.steps.map((s) => s.top)).toEqual([-0.2, -0.4, -0.6])
  })

  it('carries depth and use in the share link', () => {
    const d = design({ depth: { mode: 'slope', shallow: 1, deep: 1.8 }, use: 'hotel' })
    expect(designQuery(d)).toBe('shape=rectangle&size=family&x=steps,deck&d=slope-1-1.8&u=hotel')
    expect(parseDesign(`?${designQuery(d)}`).design).toEqual(d)
    expect(parseDesign('?d=bowl-1-2').design.depth).toBeUndefined()
  })
})

describe('garden sketch', () => {
  it('round-trips through the share link', () => {
    const g = startGarden(8, 4)
    expect(parseGarden(gardenParam(g))).toEqual(g)
    expect(parseGarden('20x18:6,9:45:1:h10,4.5;t17,15;g3,18')?.items.map((i) => i.kind)).toEqual(['house', 'tree', 'gate'])
    expect(parseGarden('<script>')).toBeUndefined()
  })

  it('keeps the pool on the plot, things inside it and gates on its edge', () => {
    const g = fitGarden({ w: 20, l: 18, px: 30, py: -4, north: 100, wall: true, items: [{ kind: 'tree', x: 99, y: 1 }, { kind: 'gate', x: 8, y: 16.8 }] }, 8, 4)
    expect([g.px, g.py, g.north]).toEqual([12, 0, 90])
    expect(g.items[0]).toEqual({ kind: 'tree', x: 18, y: 2 })
    expect(g.items[1]).toEqual({ kind: 'gate', x: 8, y: 18 })
    // A plot too small for the pool grows to fit it.
    expect(fitGarden({ ...g, w: 6 }, 12, 6).w).toBe(13)
  })

  it('sums itself up for the message, and adds "From the house"', () => {
    const g = startGarden(8, 4)
    expect(gardenSummary(g)).toBe('20 × 18 m plot, house, 1 tree, gate, boundary wall')
    const labels = spots(poolModel(design({})), g).map((s) => s.label)
    expect(labels).toContain('From the house')
  })

  it('turns the sun with north', () => {
    // North up the sketch: east is to the right, so the morning sun is on the right (+x).
    expect(sunAt(8, 0).dir.x).toBeGreaterThan(0)
    expect(sunAt(8, 90).dir.z).toBeGreaterThan(0)
  })
})

describe('designer: use, depth and the message', () => {
  const send = () => decodeURIComponent(screen.getByRole('link', { name: 'Send my design on WhatsApp' }).getAttribute('href')!.split('text=')[1])

  it('starts with a home pool 1.2 m deep and says how much water', () => {
    render(<PoolDesigner whatsapp="254714855296" />)
    expect(send()).toContain('Size: Family, about 8 × 4 m\nDepth: 1.2 m all over\nWater: about 38,400 litres')
  })

  it('switches to a hotel pool, then slopes and deepens it', () => {
    render(<PoolDesigner whatsapp="254714855296" />)
    fireEvent.click(screen.getByLabelText('Hotel or business'))
    expect(send()).toMatch(/^Hi SPBK! I designed a pool for a hotel or business on your website\./)
    expect(send()).toContain('about 12 × 6 m\nDepth: 1.0 m to 1.8 m')
    fireEvent.click(screen.getByLabelText('Deep end'))
    fireEvent.click(screen.getByRole('button', { name: 'Deep end deeper' }))
    expect(send()).toContain('Depth: 1.2 m to 2.5 m')
    expect(window.location.search).toContain('d=deep-1.2-2.5')
  })

  it('stays well under 1,000 characters with everything picked', () => {
    const msg = designerMessage({
      shape: 'Infinity edge', size: 'Custom', dims: '25 × 12 m', extras: ['Jacuzzi', 'Steps', 'Lights', 'Deck'],
      location: 'A long town name, Kiambu County', use: 'hotel', depth: '1.2 m to 3.0 m', water: '660,000 litres',
      materials: ['Look: Westlands Modern', 'Finish: Full porcelain tile', 'Waterline: Stone-look porcelain', 'Coping: Travertine-look porcelain', 'Deck: Timber / composite', 'Light colour: Colour-changing'],
      garden: '80 × 80 m plot, house, 6 trees, gate, boundary wall',
    })
    expect(msg.length).toBeLessThan(1000)
  })
})
