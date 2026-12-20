/** Camera poses for the 3D view: the four camera buttons, turning, and "Stand here" spots.
 *  World space: x along the pool's length, y up, z across its width (towards the viewer). */

import { PerspectiveCamera, Vector3 } from 'three'

export type CameraView = 'corner' | 'top' | 'eye' | 'cut'

export const VIEWS: { id: CameraView; label: string }[] = [
  { id: 'corner', label: 'Corner' },
  { id: 'top', label: 'Top' },
  { id: 'eye', label: 'Eye level' },
  { id: 'cut', label: 'Side cut' },
]

/** Views that turn with a sideways drag. Top matches the plan; the side cut is head-on. */
export const TURNS: Record<CameraView, boolean> = { corner: true, top: false, eye: true, cut: false }

export const DEFAULT_AZIMUTH = 32
export const CORNER_ELEVATION = 34

export interface Pose {
  pos: Vector3
  target: Vector3
  up: Vector3
  fov: number
}

const rad = (deg: number) => (deg * Math.PI) / 180
export const UP = new Vector3(0, 1, 0)
/** Top view: +x right and +z down the screen, like the plan. */
export const TOP_UP = new Vector3(0, 0, -1)

/** Direction from the target towards the camera, for an azimuth and elevation in degrees.
 *  Azimuth 0 is straight in front (+z); positive turns towards the shallow end (−x). */
export function direction(azimuth: number, elevation: number): Vector3 {
  const a = rad(azimuth), e = rad(elevation)
  return new Vector3(-Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e))
}

/** Distance from `target` along `dir` at which all `points` fit in the frame (with a small margin). */
export function fitDistance(points: Vector3[], target: Vector3, dir: Vector3, up: Vector3, fov: number, aspect: number, margin = 0.9): number {
  const cam = new PerspectiveCamera(fov, aspect, 0.05, 1000)
  cam.up.copy(up)
  let dist = Math.max(1, ...points.map((p) => p.distanceTo(target))) * 2.5
  for (let i = 0; i < 8; i++) {
    cam.position.copy(dir).multiplyScalar(dist).add(target)
    cam.lookAt(target)
    cam.updateMatrixWorld()
    cam.updateProjectionMatrix()
    let extent = 0
    for (const p of points) {
      const q = p.clone().project(cam)
      // A point behind the camera: back off a lot.
      if (q.z > 1 || q.z < -1) { extent = Math.max(extent, 2); continue }
      extent = Math.max(extent, Math.abs(q.x), Math.abs(q.y))
    }
    dist *= extent / margin
  }
  return dist
}

/** Smooth start and stop, for camera glides. */
export const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2)

export function lerpPose(a: Pose, b: Pose, t: number): Pose {
  const k = easeInOut(Math.min(1, Math.max(0, t)))
  return {
    pos: a.pos.clone().lerp(b.pos, k),
    target: a.target.clone().lerp(b.target, k),
    up: a.up.clone().lerp(b.up, k).normalize(),
    fov: a.fov + (b.fov - a.fov) * k,
  }
}
