// jsdom lacks a few browser APIs the kit relies on; stub them for component tests.
import { afterEach } from 'vitest'
import { cleanup } from '@testing-library/preact'

afterEach(cleanup)

window.matchMedia ??= ((query: string) => ({
  matches: false,
  media: query,
  onchange: null,
  addEventListener: () => {},
  removeEventListener: () => {},
  addListener: () => {},
  removeListener: () => {},
  dispatchEvent: () => false,
})) as typeof window.matchMedia

class NoopObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
  takeRecords() {
    return []
  }
}
window.IntersectionObserver ??= NoopObserver as unknown as typeof IntersectionObserver
window.ResizeObserver ??= NoopObserver as unknown as typeof ResizeObserver

// Web Animations API: return an inert Animation-like object.
Element.prototype.animate ??= function () {
  return {
    cancel() {},
    pause() {},
    play() {},
    playbackRate: 1,
    finished: Promise.resolve(),
  } as unknown as Animation
}

// Canvas: jsdom has no 2D context. Components treat a null context as "nothing to draw".
HTMLCanvasElement.prototype.getContext = (() => null) as typeof HTMLCanvasElement.prototype.getContext
