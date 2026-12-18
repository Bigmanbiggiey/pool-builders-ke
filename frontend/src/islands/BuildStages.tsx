import { useState } from 'react'

export interface Stage {
  n: number
  title: string
  description: string
  duration: string
}

export interface BuildStagesProps {
  stages: Stage[]
}

/** Opacity of a layer that appears at stage `from`. Earlier layers stay faintly visible as a hint. */
export const layer = (current: number, from: number) => (current >= from ? 1 : 0.07)

/**
 * E's "Every stage matters" section: a cross-section (section A–A) that builds up stage by stage,
 * stepped with Previous/Next or by picking a stage. It is a small SVG, cheap on any phone, so it has
 * no low-tier swap; reduced motion only turns off the fades. Without JS, the server list shows.
 */
export function BuildStages({ stages }: BuildStagesProps) {
  const total = stages.length
  const [current, setCurrent] = useState(total)
  if (!total) return null

  const stage = stages[current - 1]
  const o = (n: number) => layer(current, n)

  return (
    <div className="flex flex-wrap items-start gap-10">
      <div className="blueprint-grid-fine min-w-0 flex-[1_1_560px] rounded-[28px] bg-navy p-6">
        <div className="mb-3 font-mono text-xs text-aqua">
          SECTION A–A · STAGE {current} / {total}
        </div>
        <svg viewBox="0 0 560 340" className="block h-auto w-full" role="img" aria-label={`Pool cross-section at stage ${current}: ${stage.title}`}>
          <g className="[&>*]:transition-opacity [&>*]:duration-300 motion-reduce:[&>*]:transition-none">
            <rect x="0" y="54" width="560" height="286" rx="14" fill="#8C7A5E" />
            {/* excavation */}
            <path d="M34 54 H460 V256 Q460 278 438 278 H56 Q34 278 34 256 Z" fill="#0B1D2C" opacity={o(2)} />
            {/* hardcore base */}
            <path d="M34 54 H44 V258 Q44 268 56 268 H438 Q450 268 450 258 V54 H460 V256 Q460 278 438 278 H56 Q34 278 34 256 Z" fill="#A9A398" opacity={o(3)} />
            {/* steel */}
            <path d="M58 54 V246 Q58 254 66 254 H428 Q436 254 436 246 V54" fill="none" stroke="#FF6A4D" strokeWidth="3" strokeDasharray="8 6" opacity={o(4)} />
            {/* concrete shell */}
            <path d="M44 54 H58 V244 Q58 254 68 254 H426 Q436 254 436 244 V54 H450 V256 Q450 268 438 268 H56 Q44 268 44 256 Z" fill="#C9CED0" opacity={o(5)} />
            {/* plumbing & pump */}
            <g opacity={o(6)}>
              <rect x="482" y="16" width="56" height="34" rx="6" fill="#E3F6FA" />
              <text x="510" y="38" textAnchor="middle" fontSize="13" fontWeight="600" fill="#0B1D2C">Pump</text>
              <path d="M507 50 V104 H460" fill="none" stroke="#E3F6FA" strokeWidth="3" />
            </g>
            {/* plaster & tiles, coping */}
            <path d="M63 54 V240 Q63 249 72 249 H422 Q431 249 431 240 V54" fill="none" stroke="#8FE6F5" strokeWidth="5" opacity={o(7)} />
            <rect x="26" y="48" width="442" height="7" rx="3" fill="#EFDDC3" opacity={o(7)} />
            {/* water */}
            <path d="M66 68 H428 V238 Q428 246 420 246 H74 Q66 246 66 238 Z" fill="#29B6D8" opacity={o(8)} />
            {/* stage 1: the drawn outline */}
            <g opacity={current === 1 ? 1 : 0}>
              <path d="M34 54 H460 V256 Q460 278 438 278 H56 Q34 278 34 256 Z" fill="rgba(102,212,232,.08)" stroke="#66D4E8" strokeWidth="2" strokeDasharray="7 6" />
              <text x="247" y="170" textAnchor="middle" fontSize="15" fontWeight="600" fill="#E3F6FA">Shape, size &amp; depth to suit your site</text>
            </g>
          </g>
          <text x="0" y="40" fontSize="12" fill="#66D4E8" fontFamily="IBM Plex Mono, monospace">GROUND LEVEL</text>
        </svg>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-4">
          <p className="m-0 text-[15px] text-mist" aria-live="polite">
            <b className="text-white">{stage.title}</b>
            {stage.duration ? ` · ${stage.duration}` : ''}
          </p>
          <div className="flex gap-2.5">
            <button
              type="button"
              aria-label="Previous stage"
              disabled={current === 1}
              onClick={() => setCurrent((c) => Math.max(1, c - 1))}
              className="size-12 cursor-pointer rounded-2xl border-[1.5px] border-[#5E7C93] bg-transparent text-xl text-white disabled:cursor-default disabled:opacity-40"
            >
              ‹
            </button>
            <button
              type="button"
              aria-label={current === total ? 'Back to the first stage' : 'Next stage'}
              onClick={() => setCurrent((c) => (c >= total ? 1 : c + 1))}
              className="size-12 cursor-pointer rounded-2xl border-0 bg-coral text-xl text-[#1B1B1B]"
            >
              ›
            </button>
          </div>
        </div>
      </div>
      <ol className="m-0 flex min-w-0 flex-[1_1_400px] list-none flex-col gap-1.5 p-0">
        {stages.map((s) => {
          const isCurrent = s.n === current
          const done = s.n < current
          return (
            <li key={s.n}>
              <button
                type="button"
                aria-current={isCurrent ? 'step' : undefined}
                onClick={() => setCurrent(s.n)}
                className={`flex w-full cursor-pointer items-start gap-3.5 rounded-[18px] border-0 px-4 py-3 text-left text-ink ${
                  isCurrent ? 'bg-aqua-tint' : 'bg-transparent hover:bg-aqua-tint/50'
                }`}
              >
                <span
                  className={`flex size-[34px] flex-none items-center justify-center rounded-xl text-sm font-bold ${
                    isCurrent ? 'bg-coral text-[#1B1B1B]' : done ? 'bg-navy text-white' : 'bg-[#E4EBEE] text-slate'
                  }`}
                >
                  {s.n}
                </span>
                <span>
                  <b className="block font-display text-lg">{s.title}</b>
                  <span className="text-[15px] leading-snug text-slate">{s.description}</span>
                </span>
              </button>
            </li>
          )
        })}
      </ol>
    </div>
  )
}
