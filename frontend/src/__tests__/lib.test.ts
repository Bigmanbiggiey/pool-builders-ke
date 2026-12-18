import { describe, expect, it, vi } from 'vitest'
import { whatsappHref } from '../kit'
import { computePlan, describePlan, INITIAL, VIEW_H, VIEW_W } from '../lib/designer'
import { buildLeadBody, utmParams } from '../lib/leads'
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

  it.each(['plunge', 'family', 'large'])('keeps every part inside the plan at %s size', (size) => {
    for (const shape of ['rectangle', 'l-shape', 'freeform', 'infinity']) {
      const p = computePlan({ shape: [shape], size: [size], extras: ['jacuzzi', 'steps', 'lights', 'deck'] })
      expect(inBox(p.x, p.y) && inBox(p.x + p.w, p.y + p.h)).toBe(true)
      const d = p.deck!
      expect(inBox(d.x, d.y) && inBox(d.x + d.w, d.y + d.h)).toBe(true)
      const j = p.jacuzzi!
      expect(inBox(j.cx - j.r, j.cy - j.r) && inBox(j.cx + j.r, j.cy + j.r)).toBe(true)
      // width dimension label sits right of the pool and must fit too
      expect(p.x + p.w + 16 + 8).toBeLessThanOrEqual(VIEW_W)
      expect(p.y + p.h + 9 + 6).toBeLessThanOrEqual(VIEW_H)
    }
  })

  it('only draws what was picked', () => {
    const p = computePlan({ shape: ['freeform'], size: ['plunge'], extras: ['steps'] })
    expect(p.deck).toBeNull()
    expect(p.jacuzzi).toBeNull()
    expect(p.steps).toHaveLength(0) // no steps drawn on a freeform pool
    expect(p.infinityEdge).toBeNull()
    expect(computePlan({ shape: ['infinity'], size: ['family'], extras: [] }).infinityEdge).not.toBeNull()
  })

  it('describes the plan for screen readers', () => {
    expect(describePlan(computePlan(INITIAL))).toBe('Plan view: Rectangle pool, about 8 × 4 m, with Steps, Deck.')
  })
})

describe('lead body', () => {
  it('adds the page path and UTM tags only', () => {
    const body = JSON.parse(buildLeadBody({ source: 'price_row', pool_type: 'Jacuzzi' }, { pathname: '/', search: '?utm_source=tiktok&x=1' }))
    expect(body).toEqual({ source: 'price_row', pool_type: 'Jacuzzi', page_url: '/', utm_source: 'tiktok' })
  })

  it('ignores missing UTM tags', () => {
    expect(utmParams('')).toEqual({})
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
