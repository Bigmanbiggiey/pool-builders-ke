import { fireEvent, render, screen, within } from '@testing-library/preact'
import { afterEach, describe, expect, it } from 'vitest'
import { designQuery, INITIAL, parseDesign } from '../lib/designer'
import {
  lookOf, materialLines, parsePick, pickParam, resolve, validPick,
  type Catalogue, type MaterialOption, type Pattern,
} from '../lib/materials'
import { swatchBackground } from '../lib/swatches'
import { offsetOutline, signedArea } from '../lib/pool3d/geometry'
import { PoolDesigner } from '../islands/PoolDesigner'
import { sentText, toStep } from './designer-steps'

const opt = (key: string, name: string, colour = '#CCCCCC', pattern: Pattern = 'smooth', water = ''): MaterialOption => ({ key, name, line: '', colour, water, pattern })

const CAT: Catalogue = {
  layers: {
    finish: [opt('white-plaster', 'Classic white plaster', '#EEF4F3', 'plaster', '#3CC8E6'), opt('midnight-pebble', 'Midnight pebble', '#1B252B', 'pebble', '#0E5674')],
    waterline: [opt('none', 'No band', '#E6ECEE', 'none'), opt('blue-mosaic', 'Blue glass mosaic', '#2E6FD1', 'mosaic')],
    coping: [opt('coral-stone', 'Coral stone', '#EDE2CC', 'stone'), opt('granite', 'Charcoal granite', '#3B4146', 'quartz')],
    decking: [opt('coral-stone', 'Coral stone', '#E8DBC0', 'stone'), opt('timber', 'Timber / composite', '#9E6C44', 'plank')],
    glow: [opt('warm', 'Warm white', '#FFD9A0', 'light')],
  },
  looks: [
    { key: 'diani', name: 'Diani', line: 'White sand.', dusk: false, finish: 'white-plaster', waterline: 'blue-mosaic', coping: 'coral-stone', decking: 'coral-stone', glow: 'warm' },
    { key: 'naivasha', name: 'Naivasha Dusk', line: 'Dark water.', dusk: true, finish: 'midnight-pebble', waterline: 'none', coping: 'granite', decking: 'timber', glow: 'warm' },
  ],
}
const DIANI = { finish: 'white-plaster', waterline: 'blue-mosaic', coping: 'coral-stone', decking: 'coral-stone', glow: 'warm' }

afterEach(() => window.history.replaceState(null, '', '/'))

describe('material picks', () => {
  it('round-trips through the share link', () => {
    expect(parsePick(pickParam(DIANI))).toEqual(DIANI)
    const d = { ...INITIAL, materials: DIANI }
    expect(designQuery(d)).toBe('shape=rectangle&size=family&x=steps,deck&m=white-plaster,blue-mosaic,coral-stone,coral-stone,warm')
    expect(parseDesign(`?${designQuery(d)}`).design).toEqual(d)
    expect(parsePick('a,b')).toBeUndefined()
    expect(parsePick('a,b,c,d,<e>')).toBeUndefined()
  })

  it('keeps only picks the catalogue still has', () => {
    expect(validPick(DIANI, CAT)).toEqual(DIANI)
    expect(validPick({ ...DIANI, coping: 'gold' }, CAT)).toBeUndefined()
    expect(validPick(DIANI, null)).toBeUndefined()
  })

  it('names the look, or "my own mix", and lists the surfaces for WhatsApp', () => {
    expect(lookOf(DIANI, CAT)?.name).toBe('Diani')
    const mix = { ...DIANI, coping: 'granite' }
    expect(lookOf(mix, CAT)).toBeUndefined()
    expect(materialLines(resolve(mix, CAT), undefined, false)).toEqual([
      'Look: my own mix', 'Finish: Classic white plaster', 'Waterline: Blue glass mosaic', 'Coping: Charcoal granite', 'Deck: Coral stone',
    ])
    expect(materialLines(resolve(DIANI, CAT), 'Diani', true).at(-1)).toBe('Light colour: Warm white')
  })

  it('draws a swatch for every pattern', () => {
    const patterns: Pattern[] = ['plaster', 'quartz', 'pebble', 'mosaic', 'tile', 'stone', 'brick', 'plank', 'grass', 'smooth', 'light', 'none']
    for (const p of patterns) expect(swatchBackground({ colour: '#3B82C4', pattern: p })).toMatch(/gradient/)
  })
})

describe('coping outline', () => {
  it('pushes a rectangle out evenly, either way round', () => {
    const sq: [number, number][] = [[0, 0], [8, 0], [8, 4], [0, 4]]
    for (const pts of [sq, [...sq].reverse()]) {
      const out = offsetOutline(pts, 0.3)
      expect(Math.abs(signedArea(out))).toBeCloseTo(8.6 * 4.6, 5)
    }
  })

  it('stays clear of the pool on an L-shape (inside corner included)', () => {
    const l: [number, number][] = [[0, 0], [10, 0], [10, 2.5], [4.2, 2.5], [4.2, 5], [0, 5]]
    const out = offsetOutline(l, 0.3)
    expect(out[3][0]).toBeCloseTo(4.5, 5) // inside corner moves out diagonally
    expect(out[3][1]).toBeCloseTo(2.8, 5)
  })
})

describe('PoolDesigner material studio', () => {
  const send = sentText

  it('is hidden without a catalogue', () => {
    const { container } = render(<PoolDesigner whatsapp="254714855296" />)
    toStep('Finishes')
    expect(container.querySelector('[data-material-studio]')).toBeNull()
    expect(send()).not.toContain('Finish:')
  })

  it('applies a look, then fine-tunes one surface, then compares back', async () => {
    const { container } = render(<PoolDesigner whatsapp="254714855296" materials={CAT} />)
    // The studio is its own chunk, loaded just after the designer; it is the Finishes step.
    toStep('Finishes')
    fireEvent.click(await screen.findByRole('radio', { name: /Diani/ }))
    expect(send()).toContain('Look: Diani\nFinish: Classic white plaster\nWaterline: Blue glass mosaic')
    expect(window.location.search).toContain('m=white-plaster,blue-mosaic,coral-stone,coral-stone,warm')
    // The plan takes the picked colours.
    expect(container.querySelector('svg path')?.getAttribute('fill')).toBe('#3CC8E6')

    // One surface at a time; the step remembers which one is open.
    toStep('Finishes')
    fireEvent.click(screen.getByRole('button', { name: 'Coping' }))
    expect(container.querySelector('[data-layer="finish"]')).toBeNull()
    const coping = container.querySelector('[data-layer="coping"]')!
    fireEvent.click(coping.querySelector('input[type="radio"]:not(:checked)')!)
    expect(send()).toContain('Look: my own mix')
    expect(send()).toContain('Coping: Charcoal granite')

    toStep('Finishes')
    expect(container.querySelector('[data-layer="coping"]')).not.toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /Compare with Diani/ }))
    toStep('Finishes')
    expect(screen.getByRole('button', { name: /Compare with your last mix/ })).toBeTruthy()
    expect(send()).toContain('Look: Diani')
  })

  it('opens a shared link with its picks, and drops picks the catalogue no longer has', () => {
    window.history.replaceState(null, '', '/design/?shape=rectangle&m=midnight-pebble,none,granite,timber,warm')
    render(<PoolDesigner whatsapp="254714855296" materials={CAT} />)
    expect(send()).toContain('Look: Naivasha Dusk')
    window.history.replaceState(null, '', '/design/?shape=rectangle&m=gold,none,granite,timber,warm')
    const second = render(<PoolDesigner whatsapp="254714855296" materials={CAT} />)
    fireEvent.click(within(second.container as HTMLElement).getByRole('button', { name: 'Send' }))
    expect(decodeURIComponent(second.container.querySelector('a[href*="wa.me"]')!.getAttribute('href')!)).not.toContain('Finish:')
  })
})
