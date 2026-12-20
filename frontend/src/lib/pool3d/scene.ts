/** The 3D scene (Three.js). Loaded only after the visitor taps "3D": never import this from the
 *  designer directly, only through `islands/pool3d/Pool3D.tsx` with `import()`.
 *
 *  G1: the scene from any outline: ground, deck, walls, floor, water, steps, jacuzzi, lamps.
 *  G2: the size check: a 1.7 m person, loungers, metre labels, four camera views, turning by drag,
 *  "Stand here" spots and a side cut.
 *  Draws on demand: after a change, and frame by frame only while the camera glides or coasts. */

import {
  ACESFilmicToneMapping, BoxGeometry, BufferGeometry, CapsuleGeometry, CircleGeometry, Color, CylinderGeometry,
  DirectionalLight, DoubleSide, Float32BufferAttribute, Group, HemisphereLight, Mesh, MeshBasicMaterial,
  MeshStandardMaterial, Path, PerspectiveCamera, Plane, Scene, Shape, ShapeGeometry, SphereGeometry, Vector2, Vector3,
  WebGLRenderer, type Material, type Object3D,
} from 'three'
import type { Design } from '../designer'
import {
  CORNER_ELEVATION, DEFAULT_AZIMUTH, direction, fitDistance, lerpPose, TOP_UP, TURNS, UP, type CameraView, type Pose,
} from './camera'
import { poolModel, type Box, type Pool3DModel, type Pt } from './geometry'
import {
  cutLine, EYE_HEIGHT, loungers, LOUNGER, nearSides, PERSON_HEIGHT, personSpot, spansAt, spots, type Spot,
} from './props'

export type { CameraView } from './camera'
export type { Spot } from './props'

/** A metre label to draw over the canvas, in CSS pixels from its top left. */
export interface Label {
  id: 'length' | 'width' | 'person'
  text: string
  x: number
  y: number
  visible: boolean
}

export interface PoolScene {
  update(design: Design): void
  resize(width: number, height: number): void
  setView(view: CameraView): void
  /** Turn the camera round the pool by a number of degrees (corner and eye-level views). */
  turn(degrees: number): void
  /** Let go after a drag: keep turning and slow down. Degrees per frame. */
  fling(degreesPerFrame: number): void
  spots(): Spot[]
  goTo(id: Spot['id']): void
  onLabels(cb: (labels: Label[]) => void): void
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
  jacuzziWater: '#5FD0E6',
  lamp: '#FFF6B8',
  person: '#0B1D2C',
  cushion: '#FFFFFF',
  frame: '#AFC0C8',
  earth: '#8A6E50',
} as const

const FOV = 40
const SPOT_FOV = 60
const WATER_LEVEL = -0.12
const GROUND_SIZE = 80
const GLIDE_MS = 650
const HEAD_ROOM = 1.8

const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false

export function createPoolScene(canvas: HTMLCanvasElement): PoolScene {
  const renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'low-power' })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
  renderer.toneMapping = ACESFilmicToneMapping
  renderer.localClippingEnabled = true

  const scene = new Scene()
  scene.background = new Color(COLORS.sky)
  scene.add(new HemisphereLight('#EAF6FF', '#C9B89A', 1.6))
  const sun = new DirectionalLight('#FFFFFF', 2.4)
  sun.position.set(-6, 12, 8)
  scene.add(sun)

  const camera = new PerspectiveCamera(FOV, 16 / 10, 0.05, 400)
  // The side cut: everything nearer the camera than this plane is cut away. Far off when not cutting.
  const cut = new Plane(new Vector3(0, 0, -1), 1e6)

  let pool: Group | null = null
  let model: Pool3DModel | null = null
  let design: Design | null = null
  let centre = { x: 0, y: 0 }
  let cutZ = 0
  let width = 1, height = 1, aspect = 16 / 10
  let view: CameraView = 'corner'
  let spot: Spot['id'] | null = null
  let azimuth = DEFAULT_AZIMUTH
  let current: Pose = { pos: new Vector3(10, 10, 10), target: new Vector3(), up: UP.clone(), fov: FOV }
  let glide: { from: Pose; to: Pose; start: number } | null = null
  let velocity = 0
  let raf = 0
  let labelCb: ((labels: Label[]) => void) | null = null

  /** Pool metres (x, y, height) → world. */
  const world = (x: number, y: number, z = 0) => new Vector3(x - centre.x, z, y - centre.y)

  /** What the overview cameras must fit: the deck (or pool) corners and the person's head.
   *  The floor needn't be: from above it sits inside the pool's outline. */
  const corners = () => {
    if (!model) return []
    const b = model.bounds
    const pts: Vector3[] = []
    for (const x of [b.x0, b.x1]) for (const y of [b.y0, b.y1]) pts.push(world(x, y, 0))
    const [px, py] = personSpot(model)
    pts.push(world(px, py, HEAD_ROOM))
    return pts
  }

  const poseFor = (v: CameraView, az: number): Pose => {
    if (!model) return current
    if (spot) {
      const s = spots(model).find((x) => x.id === spot)
      if (s) return { pos: world(s.eye[0], s.eye[1], s.eye[2]), target: world(s.look[0], s.look[1], s.look[2]), up: UP.clone(), fov: SPOT_FOV }
    }
    const target = new Vector3(0, 0, 0)
    if (v === 'top') {
      const pts = corners().map((p) => p.setY(0))
      const dir = new Vector3(0, 1, 0)
      return { pos: dir.clone().multiplyScalar(fitDistance(pts, target, dir, TOP_UP, FOV, aspect)).add(target), target, up: TOP_UP.clone(), fov: FOV }
    }
    if (v === 'eye') {
      // Standing at the edge of the deck, eyes at 1.6 m, walking round as it turns.
      const b = model.bounds
      const r = Math.hypot(b.x1 - b.x0, b.y1 - b.y0) / 2 + 0.3
      const d = direction(az, 0)
      return { pos: new Vector3(d.x * r, EYE_HEIGHT, d.z * r), target: new Vector3(0, -0.6, 0), up: UP.clone(), fov: 55 }
    }
    if (v === 'cut') {
      const b = model.bounds
      const pts: Vector3[] = []
      for (const x of [b.x0, b.x1]) for (const z of [-model.depth - 0.5, HEAD_ROOM]) pts.push(new Vector3(x - centre.x, z, cutZ))
      const t = new Vector3(0, (HEAD_ROOM - model.depth - 0.5) / 2, cutZ)
      const dir = direction(0, 4)
      return { pos: dir.clone().multiplyScalar(fitDistance(pts, t, dir, UP, FOV, aspect)).add(t), target: t, up: UP.clone(), fov: FOV }
    }
    // Corner: framed tight at the starting angle. Turning only ever backs off (when a diagonal
    // needs more room), never closer, so the pool doesn't swell as it turns.
    const pts = corners()
    const fit = (a: number) => fitDistance(pts, target, direction(a, CORNER_ELEVATION), UP, FOV, aspect)
    const dist = Math.max(fit(DEFAULT_AZIMUTH), fit(az))
    return { pos: direction(az, CORNER_ELEVATION).multiplyScalar(dist).add(target), target, up: UP.clone(), fov: FOV }
  }
  const poseCached = poseFor

  const apply = (p: Pose) => {
    current = p
    camera.position.copy(p.pos)
    camera.up.copy(p.up)
    camera.fov = p.fov
    camera.aspect = aspect
    camera.lookAt(p.target)
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
  }

  const labels = (): Label[] => {
    if (!model || !design) return []
    const eye: Pt = [camera.position.x + centre.x, camera.position.z + centre.y]
    const side = nearSides(model, eye)
    const [px, py] = personSpot(model)
    const anchors: { id: Label['id']; text: string; at: Vector3; show: boolean }[] = [
      { id: 'length', text: `${model.len} m`, at: view === 'cut' && !spot ? world(model.len / 2, cutLine(model, design.shape), 0.3) : world(model.len / 2, side.lengthY), show: true },
      { id: 'width', text: `${model.wid} m`, at: world(side.widthX, model.wid / 2), show: view !== 'cut' || !!spot },
      { id: 'person', text: `${PERSON_HEIGHT} m`, at: world(px, py, PERSON_HEIGHT + 0.3), show: (view !== 'top' && view !== 'cut') || !!spot },
    ]
    return anchors.map((a) => {
      const q = a.at.clone().project(camera)
      const inFront = q.z > -1 && q.z < 1
      return { id: a.id, text: a.text, x: ((q.x + 1) / 2) * width, y: ((1 - q.y) / 2) * height, visible: a.show && inFront }
    })
  }

  const draw = () => {
    renderer.render(scene, camera)
    labelCb?.(labels())
  }

  /** One rAF loop for glides and coasting; idle otherwise. */
  const tick = (now: number) => {
    raf = 0
    let more = false
    if (glide) {
      const t = (now - glide.start) / GLIDE_MS
      apply(t >= 1 ? glide.to : lerpPose(glide.from, glide.to, t))
      if (t >= 1) glide = null
      else more = true
    } else if (Math.abs(velocity) > 0.05) {
      azimuth += velocity
      velocity *= 0.9
      apply(poseCached(view, azimuth))
      more = true
    } else {
      velocity = 0
    }
    draw()
    if (more) raf = requestAnimationFrame(tick)
  }
  const kick = () => {
    if (!raf) raf = requestAnimationFrame(tick)
  }

  const moveTo = (to: Pose) => {
    velocity = 0
    if (reducedMotion() || !model) {
      glide = null
      apply(to)
      draw()
      return
    }
    glide = { from: { ...current, pos: current.pos.clone(), target: current.target.clone(), up: current.up.clone() }, to, start: performance.now() }
    kick()
  }

  const setCut = () => {
    cut.constant = view === 'cut' && !spot ? cutZ : 1e6
    pool?.getObjectByName('section')?.traverse((o) => (o.visible = view === 'cut' && !spot))
  }

  return {
    update(next) {
      if (pool) {
        scene.remove(pool)
        disposeTree(pool)
      }
      design = next
      model = poolModel(next)
      const b = model.bounds
      centre = { x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2 }
      const cutY = cutLine(model, next.shape)
      cutZ = cutY - centre.y
      pool = buildPool(model, { centre, cutY, clip: [cut] })
      scene.add(pool)
      // A spot that no longer exists (no loungers on a smaller pool) falls back to the overview.
      if (spot && !spots(model).some((s) => s.id === spot)) spot = null
      setCut()
      glide = null
      apply(poseCached(view, azimuth))
      draw()
    },
    resize(w, h) {
      if (w < 1 || h < 1) return
      width = w
      height = h
      aspect = w / h
      renderer.setSize(w, h, false)
      if (!glide) apply(poseCached(view, azimuth))
      draw()
    },
    setView(v) {
      view = v
      spot = null
      if (v === 'corner' || v === 'eye') azimuth = DEFAULT_AZIMUTH
      setCut()
      moveTo(poseCached(view, azimuth))
    },
    turn(deg) {
      if (spot || !TURNS[view] || glide) return
      azimuth += deg
      apply(poseCached(view, azimuth))
      draw()
    },
    fling(v) {
      if (spot || !TURNS[view] || reducedMotion()) return
      velocity = Math.max(-6, Math.min(6, v))
      kick()
    },
    spots: () => (model ? spots(model) : []),
    goTo(id) {
      spot = id
      setCut()
      moveTo(poseFor(view, azimuth))
    },
    onLabels(cb) {
      labelCb = cb
    },
    dispose() {
      cancelAnimationFrame(raf)
      if (pool) disposeTree(pool)
      renderer.dispose()
      renderer.forceContextLoss()
    },
  }
}

/* ---------- Building the pool ---------- */

type MatOptions = NonNullable<ConstructorParameters<typeof MeshStandardMaterial>[0]>

/** A flat shape in the deck plane (y = height), from points in pool metres. */
function flat(points: readonly Pt[], toWorld: (p: Pt) => [number, number], height: number, holes: (readonly Pt[])[] = []): BufferGeometry {
  // Shape space (u, v) = (x, −z): rotating −90° about X lays it flat with v → −z.
  const uv = (p: Pt) => { const [x, z] = toWorld(p); return new Vector2(x, -z) }
  const shape = new Shape(points.map(uv))
  for (const hole of holes) shape.holes.push(new Path(hole.map(uv)))
  const geo = new ShapeGeometry(shape)
  geo.rotateX(-Math.PI / 2)
  geo.translate(0, height, 0)
  return geo
}

const rect = (b: Box): Pt[] => [[b.x0, b.y0], [b.x1, b.y0], [b.x1, b.y1], [b.x0, b.y1]]

export function buildPool(m: Pool3DModel, opts: { centre: { x: number; y: number }; cutY: number; clip?: Plane[] }): Group {
  const group = new Group()
  group.name = 'pool'
  const { centre } = opts
  const toWorld = (p: Pt): [number, number] => [p[0] - centre.x, p[1] - centre.y]
  const mat = (color: string, extra: MatOptions = {}) =>
    new MeshStandardMaterial({ color, roughness: 0.85, metalness: 0, clippingPlanes: opts.clip ?? null, ...extra })
  const add = (geo: BufferGeometry, material: Material, name: string, parent: Group = group) => {
    const mesh = new Mesh(geo, material)
    mesh.name = name
    parent.add(mesh)
    return mesh
  }
  const at = (x: number, y: number): [number, number] => toWorld([x, y])

  // Ground with a hole for the deck (or the pool), then the deck with a hole for the pool.
  const g = GROUND_SIZE / 2
  const groundOuter: Pt[] = [[centre.x - g, centre.y - g], [centre.x + g, centre.y - g], [centre.x + g, centre.y + g], [centre.x - g, centre.y + g]]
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
    const [x, z] = at((s.x0 + s.x1) / 2, (s.y0 + s.y1) / 2)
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
    const [x, z] = at(j.cx, j.cy)
    const side = new CylinderGeometry(j.r, j.r, j.height, 48)
    side.translate(x, j.height / 2, z)
    add(side, mat(COLORS.jacuzziSide), 'jacuzzi')
    const water = new CircleGeometry(j.r - 0.15, 48)
    water.rotateX(-Math.PI / 2)
    water.translate(x, j.height + 0.005, z)
    add(water, mat(COLORS.jacuzziWater, { roughness: 0.2 }), 'jacuzzi-water')
  }

  // Size check: the 1.7 m person and the loungers.
  const [px, py] = personSpot(m)
  group.add(person(mat, ...at(px, py)))
  for (const [i, l] of loungers(m).entries()) group.add(lounger(mat, l, toWorld, i))

  // Side cut: the earth and water faces along the cut, shown only in the Side cut view.
  group.add(section(m, opts.cutY, toWorld))

  // Water last: see-through, so the floor and steps show.
  add(flat(m.outline, toWorld, WATER_LEVEL), mat(COLORS.water, { transparent: true, opacity: 0.5, roughness: 0.15, depthWrite: false }), 'water')
  return group
}

/** A plain figure, exactly 1.7 m to the top of the head. */
function person(mat: (c: string, e?: MatOptions) => MeshStandardMaterial, x: number, z: number): Group {
  const g = new Group()
  g.name = 'person'
  const m = mat(COLORS.person, { roughness: 0.6 })
  const part = (geo: BufferGeometry, px: number, py: number) => {
    geo.translate(px, py, 0)
    g.add(new Mesh(geo, m))
  }
  part(new CylinderGeometry(0.07, 0.06, 0.84, 12), -0.09, 0.42) // legs
  part(new CylinderGeometry(0.07, 0.06, 0.84, 12), 0.09, 0.42)
  part(new CapsuleGeometry(0.17, 0.36, 6, 14), 0, 1.17) // body: 0.82 → 1.52 m
  part(new CylinderGeometry(0.045, 0.04, 0.6, 10), -0.23, 1.15) // arms
  part(new CylinderGeometry(0.045, 0.04, 0.6, 10), 0.23, 1.15)
  part(new SphereGeometry(0.11, 18, 12), 0, PERSON_HEIGHT - 0.11) // head, top at 1.7 m
  const shadow = new Mesh(new CircleGeometry(0.32, 24), new MeshBasicMaterial({ color: '#000000', transparent: true, opacity: 0.16, depthWrite: false }))
  shadow.rotateX(-Math.PI / 2)
  shadow.position.y = 0.012
  g.add(shadow)
  g.position.set(x, 0, z)
  return g
}

function lounger(mat: (c: string, e?: MatOptions) => MeshStandardMaterial, l: { x0: number; x1: number; y0: number; y1: number }, toWorld: (p: Pt) => [number, number], i: number): Group {
  const g = new Group()
  g.name = `lounger-${i + 1}`
  const w = l.y1 - l.y0
  const seat = new BoxGeometry(LOUNGER.len - 0.55, 0.1, w)
  seat.translate((LOUNGER.len - 0.55) / 2 + 0.55, LOUNGER.height - 0.05, 0)
  g.add(new Mesh(seat, mat(COLORS.cushion, { roughness: 0.9 })))
  const frame = new BoxGeometry(LOUNGER.len - 0.1, LOUNGER.height - 0.1, w - 0.1)
  frame.translate(LOUNGER.len / 2, (LOUNGER.height - 0.1) / 2, 0)
  g.add(new Mesh(frame, mat(COLORS.frame)))
  // Backrest at the x0 end, leaning back.
  const back = new BoxGeometry(0.7, 0.08, w)
  back.translate(-0.35, 0, 0)
  const backMesh = new Mesh(back, mat(COLORS.cushion, { roughness: 0.9 }))
  backMesh.position.set(0.6, LOUNGER.height, 0)
  backMesh.rotation.z = -0.7
  g.add(backMesh)
  const [x, z] = toWorld([l.x0, (l.y0 + l.y1) / 2])
  g.position.set(x, 0, z)
  return g
}

/** The faces along the side cut: earth either side of the pool, and the water's edge. */
function section(m: Pool3DModel, cutY: number, toWorld: (p: Pt) => [number, number]): Group {
  const g = new Group()
  g.name = 'section'
  g.visible = false
  const spans = spansAt(m.outline, cutY)
  const b = m.bounds
  const bottom = -m.depth - 0.5
  const [, z] = toWorld([0, cutY])
  const zFace = z - 0.002 // just behind the cut plane, so it isn't cut away itself
  const toX = (x: number) => toWorld([x, cutY])[0]
  // Earth: the band from the deck down past the floor, with the pool's spans cut out.
  const earth = new Shape([new Vector2(toX(b.x0 - 1), 0), new Vector2(toX(b.x1 + 1), 0), new Vector2(toX(b.x1 + 1), bottom), new Vector2(toX(b.x0 - 1), bottom)])
  for (const [x0, x1] of spans) earth.holes.push(new Path([new Vector2(toX(x0), 0), new Vector2(toX(x0), -m.depth), new Vector2(toX(x1), -m.depth), new Vector2(toX(x1), 0)]))
  const earthGeo = new ShapeGeometry(earth)
  earthGeo.translate(0, 0, zFace)
  g.add(new Mesh(earthGeo, new MeshStandardMaterial({ color: COLORS.earth, roughness: 1, side: DoubleSide })))
  for (const [x0, x1] of spans) {
    const water = new BoxGeometry(toX(x1) - toX(x0), m.depth + WATER_LEVEL, 0.001)
    water.translate((toX(x0) + toX(x1)) / 2, (WATER_LEVEL - m.depth) / 2, zFace)
    g.add(new Mesh(water, new MeshStandardMaterial({ color: COLORS.water, transparent: true, opacity: 0.35, depthWrite: false })))
  }
  return g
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
