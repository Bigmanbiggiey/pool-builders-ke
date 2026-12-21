import { useEffect, useId, useMemo, useRef, useState, type ComponentType, type ReactNode } from 'react'
import { whatsappHref } from '../kit'
import {
  aboutText, canStep, computePlan, describePlan, designQuery, dimsText, EXTRAS, fitDims, isCustom, labelPositions, parseDesign, presetOf,
  shareTitle, SHAPES, sizeLabel, SIZES, stepDims, urlWithDesign, VIEW_H, VIEW_W,
  DEPTH_LIMITS, DEPTH_MODES, depthOf, depthText, fitDepth, USE_START, USES, useOf,
  type Depth, type DepthMode, type Design, type ExtraId, type ShapeId, type SizeId, type Use,
} from '../lib/designer'
import type { CustomShape } from '../lib/custom'
import { kit, loadCustom } from '../lib/customKit'
import { fitGarden, gardenSummary, startGarden } from '../lib/garden'
import { litresText, poolMetrics } from '../lib/metrics'
import { designPath, newCode } from '../lib/designCode'
import { logLead, track } from '../lib/leads'
import { lookOf, materialLines, pickOf, resolve, validPick, type Catalogue, type Layer, type Look, type MaterialPick } from '../lib/materials'
import { supports3D } from '../lib/pool3d/support'
import type { MaterialStudioProps } from './MaterialStudio'
import type { Pool3DFocus, Pool3DProps } from './pool3d/Pool3D'
import type { GardenPlotProps } from './GardenPlot'
import type { ShapeEditorProps } from './ShapeEditor'
import type { DesignShareProps } from './DesignShare'
import { designerMessage, gardenPhotoMessage } from '../lib/messages'

export interface PoolDesignerProps {
  whatsapp: string
  /** The material studio's catalogue (Studio → Materials); null or absent hides the studio. */
  materials?: Catalogue | null
}

const DIM = '#66D4E8'

/** Plan boxes use w/h; SVG rects need width/height. */
const box = (b: { x: number; y: number; w: number; h: number }) => ({ x: b.x, y: b.y, width: b.w, height: b.h })

type View = 'plan' | '3d'
/** idle: never opened · loading: fetching the 3D code · ready: drawn · failed: back to the plan for good */
type Status3D = 'idle' | 'loading' | 'ready' | 'failed'

export function PoolDesigner({ whatsapp, materials: catalogue = null }: PoolDesignerProps) {
  // A shared link (?shape=…&size=…&x=…&m=…) opens the same design; picks no longer in the catalogue are dropped.
  const [{ design: initial, shared }] = useState(() => {
    const parsed = parseDesign(window.location.search)
    const { materials: picked, ...rest } = parsed.design
    const ok = validPick(picked, catalogue)
    const fixed = rest.garden ? { ...rest, garden: fitGarden(rest.garden, rest.len, rest.wid) } : rest
    return { ...parsed, design: ok ? { ...fixed, materials: ok } : fixed }
  })
  const [design, setDesign] = useState<Design>(initial)
  const [previousPick, setPreviousPick] = useState<MaterialPick | undefined>(undefined)
  const [focus, setFocus] = useState<Pool3DFocus | undefined>(undefined)
  const [location, setLocation] = useState('')
  const [readout, setReadout] = useState('')
  const touched = useRef(false)
  const uid = useId()
  // 3D: only offered where it can run (WebGL, not a "lite" phone). The code loads on the first tap.
  const [can3d] = useState(() => supports3D())
  const [view, setView] = useState<View>('plan')
  const [status3d, setStatus3d] = useState<Status3D>('idle')
  const [Viewer, setViewer] = useState<ComponentType<Pool3DProps> | null>(null)
  const plan = useMemo(() => computePlan(design), [design])
  const preset = presetOf(design)
  const size = sizeLabel(design)
  const dims = dimsText(design)
  const extraLabels = design.extras.map((e) => EXTRAS[e])
  const resolved = resolve(design.materials, catalogue)
  const look = lookOf(design.materials, catalogue)
  const depth = depthOf(design)
  const use = useOf(design)
  const metrics = useMemo(() => poolMetrics(design), [design.shape, design.len, design.wid, design.custom, depth.mode, depth.shallow, depth.deep])
  const custom = isCustom(design)
  // The saved page's code: a new one whenever the design changes, so a link always shows what was sent.
  const query = designQuery(design)
  const code = useMemo(() => newCode(), [query])
  const link = `${window.location.origin}${designPath(code)}`
  const message = designerMessage({
    link,
    shape: SHAPES[design.shape], size, dims, extras: extraLabels, location, ...(custom ? { about: aboutText(design) } : {}),
    use, depth: depthText(depth), water: litresText(metrics.litres),
    materials: materialLines(resolved, look?.name, design.extras.includes('lights')),
    garden: design.garden ? gardenSummary(design.garden) : undefined,
  })

  // Keep the address bar in step once the visitor changes something (a plain visit stays a plain URL).
  useEffect(() => {
    if (touched.current) window.history.replaceState(window.history.state, '', urlWithDesign(window.location, design))
  }, [design])

  const update = (next: (d: Design) => Design) => {
    touched.current = true
    setDesign(next)
  }
  // Custom shape: its editor is its own chunk. It starts from the shape that is showing.
  const [ShapeTool, setShapeTool] = useState<ComponentType<ShapeEditorProps> | null>(null)
  const [customStart, setCustomStart] = useState<{ shape: CustomShape; name: string } | null>(null)
  const loadShapeTool = () => {
    if (ShapeTool) return Promise.resolve()
    return Promise.all([import('./ShapeEditor'), import('../lib/outline')]).then(([m, o]) => {
      setShapeTool(() => m.ShapeEditor)
      return o
    })
  }
  useEffect(() => {
    // A shared custom shape: the editor is ready for changes, and Reset goes back to the shared shape.
    if (custom) void loadShapeTool().then(() => setCustomStart((s) => s ?? { shape: design.custom!, name: 'shared shape' }))
  }, [])
  const setShape = (shape: ShapeId) => {
    if (shape === 'custom') {
      if (custom) return
      track('Custom shape')
      void Promise.all([import('../lib/outline'), loadCustom(), loadShapeTool()]).then(([o]) => {
        const start = o.fromDesign(design)
        setCustomStart({ shape: start, name: SHAPES[design.shape] })
        update((d) => ({ ...d, shape, custom: start, ...kit().boxSize(start.pts) }))
      })
      return
    }
    // Leaving a custom shape: back to the 0.5 m grid of the presets.
    update(({ custom: _c, ...d }) => ({ ...d, shape, ...(d.shape === 'custom' ? fitDims(Math.max(d.len, d.wid), Math.min(d.len, d.wid)) : {}) }))
  }
  const setCustom = (c: CustomShape) =>
    update((d) => {
      const dims = kit().boxSize(c.pts)
      return { ...d, custom: c, ...dims, ...(d.garden ? { garden: fitGarden(d.garden, dims.len, dims.wid) } : {}) }
    })
  const setSize = (id: SizeId) => update((d) => ({ ...d, len: SIZES[id].len, wid: SIZES[id].wid }))
  const toggleExtra = (id: ExtraId) =>
    update((d) => {
      const picked = new Set(d.extras)
      if (picked.has(id)) picked.delete(id)
      else picked.add(id)
      return { ...d, extras: (Object.keys(EXTRAS) as ExtraId[]).filter((e) => picked.has(e)) }
    })
  // Material studio. Each change remembers the picks before it, for "Compare".
  const pickMaterials = (next: MaterialPick, f: Pool3DFocus) => {
    setPreviousPick(design.materials)
    update((d) => ({ ...d, materials: next }))
    setFocus(f)
  }
  const n = () => (focus?.n ?? 0) + 1
  const onLook = (l: Look) => {
    track('Look picked', { look: l.name })
    pickMaterials(pickOf(l), { n: n(), kind: 'look', dusk: l.dusk })
  }
  const onSurface = (layer: Layer, key: string) => {
    const base = design.materials ?? pickOf(catalogue!.looks[0] ?? firstOfEach(catalogue!))
    // Tile and coping are at the water's edge: the 3D view swoops in to show them.
    pickMaterials({ ...base, [layer]: key }, { n: n(), kind: layer === 'waterline' || layer === 'coping' ? 'edge' : 'surface' })
  }
  const onCompare = () => {
    if (!previousPick) return
    const back = previousPick
    setPreviousPick(design.materials)
    update((d) => ({ ...d, materials: back }))
    setFocus({ n: n(), kind: 'look', dusk: false })
  }

  // Home or hotel: a pool still at the other use's starting size and depth moves to this one's.
  const setUse = (next: Use) =>
    update((d) => {
      const was = USE_START[useOf(d)], to = USE_START[next]
      const dep = depthOf(d)
      const untouched = d.shape !== 'custom' && d.len === was.len && d.wid === was.wid && dep.mode === was.depth.mode && dep.shallow === was.depth.shallow && dep.deep === was.depth.deep
      const base = { ...d, use: next === 'hotel' ? next : undefined }
      return untouched ? { ...base, len: to.len, wid: to.wid, depth: to.depth } : base
    })
  const setDepthMode = (mode: DepthMode) => update((d) => ({ ...d, depth: { ...DEPTH_MODES[mode].start } }))
  const stepDepth = (end: 'shallow' | 'deep', delta: number) => {
    const cur = depthOf(design)
    const next: Depth =
      cur.mode === 'same' ? fitDepth({ ...cur, shallow: cur.shallow + delta, deep: cur.shallow + delta }) : fitDepth({ ...cur, [end]: cur[end] + delta })
    // Raising the shallow end past the deep end takes the deep end with it.
    const pushed = end === 'shallow' && next.deep < next.shallow ? { ...next, deep: next.shallow } : next
    update((d) => ({ ...d, depth: pushed }))
    setReadout(depthText(pushed))
  }
  const canDepth = (end: 'shallow' | 'deep', delta: number) => {
    const cur = depthOf(design)
    const v = cur[end] + delta
    if (v < DEPTH_LIMITS.min - 1e-9 || v > DEPTH_LIMITS.max + 1e-9) return false
    return !(end === 'deep' && v < cur.shallow - 1e-9)
  }

  // Material studio: its own chunk (swatches and all), fetched right after the designer mounts.
  // It sits below the size controls, so it is in place before anyone scrolls to it.
  const [Studio, setStudio] = useState<ComponentType<MaterialStudioProps> | null>(null)
  useEffect(() => {
    if (catalogue) void import('./MaterialStudio').then((m) => setStudio(() => m.MaterialStudio))
  }, [])

  // Garden sketch: its editor is its own chunk, loaded when the visitor opens it.
  const [GardenEditor, setGardenEditor] = useState<ComponentType<GardenPlotProps> | null>(null)
  const openGarden = () => {
    if (!design.garden) update((d) => ({ ...d, garden: startGarden(d.len, d.wid) }))
    if (!GardenEditor) void import('./GardenPlot').then((m) => setGardenEditor(() => m.GardenPlot))
  }

  const step = (dim: 'len' | 'wid', delta: number) => {
    if (!canStep(design, dim, delta)) return
    const next = stepDims(design, dim, delta)
    update(() => next)
    setReadout(`Length ${next.len} m, width ${next.wid} m`)
  }

  const show3d = () => {
    if (view !== '3d') track('3D opened')
    setView('3d')
    if (Viewer || status3d === 'loading') return
    setStatus3d('loading')
    import('./pool3d/Pool3D')
      .then((m) => setViewer(() => m.Pool3D))
      .catch(() => fail3d())
  }
  const fail3d = () => {
    setStatus3d('failed')
    setView('plan')
  }
  const showing3d = view === '3d' && !!Viewer && status3d !== 'failed'

  // Saving and sharing: their own chunk, fetched right after mount (ready long before anyone taps).
  const [Share, setShare] = useState<ComponentType<DesignShareProps> | null>(null)
  useEffect(() => {
    void import('./DesignShare').then((m) => setShare(() => m.DesignShare))
  }, [])
  // Photo mode, while the 3D view is up: the saved page and the share picture use it.
  const photo = useRef<((w: number) => Promise<Blob | null>) | null>(null)
  const take = () => (showing3d ? photo.current : null)

  const onSend = () => {
    const shot = take()
    void import('../lib/designs').then((m) => m.saveFor('whatsapp', code, query, shot))
    logLead({
      source: 'designer',
      design_code: code,
      view: showing3d ? '3d' : 'plan',
      shape: SHAPES[design.shape],
      size: custom ? aboutText(design) : `${size} (${dims})`,
      extras: extraLabels,
      county_text: location.trim().slice(0, 80),
      message_text: message,
      ...(shared ? { page_url: `${window.location.pathname}?shared=1` } : {}),
    })
  }

  const { x, y, w, h } = plan
  const dimY = y + h + 9
  const labels = labelPositions(plan)

  /* The pool itself, drawn in the plan and again in the phone's start card. Lite phones and the
     plan still show the picked colours: water, deck and coping. */
  const planArt = (
    <>
      {plan.deck && <rect {...box(plan.deck)} rx={5} fill={resolved?.decking.colour ?? '#EFDDC3'} opacity={0.92} />}
      <path d={plan.poolPath} fill={resolved?.finish.water ?? '#29B6D8'} stroke={resolved?.coping.colour ?? '#E3F6FA'} strokeWidth={resolved ? 1.4 : 0.6} />
      {plan.infinityEdge && <rect {...box(plan.infinityEdge)} rx={1.2} fill="#8FE6F5" />}
      {plan.steps.map((s, i) => (
        <rect key={i} {...box(s)} rx={0.8} fill={['#B6EEF7', '#8FE0EF', '#6BD2E6'][i]} />
      ))}
      {plan.jacuzzi && (
        <circle cx={plan.jacuzzi.cx} cy={plan.jacuzzi.cy} r={plan.jacuzzi.r} fill="#5FD0E6" stroke="#E3F6FA" strokeWidth={1.2} />
      )}
      {plan.lamps.map((l, i) => (
        <g key={i}>
          <circle cx={l.cx} cy={l.cy} r={3.2} fill="#FFF6B8" opacity={0.35} />
          <circle cx={l.cx} cy={l.cy} r={1.4} fill="#FFF6B8" />
        </g>
      ))}
    </>
  )

  /* Configurator: five short steps beside a preview that never leaves the screen. Wide screens show
     it in the page at one screen's height; phones open it full screen from a short card. */
  const [stepAt, setStepAt] = useState(0)
  const [reached, setReached] = useState(0)
  const [open, setOpen] = useState(false)
  const [surface, setSurface] = useState<Layer | 'look' | undefined>(undefined)
  const panelRef = useRef<HTMLElement>(null)
  const goTo = (i: number) => {
    setStepAt(i)
    setReached((r) => Math.max(r, i))
    if (panelRef.current) panelRef.current.scrollTop = 0
    // The view follows the step: the plan with metres for shape and size, 3D from extras on.
    if (i >= 2 && can3d && status3d !== 'failed') show3d()
    else setView('plan')
  }
  const openFull = () => {
    if (open) return
    track('Designer opened')
    setOpen(true)
    window.history.pushState({ ...window.history.state, designer: true }, '')
  }
  // Closing goes back a step in history, so the phone's Back button closes it too.
  const closeFull = () => (window.history.state?.designer ? window.history.back() : setOpen(false))
  useEffect(() => {
    const onPop = () => setOpen(!!window.history.state?.designer)
    addEventListener('popstate', onPop)
    // Phones: "Design your pool" links open it; so do /design/, /#e-design and a shared design.
    const onClick = (e: MouseEvent) => {
      const a = (e.target as Element | null)?.closest?.('a[href$="#e-design"]')
      if (a && narrow()) {
        e.preventDefault()
        openFull()
      }
    }
    document.addEventListener('click', onClick)
    if (narrow() && (shared || window.location.hash === '#e-design' || window.location.pathname.startsWith('/design'))) openFull()
    return () => {
      removeEventListener('popstate', onPop)
      document.removeEventListener('click', onClick)
    }
  }, [])
  useEffect(() => {
    document.documentElement.classList.toggle('designer-open', open)
  }, [open])

  const last = STEPS.length - 1
  const sendLink = (
    <a href={whatsappHref(whatsapp, message)} onClick={onSend} target="_blank" rel="noopener" className="btn btn-coral min-h-[52px] flex-1 text-[17px]">
      Send my design on WhatsApp
    </a>
  )

  return (
    <div className="designer">
      {/* Phones, while closed: a short card with the pool as it is now. */}
      <div className="blueprint-grid-fine rounded-[28px] bg-navy p-5 text-white wide:hidden" hidden={open}>
        <svg viewBox={`0 0 ${VIEW_W} ${VIEW_H}`} aria-hidden="true" className="mx-auto block h-auto w-full max-w-[420px]">
          {planArt}
        </svg>
        <p className="mt-3 mb-4 text-[15px] text-mist">
          {custom ? aboutText(design) : `${SHAPES[design.shape]} · ${size} · about ${dims}`} · {depthText(depth)}
        </p>
        <button type="button" onClick={openFull} className="btn btn-coral w-full text-lg">
          {touched.current ? 'Carry on designing' : 'Start designing'}
        </button>
        <p className="mt-3 mb-0 text-center text-sm text-mist">Five quick steps, then it goes to our WhatsApp.</p>
      </div>

      <div
        data-designer-open={open ? '' : undefined}
        onKeyDown={(e) => open && e.key === 'Escape' && closeFull()}
        {...(open ? { role: 'dialog', 'aria-modal': true, 'aria-label': 'Draw your pool' } : {})}
        className={`${open ? 'max-wide:fixed max-wide:inset-0 max-wide:z-[60] max-wide:flex' : 'max-wide:hidden'} flex-col bg-paper wide:grid wide:h-[min(860px,calc(100svh-3rem))] wide:grid-cols-[minmax(0,1fr)_440px] wide:gap-6`}
      >
        {/* Phones: the designer's own top bar. */}
        <div className="flex h-14 flex-none items-center gap-2 bg-navy pr-4 pl-1 text-white wide:hidden">
          <button type="button" onClick={closeFull} aria-label="Close the designer" className="flex size-11 items-center justify-center rounded-xl text-mist">
            <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg>
          </button>
          <p className="m-0 flex-1 font-display text-[19px] font-extrabold">Draw your pool</p>
          <span className="font-mono text-xs text-aqua">STEP {stepAt + 1} OF {STEPS.length}</span>
        </div>

        {/* Preview */}
        <figure className="blueprint-grid-fine m-0 flex min-w-0 flex-none flex-col bg-navy px-2 pb-2.5 wide:min-h-0 wide:rounded-[28px] wide:p-5">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-3 font-mono text-xs text-aqua max-wide:px-1">
            {can3d && status3d !== 'failed' ? (
              <div role="group" aria-label="View" className="flex gap-1 rounded-full bg-white/10 p-1 font-sans text-sm font-semibold">
                {(['plan', '3d'] as const).map((v) => (
                  <button
                    key={v}
                    type="button"
                    aria-pressed={view === v}
                    onClick={v === '3d' ? show3d : () => setView('plan')}
                    className={`min-h-9 rounded-full px-4 ${view === v ? 'bg-aqua text-navy' : 'text-mist'}`}
                  >
                    {v === '3d' ? '3D' : 'Plan'}
                  </button>
                ))}
              </div>
            ) : (
              <span>PLAN · NOT TO SCALE</span>
            )}
            {can3d && status3d !== 'failed' && view === 'plan' && <span>NOT TO SCALE</span>}
            {/* aria-live, not role="status": the share note below is the designer's status. */}
            <span aria-live="polite" className="text-right" data-3d-note>
              {view === '3d' && status3d === 'loading' && !Viewer ? 'Loading 3D…' : ''}
              {status3d === 'failed' ? '3D isn’t available on this phone' : ''}
            </span>
            <span aria-hidden="true" className="hidden text-right wide:inline">
              SPBK / {SHAPES[design.shape].toUpperCase()}{custom ? '' : ` / ${size.toUpperCase()}`}
            </span>
          </div>
          {/* 16:10, as wide as fits: on a phone no taller than a third of the screen. */}
          <div className="flex flex-1 items-center wide:min-h-0">
            <div className="mx-auto w-[min(100%,calc(34svh*1.6))] wide:w-full">
              {showing3d && Viewer && (
                <div role="img" aria-label={describePlan(design, '3d')}>
                  <Viewer design={design} materials={resolved} focus={focus} onFail={fail3d} onReady={() => setStatus3d('ready')} onPhoto={(t) => (photo.current = t)} compact />
                </div>
              )}
              <div className="relative" hidden={showing3d}>
                <svg viewBox={`0 0 ${VIEW_W} ${VIEW_H}`} role="img" aria-label={describePlan(design)} className="block h-auto w-full">
                  {planArt}
                  {/* length */}
                  <g stroke={DIM} strokeWidth={0.4}>
                    <line x1={x} y1={dimY} x2={x + w} y2={dimY} />
                    <line x1={x} y1={dimY - 1.6} x2={x} y2={dimY + 1.6} />
                    <line x1={x + w} y1={dimY - 1.6} x2={x + w} y2={dimY + 1.6} />
                  </g>
                  {/* width */}
                  <g stroke={DIM} strokeWidth={0.4}>
                    <line x1={x + w + 13} y1={y} x2={x + w + 13} y2={y + h} />
                    <line x1={x + w + 11.4} y1={y} x2={x + w + 14.6} y2={y} />
                    <line x1={x + w + 11.4} y1={y + h} x2={x + w + 14.6} y2={y + h} />
                  </g>
                </svg>
                {/* Metre labels: HTML so they stay readable on phones (the SVG's aria-label already says the size). */}
                <span
                  aria-hidden="true"
                  data-dim="length"
                  className="absolute -translate-x-1/2 -translate-y-1/2 font-mono text-xs whitespace-nowrap text-aqua md:text-sm"
                  style={{ left: `${labels.length.left}%`, top: `${labels.length.top}%` }}
                >
                  {plan.lengthLabel}
                </span>
                <span
                  aria-hidden="true"
                  data-dim="width"
                  className="absolute -translate-y-1/2 font-mono text-xs whitespace-nowrap text-aqua md:text-sm"
                  style={{ left: `${labels.width.left}%`, top: `${labels.width.top}%` }}
                >
                  {plan.widthLabel}
                </span>
              </div>
            </div>
          </div>
          <figcaption className="mt-2 flex flex-wrap gap-1.5 text-xs text-mist max-wide:px-1 wide:mt-3.5 wide:gap-2.5 wide:text-[13px]">
            <span className="rounded-full bg-white/10 px-3 py-1.5">{SHAPES[design.shape]}</span>
            <span className="rounded-full bg-white/10 px-3 py-1.5" data-size-chip>
              {custom ? aboutText(design) : `${size} · about ${dims}`}
            </span>
            <span className="rounded-full bg-white/10 px-3 py-1.5 max-wide:hidden">{extraLabels.length ? extraLabels.join(' · ') : 'No extras'}</span>
            <span className="rounded-full bg-white/10 px-3 py-1.5" data-volume>
              {depthText(depth)} · about {litresText(metrics.litres)}
            </span>
            {showing3d && <span className="rounded-full bg-aqua/15 px-3 py-1.5 text-aqua max-wide:hidden">Figure is 1.7 m tall</span>}
          </figcaption>
          {showing3d && <p className="m-0 mt-2 font-mono text-[11px] text-aqua/80 max-wide:hidden">ILLUSTRATION · YOUR POOL IS DESIGNED WITH YOU</p>}
        </figure>

        {/* Steps */}
        <div className="flex min-h-0 min-w-0 flex-1 flex-col bg-white wide:rounded-[28px] wide:border wide:border-rule">
          <nav aria-label="Designer steps" className="flex-none border-b border-rule px-2 py-2 wide:px-3 wide:pt-3">
            <ol className="m-0 grid list-none grid-cols-5 gap-1 p-0">
              {STEPS.map((label, i) => {
                const now = stepAt === i
                const done = !now && i <= reached
                return (
                  <li key={label}>
                    <button
                      type="button"
                      onClick={() => goTo(i)}
                      aria-current={now ? 'step' : undefined}
                      className={`flex min-h-[52px] w-full flex-col items-center justify-center gap-1 rounded-[14px] text-xs font-semibold wide:text-[13px] ${now ? 'bg-navy text-white' : 'text-ink'}`}
                    >
                      <span
                        aria-hidden="true"
                        className={`flex size-6 items-center justify-center rounded-full text-xs font-bold ${now ? 'bg-aqua text-navy' : done ? 'bg-water text-white' : 'bg-[#E8EEF1] text-slate'}`}
                      >
                        {done ? '✓' : i + 1}
                      </span>
                      {label}
                    </button>
                  </li>
                )
              })}
            </ol>
          </nav>

          <section ref={panelRef} aria-label={STEPS[stepAt]} className="min-h-0 flex-1 overflow-y-auto px-4 py-4 wide:px-5" data-step={stepAt}>
            {stepAt === 0 && (
              <>
                <fieldset className="m-0 mb-5 border-0 p-0">
                  <legend className="mb-2.5 font-bold">Who is it for?</legend>
                  <div className="grid grid-cols-2 gap-2.5">
                    {(Object.keys(USES) as Use[]).map((id) => (
                      <Choice key={id} type="radio" name={`${uid}-use`} checked={use === id} onChange={() => setUse(id)}>
                        {USES[id]}
                      </Choice>
                    ))}
                  </div>
                </fieldset>
                <fieldset className="m-0 mb-5 border-0 p-0">
                  <legend className="mb-2.5 font-bold">Shape</legend>
                  <div className="grid grid-cols-2 gap-2.5">
                    {Object.entries(SHAPES).map(([id, label]) => (
                      <Choice key={id} type="radio" name={`${uid}-shape`} checked={design.shape === id} onChange={() => setShape(id as ShapeId)} wide={id === 'custom'}>
                        {id === 'custom' ? <>Draw your own shape <span aria-hidden="true">✎</span></> : label}
                      </Choice>
                    ))}
                  </div>
                </fieldset>
                {custom && (
                  <section aria-label="Your shape">
                    {ShapeTool && customStart ? (
                      <ShapeTool value={design.custom!} start={customStart.shape} startName={customStart.name} steps={design.extras.includes('steps')} onChange={setCustom} />
                    ) : (
                      <p className="m-0 text-sm text-slate">Loading the shape editor…</p>
                    )}
                  </section>
                )}
              </>
            )}

            {stepAt === 1 && (
              <>
                {custom ? (
                  <p className="mt-0 mb-5 text-sm text-slate">Your own shape sets the size: {aboutText(design)}. Change it in Shape.</p>
                ) : (
                  <fieldset className="m-0 mb-5 border-0 p-0">
                    <legend className="mb-2.5 font-bold">Size</legend>
                    <div className="grid grid-cols-3 gap-2.5">
                      {Object.entries(SIZES).map(([id, s]) => (
                        <Choice key={id} type="radio" name={`${uid}-size`} checked={preset === id} onChange={() => setSize(id as SizeId)}>
                          {s.label}
                          <span className="block font-mono text-xs font-medium text-slate">~{s.len} × {s.wid} m</span>
                        </Choice>
                      ))}
                    </div>
                    <div className="mt-2.5 grid grid-cols-2 gap-2.5">
                      <Stepper name="Length" value={design.len} less="Shorter" more="Longer" canLess={canStep(design, 'len', -0.5)} canMore={canStep(design, 'len', 0.5)} onStep={(delta) => step('len', delta)} />
                      <Stepper name="Width" value={design.wid} less="Narrower" more="Wider" canLess={canStep(design, 'wid', -0.5)} canMore={canStep(design, 'wid', 0.5)} onStep={(delta) => step('wid', delta)} />
                    </div>
                  </fieldset>
                )}
                <fieldset className="m-0 border-0 p-0">
                  <legend className="mb-1 font-bold">Depth</legend>
                  <p className="mt-0 mb-2.5 text-sm text-slate">One depth all over, or a shallow end that slopes down to a deep end.</p>
                  <div className="grid grid-cols-3 gap-2.5">
                    {(Object.keys(DEPTH_MODES) as DepthMode[]).map((id) => (
                      <Choice key={id} type="radio" name={`${uid}-depth`} checked={depth.mode === id} onChange={() => setDepthMode(id)}>
                        {DEPTH_MODES[id].label}
                      </Choice>
                    ))}
                  </div>
                  <DepthCut depth={depth} len={design.len} />
                  <div className={`grid gap-2.5 ${depth.mode === 'same' ? 'grid-cols-1' : 'grid-cols-2'}`}>
                    <Stepper
                      name={depth.mode === 'same' ? 'Depth' : 'Shallow end'}
                      value={depth.shallow}
                      step={DEPTH_LIMITS.step}
                      less="Shallower"
                      more="Deeper"
                      canLess={canDepth('shallow', -DEPTH_LIMITS.step)}
                      canMore={canDepth('shallow', DEPTH_LIMITS.step)}
                      onStep={(delta) => stepDepth('shallow', delta)}
                    />
                    {depth.mode !== 'same' && (
                      <Stepper
                        name="Deep end"
                        value={depth.deep}
                        step={DEPTH_LIMITS.step}
                        less="Deep end shallower"
                        more="Deep end deeper"
                        canLess={canDepth('deep', -DEPTH_LIMITS.step)}
                        canMore={canDepth('deep', DEPTH_LIMITS.step)}
                        onStep={(delta) => stepDepth('deep', delta)}
                      />
                    )}
                  </div>
                </fieldset>
              </>
            )}

            {stepAt === 2 && (
              <>
                <fieldset className="m-0 mb-5 border-0 p-0">
                  <legend className="mb-2.5 font-bold">Extras</legend>
                  <div className="flex flex-wrap gap-2.5">
                    {Object.entries(EXTRAS).map(([id, label]) => (
                      <Choice key={id} type="checkbox" pill checked={design.extras.includes(id as ExtraId)} onChange={() => toggleExtra(id as ExtraId)}>
                        <span aria-hidden="true">{design.extras.includes(id as ExtraId) ? '✓' : '+'}</span> {label}
                      </Choice>
                    ))}
                  </div>
                </fieldset>
                <section aria-label="Garden sketch">
                  {design.garden && GardenEditor ? (
                    <GardenEditor
                      garden={design.garden}
                      pool={{ shape: design.shape, len: design.len, wid: design.wid, custom: design.custom }}
                      onChange={(g) => update((d) => ({ ...d, garden: fitGarden(g, d.len, d.wid) }))}
                      onRemove={() => update(({ garden: _g, ...d }) => d)}
                    />
                  ) : (
                    <button type="button" onClick={openGarden} className="btn min-h-12 w-full border-2 border-dashed border-[#9FB4C4] bg-white text-[15px] font-semibold text-ink">
                      {design.garden ? 'Edit your garden sketch' : '+ Sketch your garden (optional)'}
                    </button>
                  )}
                </section>
              </>
            )}

            {stepAt === 3 &&
              (catalogue && Studio ? (
                <Studio catalogue={catalogue} value={design.materials} onLook={onLook} onSurface={onSurface} previous={previousPick} onCompare={onCompare} tabbed group={surface} onGroup={setSurface} />
              ) : (
                <p className="m-0 text-[15px] text-slate">{catalogue ? 'Loading the finishes…' : 'We choose the finishes with you when we meet: plaster or tiles, coping, deck and lights.'}</p>
              ))}

            {stepAt === last && (
              <>
                <label htmlFor={`${uid}-loc`} className="mb-2.5 block font-bold">
                  Where is the site?
                </label>
                <input
                  id={`${uid}-loc`}
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  maxLength={80}
                  autoComplete="address-level2"
                  placeholder="County or town, e.g. Kiambu, Diani"
                  className="mb-5 box-border min-h-[52px] w-full rounded-[14px] border-2 border-[#C5D6DD] bg-white px-4 py-3 text-base"
                />
                <div className="rounded-[20px] bg-whatsapp-bg p-4">
                  <div className="mb-2 text-xs text-slate">Your WhatsApp message</div>
                  <p className="m-0 ml-4 whitespace-pre-line rounded-[14px_14px_4px_14px] bg-whatsapp-bubble px-4 py-3.5 text-sm leading-relaxed" aria-live="polite">
                    {message}
                  </p>
                </div>
                <a
                  href={whatsappHref(whatsapp, gardenPhotoMessage())}
                  onClick={() => logLead({ source: 'garden_photo' })}
                  target="_blank"
                  rel="noopener"
                  className="btn btn-white mt-3 w-full border-2 border-[#C5D6DD] text-[15px] font-semibold"
                >
                  Not sure? Send us a photo of your garden
                </a>
                {Share ? (
                  <Share code={code} query={query} link={link} title={shareTitle(design)} detail={`${depthText(depth)} · about ${litresText(metrics.litres)}`} whatsapp={whatsapp} take={take} />
                ) : (
                  <div className="mt-2.5 min-h-11" />
                )}
              </>
            )}
            <p className="sr-only" aria-live="polite">
              {readout}
            </p>
          </section>

          <div className="flex flex-none gap-2 border-t border-rule px-3 pt-2.5 pb-3.5 wide:px-4 wide:pb-4">
            {stepAt > 0 && (
              <button type="button" onClick={() => goTo(stepAt - 1)} className="btn btn-white min-h-[52px] border-2 border-[#C5D6DD] px-5 text-[15px] font-semibold">
                <span aria-hidden="true">‹</span> Back
              </button>
            )}
            {stepAt < last ? (
              <button type="button" onClick={() => goTo(stepAt + 1)} className="btn btn-coral min-h-[52px] flex-1 text-[17px]">
                Next: {STEPS[stepAt + 1]} <span aria-hidden="true">›</span>
              </button>
            ) : (
              sendLink
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

/** The designer's steps, in order. Finishes shows the material studio one surface at a time. */
export const STEPS = ['Shape', 'Size', 'Extras', 'Finishes', 'Send'] as const

/** Below the wide layout the designer opens full screen. */
const narrow = () => typeof window.matchMedia === 'function' && !window.matchMedia('(min-width: 71.25rem)').matches


function Choice({
  type,
  name,
  checked,
  onChange,
  pill = false,
  wide = false,
  children,
}: {
  type: 'radio' | 'checkbox'
  name?: string
  checked: boolean
  onChange: () => void
  pill?: boolean
  wide?: boolean
  children: ReactNode
}) {
  return (
    <label
      className={`${wide ? 'col-span-2 ' : ''}flex min-h-12 cursor-pointer flex-col items-center justify-center border-2 px-4 py-2 text-center font-semibold leading-tight has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-coral ${
        pill ? 'rounded-full' : 'rounded-2xl'
      } ${checked ? 'border-water bg-white' : 'border-[#C5D6DD] bg-transparent'}`}
    >
      <input type={type} name={name} checked={checked} onChange={onChange} className="sr-only" />
      <span>{children}</span>
    </label>
  )
}

function Stepper({
  name,
  value,
  step = 0.5,
  less,
  more,
  canLess,
  canMore,
  onStep,
}: {
  name: string
  value: number
  step?: number
  less: string
  more: string
  canLess: boolean
  canMore: boolean
  onStep: (delta: number) => void
}) {
  // aria-disabled, not disabled: a button that hits the limit keeps keyboard focus.
  const btn = (label: string, sign: '−' | '+', can: boolean, delta: number) => (
    <button
      type="button"
      aria-label={label}
      aria-disabled={!can}
      onClick={() => onStep(delta)}
      className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-white text-xl font-bold text-ink aria-disabled:cursor-not-allowed aria-disabled:opacity-35"
    >
      <span aria-hidden="true">{sign}</span>
    </button>
  )
  return (
    <div className="flex items-center justify-between gap-1 rounded-2xl border-2 border-[#C5D6DD] p-1">
      {btn(less, '−', canLess, -step)}
      <span className="text-center leading-tight">
        <span className="block text-xs text-slate">{name}</span>
        <span className="font-mono text-[15px] font-semibold" data-stepper={name.toLowerCase()}>
          {step < 0.5 ? value.toFixed(1) : value} m
        </span>
      </span>
      {btn(more, '+', canMore, step)}
    </div>
  )
}

/** A small side cut of the depth profile: drawn to scale along the length, depth stretched to read. */
function DepthCut({ depth, len }: { depth: Depth; len: number }) {
  const x0 = 14, x1 = 306, ky = (z: number) => 14 + z * 22
  const knee = depth.mode === 'deep' && depth.shallow !== depth.deep
  const pts: [number, number][] = knee
    ? [[x0, ky(depth.shallow)], [x0 + (x1 - x0) * 0.5, ky(depth.shallow)], [x0 + (x1 - x0) * 0.8, ky(depth.deep)], [x1, ky(depth.deep)]]
    : [[x0, ky(depth.shallow)], [x1, ky(depth.mode === 'same' ? depth.shallow : depth.deep)]]
  const floor = pts.map((p) => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(' L')
  return (
    <div className="relative my-2.5 rounded-2xl border border-rule bg-white">
      {/* HTML label, like the plan's: SVG text would shrink with the drawing on phones. */}
      <span aria-hidden="true" className="absolute top-1 left-1/2 -translate-x-1/2 font-mono text-[11px] text-slate">SIDE CUT · {len} m</span>
      <svg viewBox="0 0 320 84" aria-hidden="true" className="block h-auto w-full">
        <path d={`M${x0} 14 L${floor} L${x1} 14 Z`} fill="#BDEFF8" />
        <path d={`M${x0} 6 L${x0} 14 L${floor} L${x1} 14 L${x1} 6`} fill="none" stroke="#0B1D2C" strokeWidth={2} strokeLinejoin="round" />
      </svg>
    </div>
  )
}

/** Before any look is picked, fine-tuning one surface starts from the first option of each. */
function firstOfEach(cat: Catalogue): Look {
  const first = (l: Layer) => cat.layers[l][0]?.key ?? ''
  return { key: '', name: '', line: '', dusk: false, finish: first('finish'), waterline: first('waterline'), coping: first('coping'), decking: first('decking'), glow: first('glow') }
}

/** For Studio's PoolViewer: a saved design read the designer's way, with its materials resolved, or
 *  null where 3D can't run. Exported from here so the viewer borrows this chunk instead of splitting
 *  designer.ts and friends into shared chunks (which would grow what the public designer loads). */
export async function viewerDesign(query: string, catalogue: Catalogue | null): Promise<{ design: Design; materials: ReturnType<typeof resolve> } | null> {
  if (!supports3D()) return null
  if (/[?&]shape=custom(&|$)/.test(`?${query}`)) await loadCustom()
  const d = parseDesign(`?${query}`).design
  const picks = validPick(d.materials, catalogue)
  const design = { ...d, materials: picks || undefined }
  return { design, materials: resolve(design.materials, catalogue) }
}

/** Studio's PoolViewer opens the 3D view through here too, so the 3D chunk keeps a single importer. */
export const loadPool3D = () => import('./pool3d/Pool3D')
