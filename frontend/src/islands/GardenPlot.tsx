import { useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import type { Design } from '../lib/designer'
import { ITEM_NAMES, ITEM_SIZE, MAX_ITEMS, PLOT, type Garden, type GardenItem, type ItemKind } from '../lib/garden'
import { outline } from '../lib/pool3d/geometry'

export interface GardenPlotProps {
  garden: Garden
  pool: Pick<Design, 'shape' | 'len' | 'wid'>
  /** The parent keeps the pool and things on the plot (fitGarden). */
  onChange: (g: Garden) => void
  onRemove: () => void
}

/** Things you can drag: the pool, or one of the items (by index). */
type Target = { kind: 'pool' } | { kind: 'item'; index: number }

const NUDGE = 0.5

/** The garden sketch: drag the pool and the house, trees and gate around a plot of your size, and set
 *  which way is north. Every piece also moves with the arrow keys. Its own chunk: loaded only when
 *  the visitor opens it. */
export function GardenPlot({ garden: g, pool, onChange, onRemove }: GardenPlotProps) {
  const svgRef = useRef<SVGSVGElement>(null)
  const drag = useRef<{ target: Target; dx: number; dy: number } | null>(null)
  const [selected, setSelected] = useState<Target | null>(null)

  const toMetres = (e: { clientX: number; clientY: number }) => {
    const r = svgRef.current!.getBoundingClientRect()
    return { x: ((e.clientX - r.left) / r.width) * g.w, y: ((e.clientY - r.top) / r.height) * g.l }
  }
  const posOf = (t: Target) => (t.kind === 'pool' ? { x: g.px, y: g.py } : { x: g.items[t.index].x, y: g.items[t.index].y })
  const moveTo = (t: Target, x: number, y: number) =>
    onChange(t.kind === 'pool' ? { ...g, px: x, py: y } : { ...g, items: g.items.map((it, i) => (i === t.index ? { ...it, x, y } : it)) })

  const down = (t: Target) => (e: PointerEvent<SVGGElement>) => {
    e.stopPropagation()
    const m = toMetres(e), p = posOf(t)
    drag.current = { target: t, dx: m.x - p.x, dy: m.y - p.y }
    setSelected(t)
    svgRef.current?.setPointerCapture?.(e.pointerId)
  }
  const move = (e: PointerEvent<SVGSVGElement>) => {
    const d = drag.current
    if (!d) return
    const m = toMetres(e)
    moveTo(d.target, m.x - d.dx, m.y - d.dy)
  }
  const up = () => (drag.current = null)

  const keys = (t: Target) => (e: KeyboardEvent<SVGGElement>) => {
    const step: Record<string, [number, number]> = { ArrowLeft: [-NUDGE, 0], ArrowRight: [NUDGE, 0], ArrowUp: [0, -NUDGE], ArrowDown: [0, NUDGE] }
    if (step[e.key]) {
      e.preventDefault()
      const p = posOf(t)
      moveTo(t, p.x + step[e.key][0], p.y + step[e.key][1])
    } else if ((e.key === 'Delete' || e.key === 'Backspace') && t.kind === 'item') {
      e.preventDefault()
      remove(t.index)
    }
  }

  const add = (kind: ItemKind) => {
    if (g.items.length >= MAX_ITEMS) return
    const item: GardenItem = kind === 'gate' ? { kind, x: g.w / 2, y: g.l } : { kind, x: g.w - 3, y: 3 }
    onChange({ ...g, items: [...g.items, item] })
    setSelected({ kind: 'item', index: g.items.length })
  }
  const remove = (index: number) => {
    onChange({ ...g, items: g.items.filter((_, i) => i !== index) })
    setSelected(null)
  }
  const resize = (dim: 'w' | 'l', delta: number) => onChange({ ...g, [dim]: g[dim] + delta })

  const poolPath = outline(pool.shape, pool.len, pool.wid).map((p, i) => `${i ? 'L' : 'M'}${(p[0] + g.px).toFixed(2)} ${(p[1] + g.py).toFixed(2)}`).join(' ') + ' Z'
  const isSel = (t: Target) => !!selected && selected.kind === t.kind && (t.kind === 'pool' || (selected.kind === 'item' && selected.index === t.index))
  const ring = (t: Target) => (isSel(t) ? '#FF6A4D' : 'none')
  const where = (x: number, y: number) => `${Math.round(x * 2) / 2} m from the left, ${Math.round(y * 2) / 2} m from the top`
  const hasHouse = g.items.some((i) => i.kind === 'house')
  const btn = 'min-h-11 rounded-xl border-2 border-[#C5D6DD] bg-white px-3 text-sm font-semibold text-ink aria-disabled:opacity-40'

  return (
    <div className="rounded-[20px] border border-rule bg-white p-3.5" data-garden>
      <div className="mb-2 flex items-baseline justify-between gap-3">
        <b className="text-[16px]">Your garden</b>
        <span className="text-xs text-slate">A sketch, not a survey</span>
      </div>
      <p className="mt-0 mb-2.5 text-sm text-slate">Drag the pool and the pieces into place, or select one and use the arrow keys. The 3D view follows, sun and all.</p>

      <svg
        ref={svgRef}
        viewBox={`0 0 ${g.w} ${g.l}`}
        role="group"
        aria-label={`Garden sketch, ${g.w} by ${g.l} metres`}
        className="block h-auto w-full touch-none rounded-xl select-none"
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        onPointerDown={() => setSelected(null)}
      >
        <defs>
          <pattern id="garden-grid" width={1} height={1} patternUnits="userSpaceOnUse">
            <path d="M1 0H0V1" fill="none" stroke="#0B1D2C" strokeOpacity={0.08} strokeWidth={0.04} />
          </pattern>
        </defs>
        <rect width={g.w} height={g.l} fill="#CFE3B8" />
        <rect width={g.w} height={g.l} fill="url(#garden-grid)" />
        {g.wall && <rect x={0.1} y={0.1} width={g.w - 0.2} height={g.l - 0.2} fill="none" stroke="#8E8676" strokeWidth={0.2} />}

        <g tabIndex={0} role="button" aria-label={`Pool, ${where(g.px, g.py)}. Arrow keys move it.`} onPointerDown={down({ kind: 'pool' })} onKeyDown={keys({ kind: 'pool' })} onFocus={() => setSelected({ kind: 'pool' })} className="cursor-move outline-none">
          <path d={poolPath} fill="#29B6D8" stroke={ring({ kind: 'pool' }) === 'none' ? '#0F6FB8' : '#FF6A4D'} strokeWidth={0.15} />
        </g>

        {g.items.map((it, index) => {
          const t: Target = { kind: 'item', index }
          const s = ITEM_SIZE[it.kind]
          return (
            <g
              key={index}
              tabIndex={0}
              role="button"
              aria-label={`${ITEM_NAMES[it.kind]}, ${where(it.x, it.y)}. Arrow keys move it, Delete removes it.`}
              onPointerDown={down(t)}
              onKeyDown={keys(t)}
              onFocus={() => setSelected(t)}
              className="cursor-move outline-none"
            >
              {it.kind === 'house' && <rect x={it.x - s.w / 2} y={it.y - s.l / 2} width={s.w} height={s.l} rx={0.3} fill="#F2EEE6" stroke={isSel(t) ? '#FF6A4D' : '#8E5A43'} strokeWidth={0.2} />}
              {it.kind === 'tree' && <circle cx={it.x} cy={it.y} r={s.w / 2} fill="#7FA866" fillOpacity={0.85} stroke={isSel(t) ? '#FF6A4D' : '#4E7A3A'} strokeWidth={0.15} />}
              {it.kind === 'gate' && (
                <rect
                  x={it.x - (it.y === 0 || it.y === g.l ? s.w / 2 : 0.4)}
                  y={it.y - (it.y === 0 || it.y === g.l ? 0.4 : s.w / 2)}
                  width={it.y === 0 || it.y === g.l ? s.w : 0.8}
                  height={it.y === 0 || it.y === g.l ? 0.8 : s.w}
                  fill="#FFFFFF"
                  stroke={isSel(t) ? '#FF6A4D' : '#0B1D2C'}
                  strokeWidth={0.15}
                />
              )}
              {it.kind !== 'gate' && (
                <text x={it.x} y={it.y + 0.35} textAnchor="middle" fontSize={0.9} fill="#0B1D2C" className="pointer-events-none font-sans">
                  {ITEM_NAMES[it.kind]}
                </text>
              )}
            </g>
          )
        })}

        {/* North arrow, top right. */}
        <g transform={`translate(${g.w - 1.6} 1.6) rotate(${g.north})`} aria-hidden="true">
          <circle r={1.2} fill="#FFFFFF" fillOpacity={0.85} />
          <path d="M0 -0.9 L0.45 0.5 L0 0.2 L-0.45 0.5 Z" fill="#0B1D2C" />
        </g>
      </svg>

      <div className="mt-2.5 flex flex-wrap items-center gap-2">
        <button type="button" className={btn} aria-disabled={hasHouse || g.items.length >= MAX_ITEMS} onClick={() => !hasHouse && add('house')}>+ House</button>
        <button type="button" className={btn} aria-disabled={g.items.length >= MAX_ITEMS} onClick={() => add('tree')}>+ Tree</button>
        <button type="button" className={btn} aria-disabled={g.items.length >= MAX_ITEMS} onClick={() => add('gate')}>+ Gate</button>
        {selected?.kind === 'item' && (
          <button type="button" className={`${btn} border-coral text-[#B43A20]`} onClick={() => remove(selected.index)}>
            Remove {ITEM_NAMES[g.items[selected.index]?.kind ?? 'tree'].toLowerCase()}
          </button>
        )}
      </div>

      <div className="mt-2.5 grid grid-cols-2 gap-2">
        {(['w', 'l'] as const).map((dim) => (
          <div key={dim} className="flex items-center justify-between gap-1 rounded-2xl border-2 border-[#C5D6DD] p-1">
            <button type="button" aria-label={dim === 'w' ? 'Plot narrower' : 'Plot shorter'} aria-disabled={g[dim] <= PLOT.min} onClick={() => resize(dim, -1)} className="flex size-11 items-center justify-center rounded-xl bg-paper text-xl font-bold aria-disabled:opacity-35">−</button>
            <span className="text-center leading-tight">
              <span className="block text-xs text-slate">{dim === 'w' ? 'Plot width' : 'Plot depth'}</span>
              <span className="font-mono text-[15px] font-semibold">{g[dim]} m</span>
            </span>
            <button type="button" aria-label={dim === 'w' ? 'Plot wider' : 'Plot longer'} aria-disabled={g[dim] >= PLOT.max} onClick={() => resize(dim, 1)} className="flex size-11 items-center justify-center rounded-xl bg-paper text-xl font-bold aria-disabled:opacity-35">+</button>
          </div>
        ))}
      </div>

      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
        <label className="flex min-h-11 items-center gap-2 text-sm font-semibold">
          <input type="checkbox" checked={g.wall} onChange={() => onChange({ ...g, wall: !g.wall })} className="size-5 accent-[#0F6FB8]" />
          Wall round the plot
        </label>
        <button type="button" className={btn} onClick={() => onChange({ ...g, north: g.north + 45 })} aria-label={`North points ${['up', 'up-right', 'right', 'down-right', 'down', 'down-left', 'left', 'up-left'][g.north / 45]}. Turn it.`}>
          <span aria-hidden="true" className="mr-1 inline-block" style={{ transform: `rotate(${g.north}deg)` }}>↑</span> North
        </button>
        <button type="button" className={`${btn} border-transparent text-slate`} onClick={onRemove}>
          Remove the sketch
        </button>
      </div>
    </div>
  )
}
