import { fireEvent, render, screen, waitFor } from '@testing-library/preact'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { newCode } from '../lib/designCode'
import { beaconDesign } from '../lib/designs'
import { buildLeadBody, logLead, track } from '../lib/leads'
import { designerMessage } from '../lib/messages'
import { localPhone, sharePicture } from '../lib/pool3d/snapshot'
import { bindPrint } from '../lib/print'
import { PoolDesigner } from '../islands/PoolDesigner'

const plausible = vi.fn()
beforeEach(() => {
  plausible.mockReset()
  window.plausible = plausible
})
afterEach(() => {
  window.history.replaceState(null, '', '/')
  delete window.plausible
})
const events = () => plausible.mock.calls.map((c) => c[0])

describe('design codes', () => {
  it('are 12 letters and digits, every character equally likely', () => {
    expect(newCode()).toMatch(/^[A-Za-z0-9]{12}$/)
    expect(newCode()).not.toBe(newCode())
    // Bytes 248–255 are skipped (they would favour the first 8 characters).
    const bytes = [255, 248, 0, 61, 62, 247, ...Array(10).fill(1)]
    expect(newCode(() => bytes)).toBe('A9A9BBBBBBBB')
  })
})

describe('the message carries the saved page', () => {
  it('adds "My design" and stays under 1,000 characters with everything picked', () => {
    const text = designerMessage({
      use: 'hotel', shape: 'Custom shape', size: 'Custom', dims: '24.75 × 11.5 m', about: 'about 246 m², fits in 24.75 × 11.5 m',
      depth: '1.0 m to 2.4 m', water: '480,300 litres', extras: ['Jacuzzi', 'Steps', 'Lights', 'Deck'],
      materials: ['Look: my own mix', 'Finish: Midnight quartz pebble', 'Waterline: Hand-glazed Lamu blue tile', 'Coping: Bush-hammered coral stone', 'Deck: Weathered teak-look porcelain', 'Light colour: Warm sunset amber'],
      garden: '80 × 80 m plot, house, 5 trees, 2 gates, boundary wall', location: 'x'.repeat(80),
      link: 'https://poolbuilders.co.ke/d/Ab3dEf6hJk9m/',
    })
    expect(text).toContain('\nMy design: https://poolbuilders.co.ke/d/Ab3dEf6hJk9m/\nPlease send me a free quote.')
    expect(text.length).toBeLessThan(1000)
  })
})

describe('leads and events', () => {
  it('sends the design code with the lead, and the view only to Plausible', () => {
    const body = JSON.parse(buildLeadBody({ source: 'designer', design_code: 'Ab3dEf6hJk9m', view: '3d' }, { pathname: '/design/', search: '' }))
    expect(body).toMatchObject({ source: 'designer', design_code: 'Ab3dEf6hJk9m' })
    expect(body).not.toHaveProperty('view')
    const beacon = vi.fn(() => true)
    Object.defineProperty(navigator, 'sendBeacon', { value: beacon, configurable: true })
    logLead({ source: 'designer', view: '3d' })
    expect(plausible).toHaveBeenCalledWith('WhatsApp', { props: { source: 'designer', view: '3d' } })
    track('PDF')
    expect(plausible).toHaveBeenLastCalledWith('PDF', undefined)
  })

  it('saves the design with a beacon', async () => {
    const beacon = vi.fn((_url: string, _b: Blob) => true)
    Object.defineProperty(navigator, 'sendBeacon', { value: beacon, configurable: true })
    beaconDesign({ code: 'Ab3dEf6hJk9m', query: 'shape=rectangle' })
    expect(beacon.mock.calls[0][0]).toBe('/api/designs/')
    expect(JSON.parse(await beacon.mock.calls[0][1].text())).toEqual({ code: 'Ab3dEf6hJk9m', query: 'shape=rectangle' })
  })
})

describe('designer: one event per action', () => {
  it('sends the lead and saves the design under the code in the message', async () => {
    const beacon = vi.fn((_url: string, _b: Blob) => true)
    Object.defineProperty(navigator, 'sendBeacon', { value: beacon, configurable: true })
    render(<PoolDesigner whatsapp="254714855296" />)
    const send = screen.getByRole('link', { name: 'Send my design on WhatsApp' })
    const code = /My%20design%3A%20.*?%2Fd%2F([A-Za-z0-9]{12})%2F/.exec(send.getAttribute('href') ?? '')?.[1]
    expect(code).toBeTruthy()
    fireEvent.click(send)
    await waitFor(() => expect(beacon.mock.calls.some((c) => c[0] === '/api/designs/')).toBe(true))
    const bodies = await Promise.all(beacon.mock.calls.map(async (c) => [c[0], JSON.parse(await c[1].text())] as const))
    expect(bodies.find(([u]) => u === '/api/designs/')![1]).toEqual({ code, query: 'shape=rectangle&size=family&x=steps,deck' })
    expect(bodies.find(([u]) => u === '/api/leads/')![1]).toMatchObject({ design_code: code })
    expect(events().filter((e) => e === 'WhatsApp')).toHaveLength(1)
    expect(plausible).toHaveBeenCalledWith('Design saved', { props: { how: 'whatsapp' } })
    expect(events().filter((e) => e === 'Design saved')).toHaveLength(1)
  })

  it('counts a custom shape once', async () => {
    render(<PoolDesigner whatsapp="254714855296" />)
    fireEvent.click(screen.getByLabelText(/Draw your own shape/))
    await waitFor(() => screen.getByRole('group', { name: /Your pool shape/ }))
    expect(events()).toEqual(['Custom shape'])
  })

  it('a new design gets a new code', () => {
    render(<PoolDesigner whatsapp="254714855296" />)
    const href = () => screen.getByRole('link', { name: 'Send my design on WhatsApp' }).getAttribute('href')
    const before = href()
    fireEvent.click(screen.getByLabelText('Infinity edge'))
    expect(href()).not.toBe(before)
  })
})

describe('share picture', () => {
  const file = new File(['x'], 'my-spbk-pool.jpg', { type: 'image/jpeg' })
  const clicks = () => {
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:x'), revokeObjectURL: vi.fn() })
    return click
  }

  it('downloads where files can’t be shared', async () => {
    const click = clicks()
    expect(await sharePicture(file, 't', {})).toBe('downloaded')
    expect(await sharePicture(file, 't', { share: vi.fn(), canShare: () => false })).toBe('downloaded')
    expect(click).toHaveBeenCalledTimes(2)
    click.mockRestore()
  })

  it('shares the file where it can, downloads if refused, and stops if cancelled', async () => {
    const click = clicks()
    const ok = vi.fn(() => Promise.resolve())
    expect(await sharePicture(file, 't', { share: ok, canShare: () => true })).toBe('shared')
    expect(ok).toHaveBeenCalledWith({ files: [file], title: 'My pool design', text: 't' })
    const refused = vi.fn(() => Promise.reject(new DOMException('late', 'NotAllowedError')))
    expect(await sharePicture(file, 't', { share: refused, canShare: () => true })).toBe('downloaded')
    const closed = vi.fn(() => Promise.reject(new DOMException('closed', 'AbortError')))
    expect(await sharePicture(file, 't', { share: closed, canShare: () => true })).toBe('cancelled')
    expect(click).toHaveBeenCalledTimes(1)
    click.mockRestore()
  })

  it('writes the phone number the Kenyan way', () => {
    expect(localPhone('254714855296')).toBe('0714 855 296')
    expect(localPhone('447700900123')).toBe('447700900123')
  })
})

describe('Download PDF', () => {
  it('prints on the button, and once on load when the page asks', () => {
    const print = vi.fn()
    document.body.innerHTML = '<button data-print>Download PDF</button>'
    bindPrint(document, { print, plausible })
    fireEvent.click(screen.getByRole('button', { name: 'Download PDF' }))
    expect(print).toHaveBeenCalledTimes(1)
    expect(plausible).toHaveBeenCalledWith('PDF')
    const doc = document.implementation.createHTMLDocument('x')
    doc.head.innerHTML = '<meta name="spbk-print" content="1">'
    const print2 = vi.fn()
    bindPrint(doc, { print: print2 })
    expect(print2).toHaveBeenCalledTimes(1)
  })
})
