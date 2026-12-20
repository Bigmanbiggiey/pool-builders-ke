import { useId, type ReactNode } from 'react'
import {
  LAYER_HINTS, LAYER_NAMES, LAYERS, lookOf, pickOf, resolve,
  type Catalogue, type Layer, type Look, type MaterialPick,
} from '../lib/materials'
import { lookStack, swatchBackground } from '../lib/swatches'

export interface MaterialStudioProps {
  catalogue: Catalogue
  value: MaterialPick | undefined
  /** A whole look, or one surface changed. */
  onLook: (look: Look) => void
  onSurface: (layer: Layer, key: string) => void
  /** The picks before the last change, for "Compare". */
  previous?: MaterialPick
  onCompare: () => void
}

/** "Make it yours": six looks, then one row of swatches per surface. Every row is a radio group
 *  (native radios inside the cards), so it works with a keyboard and a screen reader. */
export function MaterialStudio({ catalogue, value, onLook, onSurface, previous, onCompare }: MaterialStudioProps) {
  const uid = useId()
  const current = lookOf(value, catalogue)
  const prevLook = lookOf(previous, catalogue)
  const looks = catalogue.looks.filter((l) => resolve(pickOf(l), catalogue))

  return (
    <section aria-labelledby={`${uid}-h`} className="m-0 mb-6" data-material-studio>
      <h3 id={`${uid}-h`} className="m-0 text-xl font-extrabold">Make it yours</h3>
      <p className="mt-1 mb-3 text-sm text-slate">Start from a look, then change any surface. The water changes colour with the finish.</p>

      {looks.length > 0 && (
        <fieldset className="m-0 mb-4 border-0 p-0">
          <legend className="mb-2 font-bold">Pick a look</legend>
          <Row>
            {looks.map((look) => {
              const m = resolve(pickOf(look), catalogue)!
              const s = lookStack(m)
              const on = current?.key === look.key
              return (
                <Card key={look.key} name={`${uid}-look`} checked={on} onChange={() => onLook(look)} width="w-[150px]">
                  <span aria-hidden="true" className="flex h-[88px] flex-col overflow-hidden rounded-xl">
                    <span className="h-[18px]" style={{ background: s.deck }} />
                    <span className="h-2" style={{ background: s.coping }} />
                    <span className="h-2" style={{ background: s.band }} />
                    <span className="flex-1" style={{ background: s.water }} />
                  </span>
                  <span className="mt-2 block font-display text-base font-extrabold">{look.name}</span>
                  <span className="mt-0.5 block min-h-[34px] text-[12.5px] leading-snug font-normal text-slate">{look.line}</span>
                </Card>
              )
            })}
          </Row>
        </fieldset>
      )}

      {previous && (
        <button type="button" onClick={onCompare} className="btn mb-4 min-h-11 w-full border-2 border-water bg-white text-[15px] font-semibold text-ink">
          <span aria-hidden="true">⇄</span> Compare with {prevLook ? prevLook.name : 'your last mix'}
        </button>
      )}

      {LAYERS.filter((layer) => catalogue.layers[layer].length > 0).map((layer) => (
        <fieldset key={layer} className="m-0 mb-3 border-0 p-0" data-layer={layer}>
          <legend className="mb-1.5 flex w-full items-baseline justify-between gap-2">
            <span className="font-bold">{LAYER_NAMES[layer]}</span>
            <span className="text-xs text-slate">{LAYER_HINTS[layer]}</span>
          </legend>
          <Row>
            {catalogue.layers[layer].map((o) => (
              <Card key={o.key} name={`${uid}-${layer}`} checked={value?.[layer] === o.key} onChange={() => onSurface(layer, o.key)} width="w-[118px]">
                <span aria-hidden="true" className="block h-[70px] rounded-[11px] shadow-[inset_0_0_0_1px_rgba(11,29,44,.08)]" style={{ background: swatchBackground(o) }} />
                <span className="mt-1.5 block min-h-[34px] text-[13.5px] leading-tight font-bold">{o.name}</span>
                {o.line && <span className="mt-0.5 block text-xs leading-snug font-normal text-slate">{o.line}</span>}
              </Card>
            ))}
          </Row>
        </fieldset>
      ))}
    </section>
  )
}

function Row({ children }: { children: ReactNode }) {
  return <div className="-mx-1 flex snap-x snap-mandatory gap-2.5 overflow-x-auto px-1 pt-1 pb-2 [scrollbar-width:none]">{children}</div>
}

function Card({ name, checked, onChange, width, children }: { name: string; checked: boolean; onChange: () => void; width: string; children: ReactNode }) {
  return (
    <label
      className={`relative flex-none snap-start cursor-pointer rounded-[18px] border-[2.5px] bg-white p-1.5 text-left text-ink has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-coral ${width} ${
        checked ? 'border-water' : 'border-[#DCE6EA]'
      }`}
    >
      <input type="radio" name={name} checked={checked} onChange={onChange} className="sr-only" />
      {children}
      {checked && (
        <span aria-hidden="true" className="absolute top-3 right-3 flex size-6 items-center justify-center rounded-full bg-water text-sm text-white">
          ✓
        </span>
      )}
    </label>
  )
}
