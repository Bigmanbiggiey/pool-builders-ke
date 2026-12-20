import { useEffect, useId, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { area2, boxSize, CUSTOM, normalise, problem, rounded, type CustomShape } from '../lib/custom'
import {
  addCorner, deleteCorner, edgeLength, historyOf, moveCorner, nearestEdge, NUDGE, record, redo, setEdgeLength, setRound, undo,
  type History,
} from '../lib/outline'
import { customSteps } from '../lib/pool3d/geometry'
import type { Pt } from '../lib/shape'

export interface ShapeEditorProps {
  value: CustomShape
  /** What *Reset* goes back to: the preset the visitor started from. */
  start: CustomShape
  startName: string
  /** Show the steps, so they can be moved to another side. */
  steps: boolean
  /** Called with a normalised shape that keeps every rule. */
  onChange: (c: CustomShape) => void
}

interface Frame { x: number; y: number; w: number; h: number }

const MARGIN = 2
/** Touch handles are 44 px across, whatever the zoom. */
const HANDLE_PX = 22
const DOT_PX = 7

/** The view: the shape's box plus a margin, never smaller than 8 × 5 m, 16:10 so it sits well on phones. */
function frameOf(c: CustomShape): Frame {
  const { len, wid } = boxSize(c.pts)
  let w = Math.max(8, len + 2 * MARGIN), h = Math.max(5, wid + 2 * MARGIN)
  if (w / h < 1.6) w = h * 1.6
  else h = w / 1.6
  w = Math.ceil(w)
  h = Math.ceil(h)
  return { x: len / 2 - w / 2, y: wid / 2 - h / 2, w, h }
}

const fmt = (n: number) => (Math.round(n * 10) / 10).toFixed(1)

/** The free-form editor: a top-down plan at true scale with a 1 m grid. Drag the corners, tap + to add
 *  one, select one to delete or round it, tap a side's length to type it exactly. Keyboard: Tab
 *  between corners, arrows move 10 cm, Delete removes. Its own chunk, loaded when *Custom* is picked. */
export function ShapeEditor({ value, start, startName, steps: showSteps, onChange }: ShapeEditorProps) {
  const uid = useId()
  const svgRef = useRef<SVGSVGElement>(null)
  const [hist, setHist] = useState<History>(() => historyOf(value))
  const [selected, setSelected] = useState<number | null>(null)
  const [snap, setSnap] = useState(true)
  const [editing, setEditing] = useState<{ edge: number; text: string } | null>(null)
  const [note, setNote] = useState('')
  const [pxPerM, setPxPerM] = useState(36)
  // While dragging, the view stays still: `shift` is how far the stored shape (box at 0, 0) has moved.
  const [frame, setFrame] = useState<Frame>(() => frameOf(value))
  const [shift, setShift] = useState<Pt>([0, 0])
  const drag = useRef<{ kind: 'corner'; i: number; before: History } | { kind: 'steps' } | null>(null)
  const boxRef = useRef<HTMLDivElement>(null)
  /** The corner whose rounding slider is mid-drag: one undo step per drag. */
  const rounding = useRef<number | null>(null)
  const typingDone = useRef(false)

  // The parent's shape can change without us (a shared link, Reset): follow it.
  useEffect(() => {
    if (value !== hist.now) {
      setHist(historyOf(value))
      setFrame(frameOf(value))
      setShift([0, 0])
    }
  }, [value])

  useEffect(() => {
    const svg = svgRef.current
    if (!svg || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(() => {
      const w = svg.getBoundingClientRect().width
      if (w) setPxPerM(w / frame.w)
    })
    ro.observe(svg)
    return () => ro.disconnect()
  }, [frame.w])

  const c = hist.now
  const n = c.pts.length
  const view = (p: Pt): Pt => [p[0] + shift[0], p[1] + shift[1]]

  /** Says why, with a small shake (not mid-drag, and not with reduced motion). */
  const refuse = (why: string, shake = true) => {
    setNote(why)
    const el = boxRef.current
    if (!shake || !el || typeof el.animate !== 'function' || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
    el.animate([{ translate: '0' }, { translate: '-6px' }, { translate: '6px' }, { translate: '-3px' }, { translate: '0' }], { duration: 280 })
  }

  /** Checks a raw edit, normalises it and keeps the view still. `push` adds an undo step. */
  const commit = (raw: CustomShape, base: History, push = true, shake = true): boolean => {
    const next = normalise(raw)
    // A shape turned inside out (a corner dragged right across) would renumber the corners mid-drag.
    const why = area2(raw.pts) <= 0 ? 'The sides can’t cross' : problem(next)
    if (why) {
      refuse(why, shake)
      return false
    }
    const x0 = Math.min(...raw.pts.map((p) => p[0])), y0 = Math.min(...raw.pts.map((p) => p[1]))
    setShift((s) => [s[0] + x0, s[1] + y0])
    setHist(push ? record(base, next) : { ...base, now: next })
    setNote('')
    onChange(next)
    return true
  }
  const settle = (h: History) => {
    setFrame(frameOf(h.now))
    setShift([0, 0])
  }

  const toMetres = (e: { clientX: number; clientY: number }): Pt => {
    const r = svgRef.current!.getBoundingClientRect()
    return [frame.x + ((e.clientX - r.left) / r.width) * frame.w - shift[0], frame.y + ((e.clientY - r.top) / r.height) * frame.h - shift[1]]
  }

  const downCorner = (i: number) => (e: PointerEvent<SVGGElement>) => {
    e.stopPropagation()
    drag.current = { kind: 'corner', i, before: hist }
    setSelected(i)
    svgRef.current?.setPointerCapture?.(e.pointerId)
  }
  const downSteps = (e: PointerEvent<SVGGElement>) => {
    e.stopPropagation()
    drag.current = { kind: 'steps' }
    svgRef.current?.setPointerCapture?.(e.pointerId)
  }
  const move = (e: PointerEvent<SVGSVGElement>) => {
    const d = drag.current
    if (!d || d.kind !== 'corner') return
    // One undo step per drag: each move records on top of the history from before the drag.
    // A move that breaks a rule is refused (the corner stays where it last was).
    commit(moveCorner(c, d.i, toMetres(e), snap), d.before, true, false)
  }
  const up = (e: PointerEvent<SVGSVGElement>) => {
    const d = drag.current
    drag.current = null
    if (d?.kind === 'steps') {
      const edge = nearestEdge(c, toMetres(e))
      if (edge !== c.steps) commit({ ...c, steps: edge }, hist)
    }
    settle(hist)
  }

  const nudge: Record<string, Pt> = { ArrowLeft: [-NUDGE, 0], ArrowRight: [NUDGE, 0], ArrowUp: [0, -NUDGE], ArrowDown: [0, NUDGE] }
  const cornerKeys = (i: number) => (e: KeyboardEvent<SVGGElement>) => {
    const d = nudge[e.key]
    if (d) {
      e.preventDefault()
      const p = c.pts[i]
      // Arrow keys always move 10 cm, snapping or not.
      const moved = { ...c, pts: c.pts.map((o, k): Pt => (k === i ? [Math.round((p[0] + d[0]) * 100) / 100, Math.round((p[1] + d[1]) * 100) / 100] : o)) }
      if (commit(moved, hist)) settle({ ...hist, now: normalise(moved) })
      setSelected(i)
    } else if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault()
      remove(i)
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      setSelected(selected === i ? null : i)
    }
  }
  const stepsKeys = (e: KeyboardEvent<SVGGElement>) => {
    const dir = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0
    if (!dir) return
    e.preventDefault()
    commit({ ...c, steps: (c.steps + dir + n) % n }, hist)
  }

  const add = (edge: number) => {
    if (n >= CUSTOM.maxCorners) return refuse(`Up to ${CUSTOM.maxCorners} corners`)
    if (commit(addCorner(c, edge), hist)) setSelected(edge + 1)
  }
  const remove = (i: number) => {
    if (n <= CUSTOM.minCorners) return refuse(`A pool needs at least ${CUSTOM.minCorners} corners`)
    if (commit(deleteCorner(c, i), hist)) {
      setSelected(null)
      settle({ ...hist, now: normalise(deleteCorner(c, i)) })
    }
  }
  const roundCorner = (i: number, r: number) => {
    const push = rounding.current !== i
    rounding.current = i
    commit(setRound(c, i, r), hist, push, false)
  }
  const endRounding = () => (rounding.current = null)
  const typeLength = (edge: number, text: string) => {
    setEditing(null)
    const v = Number(text.replace(',', '.'))
    if (!Number.isFinite(v) || v <= 0) return refuse('Type a length in metres, like 6.5')
    if (v < CUSTOM.minEdge) return refuse('Each side is at least 0.5 m')
    const next = setEdgeLength(c, edge, Math.round(v * 100) / 100)
    if (commit(next, hist)) settle({ ...hist, now: normalise(next) })
  }
  const go = (h: History) => {
    setHist(h)
    settle(h)
    setSelected(null)
    onChange(h.now)
  }
  const keys = (e: KeyboardEvent<HTMLDivElement>) => {
    if (!(e.ctrlKey || e.metaKey) || editing) return
    const k = e.key.toLowerCase()
    if (k === 'z' && !e.shiftKey) {
      e.preventDefault()
      go(undo(hist))
    } else if (k === 'y' || (k === 'z' && e.shiftKey)) {
      e.preventDefault()
      go(redo(hist))
    }
  }

  // Drawing, in view metres.
  const pct = (p: Pt, inset = 0) => {
    // Labels are kept inside the drawing, so a side on the edge of the view doesn't lose its length.
    const keep = (v: number, room: number) => Math.min(100 - room, Math.max(room, v))
    return { left: `${keep(((p[0] - frame.x) / frame.w) * 100, inset)}%`, top: `${keep(((p[1] - frame.y) / frame.h) * 100, inset * 0.9)}%` }
  }
  const path = rounded(c).map((p, i) => `${i ? 'L' : 'M'}${view(p)[0].toFixed(3)} ${view(p)[1].toFixed(3)}`).join(' ') + ' Z'
  const gridX: number[] = [], gridY: number[] = []
  for (let gx = Math.ceil(frame.x); gx <= frame.x + frame.w; gx++) gridX.push(gx)
  for (let gy = Math.ceil(frame.y); gy <= frame.y + frame.h; gy++) gridY.push(gy)
  const hit = HANDLE_PX / pxPerM, dot = DOT_PX / pxPerM
  const stepBoxes = showSteps ? customSteps(c, 1.2) : []
  const boxPath = (s: { x0: number; x1: number; y0: number; y1: number; angle: number }) => {
    const cx = (s.x0 + s.x1) / 2, cy = (s.y0 + s.y1) / 2, hx = (s.x1 - s.x0) / 2, hy = (s.y1 - s.y0) / 2
    const co = Math.cos(s.angle), si = Math.sin(s.angle)
    return [[-hx, -hy], [hx, -hy], [hx, hy], [-hx, hy]]
      .map(([u, v], k) => {
        const [px, py] = view([cx + u * co - v * si, cy + u * si + v * co])
        return `${k ? 'L' : 'M'}${px.toFixed(3)} ${py.toFixed(3)}`
      })
      .join(' ') + ' Z'
  }
  const stepsAt = stepBoxes.length ? view([(stepBoxes[2].x0 + stepBoxes[2].x1) / 2, (stepBoxes[2].y0 + stepBoxes[2].y1) / 2]) : null
  const { len, wid } = boxSize(c.pts)
  const sel = selected !== null && selected < n ? selected : null
  const btn = 'min-h-11 rounded-xl border-2 border-[#C5D6DD] bg-white px-3 text-sm font-semibold text-ink aria-disabled:opacity-40'

  return (
    <div onKeyDown={keys} data-shape-editor>
      <p className="mt-0 mb-2.5 text-sm text-slate">
        Drag the corners. Tap <strong className="text-ink">+</strong> on a side to add a corner, or a length to type it. Select a corner to round it or delete it.
      </p>
      <div ref={boxRef} className="relative select-none rounded-2xl bg-navy">
        <svg
          ref={svgRef}
          viewBox={`${frame.x} ${frame.y} ${frame.w} ${frame.h}`}
          className="block h-auto w-full touch-none"
          role="group"
          aria-label={`Your pool shape: ${n} corners, fits in ${len} × ${wid} m. 1 m grid.`}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={up}
        >
          <g stroke="#1E3A52" strokeWidth={1} vectorEffect="non-scaling-stroke">
            {gridX.map((gx) => <line key={`x${gx}`} x1={gx} y1={frame.y} x2={gx} y2={frame.y + frame.h} vectorEffect="non-scaling-stroke" />)}
            {gridY.map((gy) => <line key={`y${gy}`} x1={frame.x} y1={gy} x2={frame.x + frame.w} y2={gy} vectorEffect="non-scaling-stroke" />)}
          </g>
          <path d={path} fill="#29B6D8" stroke="#E3F6FA" strokeWidth={2} vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
          {stepBoxes.map((s, i) => <path key={i} d={boxPath(s)} fill={['#B6EEF7', '#8FE0EF', '#6BD2E6'][i]} opacity={0.9} />)}
          {stepsAt && (
            <g
              role="button"
              tabIndex={0}
              aria-label={`Steps, on side ${c.steps + 1} of ${n}. Drag them to another side, or use the arrow keys.`}
              className="cursor-grab outline-none [&:focus-visible>circle:last-child]:stroke-coral"
              onPointerDown={downSteps}
              onKeyDown={stepsKeys}
              data-steps-handle
            >
              <circle cx={stepsAt[0]} cy={stepsAt[1]} r={hit} fill="transparent" />
              <circle cx={stepsAt[0]} cy={stepsAt[1]} r={dot * 1.2} fill="#0B1D2C" stroke="#B6EEF7" strokeWidth={2} vectorEffect="non-scaling-stroke" />
            </g>
          )}
          {c.pts.map((p, i) => {
            const [vx, vy] = view(p)
            return (
              <g
                key={i}
                role="button"
                tabIndex={0}
                aria-pressed={sel === i}
                aria-label={`Corner ${i + 1}, ${fmt(p[0])} m from the left, ${fmt(p[1])} m from the top${c.round[i] ? `, rounded ${fmt(c.round[i])} m` : ''}`}
                className="cursor-grab outline-none [&:focus-visible>circle:last-child]:stroke-coral"
                onPointerDown={downCorner(i)}
                onKeyDown={cornerKeys(i)}
                onFocus={() => setSelected(i)}
                data-corner={i}
              >
                <circle cx={vx} cy={vy} r={hit} fill="transparent" />
                <circle cx={vx} cy={vy} r={dot} fill={sel === i ? '#FF6A4D' : '#FFFFFF'} stroke="#0B1D2C" strokeWidth={2} vectorEffect="non-scaling-stroke" />
              </g>
            )
          })}
        </svg>
        {/* Side lengths and + buttons: HTML, so they keep a readable size on phones. */}
        {c.pts.map((a, i) => {
          const b = c.pts[(i + 1) % n]
          const l = edgeLength(c, i)
          const mid: Pt = view([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2])
          const dx = (b[0] - a[0]) / (l || 1), dy = (b[1] - a[1]) / (l || 1)
          // Outside the shape (corners run so the inside is on the left of each side), clear of the + button.
          // Clear of the 32 px button: labels are about 48 px wide and 20 px tall.
          const off = (20 + Math.abs(dy) * 26 + Math.abs(dx) * 12) / pxPerM
          const outside: Pt = [mid[0] + dy * off, mid[1] - dx * off]
          // Off the drawing (a side along the view's edge)? Then just inside the shape instead.
          const fits = (p: Pt) => p[0] > frame.x + frame.w * 0.08 && p[0] < frame.x + frame.w * 0.92 && p[1] > frame.y + frame.h * 0.06 && p[1] < frame.y + frame.h * 0.94
          const out: Pt = fits(outside) ? outside : [mid[0] - dy * off, mid[1] + dx * off]
          return (
            <div key={i}>
              {editing?.edge === i ? (
                <input
                  // Preact's autoFocus only works on page load: focus (and select) the box when it opens.
                  ref={(el) => {
                    if (el && document.activeElement !== el) {
                      el.focus()
                      el.select()
                    }
                  }}
                  inputMode="decimal"
                  aria-label={`Side ${i + 1} length in metres`}
                  value={editing.text}
                  onInput={(e) => setEditing({ edge: i, text: (e.target as HTMLInputElement).value })}
                  // Enter sets the length, Escape cancels; leaving the box sets it too, once.
                  onKeyDown={(e) => {
                    if (e.key !== 'Enter' && e.key !== 'Escape') return
                    e.preventDefault()
                    typingDone.current = true
                    if (e.key === 'Enter') typeLength(i, editing.text)
                    else setEditing(null)
                  }}
                  onBlur={() => {
                    if (!typingDone.current) typeLength(i, editing.text)
                  }}
                  className="absolute z-10 w-20 -translate-x-1/2 -translate-y-1/2 rounded-lg border-2 border-coral bg-white px-2 py-1 text-center font-mono text-sm text-ink"
                  style={pct(out, 12)}
                />
              ) : (
                <button
                  type="button"
                  aria-label={`Side ${i + 1}: ${l} m. Type an exact length`}
                  onClick={() => {
                    typingDone.current = false
                    setEditing({ edge: i, text: String(l) })
                  }}
                  className="absolute min-h-7 -translate-x-1/2 -translate-y-1/2 rounded-md bg-navy/80 px-1.5 font-mono text-xs whitespace-nowrap text-aqua underline decoration-dotted underline-offset-2"
                  style={pct(out, 9)}
                  data-edge-length={i}
                >
                  {l} m
                </button>
              )}
              {l >= 2 * CUSTOM.minEdge && n < CUSTOM.maxCorners && (
                <button
                  type="button"
                  aria-label={`Add a corner in the middle of side ${i + 1}`}
                  onClick={() => add(i)}
                  className="absolute flex size-8 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 border-white bg-water text-base leading-none font-bold text-white"
                  style={pct(mid)}
                  data-add-corner={i}
                >
                  <span aria-hidden="true">+</span>
                </button>
              )}
            </div>
          )
        })}
        <span aria-hidden="true" className="absolute right-2 bottom-1.5 font-mono text-[11px] text-aqua/80">1 m GRID · FITS IN {len} × {wid} M</span>
      </div>

      <p role="status" className="m-0 mt-2 min-h-5 text-sm font-semibold text-[#B3361E]" data-shape-note>
        {note}
      </p>

      {sel !== null && (
        <div className="mt-1 flex flex-wrap items-center gap-2.5 rounded-2xl border-2 border-[#C5D6DD] p-2.5" data-corner-tools>
          <span className="font-semibold">Corner {sel + 1}</span>
          <label className="flex min-w-[200px] flex-1 items-center gap-2 text-sm">
            <span>Round</span>
            <input
              type="range"
              min={0}
              max={CUSTOM.maxRound}
              step={0.1}
              value={c.round[sel] ?? 0}
              onInput={(e) => roundCorner(sel, Number((e.target as HTMLInputElement).value))}
              onPointerUp={endRounding}
              onKeyUp={endRounding}
              onBlur={endRounding}
              className="flex-1 accent-coral"
              aria-valuetext={c.round[sel] ? `${fmt(c.round[sel])} metres` : 'Sharp'}
            />
            <span className="w-12 text-right font-mono">{c.round[sel] ? `${fmt(c.round[sel])} m` : 'sharp'}</span>
          </label>
          <button type="button" className={btn} aria-disabled={n <= CUSTOM.minCorners} onClick={() => remove(sel)}>
            Delete corner
          </button>
        </div>
      )}

      <div className="mt-2.5 flex flex-wrap items-center gap-2.5">
        <button type="button" className={btn} aria-disabled={!hist.past.length} onClick={() => go(undo(hist))}>
          Undo
        </button>
        <button type="button" className={btn} aria-disabled={!hist.future.length} onClick={() => go(redo(hist))}>
          Redo
        </button>
        <button type="button" className={btn} onClick={() => go(record(hist, start))}>
          Reset to the {startName.replace(/^[A-Z](?!-)/, (ch) => ch.toLowerCase())}
        </button>
        <label htmlFor={`${uid}-snap`} className="flex min-h-11 items-center gap-2 text-sm font-semibold">
          <input id={`${uid}-snap`} type="checkbox" checked={snap} onChange={() => setSnap(!snap)} className="size-5 accent-coral" />
          Snap to 25 cm
        </label>
      </div>
    </div>
  )
}
