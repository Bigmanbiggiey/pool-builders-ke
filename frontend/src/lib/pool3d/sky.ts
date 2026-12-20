/** Sky, sun and time of day. The sky is drawn in the browser (Three.js Sky) and turned into the
 *  scene's lighting (PMREM), so nothing is downloaded.
 *
 *  Kenya sits on the equator: the sun rises about 06:30 and sets about 18:45 all year, and at noon
 *  it is nearly overhead. The pool's shallow end faces east here (the garden plot, phase H, will
 *  let the visitor set north). */

import { Color, PMREMGenerator, Scene, Vector3, type Texture, type WebGLRenderer } from 'three'
import { Sky } from 'three/addons/objects/Sky.js'

export type TimeId = 'morning' | 'noon' | 'golden' | 'night'

export const TIMES: { id: TimeId; label: string; hour: number }[] = [
  { id: 'morning', label: 'Morning', hour: 8.5 },
  { id: 'noon', label: 'Noon', hour: 12.5 },
  { id: 'golden', label: 'Golden hour', hour: 18.1 },
  { id: 'night', label: 'Night', hour: 20 },
]

const SUNRISE = 6.5
const SUNSET = 18.75

/** The nearest named time, for the slider's label. */
export function nearestTime(hour: number): TimeId {
  return TIMES.reduce((best, t) => (Math.abs(t.hour - hour) < Math.abs(best.hour - hour) ? t : best)).id
}

/** Direction to the sun (world: −x is east, y up), and how high it is in degrees.
 *  Below the horizon after sunset. A slight tilt to the side so noon shadows aren't perfectly round. */
export function sunAt(hour: number): { dir: Vector3; elevation: number } {
  const a = (Math.PI * (hour - SUNRISE)) / (SUNSET - SUNRISE)
  const dir = new Vector3(-Math.cos(a), Math.sin(a), 0.18).normalize()
  return { dir, elevation: (Math.asin(dir.y) * 180) / Math.PI }
}

export interface Lighting {
  sun: number
  hemi: number
  /** Strength of the sky's own light (PMREM). The sky shader is very bright, so this stays low. */
  env: number
  exposure: number
  /** 0 by day, 1 at night: pool lights on, caustics off. */
  night: number
  sunColor: Color
}

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

/** Light levels for an hour: bright at noon, warm and low at golden hour, dark at night. */
export function lightingAt(hour: number): Lighting {
  const { elevation } = sunAt(hour)
  const day = smooth(-4, 12, elevation)
  const warm = 1 - smooth(5, 30, elevation)
  return {
    sun: 1.7 * day,
    hemi: 0.12 + 0.25 * day,
    env: 0.03 + 0.05 * day,
    exposure: 0.5 + 0.35 * (1 - day),
    night: 1 - smooth(-6, 2, elevation),
    sunColor: new Color('#FFFFFF').lerp(new Color('#FFB46B'), warm * day),
  }
}

/** The sky dome in the scene, plus the environment lighting made from it. */
export class SkyLight {
  readonly sky = new Sky()
  private readonly pmrem: PMREMGenerator
  private readonly envScene = new Scene()
  private readonly envSky = new Sky()
  private env: Texture | null = null

  private readonly scene: Scene

  constructor(renderer: WebGLRenderer, scene: Scene) {
    this.scene = scene
    this.pmrem = new PMREMGenerator(renderer)
    for (const s of [this.sky, this.envSky]) {
      s.scale.setScalar(300)
      const u = s.material.uniforms
      u.turbidity.value = 3.5 // a little haze, like most days
      u.rayleigh.value = 2.4
      u.mieCoefficient.value = 0.005
      u.mieDirectionalG.value = 0.8
      u.cloudCoverage.value = 0.3
    }
    this.envSky.material.uniforms.cloudCoverage.value = 0 // lighting without cloud speckle
    this.envScene.add(this.envSky)
    scene.add(this.sky)
  }

  /** Point the sun and rebuild the environment light. */
  setHour(hour: number): void {
    const { dir } = sunAt(hour)
    this.sky.material.uniforms.sunPosition.value.copy(dir)
    this.envSky.material.uniforms.sunPosition.value.copy(dir)
    const next = this.pmrem.fromScene(this.envScene, 0, 0.1, 1000).texture
    this.env?.dispose()
    this.env = next
    this.scene.environment = next
  }

  /** Clouds drift slowly. */
  tick(seconds: number): void {
    this.sky.material.uniforms.time.value = seconds
  }

  dispose(): void {
    this.env?.dispose()
    this.pmrem.dispose()
    this.sky.geometry.dispose()
    this.sky.material.dispose()
    this.envSky.geometry.dispose()
    this.envSky.material.dispose()
  }
}
