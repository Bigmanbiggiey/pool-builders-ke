import { useEffect, useState, type ComponentType } from 'react'
import type { Design } from '../lib/designer'
import type { Catalogue, ResolvedMaterials } from '../lib/materials'
import type { Pool3DProps } from './pool3d/Pool3D'

export interface PoolViewerProps {
  /** The saved design's link query (shape=…&size=…). */
  query: string
  materials?: Catalogue | null
}

/** Studio, on a lead: the customer's 3D view, to turn and look round. The same Pool3D component,
 *  loaded on tap (Studio pages stay light). Where 3D can't run, the server's plan and side cut do.
 *  It reads the design through the designer's own chunk (viewerDesign), importing only types here. */
export function PoolViewer({ query, materials = null }: PoolViewerProps) {
  const [shown, setShown] = useState<{ design: Design; materials: ResolvedMaterials | null } | null>(null)
  const [Viewer, setViewer] = useState<ComponentType<Pool3DProps> | null>(null)
  const [state, setState] = useState<'idle' | 'loading' | 'failed'>('idle')

  useEffect(() => {
    void import('./PoolDesigner').then((m) => m.viewerDesign(query, materials)).then(setShown)
  }, [query])

  if (!shown || state === 'failed') return null
  if (!Viewer) {
    return (
      <button
        type="button"
        onClick={() => {
          setState('loading')
          import('./PoolDesigner').then((d) => d.loadPool3D()).then((m) => setViewer(() => m.Pool3D)).catch(() => setState('failed'))
        }}
        className="flex min-h-12 w-full cursor-pointer items-center justify-center rounded-[14px] border-2 border-[#C5D6DD] bg-white text-[15px] font-semibold text-navy"
      >
        {state === 'loading' ? 'Loading 3D…' : 'Look round it in 3D'}
      </button>
    )
  }
  return (
    <div className="rounded-xl bg-navy p-3 text-mist" role="img" aria-label="Their pool in 3D">
      <Viewer design={shown.design} materials={shown.materials} onFail={() => setState('failed')} />
    </div>
  )
}
