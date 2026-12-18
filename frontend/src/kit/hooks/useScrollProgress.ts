import { useEffect, useRef, type RefObject } from 'react'

/**
 * - sticky: 0 when the element's top reaches the top of the viewport, 1 when its bottom
 *   reaches the bottom. Use for tall sections with a `position: sticky` stage inside.
 * - pass:   0 when the element's top crosses the middle of the viewport, 1 when its
 *   bottom does. Use for normal-flow content such as timelines.
 * - reveal: 0 as soon as the element's top enters near the bottom of the viewport, 1 when its
 *   bottom reaches 40% from the top. Use for content that should finish animating while it is
 *   still comfortably in view, such as text reveals.
 */
export type ProgressMode = 'sticky' | 'pass' | 'reveal'

const clamp01 = (n: number) => (n <= 0 ? 0 : n > 1 ? 1 : n)

export function measureProgress(
  rect: { top: number; height: number },
  viewportHeight: number,
  mode: ProgressMode,
): number {
  if (mode === 'sticky') {
    const scrollable = rect.height - viewportHeight
    return scrollable <= 0 ? 0 : clamp01(-rect.top / scrollable)
  }
  if (mode === 'reveal') {
    return clamp01((viewportHeight * 0.9 - rect.top) / (rect.height + viewportHeight * 0.5))
  }
  return rect.height <= 0 ? 0 : clamp01((viewportHeight / 2 - rect.top) / rect.height)
}

/**
 * Calls `onProgress` (0..1) as the element scrolls, at most once per animation frame.
 * Uses the browser's native scroll — it never takes over or smooths the user's scrolling.
 * The callback runs outside React rendering; write to refs/CSS variables, not state.
 */
export function useScrollProgress(
  ref: RefObject<HTMLElement | null>,
  onProgress: (progress: number) => void,
  { mode = 'sticky', enabled = true }: { mode?: ProgressMode; enabled?: boolean } = {},
) {
  const callback = useRef(onProgress)
  useEffect(() => {
    callback.current = onProgress
  })

  useEffect(() => {
    const el = ref.current
    if (!el || !enabled) return

    let frame = 0
    let last = -1
    const update = () => {
      frame = 0
      const p = measureProgress(el.getBoundingClientRect(), window.innerHeight, mode)
      if (p !== last) {
        last = p
        callback.current(p)
      }
    }
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update)
    }

    update()
    window.addEventListener('scroll', schedule, { passive: true })
    window.addEventListener('resize', schedule)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('scroll', schedule)
      window.removeEventListener('resize', schedule)
    }
  }, [ref, mode, enabled])
}
