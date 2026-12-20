import { useEffect, useRef, useState, type PointerEvent } from 'react'
import type { Design } from '../../lib/designer'
import { TURNS, VIEWS, type CameraView } from '../../lib/pool3d/camera'
import { createPoolScene, type Label, type PoolScene, type Spot } from '../../lib/pool3d/scene'

export interface Pool3DProps {
  design: Design
  /** WebGL failed to start, or the phone took the context away: the designer goes back to the plan. */
  onFail: () => void
  /** The first picture is drawn. */
  onReady?: () => void
}

const LABEL_PAD = 6
const TURN_STEP = 20
/** Degrees of turn per pixel dragged. */
const DRAG_RATE = 0.4

/** The 3D view. Its own chunk (with Three.js): the designer loads it with import() after the 3D tap.
 *  The canvas is hidden from screen readers; the figure around it carries the description. */
export function Pool3D({ design, onFail, onReady }: Pool3DProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const labelsRef = useRef<HTMLDivElement>(null)
  const sceneRef = useRef<PoolScene | null>(null)
  const designRef = useRef(design)
  designRef.current = design
  const failRef = useRef(onFail)
  failRef.current = onFail
  const shownRef = useRef<Design | null>(null)
  const [view, setView] = useState<CameraView>('corner')
  const [spot, setSpot] = useState<Spot['id'] | null>(null)
  const [spotList, setSpotList] = useState<Spot[]>([])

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
    scene.onLabels((labels) => placeLabels(labelsRef.current, labels, canvas.clientWidth, canvas.clientHeight))
    scene.resize(canvas.clientWidth, canvas.clientHeight)
    scene.update(designRef.current)
    shownRef.current = designRef.current
    setSpotList(scene.spots())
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
    const scene = sceneRef.current
    if (!scene || shownRef.current === design) return
    scene.update(design)
    shownRef.current = design
    const list = scene.spots()
    setSpotList(list)
    if (spot && !list.some((s) => s.id === spot)) setSpot(null)
  }, [design])

  const pickView = (v: CameraView) => {
    setView(v)
    setSpot(null)
    sceneRef.current?.setView(v)
  }
  const pickSpot = (id: Spot['id']) => {
    setSpot(id)
    sceneRef.current?.goTo(id)
  }
  const canTurn = TURNS[view] && !spot

  // Sideways drag turns the pool. touch-action: pan-y leaves up-and-down to the page, so a vertical
  // swipe still scrolls (the browser cancels the pointer when it takes over).
  const drag = useRef<{ id: number; x: number; t: number; v: number } | null>(null)
  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (!canTurn) return
    drag.current = { id: e.pointerId, x: e.clientX, t: e.timeStamp, v: 0 }
    ;e.currentTarget.setPointerCapture?.(e.pointerId)
  }
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current
    if (!d || d.id !== e.pointerId) return
    const dx = e.clientX - d.x
    const dt = Math.max(1, e.timeStamp - d.t)
    // Degrees per 16 ms frame, for the coast after letting go.
    d.v = ((-dx * DRAG_RATE) / dt) * 16
    d.x = e.clientX
    d.t = e.timeStamp
    sceneRef.current?.turn(-dx * DRAG_RATE)
  }
  const onPointerUp = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current
    if (!d || d.id !== e.pointerId) return
    drag.current = null
    if (e.type === 'pointerup' && e.timeStamp - d.t < 80) sceneRef.current?.fling(d.v)
  }

  const btn = 'min-h-11 rounded-xl border-[1.5px] px-1 text-[13px] leading-tight font-semibold whitespace-nowrap text-mist'
  return (
    <div>
      <div
        className="relative touch-pan-y select-none"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        data-turnable={canTurn ? '' : undefined}
      >
        <canvas ref={canvasRef} aria-hidden="true" data-pool3d className="block aspect-[16/10] h-auto w-full rounded-2xl" />
        {/* Metre labels: HTML over the canvas, so they stay readable at any size; placed every frame. */}
        <div ref={labelsRef} aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
          {(['length', 'width', 'person'] as const).map((id) => (
            <span
              key={id}
              data-label={id}
              hidden
              className="absolute top-0 left-0 rounded-full bg-navy/85 px-2 py-0.5 font-mono text-xs whitespace-nowrap text-aqua md:text-sm"
            />
          ))}
        </div>
      </div>

      <div role="group" aria-label="Camera" className="mt-3 grid grid-cols-4 gap-1.5">
        {VIEWS.map((v) => (
          <button
            key={v.id}
            type="button"
            aria-pressed={view === v.id && !spot}
            onClick={() => pickView(v.id)}
            className={`${btn} ${view === v.id && !spot ? 'border-aqua bg-aqua/15' : 'border-white/20'}`}
          >
            {v.label}
          </button>
        ))}
      </div>

      {canTurn && (
        <div className="mt-2 flex items-center gap-2 text-[13px] text-mist">
          <button type="button" aria-label="Turn left" onClick={() => sceneRef.current?.turn(-TURN_STEP)} className={`${btn} min-w-11 border-white/20`}>
            <span aria-hidden="true">⟲</span>
          </button>
          <span className="flex-1 text-center">Drag sideways to turn</span>
          <button type="button" aria-label="Turn right" onClick={() => sceneRef.current?.turn(TURN_STEP)} className={`${btn} min-w-11 border-white/20`}>
            <span aria-hidden="true">⟳</span>
          </button>
        </div>
      )}

      <div role="group" aria-label="Stand here" className="mt-2 flex flex-wrap items-center gap-1.5">
        <span className="mr-1 text-[13px] text-mist">Stand here:</span>
        {spotList.map((s) => (
          <button
            key={s.id}
            type="button"
            aria-pressed={spot === s.id}
            onClick={() => pickSpot(s.id)}
            className={`min-h-9 rounded-full border-[1.5px] px-3 text-[13px] font-semibold text-mist ${spot === s.id ? 'border-aqua bg-aqua/15' : 'border-white/20'}`}
          >
            {s.label}
          </button>
        ))}
      </div>
    </div>
  )
}

/** Moves the label spans to where the scene says, kept inside the frame. DOM writes, no re-render. */
function placeLabels(layer: HTMLDivElement | null, labels: Label[], w: number, h: number) {
  if (!layer) return
  for (const l of labels) {
    const el = layer.querySelector<HTMLElement>(`[data-label="${l.id}"]`)
    if (!el) continue
    el.textContent = l.text
    el.hidden = !l.visible
    if (!l.visible) continue
    const bw = el.offsetWidth, bh = el.offsetHeight
    const x = Math.min(Math.max(l.x - bw / 2, LABEL_PAD), w - bw - LABEL_PAD)
    const y = Math.min(Math.max(l.y - bh / 2, LABEL_PAD), h - bh - LABEL_PAD)
    el.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`
  }
}
