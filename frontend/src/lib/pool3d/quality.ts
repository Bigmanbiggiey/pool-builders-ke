/** Quality tiers (PLAN-3D.md, Realism). Picked on open from the graphics chip, then dropped a tier
 *  if the first frames are slow. Never climbs back while the view is open, so it doesn't flicker.
 *  "Lite" phones never get here: they have no 3D at all (support.ts). */

export type Tier = 'high' | 'phone' | 'low'

export interface TierSettings {
  /** Cap on the device pixel ratio. */
  pixelRatio: number
  /** Shadow map size; 0 means soft blobs only. */
  shadowMap: number
  /** Resolution of the refraction image, as a share of the canvas. */
  transmissionScale: number
  caustics: boolean
  bloom: boolean
  /** Draw idle frames (only the water moving) at most this often, in ms. */
  idleFrameMs: number
}

export const TIERS: Record<Tier, TierSettings> = {
  high: { pixelRatio: 2, shadowMap: 2048, transmissionScale: 1, caustics: true, bloom: true, idleFrameMs: 0 },
  phone: { pixelRatio: 1.5, shadowMap: 1024, transmissionScale: 0.5, caustics: true, bloom: false, idleFrameMs: 32 },
  low: { pixelRatio: 1, shadowMap: 0, transmissionScale: 0.35, caustics: false, bloom: false, idleFrameMs: 48 },
}

const ORDER: Tier[] = ['high', 'phone', 'low']

export const lower = (t: Tier): Tier => ORDER[Math.min(ORDER.length - 1, ORDER.indexOf(t) + 1)]

/** Older or software graphics: straight to the lowest tier. */
const WEAK = /swiftshader|llvmpipe|software|mali-[34]\d\d|mali-t\d|adreno \(tm\) [345]\d\d|powervr|sgx/i
/** Recent phone chips that handle the High tier. */
const STRONG_PHONE = /apple gpu|adreno \(tm\) (6[4-9]\d|[7-9]\d\d)|mali-g(7[1-9]|6[1-9]\d|7[1-9]\d)|immortalis|xclipse/i

export function initialTier(gpu: string, phone: boolean): Tier {
  if (WEAK.test(gpu)) return 'low'
  if (!phone) return 'high'
  return STRONG_PHONE.test(gpu) ? 'high' : 'phone'
}

/** The graphics chip's name, where the browser shares it. */
export function gpuName(gl: WebGLRenderingContext | WebGL2RenderingContext): string {
  try {
    const ext = gl.getExtension('WEBGL_debug_renderer_info')
    return String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)) || ''
  } catch {
    return ''
  }
}

export const isPhone = () => (navigator.maxTouchPoints ?? 0) > 0 && (window.matchMedia?.('(pointer: coarse)').matches ?? false)

/** Watches frame times while drawing every frame. After 60 frames (skipping 10 to warm up), a mean
 *  over 20 ms drops one tier and starts counting again at the new tier. */
export class FrameMonitor {
  private samples: number[] = []
  private skip = 10
  /** A full window came in under the limit: the tier holds, stop watching. */
  done = false

  tier: Tier
  private readonly onDrop: (tier: Tier) => void
  private readonly limitMs: number

  constructor(tier: Tier, onDrop: (tier: Tier) => void, limitMs = 20) {
    this.tier = tier
    this.onDrop = onDrop
    this.limitMs = limitMs
  }

  sample(ms: number): void {
    // Over 250 ms is a throttled or covered window, not a slow phone: no phone draws that slowly
    // and stays usable, and the browser slows rAF to about 1 fps for windows out of sight.
    if (this.done || this.tier === 'low' || !(ms > 0) || ms > 250) return
    if (this.skip > 0) {
      this.skip--
      return
    }
    this.samples.push(ms)
    // Clearly too slow (about 20 fps or worse over 10 frames): drop now rather than after a full window.
    const quick = this.samples.length === 10 && this.samples.reduce((a, b) => a + b, 0) / 10 > 50
    if (!quick && this.samples.length < 60) return
    const mean = this.samples.reduce((a, b) => a + b, 0) / this.samples.length
    this.samples = []
    if (mean > this.limitMs) {
      this.tier = lower(this.tier)
      this.skip = 10
      this.onDrop(this.tier)
    } else {
      this.done = true
    }
  }

  /** Still measuring: draw every frame so the frame times mean something. */
  get watching(): boolean {
    return !this.done && this.tier !== 'low'
  }
}
