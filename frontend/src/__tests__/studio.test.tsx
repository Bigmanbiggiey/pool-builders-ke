import { fireEvent, render, screen, waitFor } from '@testing-library/preact'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { PhotoUploader } from '../islands/PhotoUploader'
import { fitWithin, formatBytes } from '../lib/shrink'
import { bindStudioHelpers, formatKes } from '../lib/studio'

afterEach(() => vi.restoreAllMocks())

describe('photo shrinking maths', () => {
  it('fits the long side within the limit and never enlarges', () => {
    expect(fitWithin(4032, 3024, 2400)).toEqual({ width: 2400, height: 1800 })
    expect(fitWithin(3024, 4032, 2400)).toEqual({ width: 1800, height: 2400 })
    expect(fitWithin(800, 600, 2400)).toEqual({ width: 800, height: 600 })
  })
  it('formats sizes for the progress line', () => {
    expect(formatBytes(4.8 * 1024 * 1024)).toBe('4.8 MB')
    expect(formatBytes(410 * 1024)).toBe('410 KB')
  })
})

describe('KSh input', () => {
  it('adds thousands separators and ignores letters', () => {
    expect(formatKes('KSh 2500000')).toBe('2,500,000')
    expect(formatKes('')).toBe('')
  })
  it('formats while typing', () => {
    document.body.innerHTML = '<input data-kes>'
    bindStudioHelpers(document)
    const input = document.querySelector('input')!
    input.value = '1500000'
    input.dispatchEvent(new Event('input'))
    expect(input.value).toBe('1,500,000')
  })
})

describe('password toggle', () => {
  it('shows the button, reveals and hides the password, and hides it again on submit', () => {
    document.body.innerHTML =
      '<form><input id="pw" type="password"><button type="button" data-reveal="pw" aria-pressed="false" hidden></button></form>'
    bindStudioHelpers(document)
    const input = document.querySelector('input')!
    const btn = document.querySelector('button')!
    expect(btn.hidden).toBe(false)
    btn.click()
    expect(input.type).toBe('text')
    expect(btn.getAttribute('aria-pressed')).toBe('true')
    btn.click()
    expect(input.type).toBe('password')
    btn.click()
    document.querySelector('form')!.dispatchEvent(new Event('submit'))
    expect(input.type).toBe('password')
    expect(btn.getAttribute('aria-pressed')).toBe('false')
  })
  it('stays hidden when its field is missing', () => {
    document.body.innerHTML = '<button type="button" data-reveal="nope" hidden></button>'
    bindStudioHelpers(document)
    expect(document.querySelector('button')!.hidden).toBe(true)
  })
})

describe('PhotoUploader', () => {
  it('offers camera and gallery, uploads and shows the result', async () => {
    // jsdom can't decode images: the original file is uploaded (as on phones that can't shrink).
    const sent: FormData[] = []
    class FakeXHR {
      upload = { onprogress: null as ((e: ProgressEvent) => void) | null }
      status = 201
      responseText = '{"saved":1,"errors":[]}'
      onload: (() => void) | null = null
      onerror: (() => void) | null = null
      headers: Record<string, string> = {}
      open() {}
      setRequestHeader(k: string, v: string) { this.headers[k] = v }
      send(body: FormData) { sent.push(body); setTimeout(() => this.onload?.(), 0) }
    }
    vi.stubGlobal('XMLHttpRequest', FakeXHR)
    vi.stubGlobal('createImageBitmap', () => Promise.reject(new Error('no decoder')))
    const reload = vi.fn()
    Object.defineProperty(window, 'location', { value: { ...window.location, reload }, configurable: true })

    render(<PhotoUploader uploadUrl="/studio/projects/1/photos/upload/" maxSide={2400} maxMb={15} />)
    expect(screen.getByLabelText(/Take photo/).getAttribute('capture')).toBe('environment')
    const gallery = screen.getByLabelText(/From gallery/) as HTMLInputElement
    const file = new File([new Uint8Array(2048)], 'pool.jpg', { type: 'image/jpeg' })
    fireEvent.change(gallery, { target: { files: [file] } })

    await waitFor(() => expect(screen.getByText('1 of 1 uploaded')).toBeTruthy())
    expect(sent).toHaveLength(1)
    expect((sent[0].get('photo') as File).name).toMatch(/^photo-\d+\.jpg$/)
    await waitFor(() => expect(reload).toHaveBeenCalled(), { timeout: 1500 })
  })
})
