import { useEffect, useRef, useState, type PointerEvent } from 'react'
import type { Design } from '../../lib/designer'
import type { ResolvedMaterials } from '../../lib/materials'
import { TURNS, VIEWS, type CameraView } from '../../lib/pool3d/camera'
import { track } from '../../lib/leads'
import { createPoolScene, type Label, type PoolScene, type Spot } from '../../lib/pool3d/scene'
import { nearestTime, TIMES } from '../../lib/pool3d/sky'

/** Something the material studio wants shown: a look (a slow turn to show it off; night for a
 *  dusk look when the pool has lights), or the water's edge close up (tile and coping). */
export interface Pool3DFocus {
  n: number
  kind: 'look' | 'edge' | 'surface'
  dusk?: boolean
}

export interface Pool3DProps {
  design: Design
  materials?: ResolvedMaterials | null
  focus?: Pool3DFocus
  /** WebGL failed to start, or the phone took the context away: the designer goes back to the plan. */
  onFail: () => void
  /** The first picture is drawn. */
  onReady?: () => void
  /** Photo mode for the designer's share picture and saved page: given once the scene runs, null when it stops. */
  onPhoto?: (take: ((width: number) => Promise<Blob | null>) | null) => void
  /** The designer's preview: camera, turn, time of day and the standing spots fold behind one
   *  button, so the picture keeps its size beside the steps. Dragging still turns it. */
  compact?: boolean
}

const LABEL_PAD = 6
const TURN_STEP = 20
/** Degrees of turn per pixel dragged. */
const DRAG_RATE = 0.4
/** A press that moves less than this, and lets go quickly, is a tap (ripples the water). */
const TAP_PX = 6
const TAP_MS = 350
const NOON = TIMES[1].hour
const NIGHT = TIMES[3].hour
const hasLights = (d: Design) => d.extras.includes('lights')

/** The 3D view. Its own chunk (with Three.js): the designer loads it with import() after the 3D tap.
 *  The canvas is hidden from screen readers; the figure around it carries the description. */
export function Pool3D({ design, materials = null, focus, onFail, onReady, onPhoto, compact = false }: Pool3DProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const labelsRef = useRef<HTMLDivElement>(null)
  const sceneRef = useRef<PoolScene | null>(null)
  const designRef = useRef(design)
  designRef.current = design
  const failRef = useRef(onFail)
  failRef.current = onFail
  const shownRef = useRef<Design | null>(null)
  const [view, setView] = useState<CameraView>('corner')
  const [more, setMore] = useState(false)
  const [spot, setSpot] = useState<Spot['id'] | 'edge' | null>(null)
  const materialsRef = useRef(materials)
  materialsRef.current = materials
  const [spotList, setSpotList] = useState<Spot[]>([])
  // Lights picks night, so the pool lights show; the slider moves the sun.
  const [hour, setHour] = useState(() => (hasLights(design) ? NIGHT : NOON))
  const hourRef = useRef(hour)
  const wrapRef = useRef<HTMLDivElement>(null)
  const grainRef = useRef<HTMLDivElement>(null)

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
    scene.setHour(hourRef.current)
    scene.setMaterials(materialsRef.current)
    scene.update(designRef.current)
    shownRef.current = designRef.current
    setSpotList(scene.spots())
    onReady?.()
    onPhoto?.((w) => scene.photo(w))

    const ro = new ResizeObserver(() => scene.resize(canvas.clientWidth, canvas.clientHeight))
    ro.observe(canvas)
    const lost = (e: Event) => {
      e.preventDefault()
      failRef.current()
    }
    canvas.addEventListener('webglcontextlost', lost)
    // Stop drawing when the view is scrolled away or the tab is hidden (battery, data).
    let onScreen = true
    const showing = () => scene.setVisible(onScreen && !document.hidden)
    const io = new IntersectionObserver(([e]) => {
      onScreen = e?.isIntersecting ?? true
      showing()
    })
    io.observe(canvas)
    document.addEventListener('visibilitychange', showing)
    if (wrapRef.current) wrapRef.current.dataset.tier = scene.tier()
    return () => {
      io.disconnect()
      document.removeEventListener('visibilitychange', showing)
      ro.disconnect()
      canvas.removeEventListener('webglcontextlost', lost)
      sceneRef.current = null
      onPhoto?.(null)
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

  // Turning Lights on shows the pool at night; turning it off at night brings the day back.
  const lightsRef = useRef(hasLights(design))
  useEffect(() => {
    const on = hasLights(design)
    if (on === lightsRef.current) return
    lightsRef.current = on
    if (on) pickHour(NIGHT)
    else if (hourRef.current > TIMES[2].hour + 0.5) pickHour(NOON)
  }, [design])

  useEffect(() => {
    sceneRef.current?.setMaterials(materials)
  }, [materials])

  // The material studio asks to show something off.
  const focusSeen = useRef(focus?.n ?? 0)
  useEffect(() => {
    const scene = sceneRef.current
    if (!scene || !focus || focus.n === focusSeen.current) return
    focusSeen.current = focus.n
    if (focus.kind === 'edge') {
      setSpot('edge')
      scene.closeUp()
    } else if (focus.kind === 'look') {
      if (spot === 'edge') {
        setSpot(null)
        scene.setView(view)
      }
      scene.showOff()
      if (focus.dusk) pickHour(hasLights(designRef.current) ? NIGHT : TIMES[2].hour)
    }
  }, [focus])

  const pickHour = (h: number) => {
    hourRef.current = h
    setHour(h)
    sceneRef.current?.setHour(h)
  }

  // Film grain: a small noise tile made once, laid over the canvas at a few percent.
  useEffect(() => {
    const el = grainRef.current
    const c = document.createElement('canvas')
    c.width = c.height = 96
    const ctx = c.getContext('2d')
    if (!el || !ctx) return
    const img = ctx.createImageData(96, 96)
    for (let i = 0; i < img.data.length; i += 4) {
      const v = Math.floor(Math.random() * 255)
      img.data[i] = img.data[i + 1] = img.data[i + 2] = v
      img.data[i + 3] = 255
    }
    ctx.putImageData(img, 0, 0)
    el.style.backgroundImage = `url(${c.toDataURL('image/png')})`
  }, [])

  const pickView = (v: CameraView) => {
    track('3D view', { view: v })
    setView(v)
    setSpot(null)
    sceneRef.current?.setView(v)
  }
  const pickSpot = (id: Spot['id']) => {
    track('3D view', { view: `spot:${id}` })
    setSpot(id)
    sceneRef.current?.goTo(id)
  }
  const canTurn = TURNS[view] && !spot
  const closeUp = spot === 'edge'

  // Sideways drag turns the pool. touch-action: pan-y leaves up-and-down to the page, so a vertical
  // swipe still scrolls (the browser cancels the pointer when it takes over).
  const drag = useRef<{ id: number; x: number; t: number; v: number } | null>(null)
  const press = useRef<{ id: number; x: number; y: number; t: number } | null>(null)
  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    press.current = { id: e.pointerId, x: e.clientX, y: e.clientY, t: e.timeStamp }
    if (!canTurn) return
    drag.current = { id: e.pointerId, x: e.clientX, t: e.timeStamp, v: 0 }
    e.currentTarget.setPointerCapture?.(e.pointerId)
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
    const p = press.current
    press.current = null
    if (p && p.id === e.pointerId && e.type === 'pointerup' && e.timeStamp - p.t < TAP_MS && Math.hypot(e.clientX - p.x, e.clientY - p.y) < TAP_PX) {
      const r = e.currentTarget.getBoundingClientRect()
      sceneRef.current?.tap(e.clientX - r.left, e.clientY - r.top)
    }
    const d = drag.current
    if (!d || d.id !== e.pointerId) return
    drag.current = null
    if (e.type === 'pointerup' && e.timeStamp - d.t < 80) sceneRef.current?.fling(d.v)
  }

  const btn = 'min-h-11 rounded-xl border-[1.5px] px-1 text-[13px] leading-tight font-semibold whitespace-nowrap text-mist'
  return (
    <div>
      <div
        ref={wrapRef}
        className="relative touch-pan-y select-none"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        data-turnable={canTurn ? '' : undefined}
      >
        <canvas ref={canvasRef} aria-hidden="true" data-pool3d className="block aspect-[16/10] h-auto w-full rounded-2xl" />
        {/* Vignette and grain: the photograph finish, done in CSS so the phone's GPU doesn't pay for it. */}
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 rounded-2xl bg-[radial-gradient(ellipse_at_center,transparent_55%,rgba(11,29,44,0.3))]" />
        <div ref={grainRef} aria-hidden="true" className="pointer-events-none absolute inset-0 rounded-2xl opacity-[0.03] mix-blend-overlay" />
        {/* Metre labels: HTML over the canvas, so they stay readable at any size; placed every frame. */}
        <div ref={labelsRef} aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
          {(['length', 'width', 'person', 'shallow', 'deep'] as const).map((id) => (
            <span
              key={id}
              data-label={id}
              hidden
              className="absolute top-0 left-0 rounded-full bg-navy/85 px-2 py-0.5 font-mono text-xs whitespace-nowrap text-aqua md:text-sm"
            />
          ))}
        </div>
      </div>

      {closeUp && (
        <div className="mt-2 flex items-center justify-between gap-2 text-[13px] text-mist">
          <span>Close-up of the edge</span>
          <button type="button" onClick={() => pickView(view)} className={`${btn} border-white/20 px-3`}>
            Show the whole pool
          </button>
        </div>
      )}

      {compact && (
        <button
          type="button"
          aria-expanded={more}
          onClick={() => setMore((m) => !m)}
          className="mt-2 flex min-h-10 w-full items-center justify-between rounded-xl border-[1.5px] border-white/20 px-3 text-[13px] font-semibold text-mist"
        >
          View options: camera, time of day
          <span aria-hidden="true">{more ? '▴' : '▾'}</span>
        </button>
      )}
      {(!compact || more) && (
        <>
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

      <label className="mt-3 block text-[13px] text-mist">
        <span className="flex justify-between">
          <span>Time of day</span>
          <span className="font-semibold text-aqua" data-time>{TIMES.find((t) => t.id === nearestTime(hour))!.label}</span>
        </span>
        <input
          type="range"
          min={6.5}
          max={20.5}
          step={0.25}
          value={hour}
          onInput={(e) => pickHour(Number((e.target as HTMLInputElement).value))}
          className="mt-1 h-11 w-full accent-aqua"
          aria-valuetext={TIMES.find((t) => t.id === nearestTime(hour))!.label}
        />
      </label>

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
        </>
      )}
    </div>
  )
}

/** Moves the label spans to where the scene says, kept inside the frame and clear of each other.
 *  DOM writes, no re-render. */
function placeLabels(layer: HTMLDivElement | null, labels: Label[], w: number, h: number) {
  if (!layer) return
  const placed: { x: number; y: number; w: number; h: number }[] = []
  const hits = (x: number, y: number, bw: number, bh: number) =>
    placed.some((p) => x < p.x + p.w + 4 && x + bw + 4 > p.x && y < p.y + p.h + 2 && y + bh + 2 > p.y)
  for (const l of labels) {
    const el = layer.querySelector<HTMLElement>(`[data-label="${l.id}"]`)
    if (!el) continue
    el.textContent = l.text
    el.hidden = !l.visible
    if (!l.visible) continue
    const bw = el.offsetWidth, bh = el.offsetHeight
    const clampX = (x: number) => Math.min(Math.max(x, LABEL_PAD), w - bw - LABEL_PAD)
    const clampY = (y: number) => Math.min(Math.max(y, LABEL_PAD), h - bh - LABEL_PAD)
    let x = clampX(l.x - bw / 2), y = clampY(l.y - bh / 2)
    // Nudge sideways, then down, until it clears the labels already placed.
    for (const [dx, dy] of [[0, 0], [-(bw + 6), 0], [bw + 6, 0], [0, bh + 4], [0, -(bh + 4)]]) {
      const nx = clampX(l.x - bw / 2 + dx), ny = clampY(l.y - bh / 2 + dy)
      if (!hits(nx, ny, bw, bh)) {
        x = nx
        y = ny
        break
      }
    }
    placed.push({ x, y, w: bw, h: bh })
    el.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`
  }
}
