/** The 3D scene (Three.js). Loaded only after the visitor taps "3D": never import this from the
 *  designer directly, only through `islands/pool3d/Pool3D.tsx` with `import()`.
 *
 *  G1: the basic scene from any outline: ground, deck, walls, floor, water, steps, jacuzzi, lamps.
 *  Renders on demand (after a change or a resize), never in a loop. */

import {
  ACESFilmicToneMapping, BoxGeometry, BufferGeometry, CircleGeometry, Color, CylinderGeometry, DirectionalLight,
  DoubleSide, Float32BufferAttribute, Group, HemisphereLight, Mesh, MeshStandardMaterial, Path, PerspectiveCamera,
  Scene, Shape, ShapeGeometry, SphereGeometry, Vector2, Vector3, WebGLRenderer, type Material, type Object3D,
} from 'three'
import type { Design } from '../designer'
import { poolModel, type Box, type Pool3DModel, type Pt } from './geometry'

export interface PoolScene {
  update(design: Design): void
  resize(width: number, height: number): void
  dispose(): void
}

export const COLORS = {
  sky: '#BFE3F2',
  ground: '#AFC39A',
  deck: '#EFDDC3',
  wall: '#DDF6FB',
  floor: '#4FB9D8',
  water: '#29B6D8',
  step: '#D3F6FB',
  jacuzziSide: '#D2C9BA',
  jacuzziRim: '#F6F3EC',
  jacuzziWater: '#5FD0E6',
  lamp: '#FFF6B8',
} as const

/** Camera: a 3/4 view from the near, shallow-end corner. */
const CAMERA = { fov: 40, azimuth: 32, elevation: 34 }
const WATER_LEVEL = -0.12
const GROUND_SIZE = 80

export function createPoolScene(canvas: HTMLCanvasElement): PoolScene {
  const renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'low-power' })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
  renderer.toneMapping = ACESFilmicToneMapping

  const scene = new Scene()
  scene.background = new Color(COLORS.sky)
  scene.add(new HemisphereLight('#EAF6FF', '#C9B89A', 1.6))
  const sun = new DirectionalLight('#FFFFFF', 2.4)
  sun.position.set(-6, 12, 8)
  scene.add(sun)

  const camera = new PerspectiveCamera(CAMERA.fov, 16 / 10, 0.1, 400)
  let pool: Group | null = null
  let model: Pool3DModel | null = null
  let aspect = 16 / 10

  const render = () => renderer.render(scene, camera)

  const frame = () => {
    if (!model) return
    const b = model.bounds
    const hx = (b.x1 - b.x0) / 2, hz = (b.y1 - b.y0) / 2
    // The corners of everything drawn, from the floor up to head height (the 1.7 m figure, G2).
    const corners: Vector3[] = []
    for (const x of [-hx, hx]) for (const z of [-hz, hz]) for (const y of [-model.depth, 1.8]) corners.push(new Vector3(x, y, z))
    const az = (CAMERA.azimuth * Math.PI) / 180, el = (CAMERA.elevation * Math.PI) / 180
    const dir = new Vector3(-Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el))
    const target = new Vector3(0, 0, 0)
    camera.aspect = aspect
    camera.updateProjectionMatrix()
    // Move in or out until the drawing just fills the frame (a few rounds settle it).
    let dist = Math.hypot(hx, hz) * 3
    for (let i = 0; i < 6; i++) {
      camera.position.copy(dir).multiplyScalar(dist).add(target)
      camera.lookAt(target)
      camera.updateMatrixWorld()
      const pts = corners.map((c) => c.clone().project(camera))
      const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y)
      // Re-centre on the drawing, then scale the distance by how much of the frame it fills.
      const cx = (Math.max(...xs) + Math.min(...xs)) / 2, cy = (Math.max(...ys) + Math.min(...ys)) / 2
      const fill = Math.max((Math.max(...xs) - Math.min(...xs)) / 2, (Math.max(...ys) - Math.min(...ys)) / 2) / 0.9
      const right = new Vector3().setFromMatrixColumn(camera.matrixWorld, 0), up = new Vector3().setFromMatrixColumn(camera.matrixWorld, 1)
      const halfH = Math.tan((CAMERA.fov * Math.PI) / 360) * dist
      target.addScaledVector(right, cx * halfH * aspect).addScaledVector(up, cy * halfH)
      dist *= fill
    }
    camera.position.copy(dir).multiplyScalar(dist).add(target)
    camera.lookAt(target)
  }

  return {
    update(design) {
      if (pool) {
        scene.remove(pool)
        disposeTree(pool)
      }
      model = poolModel(design)
      pool = buildPool(model)
      scene.add(pool)
      frame()
      render()
    },
    resize(width, height) {
      if (width < 1 || height < 1) return
      aspect = width / height
      renderer.setSize(width, height, false)
      frame()
      render()
    },
    dispose() {
      if (pool) disposeTree(pool)
      renderer.dispose()
      renderer.forceContextLoss()
    },
  }
}

/* ---------- Building the pool ---------- */

const mat = (color: string, extra: Partial<ConstructorParameters<typeof MeshStandardMaterial>[0]> = {}) =>
  new MeshStandardMaterial({ color, roughness: 0.85, metalness: 0, ...extra })

/** A flat shape in the deck plane (y = height), from points in pool metres. */
function flat(points: readonly Pt[], toWorld: (p: Pt) => [number, number], height: number, holes: (readonly Pt[])[] = []): BufferGeometry {
  // Shape space (u, v) = (x, -z): rotating −90° about X lays it flat with v → −z.
  const uv = (p: Pt) => { const [x, z] = toWorld(p); return new Vector2(x, -z) }
  const shape = new Shape(points.map(uv))
  for (const hole of holes) shape.holes.push(new Path(hole.map(uv)))
  const geo = new ShapeGeometry(shape)
  geo.rotateX(-Math.PI / 2)
  geo.translate(0, height, 0)
  return geo
}

const rect = (b: Box): Pt[] => [[b.x0, b.y0], [b.x1, b.y0], [b.x1, b.y1], [b.x0, b.y1]]

export function buildPool(m: Pool3DModel): Group {
  const group = new Group()
  group.name = 'pool'
  // Centre the drawing on the origin so the camera can orbit it.
  const cx = (m.bounds.x0 + m.bounds.x1) / 2, cy = (m.bounds.y0 + m.bounds.y1) / 2
  const toWorld = (p: Pt): [number, number] => [p[0] - cx, p[1] - cy]
  const add = (geo: BufferGeometry, material: Material, name: string) => {
    const mesh = new Mesh(geo, material)
    mesh.name = name
    group.add(mesh)
    return mesh
  }

  // Ground with a hole for the deck (or the pool), then the deck with a hole for the pool.
  const g = GROUND_SIZE / 2
  const groundOuter: Pt[] = [[cx - g, cy - g], [cx + g, cy - g], [cx + g, cy + g], [cx - g, cy + g]]
  add(flat(groundOuter, toWorld, -0.02, [m.deck ? rect(m.deck) : m.outline]), mat(COLORS.ground), 'ground')
  if (m.deck) add(flat(rect(m.deck), toWorld, 0, [m.outline]), mat(COLORS.deck), 'deck')

  // Walls: one quad per outline edge, from the deck down to the floor.
  const pos: number[] = []
  m.outline.forEach((a, i) => {
    const b = m.outline[(i + 1) % m.outline.length]
    const [ax, az] = toWorld(a), [bx, bz] = toWorld(b)
    pos.push(ax, 0, az, bx, 0, bz, bx, -m.depth, bz, ax, 0, az, bx, -m.depth, bz, ax, -m.depth, az)
  })
  const walls = new BufferGeometry()
  walls.setAttribute('position', new Float32BufferAttribute(pos, 3))
  walls.computeVertexNormals()
  add(walls, mat(COLORS.wall, { side: DoubleSide }), 'walls')

  add(flat(m.outline, toWorld, -m.depth), mat(COLORS.floor), 'floor')

  for (const [i, s] of m.steps.entries()) {
    const h = s.top + m.depth
    const geo = new BoxGeometry(s.x1 - s.x0, h, s.y1 - s.y0)
    const [x, z] = toWorld([(s.x0 + s.x1) / 2, (s.y0 + s.y1) / 2])
    geo.translate(x, -m.depth + h / 2, z)
    add(geo, mat(COLORS.step), `step-${i + 1}`)
  }

  for (const [i, l] of m.lamps.entries()) {
    const [x, z] = toWorld(l)
    const geo = new SphereGeometry(0.09, 12, 8)
    geo.translate(x, -0.5, z)
    add(geo, mat(COLORS.lamp, { emissive: COLORS.lamp, emissiveIntensity: 1.5 }), `lamp-${i + 1}`)
  }

  if (m.jacuzzi) {
    const j = m.jacuzzi
    const [x, z] = toWorld([j.cx, j.cy])
    const side = new CylinderGeometry(j.r, j.r, j.height, 48)
    side.translate(x, j.height / 2, z)
    add(side, mat(COLORS.jacuzziSide), 'jacuzzi')
    const water = new CircleGeometry(j.r - 0.15, 48)
    water.rotateX(-Math.PI / 2)
    water.translate(x, j.height + 0.005, z)
    add(water, mat(COLORS.jacuzziWater, { roughness: 0.2 }), 'jacuzzi-water')
  }

  // Water last: see-through, so the floor and steps show.
  add(flat(m.outline, toWorld, WATER_LEVEL), mat(COLORS.water, { transparent: true, opacity: 0.5, roughness: 0.15, depthWrite: false }), 'water')
  return group
}

function disposeTree(root: Object3D) {
  root.traverse((o) => {
    if (o instanceof Mesh) {
      o.geometry.dispose()
      const ms = Array.isArray(o.material) ? o.material : [o.material]
      ms.forEach((x: Material) => x.dispose())
    }
  })
}
