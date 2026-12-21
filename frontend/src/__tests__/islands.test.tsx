import { fireEvent, render, screen, waitFor } from '@testing-library/preact'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { BuildStages } from '../islands/BuildStages'
import { PoolDesigner } from '../islands/PoolDesigner'

afterEach(() => {
  vi.restoreAllMocks()
  window.history.replaceState(null, '', '/')
})

const sentText = () =>
  decodeURIComponent(screen.getByRole('link', { name: 'Send my design on WhatsApp' }).getAttribute('href')!.split('text=')[1])

const beaconBody = async (beacon: ReturnType<typeof vi.fn>) => JSON.parse(await (beacon.mock.calls[0][1] as Blob).text())

describe('PoolDesigner', () => {
  it('rewrites the WhatsApp message and link as choices change', () => {
    render(<PoolDesigner whatsapp="254714855296" />)
    fireEvent.click(screen.getByLabelText('L-shape'))
    fireEvent.click(screen.getByLabelText(/Large/))
    fireEvent.click(screen.getByLabelText(/Jacuzzi/))
    fireEvent.change(screen.getByLabelText('Where is the site?'), { target: { value: 'Nanyuki' } })

    const send = screen.getByRole('link', { name: 'Send my design on WhatsApp' })
    const text = decodeURIComponent(send.getAttribute('href')!.split('text=')[1])
    expect(text).toContain('Shape: L-shape')
    expect(text).toContain('Size: Large, about 10 × 5 m')
    expect(text).toContain('Extras: Jacuzzi, Steps, Deck')
    expect(text).toContain('Location: Nanyuki')
    expect(screen.getByRole('img').getAttribute('aria-label')).toBe('Plan view: L-shape pool, about 10 × 5 m, with Jacuzzi, Steps, Deck.')
  })

  it('logs the lead when the visitor sends', () => {
    const beacon = vi.fn(() => true)
    Object.defineProperty(navigator, 'sendBeacon', { value: beacon, configurable: true })
    render(<PoolDesigner whatsapp="254714855296" />)
    fireEvent.click(screen.getByRole('link', { name: 'Send my design on WhatsApp' }))
    expect(beacon).toHaveBeenCalledWith('/api/leads/', expect.any(Blob))
  })
})

describe('BuildStages', () => {
  const stages = ['Design & site visit', 'Excavation', 'Fill & handover'].map((title, i) => ({
    n: i + 1, title, description: `${title} text`, duration: '',
  }))

  it('starts on the finished pool and steps through with the buttons', () => {
    render(<BuildStages stages={stages} />)
    expect(screen.getByRole('img').getAttribute('aria-label')).toContain('stage 3: Fill & handover')
    fireEvent.click(screen.getByRole('button', { name: 'Back to the first stage' }))
    expect(screen.getByRole('img').getAttribute('aria-label')).toContain('stage 1: Design & site visit')
    fireEvent.click(screen.getByRole('button', { name: 'Next stage' }))
    expect(screen.getByRole('button', { name: /Excavation/ }).getAttribute('aria-current')).toBe('step')
  })
})

describe('PoolDesigner drawing', () => {
  it('labels the plan with the picked size in metres, as readable HTML text', () => {
    const { container } = render(<PoolDesigner whatsapp="254714855296" />)
    fireEvent.click(screen.getByLabelText(/Large/))
    expect(container.querySelector('[data-dim="length"]')?.textContent).toBe('10 m')
    expect(container.querySelector('[data-dim="width"]')?.textContent).toBe('5 m')
    expect(container.querySelector('svg text')).toBeNull()
  })

  it('draws the picked extras as sized shapes', () => {
    const { container } = render(<PoolDesigner whatsapp="254714855296" />)
    // default: steps + deck → 1 deck rect + 3 step rects, all with real width/height
    const rects = [...container.querySelectorAll('figure svg rect')]
    expect(rects).toHaveLength(4)
    for (const r of rects) {
      expect(Number(r.getAttribute('width'))).toBeGreaterThan(0)
      expect(Number(r.getAttribute('height'))).toBeGreaterThan(0)
    }
  })
})

describe('PoolDesigner exact metres', () => {
  it('steps the size, shows "Custom" and sends the metres to WhatsApp and the lead', async () => {
    const beacon = vi.fn(() => true)
    Object.defineProperty(navigator, 'sendBeacon', { value: beacon, configurable: true })
    const { container } = render(<PoolDesigner whatsapp="254714855296" />)
    fireEvent.click(screen.getByRole('button', { name: 'Longer' }))
    fireEvent.click(screen.getByRole('button', { name: 'Longer' }))
    fireEvent.click(screen.getByRole('button', { name: 'Longer' }))

    expect(container.querySelector('[data-stepper="length"]')?.textContent).toBe('9.5 m')
    expect(container.querySelector('[data-dim="length"]')?.textContent).toBe('9.5 m')
    expect(container.querySelector('[data-size-chip]')?.textContent).toContain('Custom · about 9.5 × 4 m')
    expect((screen.getByLabelText(/Family/) as HTMLInputElement).checked).toBe(false)
    expect(screen.getByText('Length 9.5 m, width 4 m')).toBeTruthy() // live readout
    expect(sentText()).toContain('Size: Custom, about 9.5 × 4 m')

    fireEvent.click(screen.getByRole('link', { name: 'Send my design on WhatsApp' }))
    const body = await beaconBody(beacon)
    expect(body.size).toBe('Custom (9.5 × 4 m)')
    expect(body.page_url).toBe('/')
  })

  it('stops at the limits without losing focus', () => {
    render(<PoolDesigner whatsapp="254714855296" />)
    const wider = screen.getByRole('button', { name: 'Wider' })
    for (let i = 0; i < 12; i++) fireEvent.click(wider) // 4 m → capped at the 8 m length
    expect(sentText()).toContain('about 8 × 8 m')
    expect(wider.getAttribute('aria-disabled')).toBe('true')
    expect(wider.hasAttribute('disabled')).toBe(false)
  })

  it('a preset sets both metres again', () => {
    render(<PoolDesigner whatsapp="254714855296" />)
    fireEvent.click(screen.getByRole('button', { name: 'Shorter' }))
    fireEvent.click(screen.getByLabelText(/Plunge/))
    expect(sentText()).toContain('Size: Plunge, about 4 × 3 m')
  })
})

describe('PoolDesigner share link', () => {
  it('opens the design from the link and marks the lead as shared', async () => {
    window.history.replaceState(null, '', '/design/?shape=l-shape&l=9.5&w=4&x=jacuzzi')
    const beacon = vi.fn(() => true)
    Object.defineProperty(navigator, 'sendBeacon', { value: beacon, configurable: true })
    render(<PoolDesigner whatsapp="254714855296" />)
    expect((screen.getByLabelText('L-shape') as HTMLInputElement).checked).toBe(true)
    expect(sentText()).toContain('Size: Custom, about 9.5 × 4 m')
    expect(sentText()).toContain('Extras: Jacuzzi')
    fireEvent.click(screen.getByRole('link', { name: 'Send my design on WhatsApp' }))
    const body = await beaconBody(beacon)
    expect(body.page_url).toBe('/design/?shared=1')
    expect(body.source).toBe('designer')
  })

  it('writes changes to the address bar, but leaves a plain visit alone', () => {
    window.history.replaceState(null, '', '/?utm_source=tiktok#e-design')
    render(<PoolDesigner whatsapp="254714855296" />)
    expect(window.location.search).toBe('?utm_source=tiktok')
    fireEvent.click(screen.getByLabelText('Freeform'))
    expect(window.location.search).toBe('?utm_source=tiktok&shape=freeform&size=family&x=steps,deck')
    expect(window.location.hash).toBe('#e-design')
  })

  it('copies the link when the share sheet is not available', async () => {
    const writeText = vi.fn(() => Promise.resolve())
    Object.defineProperty(navigator, 'share', { value: undefined, configurable: true })
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    render(<PoolDesigner whatsapp="254714855296" />)
    fireEvent.click(screen.getByLabelText('Infinity edge'))
    fireEvent.click(await screen.findByRole('button', { name: 'Share this design' }))
    await waitFor(() => expect(screen.getByRole('status').textContent).toBe('Link copied'))
    // The saved page's link (phase K), not the long designer link.
    expect(writeText).toHaveBeenCalledWith(expect.stringMatching(new RegExp(`^${window.location.origin}/d/[A-Za-z0-9]{12}/$`)))
  })

  it('uses the share sheet when there is one', async () => {
    const share = vi.fn((_data: ShareData) => Promise.resolve())
    Object.defineProperty(navigator, 'share', { value: share, configurable: true })
    render(<PoolDesigner whatsapp="254714855296" />)
    fireEvent.click(await screen.findByRole('button', { name: 'Share this design' }))
    await waitFor(() => expect(share).toHaveBeenCalled())
    expect(share.mock.calls[0][0]).toMatchObject({ text: 'A rectangle pool, about 8 × 4 m. Designed on the SPBK website.' })
    Object.defineProperty(navigator, 'share', { value: undefined, configurable: true })
  })
})
