import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { whatsappHref } from '../kit'
import {
  canStep, computePlan, describePlan, designQuery, dimsText, fitDims, INITIAL, parseDesign, poolBox, presetOf, shareTitle,
  sizeLabel, stepDims, urlWithDesign, VIEW_H, VIEW_W, type Design, type ExtraId, type ShapeId,
} from '../lib/designer'
import { buildLeadBody, hideToast, logLead, rememberUtm, storedUtm, utmParams } from '../lib/leads'
import { designerMessage, projectMessage } from '../lib/messages'

describe('messages', () => {
  it('writes the designer message line by line', () => {
    const msg = designerMessage({ shape: 'L-shape', size: 'Large', dims: '10 × 5 m', extras: ['Jacuzzi'], location: ' Diani ' })
    expect(msg.split('\n')).toEqual([
      'Hi SPBK! I designed a pool on your website.',
      'Shape: L-shape',
      'Size: Large, about 10 × 5 m',
      'Extras: Jacuzzi',
      'Location: Diani',
      'Please send me a free quote.',
    ])
  })

  it('says when no extras or location are given', () => {
    const msg = designerMessage({ shape: 'Rectangle', size: 'Family', dims: '8 × 4 m', extras: [], location: '' })
    expect(msg).toContain('Extras: none')
    expect(msg).toContain('Location: (not given yet)')
  })

  it('builds wa.me links to SPBK with the text encoded', () => {
    const href = whatsappHref('0714 855 296', projectMessage('Karen family pool'))
    expect(href.startsWith('https://wa.me/254714855296?text=')).toBe(true)
    expect(decodeURIComponent(href.split('text=')[1])).toBe('Hi SPBK! I saw Karen family pool on your website and I want a pool like it.')
  })
})

describe('designer plan', () => {
  const inBox = (x: number, y: number) => x >= 0 && x <= VIEW_W && y >= 0 && y <= VIEW_H
  const all: ExtraId[] = ['jacuzzi', 'steps', 'lights', 'deck']
  const shapes: ShapeId[] = ['rectangle', 'l-shape', 'freeform', 'infinity']

  it.each([[4, 3], [8, 4], [10, 5], [2, 2], [25, 2], [25, 12], [12, 12], [9.5, 4]])('keeps every part inside the plan at %s × %s m', (len, wid) => {
    for (const shape of shapes) {
      const p = computePlan({ shape, len, wid, extras: all })
      expect(inBox(p.x, p.y) && inBox(p.x + p.w, p.y + p.h)).toBe(true)
      const d = p.deck!
      expect(inBox(d.x, d.y) && inBox(d.x + d.w, d.y + d.h)).toBe(true)
      const j = p.jacuzzi!
      expect(inBox(j.cx - j.r, j.cy - j.r) && inBox(j.cx + j.r, j.cy + j.r)).toBe(true)
      for (const st of p.steps) expect(st.y).toBeGreaterThanOrEqual(p.y) // steps stay inside the pool
      // width dimension label sits right of the pool and must fit too
      expect(p.x + p.w + 16 + 8).toBeLessThanOrEqual(VIEW_W)
      expect(p.y + p.h + 9 + 6).toBeLessThanOrEqual(VIEW_H)
    }
  })

  it('draws presets to one scale, so a plunge pool looks smaller than a large one', () => {
    const plunge = poolBox(4, 3), family = poolBox(8, 4), large = poolBox(10, 5)
    expect(plunge.w / plunge.h).toBeCloseTo(4 / 3)
    expect(family.w / family.h).toBeCloseTo(2)
    expect(plunge.w).toBeLessThan(family.w)
    expect(family.w).toBeLessThan(large.w)
  })

  it('only draws what was picked', () => {
    const p = computePlan({ shape: 'freeform', len: 4, wid: 3, extras: ['steps'] })
    expect(p.deck).toBeNull()
    expect(p.jacuzzi).toBeNull()
    expect(p.steps).toHaveLength(0) // no steps drawn on a freeform pool
    expect(p.infinityEdge).toBeNull()
    expect(computePlan({ ...INITIAL, shape: 'infinity' }).infinityEdge).not.toBeNull()
  })

  it('describes the plan for screen readers', () => {
    expect(describePlan(INITIAL)).toBe('Plan view: Rectangle pool, about 8 × 4 m, with Steps, Deck.')
  })
})

describe('exact metres', () => {
  it('steps by half a metre inside the limits, width never past length', () => {
    let d: Design = { ...INITIAL } // 8 × 4
    d = stepDims(d, 'len', 0.5)
    expect([d.len, d.wid]).toEqual([8.5, 4])
    expect(sizeLabel(d)).toBe('Custom')
    expect(dimsText(d)).toBe('8.5 × 4 m')
    d = stepDims({ ...d, len: 4, wid: 4 }, 'len', -0.5) // shorter than the width takes the width down
    expect([d.len, d.wid]).toEqual([3.5, 3.5])
    expect(canStep({ ...d, len: 4, wid: 4 }, 'wid', 0.5)).toBe(false)
    expect(canStep({ ...d, len: 25, wid: 4 }, 'len', 0.5)).toBe(false)
    expect(canStep({ ...d, len: 2, wid: 2 }, 'len', -0.5)).toBe(false)
    expect(canStep({ ...d, len: 20, wid: 12 }, 'wid', 0.5)).toBe(false)
  })

  it('names the preset when the metres match one', () => {
    expect(presetOf({ len: 10, wid: 5 })).toBe('large')
    expect(sizeLabel({ ...INITIAL, len: 4, wid: 3 })).toBe('Plunge')
    expect(fitDims(30, 20)).toEqual({ len: 25, wid: 12 })
    expect(fitDims(9.3, 4.2)).toEqual({ len: 9.5, wid: 4 })
  })
})

describe('share link', () => {
  it('round-trips a preset and a custom design', () => {
    const lshape: Design = { shape: 'l-shape', len: 8, wid: 4, extras: ['jacuzzi', 'deck'] }
    expect(designQuery(lshape)).toBe('shape=l-shape&size=family&x=jacuzzi,deck')
    expect(parseDesign(`?${designQuery(lshape)}`)).toEqual({ design: lshape, shared: true })
    const custom: Design = { shape: 'infinity', len: 9.5, wid: 4, extras: [] }
    expect(designQuery(custom)).toBe('shape=infinity&l=9.5&w=4&x=')
    expect(parseDesign(`?${designQuery(custom)}`).design).toEqual(custom)
  })

  it('falls back to the defaults for unknown values', () => {
    expect(parseDesign('')).toEqual({ design: INITIAL, shared: false })
    expect(parseDesign('?shape=oval&size=huge&x=slide,lights,lights').design).toEqual({ ...INITIAL, extras: ['lights'] })
    expect(parseDesign('?l=abc&w=4').design).toEqual(INITIAL)
    expect(parseDesign('?l=40&w=30').design).toMatchObject({ len: 25, wid: 12 })
    expect(parseDesign('?utm_source=tiktok').shared).toBe(false)
  })

  it('keeps other params and the hash when it rewrites the address', () => {
    const url = urlWithDesign({ pathname: '/', search: '?utm_source=tiktok&shape=freeform', hash: '#e-design' }, INITIAL)
    expect(url).toBe('/?utm_source=tiktok&shape=rectangle&size=family&x=steps,deck#e-design')
  })

  it('titles the design for share previews', () => {
    expect(shareTitle({ shape: 'l-shape', len: 8, wid: 4, extras: [] })).toBe('An L-shape pool, about 8 × 4 m')
    expect(shareTitle({ shape: 'rectangle', len: 9.5, wid: 4, extras: [] })).toBe('A rectangle pool, about 9.5 × 4 m')
  })
})

describe('lead body', () => {
  it('adds the page path and UTM tags only', () => {
    const body = JSON.parse(buildLeadBody({ source: 'price_row', pool_type: 'Jacuzzi' }, { pathname: '/', search: '?utm_source=tiktok&x=1' }))
    expect(body).toEqual({ source: 'price_row', pool_type: 'Jacuzzi', page_url: '/', utm_source: 'tiktok' })
  })

  it('lets the designer mark a shared link in the logged page', () => {
    const body = JSON.parse(buildLeadBody({ source: 'designer', page_url: '/design/?shared=1' }, { pathname: '/design/', search: '' }))
    expect(body.page_url).toBe('/design/?shared=1')
  })

  it('ignores missing UTM tags', () => {
    expect(utmParams('')).toEqual({})
  })
})

describe('UTM tags kept for the tab', () => {
  afterEach(() => sessionStorage.clear())

  it('credits a lead on a later page to the tagged landing page', () => {
    rememberUtm('?utm_source=tiktok&utm_medium=bio')
    const body = JSON.parse(buildLeadBody({ source: 'cta' }, { pathname: '/projects/', search: '' }))
    expect(body).toMatchObject({ utm_source: 'tiktok', utm_medium: 'bio' })
  })

  it('prefers tags on the current page and lets a new tagged visit replace old ones', () => {
    rememberUtm('?utm_source=tiktok&utm_medium=bio')
    expect(JSON.parse(buildLeadBody({ source: 'cta' }, { pathname: '/', search: '?utm_source=x' })).utm_source).toBe('x')
    rememberUtm('?utm_source=x&utm_medium=bio')
    expect(storedUtm()).toEqual({ utm_source: 'x', utm_medium: 'bio' })
  })

  it('keeps nothing from an untagged visit and survives bad or blocked storage', () => {
    rememberUtm('?shape=oval')
    expect(storedUtm()).toEqual({})
    sessionStorage.setItem('spbk-utm', '{not json')
    expect(storedUtm()).toEqual({})
    sessionStorage.setItem('spbk-utm', JSON.stringify({ utm_source: 7, other: 'x', utm_campaign: 'launch' }))
    expect(storedUtm()).toEqual({ utm_campaign: 'launch' })
    const blocked = { setItem: () => { throw new Error('quota') } }
    expect(() => rememberUtm('?utm_source=tiktok', blocked)).not.toThrow()
  })
})

describe('lead link binding', () => {
  it('logs a click once even if bound twice', async () => {
    const { bindLeadLinks } = await import('../lib/leads')
    const root = document.createElement('div')
    root.innerHTML = '<a data-lead="cta" href="https://wa.me/254714855296?text=Hi">WhatsApp</a>'
    const beacon = vi.fn(() => true)
    Object.defineProperty(navigator, 'sendBeacon', { value: beacon, configurable: true })
    bindLeadLinks(root)
    bindLeadLinks(root)
    root.querySelector('a')!.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
    expect(beacon).toHaveBeenCalledTimes(1)
  })
})

describe('Opening WhatsApp toast', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    Object.defineProperty(navigator, 'sendBeacon', { value: vi.fn(() => true), configurable: true })
    document.body.innerHTML =
      '<div id="toasts" role="region" aria-label="Notifications" data-phone="0714 855 296" data-tel="254714855296"><p aria-live="polite"></p></div>'
  })
  afterEach(() => {
    hideToast()
    vi.useRealTimers()
  })

  it('shows on every WhatsApp lead with the phone number from the page', () => {
    logLead({ source: 'cta' })
    const toast = document.getElementById('wa-toast')!
    expect(toast.textContent).toContain('Opening WhatsApp…')
    expect(toast.querySelector('a')!.getAttribute('href')).toBe('tel:+254714855296')
    expect(toast.querySelector('a')!.textContent).toBe('0714 855 296')
  })

  it('replaces itself instead of stacking, and hides after 6 seconds', () => {
    logLead({ source: 'cta' })
    logLead({ source: 'sticky' })
    expect(document.querySelectorAll('.toast')).toHaveLength(1)
    vi.advanceTimersByTime(5900)
    expect(document.getElementById('wa-toast')).not.toBeNull()
    vi.advanceTimersByTime(200)
    expect(document.getElementById('wa-toast')).toBeNull()
  })

  it('closes with its button', () => {
    logLead({ source: 'cta' })
    ;(document.querySelector('#wa-toast button') as HTMLButtonElement).click()
    expect(document.getElementById('wa-toast')).toBeNull()
  })

  it('announces itself in the live region', () => {
    logLead({ source: 'cta' })
    vi.runOnlyPendingTimers() // requestAnimationFrame
    expect(document.querySelector('[aria-live]')!.textContent).toContain('Call 0714 855 296')
  })
})
