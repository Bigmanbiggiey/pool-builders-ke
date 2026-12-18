import { useSyncExternalStore } from 'react'

/**
 * How much visual effect a device can handle.
 * - high: full 3D, high pixel density
 * - mid:  3D at 1x pixel density, no expensive extras (e.g. integrated GPUs like Intel UHD)
 * - low:  no WebGL/canvas effects; show posters and still images instead
 */
export type DeviceTier = 'low' | 'mid' | 'high'

export interface TierSignals {
  /** Manual override from `?tier=low|mid|high` — for testing on a fast machine. */
  override?: string | null
  reducedMotion: boolean
  saveData: boolean
  effectiveType?: string
  /** GB of RAM, Chromium only (rounded, capped at 8). */
  deviceMemory?: number
  cores?: number
  webgl: boolean
  gpuRenderer?: string
}

const TIERS: readonly DeviceTier[] = ['low', 'mid', 'high']
const SOFTWARE_GPU = /swiftshader|llvmpipe|software|basic render/i
const INTEGRATED_GPU = /intel|mali|adreno \(tm\) [1-5]\d\d|powervr|apple gpu|videocore/i

/** Pure classification so it can be unit-tested without a browser. */
export function classifyTier(s: TierSignals): DeviceTier {
  if (s.override && (TIERS as readonly string[]).includes(s.override)) {
    return s.override as DeviceTier
  }

  if (!s.webgl || s.reducedMotion || s.saveData) return 'low'
  if (s.effectiveType === 'slow-2g' || s.effectiveType === '2g') return 'low'
  if (s.gpuRenderer && SOFTWARE_GPU.test(s.gpuRenderer)) return 'low'
  if ((s.deviceMemory ?? 8) <= 2 || (s.cores ?? 8) <= 2) return 'low'

  if ((s.deviceMemory ?? 8) <= 4 || (s.cores ?? 8) <= 4) return 'mid'
  if (s.effectiveType === '3g') return 'mid'
  if (s.gpuRenderer && INTEGRATED_GPU.test(s.gpuRenderer)) return 'mid'

  return 'high'
}

interface NavigatorExtras {
  deviceMemory?: number
  connection?: { saveData?: boolean; effectiveType?: string }
}

function readGpu(): { webgl: boolean; gpuRenderer?: string } {
  try {
    const canvas = document.createElement('canvas')
    const gl = (canvas.getContext('webgl2') ?? canvas.getContext('webgl')) as WebGLRenderingContext | null
    if (!gl) return { webgl: false }
    const info = gl.getExtension('WEBGL_debug_renderer_info')
    const gpuRenderer = info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : undefined
    gl.getExtension('WEBGL_lose_context')?.loseContext()
    return { webgl: true, gpuRenderer }
  } catch {
    return { webgl: false }
  }
}

const REDUCED_MOTION = '(prefers-reduced-motion: reduce)'

export function readTierSignals(): TierSignals {
  const nav = navigator as Navigator & NavigatorExtras
  return {
    override: new URLSearchParams(location.search).get('tier'),
    reducedMotion: matchMedia(REDUCED_MOTION).matches,
    saveData: nav.connection?.saveData ?? false,
    effectiveType: nav.connection?.effectiveType,
    deviceMemory: nav.deviceMemory,
    cores: nav.hardwareConcurrency,
    ...readGpu(),
  }
}

// GPU probing creates a WebGL context, so do it once and share the result.
let cachedSignals: TierSignals | undefined
let cachedTier: DeviceTier | undefined

export function getTierSignals(): TierSignals {
  cachedSignals ??= readTierSignals()
  return cachedSignals
}

export function getDeviceTier(): DeviceTier {
  cachedTier ??= classifyTier(getTierSignals())
  return cachedTier
}

function subscribe(onChange: () => void) {
  const mq = matchMedia(REDUCED_MOTION)
  const handler = () => {
    cachedSignals = { ...getTierSignals(), reducedMotion: mq.matches }
    cachedTier = classifyTier(cachedSignals)
    onChange()
  }
  mq.addEventListener('change', handler)
  return () => mq.removeEventListener('change', handler)
}

/** Device tier for choosing between 3D, video and still-image versions of an effect. */
export function useDeviceTier(): DeviceTier {
  return useSyncExternalStore(subscribe, getDeviceTier, () => 'low')
}

function subscribeMotion(onChange: () => void) {
  const mq = matchMedia(REDUCED_MOTION)
  mq.addEventListener('change', onChange)
  return () => mq.removeEventListener('change', onChange)
}

/** True when the user has asked the OS to minimise animation. */
export function usePrefersReducedMotion(): boolean {
  return useSyncExternalStore(subscribeMotion, () => matchMedia(REDUCED_MOTION).matches, () => true)
}
