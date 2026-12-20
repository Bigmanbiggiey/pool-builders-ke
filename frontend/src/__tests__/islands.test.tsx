import { fireEvent, render, screen } from '@testing-library/preact'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { BuildStages } from '../islands/BuildStages'
import { PoolDesigner } from '../islands/PoolDesigner'

afterEach(() => vi.restoreAllMocks())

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
    const rects = [...container.querySelectorAll('svg rect')]
    expect(rects).toHaveLength(4)
    for (const r of rects) {
      expect(Number(r.getAttribute('width'))).toBeGreaterThan(0)
      expect(Number(r.getAttribute('height'))).toBeGreaterThan(0)
    }
  })
})
