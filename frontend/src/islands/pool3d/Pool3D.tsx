import { useEffect, useRef } from 'react'
import type { Design } from '../../lib/designer'
import { createPoolScene, type PoolScene } from '../../lib/pool3d/scene'

export interface Pool3DProps {
  design: Design
  /** WebGL failed to start, or the phone took the context away: the designer goes back to the plan. */
  onFail: () => void
  /** The first picture is drawn. */
  onReady?: () => void
}

/** The 3D view. Its own chunk (with Three.js): the designer loads it with import() after the 3D tap.
 *  The canvas is hidden from screen readers; the figure around it carries the description. */
export function Pool3D({ design, onFail, onReady }: Pool3DProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const sceneRef = useRef<PoolScene | null>(null)
  const designRef = useRef(design)
  designRef.current = design
  const failRef = useRef(onFail)
  failRef.current = onFail
  const shownRef = useRef<Design | null>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    let scene: PoolScene
    try {
      scene = createPoolScene(canvas)
    } catch {
      failRef.current()
      return
    }
    sceneRef.current = scene
    scene.resize(canvas.clientWidth, canvas.clientHeight)
    scene.update(designRef.current)
    shownRef.current = designRef.current
    onReady?.()

    const ro = new ResizeObserver(() => scene.resize(canvas.clientWidth, canvas.clientHeight))
    ro.observe(canvas)
    const lost = (e: Event) => {
      e.preventDefault()
      failRef.current()
    }
    canvas.addEventListener('webglcontextlost', lost)
    return () => {
      ro.disconnect()
      canvas.removeEventListener('webglcontextlost', lost)
      sceneRef.current = null
      scene.dispose()
    }
    // Mount once; design changes go through the effect below.
  }, [])

  useEffect(() => {
    if (!sceneRef.current || shownRef.current === design) return
    sceneRef.current.update(design)
    shownRef.current = design
  }, [design])

  return <canvas ref={canvasRef} aria-hidden="true" data-pool3d className="block aspect-[16/10] h-auto w-full rounded-2xl" />
}
