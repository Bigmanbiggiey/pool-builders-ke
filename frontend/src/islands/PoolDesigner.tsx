import { useId, useMemo, useState, type ReactNode } from 'react'
import { toggleOption, whatsappHref, type QuoteSelection } from '../kit'
import { computePlan, describePlan, EXTRAS, GROUPS, INITIAL, labelPositions, readSelection, SHAPES, SIZES, VIEW_H, VIEW_W } from '../lib/designer'
import { logLead } from '../lib/leads'
import { designerMessage, gardenPhotoMessage } from '../lib/messages'

export interface PoolDesignerProps {
  whatsapp: string
}

const DIM = '#66D4E8'

/** Plan boxes use w/h; SVG rects need width/height. */
const box = (b: { x: number; y: number; w: number; h: number }) => ({ x: b.x, y: b.y, width: b.w, height: b.h })

export function PoolDesigner({ whatsapp }: PoolDesignerProps) {
  const [selection, setSelection] = useState<QuoteSelection>(INITIAL)
  const [location, setLocation] = useState('')
  const uid = useId()
  const plan = useMemo(() => computePlan(selection), [selection])
  const { shape, size, extras } = readSelection(selection)
  const extraLabels = extras.map((e) => EXTRAS[e])
  const message = designerMessage({
    shape: SHAPES[shape],
    size: SIZES[size].label,
    dims: plan.dims,
    extras: extraLabels,
    location,
  })
  const toggle = (group: string, option: string) => setSelection((s) => toggleOption(GROUPS, s, group, option))

  const onSend = () =>
    logLead({
      source: 'designer',
      shape: SHAPES[shape],
      size: `${SIZES[size].label} (${plan.dims})`,
      extras: extraLabels,
      county_text: location.trim().slice(0, 80),
      message_text: message,
    })

  const { x, y, w, h } = plan
  const dimY = y + h + 9
  const labels = labelPositions(plan)

  return (
    <div className="flex flex-wrap items-start gap-10">
      {/* Plan */}
      <figure className="blueprint-grid-fine m-0 min-w-0 flex-[1_1_600px] rounded-[28px] bg-navy p-6">
        <div className="mb-3 flex justify-between gap-3 font-mono text-xs text-aqua">
          <span>PLAN · NOT TO SCALE</span>
          <span aria-hidden="true" className="hidden text-right sm:inline">
            SPBK / {SHAPES[shape].toUpperCase()} / {SIZES[size].label.toUpperCase()}
          </span>
        </div>
        <div className="relative">
        <svg viewBox={`0 0 ${VIEW_W} ${VIEW_H}`} role="img" aria-label={describePlan(plan)} className="block h-auto w-full">
          {plan.deck && <rect {...box(plan.deck)} rx={5} fill="#EFDDC3" opacity={0.92} />}
          <path d={plan.poolPath} fill="#29B6D8" stroke="#E3F6FA" strokeWidth={0.6} />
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
        <figcaption className="mt-3.5 flex flex-wrap gap-2.5 text-[13px] text-mist">
          <span className="rounded-full bg-white/10 px-3 py-1.5">{SHAPES[shape]}</span>
          <span className="rounded-full bg-white/10 px-3 py-1.5">about {plan.dims}</span>
          <span className="rounded-full bg-white/10 px-3 py-1.5">{extraLabels.length ? extraLabels.join(' · ') : 'No extras'}</span>
        </figcaption>
      </figure>

      {/* Controls */}
      <div className="min-w-0 flex-[1_1_420px]">
        <fieldset className="m-0 mb-6 border-0 p-0">
          <legend className="mb-2.5 font-bold">Shape</legend>
          <div className="grid grid-cols-2 gap-2.5">
            {Object.entries(SHAPES).map(([id, label]) => (
              <Choice key={id} type="radio" name={`${uid}-shape`} checked={shape === id} onChange={() => toggle('shape', id)}>
                {label}
              </Choice>
            ))}
          </div>
        </fieldset>
        <fieldset className="m-0 mb-6 border-0 p-0">
          <legend className="mb-2.5 font-bold">Size</legend>
          <div className="grid grid-cols-3 gap-2.5">
            {Object.entries(SIZES).map(([id, s]) => (
              <Choice key={id} type="radio" name={`${uid}-size`} checked={size === id} onChange={() => toggle('size', id)}>
                {s.label}
                <span className="block font-mono text-xs font-medium text-slate">~{s.len} × {s.wid} m</span>
              </Choice>
            ))}
          </div>
        </fieldset>
        <fieldset className="m-0 mb-6 border-0 p-0">
          <legend className="mb-2.5 font-bold">Extras</legend>
          <div className="flex flex-wrap gap-2.5">
            {Object.entries(EXTRAS).map(([id, label]) => (
              <Choice key={id} type="checkbox" pill checked={extras.includes(id as keyof typeof EXTRAS)} onChange={() => toggle('extras', id)}>
                <span aria-hidden="true">{extras.includes(id as keyof typeof EXTRAS) ? '✓' : '+'}</span> {label}
              </Choice>
            ))}
          </div>
        </fieldset>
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
          href={whatsappHref(whatsapp, message)}
          onClick={onSend}
          target="_blank"
          rel="noopener"
          className="btn btn-coral mt-4 w-full text-lg"
        >
          Send my design on WhatsApp
        </a>
        <a
          href={whatsappHref(whatsapp, gardenPhotoMessage())}
          onClick={() => logLead({ source: 'garden_photo' })}
          target="_blank"
          rel="noopener"
          className="btn btn-white mt-2.5 w-full border-2 border-[#C5D6DD] text-[15px] font-semibold"
        >
          Not sure? Send us a photo of your garden
        </a>
      </div>
    </div>
  )
}

function Choice({
  type,
  name,
  checked,
  onChange,
  pill = false,
  children,
}: {
  type: 'radio' | 'checkbox'
  name?: string
  checked: boolean
  onChange: () => void
  pill?: boolean
  children: ReactNode
}) {
  return (
    <label
      className={`flex min-h-12 cursor-pointer flex-col items-center justify-center border-2 px-4 py-2 text-center font-semibold leading-tight has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-coral ${
        pill ? 'rounded-full' : 'rounded-2xl'
      } ${checked ? 'border-water bg-white' : 'border-[#C5D6DD] bg-transparent'}`}
    >
      <input type={type} name={name} checked={checked} onChange={onChange} className="sr-only" />
      <span>{children}</span>
    </label>
  )
}
