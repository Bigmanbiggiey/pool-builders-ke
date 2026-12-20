import { afterEach, describe, expect, it } from 'vitest'
import { bindCountyBand, bindProjectMorph, cardPhotoFor, MORPH_NAME } from '../lib/moments'

afterEach(() => {
  document.body.innerHTML = ''
})

describe('county marquee pause', () => {
  it('toggles a lasting pause and says so', () => {
    document.body.innerHTML =
      '<div data-county-band><button data-county-pause aria-pressed="false"><span class="sr-only">Pause</span></button></div>'
    bindCountyBand()
    const band = document.querySelector<HTMLElement>('[data-county-band]')!
    const button = band.querySelector('button')!
    button.click()
    expect(button.getAttribute('aria-pressed')).toBe('true')
    expect(band.hasAttribute('data-paused')).toBe(true)
    button.click()
    expect(button.getAttribute('aria-pressed')).toBe('false')
    expect(band.hasAttribute('data-paused')).toBe(false)
  })
})

const CARDS =
  '<a data-vt-photo href="/projects/karen/">K</a><a data-vt-photo href="/projects/diani/">D</a><a href="/projects/karen/">title</a>'

function names() {
  return [...document.querySelectorAll<HTMLElement>('[data-vt-photo]')].map((el) => el.style.viewTransitionName)
}

function fire(type: string, extra: Record<string, unknown>) {
  const event = Object.assign(new Event(type), extra)
  window.dispatchEvent(event)
}

describe('project photo morph', () => {
  it('finds the card photo for a project URL, absolute or relative', () => {
    document.body.innerHTML = CARDS
    expect(cardPhotoFor('http://localhost:8000/projects/diani/')?.textContent).toBe('D')
    expect(cardPhotoFor('/projects/karen/?x=1')?.textContent).toBe('K')
    expect(cardPhotoFor('/projects/other/')).toBeNull()
    expect(cardPhotoFor(undefined)).toBeNull()
  })

  it('names only the tapped card, and only when a transition runs', () => {
    document.body.innerHTML = CARDS
    bindProjectMorph()
    fire('pageswap', { viewTransition: null, activation: { entry: { url: 'http://x/projects/diani/' } } })
    expect(names()).toEqual(['', ''])
    fire('pageswap', { viewTransition: { finished: Promise.resolve() }, activation: { entry: { url: 'http://x/projects/diani/' } } })
    expect(names()).toEqual(['', MORPH_NAME])
    // a later navigation (page restored from the back/forward cache) never leaves two names
    fire('pageswap', { viewTransition: { finished: Promise.resolve() }, activation: { entry: { url: 'http://x/projects/karen/' } } })
    expect(names()).toEqual([MORPH_NAME, ''])
  })

  it('names the card coming back from a project, then clears it', async () => {
    document.body.innerHTML = CARDS
    let finish!: () => void
    const finished = new Promise<void>((resolve) => (finish = resolve))
    Object.defineProperty(window, 'navigation', {
      value: { activation: { from: { url: 'http://x/projects/karen/' } } },
      configurable: true,
    })
    bindProjectMorph()
    fire('pagereveal', { viewTransition: { finished } })
    expect(names()).toEqual([MORPH_NAME, ''])
    finish()
    await finished
    await Promise.resolve()
    expect(names()).toEqual(['', ''])
  })
})
