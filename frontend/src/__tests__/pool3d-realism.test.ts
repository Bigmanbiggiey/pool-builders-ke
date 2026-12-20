import { describe, expect, it } from 'vitest'
import { INITIAL } from '../lib/designer'
import { easeInOut } from '../lib/pool3d/camera'
import { poolModel } from '../lib/pool3d/geometry'
import { FrameMonitor, initialTier, lower, TIERS } from '../lib/pool3d/quality'
import { buildPool } from '../lib/pool3d/scene'
import { lightingAt, nearestTime, sunAt, TIMES } from '../lib/pool3d/sky'
import { activeRipples, addRipple, MAX_RIPPLES, rippleNormalMap, WATER_LEVEL, waterUniforms } from '../lib/pool3d/water'

describe('quality tiers', () => {
  it('starts desktops on High, most phones on Phone, recent phones on High, old or software chips on Low', () => {
    expect(initialTier('ANGLE (Intel, Intel(R) UHD Graphics 620 Direct3D11)', false)).toBe('high')
    expect(initialTier('Mali-G57 MC2', true)).toBe('phone')
    expect(initialTier('Adreno (TM) 610', true)).toBe('phone')
    expect(initialTier('Adreno (TM) 730', true)).toBe('high')
    expect(initialTier('Apple GPU', true)).toBe('high')
    expect(initialTier('Mali-T830', true)).toBe('low')
    expect(initialTier('Google SwiftShader', false)).toBe('low')
  })

  it('drops a tier when frames are slow, and never climbs back', () => {
    const drops: string[] = []
    const m = new FrameMonitor('high', (t) => drops.push(t))
    for (let i = 0; i < 10 + 60; i++) m.sample(30)
    expect(drops).toEqual(['phone'])
    for (let i = 0; i < 200; i++) m.sample(8) // fast again: stays on Phone
    expect(m.tier).toBe('phone')
    expect(m.watching).toBe(false)
  })

  it('drops at once when clearly too slow', () => {
    const drops: string[] = []
    const m = new FrameMonitor('phone', (t) => drops.push(t))
    for (let i = 0; i < 10 + 10; i++) m.sample(80)
    expect(drops).toEqual(['low'])
  })

  it('ignores a throttled or hidden window', () => {
    const drops: string[] = []
    const m = new FrameMonitor('high', (t) => drops.push(t))
    for (let i = 0; i < 300; i++) m.sample(700)
    expect(drops).toEqual([])
  })

  it('has lighter settings at each lower tier', () => {
    expect(lower('high')).toBe('phone')
    expect(lower('low')).toBe('low')
    expect(TIERS.phone.pixelRatio).toBeLessThan(TIERS.high.pixelRatio)
    expect(TIERS.low.shadowMap).toBe(0)
    expect(TIERS.low.caustics).toBe(false)
  })
})

describe('sky and time of day', () => {
  it('puts the sun nearly overhead at noon, low at golden hour, below the horizon at night', () => {
    expect(sunAt(12.5).elevation).toBeGreaterThan(75)
    const golden = sunAt(18.1).elevation
    expect(golden).toBeGreaterThan(0)
    expect(golden).toBeLessThan(12)
    expect(sunAt(20).elevation).toBeLessThan(0)
    // Morning sun in the east (−x), evening sun in the west (+x).
    expect(sunAt(8).dir.x).toBeLessThan(0)
    expect(sunAt(17).dir.x).toBeGreaterThan(0)
  })

  it('turns the pool lights on at night and the sun off', () => {
    expect(lightingAt(20).night).toBeCloseTo(1, 2)
    expect(lightingAt(20).sun).toBeCloseTo(0, 2)
    expect(lightingAt(12.5).night).toBeCloseTo(0, 2)
    expect(lightingAt(12.5).sun).toBeGreaterThan(lightingAt(18.1).sun)
  })

  it('names the nearest time for the slider', () => {
    expect(nearestTime(12)).toBe('noon')
    expect(nearestTime(17.6)).toBe('golden')
    expect(nearestTime(21)).toBe('night')
    expect(TIMES.map((t) => t.id)).toEqual(['morning', 'noon', 'golden', 'night'])
  })
})

describe('water', () => {
  it('keeps up to four tap ripples, reusing the oldest', () => {
    const u = waterUniforms()
    for (let i = 0; i < MAX_RIPPLES + 2; i++) addRipple(u, i, 0, i)
    expect(u.uRipples.value.map((r) => r.z).sort()).toEqual([2, 3, 4, 5])
    expect(activeRipples(u, 5.5)).toBe(3) // the one from t=2 is 3.5 s old: gone
  })

  it('makes a ripple normal map that tiles without a seam', () => {
    const tex = rippleNormalMap(32)
    const d = tex.image.data as Uint8Array
    const at = (x: number, y: number, c: number) => d[(y * 32 + x) * 4 + c]
    // The last column runs into the first: neighbours differ only a little.
    for (const y of [0, 10, 31]) expect(Math.abs(at(31, y, 0) - at(0, y, 0))).toBeLessThan(40)
  })
})

describe('infinity edge and live changes', () => {
  it('lowers the far wall to the water line and adds the spill and catch basin', () => {
    const m = poolModel({ ...INITIAL, shape: 'infinity', len: 8, wid: 4, extras: ['deck'] })
    const pool = buildPool(m, { centre: { x: 4, y: 2 }, cutY: 2 })
    expect(pool.getObjectByName('spill')).toBeTruthy()
    const pos = (pool.getObjectByName('walls') as unknown as { geometry: { attributes: { position: { array: Float32Array } } } }).geometry.attributes.position.array
    // Far wall (x = 8 m, at world x 4): both top corners at the water line. The side walls still
    // meet the deck at that corner, so count the vertices: 3 per triangle, 2 triangles, top ones only.
    let atWaterLine = 0
    for (let i = 0; i < pos.length; i += 3) if (pos[i] === 4 && Math.abs(pos[i + 1] - WATER_LEVEL) < 1e-6) atWaterLine++
    expect(atWaterLine).toBe(3)
  })

  it('eases in and out', () => {
    expect(easeInOut(0)).toBe(0)
    expect(easeInOut(1)).toBe(1)
    expect(easeInOut(0.5)).toBeCloseTo(0.5)
  })
})
