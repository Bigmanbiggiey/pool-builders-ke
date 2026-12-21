import { fireEvent, render, screen, waitFor } from '@testing-library/preact'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { PoolDesigner } from '../islands/PoolDesigner'

afterEach(() => {
  vi.unstubAllGlobals()
  document.documentElement.classList.remove('designer-open')
  window.history.replaceState(null, '', '/')
})

/** A phone: below the wide layout. */
const asPhone = () => vi.stubGlobal('matchMedia', (q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} }))

describe('designer steps', () => {
  it('moves through the five steps with Next and Back, ticking the ones done', () => {
    render(<PoolDesigner whatsapp="254714855296" />)
    const tab = (name: string) => screen.getByRole('button', { name })
    expect(tab('Shape').getAttribute('aria-current')).toBe('step')
    expect(screen.getByRole('region', { name: 'Shape' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Back/ })).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Next: Size' }))
    fireEvent.click(screen.getByRole('button', { name: 'Next: Extras' }))
    expect(tab('Extras').getAttribute('aria-current')).toBe('step')
    expect(tab('Shape').textContent).toContain('✓')
    expect(tab('Finishes').textContent).toContain('4')

    fireEvent.click(screen.getByRole('button', { name: /Back/ }))
    expect(tab('Size').getAttribute('aria-current')).toBe('step')
    expect(tab('Extras').textContent).toContain('✓') // seen, so still ticked
    // The last step sends instead of going on.
    fireEvent.click(tab('Send'))
    expect(screen.queryByRole('button', { name: /^Next/ })).toBeNull()
    expect(screen.getByRole('link', { name: 'Send my design on WhatsApp' })).toBeTruthy()
  })
})

describe('designer on a phone', () => {
  it('opens full screen from the card, and the close button or Back closes it', async () => {
    asPhone()
    render(<PoolDesigner whatsapp="254714855296" />)
    expect(screen.queryByRole('dialog')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Start designing' }))
    expect(screen.getByRole('dialog', { name: 'Draw your pool' })).toBeTruthy()
    await waitFor(() => expect(document.documentElement.classList.contains('designer-open')).toBe(true))
    expect(window.history.state?.designer).toBe(true)

    fireEvent.click(screen.getByRole('button', { name: 'Close the designer' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    await waitFor(() => expect(document.documentElement.classList.contains('designer-open')).toBe(false))
    // Back on the page, with the card.
    expect(screen.getByRole('button', { name: 'Start designing' })).toBeTruthy()
  })

  it('opens from a "Design your pool" link, and straight away on /design/', () => {
    asPhone()
    const link = document.body.appendChild(Object.assign(document.createElement('a'), { href: '#e-design', textContent: 'Design your pool' }))
    const first = render(<PoolDesigner whatsapp="254714855296" />)
    fireEvent.click(link)
    expect(screen.getByRole('dialog')).toBeTruthy()
    first.unmount()
    link.remove()

    window.history.replaceState(null, '', '/design/')
    render(<PoolDesigner whatsapp="254714855296" />)
    expect(screen.getByRole('dialog')).toBeTruthy()
  })

  it('stays in the page on a wide screen', () => {
    vi.stubGlobal('matchMedia', (q: string) => ({ matches: true, media: q, addEventListener() {}, removeEventListener() {} }))
    window.history.replaceState(null, '', '/design/')
    render(<PoolDesigner whatsapp="254714855296" />)
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})
