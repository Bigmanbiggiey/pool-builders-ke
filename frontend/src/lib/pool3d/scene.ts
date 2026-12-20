/** The 3D scene (Three.js). Loaded only after the visitor taps "3D": never import this from the
 *  designer directly, only through `islands/pool3d/Pool3D.tsx` with `import()`.
 *
 *  G1: the scene from any outline: ground, deck, walls, floor, water, steps, jacuzzi, lamps.
 *  G2: the size check: a 1.7 m person, loungers, metre labels, four camera views, turning by drag,
 *  "Stand here" spots and a side cut.
 *  G3: realism: sky and sunlight by time of day, water that refracts and darkens with depth,
 *  ripples and tap ripples, caustics, shadows, quality tiers, live size changes, infinity spill,
 *  jacuzzi bubbles, and photo mode for the share picture.
 *
 *  Draws only while something moves (the water, a glide, a turn) and the view is on screen. */

import {
  ACESFilmicToneMapping, BoxGeometry, BufferGeometry, CapsuleGeometry, CircleGeometry, CylinderGeometry,
  DirectionalLight, DoubleSide, Float32BufferAttribute, Group, HemisphereLight, InstancedMesh, Matrix4, Mesh,
  MeshBasicMaterial, MeshStandardMaterial, Path, PCFShadowMap, PerspectiveCamera, Plane, PointLight, Raycaster,
  Scene, Shape, ShapeGeometry, SphereGeometry, Vector2, Vector3, WebGLRenderer, type Material, type Object3D,
} from 'three'
import type { Design } from '../designer'
import type { ResolvedMaterials } from '../materials'
import {
  CORNER_ELEVATION, DEFAULT_AZIMUTH, direction, easeInOut, fitDistance, lerpPose, TOP_UP, TURNS, UP, type CameraView,
  type Pose,
} from './camera'
import { offsetOutline, poolModel, type Box, type Pool3DModel, type Pt } from './geometry'
import {
  cutLine, EYE_HEIGHT, loungers, LOUNGER, nearSides, PERSON_HEIGHT, personSpot, spansAt, spots, type Spot,
} from './props'
import { FrameMonitor, gpuName, initialTier, isPhone, TIERS, type Tier } from './quality'
import { lightingAt, SkyLight, TIMES } from './sky'
import { disposeTextures, surfaceTextures } from './textures'
import { addRipple, rippleNormalMap, WATER_LEVEL, waterMaterial, waterUniforms, withCaustics, type WaterUniforms } from './water'

export type { CameraView } from './camera'
export type { Spot } from './props'
export type { Tier } from './quality'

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
  /** Hour of the day, 6–21. */
  setHour(hour: number): void
  /** A tap on the canvas, in CSS pixels from its top left: ripples where it hits the water. */
  tap(x: number, y: number): boolean
  /** The material studio's picks; null for the plain look. */
  setMaterials(m: ResolvedMaterials | null): void
  /** Swoop down to the water's edge (tile and coping). */
  closeUp(): void
  /** A slow turn to show a new look off. */
  showOff(): void
  /** Off screen or in a hidden tab: stop drawing. */
  setVisible(visible: boolean): void
  tier(): Tier
  /** One frame at High quality, `width` px wide, as a PNG. For Share picture and Save as PDF. */
  photo(width: number): Promise<Blob | null>
  onLabels(cb: (labels: Label[]) => void): void
  dispose(): void
}

export const COLORS = {
  ground: '#9DB585',
  deck: '#E9D2AE',
  wall: '#E4F5F8',
  floor: '#D9F0F4',
  step: '#E8F7FA',
  waterTint: '#1FA7C9',
  jacuzziSide: '#D2C9BA',
  jacuzziWater: '#5FD0E6',
  lamp: '#FFD9A0',
  coping: '#F2EEE6',
  band: '#2E6FD1',
  person: '#0B1D2C',
  cushion: '#FFFFFF',
  frame: '#AFC0C8',
  earth: '#8A6E50',
} as const

const FOV = 40
const SPOT_FOV = 60
const GROUND_SIZE = 120
const GLIDE_MS = 650
const GROW_MS = 400
const HEAD_ROOM = 1.8
const BASIN = { width: 0.75, depth: 0.85 }
const COPING = { width: 0.32, height: 0.04 }
const BAND_DEPTH = 0.26

const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false

/** The materials a pool is built from. Made once per scene and reused when the design changes, so
 *  a size change rebuilds geometry only and never recompiles a shader. */
export interface PoolMaterials {
  ground: MeshStandardMaterial
  deck: MeshStandardMaterial
  coping: MeshStandardMaterial
  band: MeshStandardMaterial
  wall: MeshStandardMaterial
  floor: MeshStandardMaterial
  step: MeshStandardMaterial
  lamp: MeshStandardMaterial
  jacuzziSide: MeshStandardMaterial
  jacuzziWater: MeshStandardMaterial
  person: MeshStandardMaterial
  cushion: MeshStandardMaterial
  frame: MeshStandardMaterial
  water: Material
  earth: MeshStandardMaterial
  sectionWater: MeshStandardMaterial
  shadow: MeshBasicMaterial
  bubble: MeshBasicMaterial
}

export function makeMaterials(opts: { clip?: Plane[]; water?: WaterUniforms } = {}): PoolMaterials {
  const clip = opts.clip ?? null
  const std = (color: string, extra: ConstructorParameters<typeof MeshStandardMaterial>[0] = {}) =>
    new MeshStandardMaterial({ color, roughness: 0.85, metalness: 0, clippingPlanes: clip, ...extra })
  const u = opts.water
  const under = (m: MeshStandardMaterial) => (u ? withCaustics(m, u) : m)
  return {
    ground: std(COLORS.ground, { roughness: 1 }),
    deck: std(COLORS.deck, { roughness: 0.9 }),
    coping: std(COLORS.coping, { roughness: 0.8, side: DoubleSide }),
    band: under(std(COLORS.band, { roughness: 0.35, side: DoubleSide })),
    wall: under(std(COLORS.wall, { side: DoubleSide, roughness: 0.7 })),
    floor: under(std(COLORS.floor, { roughness: 0.7 })),
    step: under(std(COLORS.step, { roughness: 0.7 })),
    lamp: std(COLORS.lamp, { emissive: COLORS.lamp, emissiveIntensity: 0.4 }),
    jacuzziSide: std(COLORS.jacuzziSide),
    jacuzziWater: std(COLORS.jacuzziWater, { roughness: 0.15 }),
    person: std(COLORS.person, { roughness: 0.6 }),
    cushion: std(COLORS.cushion, { roughness: 0.9 }),
    frame: std(COLORS.frame, { roughness: 0.5, metalness: 0.3 }),
    water: u
      ? Object.assign(waterMaterial(u, { depth: 1.4, tint: COLORS.waterTint, normalMap: rippleNormalMap() }), { clippingPlanes: clip })
      : std('#29B6D8', { transparent: true, opacity: 0.5, roughness: 0.15, depthWrite: false }),
    earth: new MeshStandardMaterial({ color: COLORS.earth, roughness: 1, side: DoubleSide }),
    sectionWater: new MeshStandardMaterial({ color: '#29B6D8', transparent: true, opacity: 0.35, depthWrite: false }),
    shadow: new MeshBasicMaterial({ color: '#000000', transparent: true, opacity: 0.16, depthWrite: false, clippingPlanes: clip }),
    bubble: new MeshBasicMaterial({ color: '#FFFFFF', transparent: true, opacity: 0.8, clippingPlanes: clip }),
  }
}

export function createPoolScene(canvas: HTMLCanvasElement): PoolScene {
  const renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'default' })
  renderer.toneMapping = ACESFilmicToneMapping
  renderer.localClippingEnabled = true
  renderer.shadowMap.type = PCFShadowMap

  let tierId = initialTier(gpuName(renderer.getContext()), isPhone())
  const scene = new Scene()
  const skyLight = new SkyLight(renderer, scene)
  const hemi = new HemisphereLight('#EAF6FF', '#B9A27E', 1)
  scene.add(hemi)
  const sun = new DirectionalLight('#FFFFFF', 3)
  sun.shadow.bias = -0.0004
  sun.shadow.normalBias = 0.02
  scene.add(sun, sun.target)

  const camera = new PerspectiveCamera(FOV, 16 / 10, 0.05, 1000)
  // The side cut: everything nearer the camera than this plane is cut away. Far off when not cutting.
  const cut = new Plane(new Vector3(0, 0, -1), 1e6)
  const water = waterUniforms()
  const mats = makeMaterials({ clip: [cut], water })

  let pool: Group | null = null
  let model: Pool3DModel | null = null
  let design: Design | null = null
  let centre = { x: 0, y: 0 }
  let cutZ = 0
  let width = 1, height = 1, aspect = 16 / 10
  let view: CameraView = 'corner'
  let spot: Spot['id'] | null = null
  let azimuth = DEFAULT_AZIMUTH
  let hour = TIMES[1].hour
  let night = 0
  let current: Pose = { pos: new Vector3(10, 10, 10), target: new Vector3(), up: UP.clone(), fov: FOV }
  let glide: { from: Pose; to: Pose; start: number; ms: number } | null = null
  let resizeTween: { from: Design; to: Design; start: number } | null = null
  let rising: { names: Set<string>; start: number } | null = null
  let velocity = 0
  let raf = 0
  let visible = true
  let lastFrame = 0
  let labelCb: ((labels: Label[]) => void) | null = null
  const clock0 = performance.now()
  const monitor = new FrameMonitor(tierId, (t) => applyTier(t))
  let bloom: { render: () => void; setSize: (w: number, h: number) => void; dispose: () => void } | null = null
  let picked: ResolvedMaterials | null = null
  let glowColour = COLORS.lamp as string

  /** Put the picked surfaces on the shared materials (or back to the plain look). */
  const applyMaterials = () => {
    const surface = (m: MeshStandardMaterial, o: ResolvedMaterials[keyof ResolvedMaterials] | null, plain: string) => {
      const t = o ? surfaceTextures(o, renderer.capabilities.getMaxAnisotropy() > 4 ? 4 : 1) : null
      const hadMap = !!m.map, hadNormal = !!m.normalMap
      m.map = t?.map ?? null
      m.normalMap = t?.normalMap ?? null
      m.color.set(t ? '#FFFFFF' : o ? o.colour : plain)
      if (hadMap !== !!m.map || hadNormal !== !!m.normalMap) m.needsUpdate = true
    }
    surface(mats.floor, picked?.finish ?? null, COLORS.floor)
    surface(mats.wall, picked?.finish ?? null, COLORS.wall)
    surface(mats.step, picked?.finish ?? null, COLORS.step)
    surface(mats.deck, picked?.decking ?? null, COLORS.deck)
    surface(mats.coping, picked?.coping ?? null, COLORS.coping)
    const band = picked?.waterline
    surface(mats.band, band && band.pattern !== 'none' ? band : null, COLORS.band)
    pool?.getObjectByName('band')?.traverse((o) => (o.visible = !!band && band.pattern !== 'none'))
    // The water takes the finish's colour; its depth does the rest (absorption).
    const water = mats.water as unknown as { attenuationColor?: { set: (c: string) => void } }
    water.attenuationColor?.set(picked?.finish.water ?? COLORS.waterTint)
    glowColour = picked?.glow.colour ?? COLORS.lamp
    mats.lamp.color.set(glowColour)
    mats.lamp.emissive.set(glowColour)
  }

  const applyTier = (t: Tier) => {
    tierId = t
    const s = TIERS[t]
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, s.pixelRatio))
    renderer.setSize(width, height, false)
    renderer.transmissionResolutionScale = s.transmissionScale
    renderer.shadowMap.enabled = s.shadowMap > 0
    sun.castShadow = s.shadowMap > 0
    if (sun.shadow.mapSize.x !== s.shadowMap && s.shadowMap > 0) {
      sun.shadow.mapSize.set(s.shadowMap, s.shadowMap)
      sun.shadow.map?.dispose()
      sun.shadow.map = null
    }
    pool?.getObjectByName('person-shadow')?.traverse((o) => (o.visible = s.shadowMap === 0))
    setLight()
    if (s.bloom && !bloom) void loadBloom()
    if (!s.bloom && bloom) {
      bloom.dispose()
      bloom = null
    }
  }

  const loadBloom = async () => {
    try {
      const { createBloom } = await import('./bloom')
      if (!TIERS[tierId].bloom || bloom) return
      bloom = createBloom(renderer, scene, camera)
      bloom.setSize(width, height)
      requestDraw()
    } catch {
      // Bloom is a nicety: without it the view is the same, minus the glints.
    }
  }

  /** Pool metres (x, y, height) → world. */
  const world = (x: number, y: number, z = 0) => new Vector3(x - centre.x, z, y - centre.y)

  /** What the overview cameras must fit: the deck (or pool) corners and the person's head.
   *  The floor needn't be: from above it sits inside the pool's outline. */
  const corners = () => {
    if (!model) return []
    const b = model.bounds
    const pts: Vector3[] = []
    for (const x of [b.x0, b.x1]) for (const y of [b.y0, b.y1]) pts.push(world(x, y, 0))
    if (model.infinity) pts.push(world(b.x1 + BASIN.width, b.y0, 0), world(b.x1 + BASIN.width, b.y1, 0))
    const [px, py] = personSpot(model)
    pts.push(world(px, py, HEAD_ROOM))
    return pts
  }

  const poseFor = (v: CameraView, az: number): Pose => {
    if (!model) return current
    if (closeUpOn) return edgePose() ?? current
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
      { id: 'length', text: `${design.len} m`, at: view === 'cut' && !spot ? world(model.len / 2, cutLine(model, design.shape), 0.3) : world(model.len / 2, side.lengthY), show: true },
      { id: 'width', text: `${design.wid} m`, at: world(side.widthX, model.wid / 2), show: view !== 'cut' || !!spot },
      { id: 'person', text: `${PERSON_HEIGHT} m`, at: world(px, py, PERSON_HEIGHT + 0.3), show: (view !== 'top' && view !== 'cut') || !!spot },
    ]
    return anchors.map((a) => {
      const q = a.at.clone().project(camera)
      const inFront = q.z > -1 && q.z < 1
      return { id: a.id, text: a.text, x: ((q.x + 1) / 2) * width, y: ((1 - q.y) / 2) * height, visible: a.show && inFront }
    })
  }

  /** Sun, sky light and the pool lights for the current hour. */
  const setLight = () => {
    const l = lightingAt(hour)
    night = l.night
    const { dir } = { dir: new Vector3().copy(skyLight.sky.material.uniforms.sunPosition.value) }
    sun.intensity = l.sun
    sun.color.copy(l.sunColor)
    sun.position.copy(dir).multiplyScalar(30)
    sun.target.position.set(0, 0, 0)
    hemi.intensity = l.hemi
    scene.environmentIntensity = l.env
    renderer.toneMappingExposure = l.exposure
    water.uCaustic.value = TIERS[tierId].caustics ? 0.9 * (1 - night) * Math.min(1, l.sun / 2) : 0
    // Pool lights: glow at night, barely there by day.
    mats.lamp.emissiveIntensity = 0.4 + 3.6 * night
    pool?.traverse((o) => {
      if (o instanceof PointLight) {
        o.intensity = 6 * night
        o.color.set(glowColour)
      }
    })
  }

  const fitShadow = () => {
    if (!model) return
    const b = model.bounds
    const r = Math.hypot(b.x1 - b.x0, b.y1 - b.y0) / 2 + 2
    const c = sun.shadow.camera
    c.left = -r
    c.right = r
    c.top = r
    c.bottom = -r
    c.near = 1
    c.far = 70
    c.updateProjectionMatrix()
  }

  const render = () => {
    if (bloom) bloom.render()
    else renderer.render(scene, camera)
  }

  const draw = () => {
    render()
    labelCb?.(labels())
  }

  /** Build (or rebuild) the pool for a design. Materials are kept; only geometry is made again. */
  const build = (d: Design) => {
    const before = new Set(pool?.children.map((c) => c.name) ?? [])
    if (pool) {
      scene.remove(pool)
      disposeGeometry(pool)
    }
    model = poolModel(d)
    const b = model.bounds
    centre = { x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2 }
    const cutY = cutLine(model, d.shape)
    cutZ = cutY - centre.y
    ;(mats.water as { thickness?: number }).thickness = model.depth
    pool = buildPool(model, { centre, cutY, mats, shadows: TIERS[tierId].shadowMap > 0 })
    scene.add(pool)
    applyMaterials()
    fitShadow()
    setLight()
    setCut()
    return before
  }

  const time = () => (performance.now() - clock0) / 1000
  const animating = () => !reducedMotion() && visible

  /** One rAF loop: water, clouds, glides, coasting, size changes and rising extras. */
  const tick = (now: number) => {
    raf = 0
    if (!visible) return
    let busy = false
    if (resizeTween && design) {
      const t = Math.min(1, (now - resizeTween.start) / GROW_MS)
      const k = easeInOut(t)
      const from = resizeTween.from, to = resizeTween.to
      build({ ...to, len: from.len + (to.len - from.len) * k, wid: from.wid + (to.wid - from.wid) * k })
      if (!glide) apply(poseFor(view, azimuth))
      if (t >= 1) resizeTween = null
      else busy = true
    }
    if (glide) {
      const t = (now - glide.start) / glide.ms
      apply(t >= 1 ? glide.to : lerpPose(glide.from, glide.to, t))
      if (t >= 1) glide = null
      else busy = true
    } else if (Math.abs(velocity) > 0.05) {
      azimuth += velocity
      velocity *= 0.9
      apply(poseFor(view, azimuth))
      busy = true
    } else {
      velocity = 0
    }
    if (rising && pool) {
      const t = Math.min(1, (now - rising.start) / GROW_MS)
      for (const c of pool.children) if (rising.names.has(c.name)) c.position.y = -0.8 * (1 - easeInOut(t))
      if (t >= 1) rising = null
      else busy = true
    }
    const moving = animating()
    // Idle frames (only the water moving) are spaced out on phones to save battery.
    // While the tier is still being measured, every frame is drawn.
    const idleGap = monitor.watching ? 0 : TIERS[tierId].idleFrameMs
    if (busy || !moving || now - lastFrame >= idleGap) {
      if (lastFrame && moving && monitor.watching) monitor.sample(now - lastFrame)
      lastFrame = now
      const s = time()
      water.uTime.value = moving ? s : 0
      skyLight.tick(moving ? s : 0)
      animateBubbles(pool, moving ? s : 0)
      draw()
    }
    if (busy || moving) raf = requestAnimationFrame(tick)
  }
  const requestDraw = () => {
    if (!raf && visible) raf = requestAnimationFrame(tick)
  }

  const moveTo = (to: Pose, ms = GLIDE_MS) => {
    velocity = 0
    if (reducedMotion() || !model) {
      glide = null
      apply(to)
      draw()
      return
    }
    glide = { from: { ...current, pos: current.pos.clone(), target: current.target.clone(), up: current.up.clone() }, to, start: performance.now(), ms }
    requestDraw()
  }

  /** The water's edge, close: from over the water towards the far wall, just above the water line. */
  const edgePose = (): Pose | null => {
    if (!model) return null
    // Standing on the near edge, looking down at the far wall's waterline and coping.
    const x = model.len / 2, y = Math.min(model.wid + 0.5, 4.5)
    return { pos: world(x, y, 1.6), target: world(x, 0, -0.1), up: UP.clone(), fov: 32 }
  }
  let closeUpOn = false

  const setCut = () => {
    cut.constant = view === 'cut' && !spot ? cutZ : 1e6
    pool?.getObjectByName('section')?.traverse((o) => (o.visible = view === 'cut' && !spot))
  }

  const raycaster = new Raycaster()

  applyTier(tierId)
  skyLight.setHour(hour)
  setLight()

  const api: PoolScene = {
    update(next) {
      const prev = design
      design = next
      const quiet = reducedMotion() || !prev
      // Same shape, new size: the walls slide to the new size instead of jumping.
      if (!quiet && prev && prev.shape === next.shape && (prev.len !== next.len || prev.wid !== next.wid)) {
        const from = resizeTween ? { ...prev, ...currentDims(resizeTween, performance.now()) } : prev
        resizeTween = { from, to: next, start: performance.now() }
      } else {
        resizeTween = null
      }
      const before = build(resizeTween ? { ...next, len: resizeTween.from.len, wid: resizeTween.from.wid } : next)
      // New extras rise into place.
      if (!quiet && pool) {
        const added = new Set(pool.children.map((c) => c.name).filter((n) => n && !before.has(n) && RISES.test(n)))
        if (added.size) rising = { names: added, start: performance.now() }
      }
      if (spot && model && !spots(model).some((s) => s.id === spot)) spot = null
      glide = null
      apply(poseFor(view, azimuth))
      draw()
      requestDraw()
    },
    resize(w, h) {
      if (w < 1 || h < 1) return
      width = w
      height = h
      aspect = w / h
      renderer.setSize(w, h, false)
      bloom?.setSize(w, h)
      if (!glide) apply(poseFor(view, azimuth))
      draw()
    },
    setView(v) {
      view = v
      spot = null
      closeUpOn = false
      if (v === 'corner' || v === 'eye') azimuth = DEFAULT_AZIMUTH
      setCut()
      moveTo(poseFor(view, azimuth))
    },
    turn(deg) {
      if (spot || closeUpOn || !TURNS[view] || glide) return
      azimuth += deg
      apply(poseFor(view, azimuth))
      draw()
    },
    fling(v) {
      if (spot || closeUpOn || !TURNS[view] || reducedMotion()) return
      velocity = Math.max(-6, Math.min(6, v))
      requestDraw()
    },
    spots: () => (model ? spots(model) : []),
    goTo(id) {
      spot = id
      closeUpOn = false
      setCut()
      moveTo(poseFor(view, azimuth))
    },
    setMaterials(m) {
      picked = m
      applyMaterials()
      setLight()
      draw()
    },
    closeUp() {
      closeUpOn = true
      spot = null
      setCut()
      const to = edgePose()
      if (to) moveTo(to, 900)
    },
    showOff() {
      if (spot || closeUpOn || !TURNS[view]) return
      azimuth += 28
      moveTo(poseFor(view, azimuth), 1400)
    },
    setHour(h) {
      hour = Math.min(21, Math.max(6, h))
      skyLight.setHour(hour)
      setLight()
      draw()
    },
    tap(x, y) {
      if (!pool || reducedMotion()) return false
      raycaster.setFromCamera(new Vector2((x / width) * 2 - 1, -(y / height) * 2 + 1), camera)
      const surface = pool.getObjectByName('water')
      const hit = surface && raycaster.intersectObject(surface, false)[0]
      if (!hit) return false
      addRipple(water, hit.point.x, hit.point.z, time())
      requestDraw()
      return true
    },
    setVisible(v) {
      visible = v
      if (v) requestDraw()
    },
    tier: () => tierId,
    async photo(w) {
      // One frame at High quality, whatever the tier, then back to the tier's own settings.
      const keep = tierId
      const h = Math.round(w / aspect)
      renderer.setPixelRatio(1)
      renderer.setSize(w, h, false)
      renderer.transmissionResolutionScale = 1
      renderer.shadowMap.enabled = true
      sun.castShadow = true
      sun.shadow.mapSize.set(2048, 2048)
      sun.shadow.map?.dispose()
      sun.shadow.map = null
      renderer.render(scene, camera)
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
      applyTier(keep)
      renderer.setSize(width, height, false)
      draw()
      return blob
    },
    onLabels(cb) {
      labelCb = cb
    },
    dispose() {
      cancelAnimationFrame(raf)
      if (pool) disposeGeometry(pool)
      Object.values(mats).forEach((m: Material) => m.dispose())
      bloom?.dispose()
      skyLight.dispose()
      disposeTextures()
      renderer.dispose()
      renderer.forceContextLoss()
    },
  }
  return api
}

const RISES = /^(jacuzzi|lounger-\d|step-\d|lamp-\d)$/

function currentDims(t: { from: Design; to: Design; start: number }, now: number) {
  const k = easeInOut(Math.min(1, (now - t.start) / GROW_MS))
  return { len: t.from.len + (t.to.len - t.from.len) * k, wid: t.from.wid + (t.to.wid - t.from.wid) * k }
}

function animateBubbles(pool: Group | null, s: number) {
  const b = pool?.getObjectByName('bubbles')
  if (!(b instanceof InstancedMesh)) return
  const m = new Matrix4()
  const base = b.userData.base as { x: number; z: number; y: number; phase: number }[]
  base.forEach((p, i) => {
    const lift = ((s * 0.35 + p.phase) % 1) * 0.05
    const k = 0.6 + 0.4 * Math.sin(s * 3 + p.phase * 6.28)
    m.makeScale(k, k, k).setPosition(p.x, p.y + lift, p.z)
    b.setMatrixAt(i, m)
  })
  b.instanceMatrix.needsUpdate = true
}

/* ---------- Building the pool ---------- */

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

/** The hole in the ground: the deck (or the pool), plus the catch basin of an infinity edge. */
function groundHole(m: Pool3DModel): Pt[] {
  const base = m.deck ? rect(m.deck) : m.outline.slice()
  if (!m.infinity) return base
  const L = m.len, W = m.wid, bw = BASIN.width
  if (!m.deck) return [[0, 0], [L + bw, 0], [L + bw, W], [0, W]]
  const d = m.deck
  return [[d.x0, d.y0], [L, d.y0], [L, 0], [L + bw, 0], [L + bw, W], [L, W], [L, d.y1], [d.x0, d.y1]]
}

export function buildPool(
  m: Pool3DModel,
  opts: { centre: { x: number; y: number }; cutY: number; mats?: PoolMaterials; shadows?: boolean },
): Group {
  const group = new Group()
  group.name = 'pool'
  const mats = opts.mats ?? makeMaterials()
  const { centre } = opts
  const shadows = opts.shadows ?? false
  const toWorld = (p: Pt): [number, number] => [p[0] - centre.x, p[1] - centre.y]
  const add = (geo: BufferGeometry, material: Material, name: string, parent: Group = group, cast = false, receive = true) => {
    const mesh = new Mesh(geo, material)
    mesh.name = name
    // Flags cost nothing while the tier has no shadow map, and photo mode turns the map on.
    mesh.castShadow = cast
    mesh.receiveShadow = receive
    parent.add(mesh)
    return mesh
  }
  const at = (x: number, y: number): [number, number] => toWorld([x, y])

  // Ground with a hole for the deck (or the pool), then the deck with a hole for the pool.
  const g = GROUND_SIZE / 2
  const groundOuter: Pt[] = [[centre.x - g, centre.y - g], [centre.x + g, centre.y - g], [centre.x + g, centre.y + g], [centre.x - g, centre.y + g]]
  add(flat(groundOuter, toWorld, -0.02, [groundHole(m)]), mats.ground, 'ground')
  if (m.deck) add(flat(rect(m.deck), toWorld, 0, [m.outline]), mats.deck, 'deck')

  // Walls: one quad per outline edge, from the deck down to the floor. An infinity edge's far wall
  // stops at the water line, so the water spills over it.
  // UVs in metres (along the wall, then down), so textures keep their real size.
  const pos: number[] = [], uv: number[] = []
  const farEdge = (a: Pt, b: Pt) => m.infinity && a[0] === m.len && b[0] === m.len
  let run = 0
  m.outline.forEach((a, i) => {
    const b = m.outline[(i + 1) % m.outline.length]
    const top = farEdge(a, b) ? WATER_LEVEL : 0
    const [ax, az] = toWorld(a), [bx, bz] = toWorld(b)
    const len = Math.hypot(bx - ax, bz - az)
    pos.push(ax, top, az, bx, top, bz, bx, -m.depth, bz, ax, top, az, bx, -m.depth, bz, ax, -m.depth, az)
    uv.push(run, top, run + len, top, run + len, -m.depth, run, top, run + len, -m.depth, run, -m.depth)
    run += len
  })
  const walls = new BufferGeometry()
  walls.setAttribute('position', new Float32BufferAttribute(pos, 3))
  walls.setAttribute('uv', new Float32BufferAttribute(uv, 2))
  walls.computeVertexNormals()
  add(walls, mats.wall, 'walls')

  // Waterline tile: a band just inside the walls, from the deck down past the water line.
  const band = new Group()
  band.name = 'band'
  band.visible = false
  const bandPos: number[] = [], bandUv: number[] = []
  run = 0
  const inner = offsetOutline(m.outline, -0.004)
  inner.forEach((a, i) => {
    const b = inner[(i + 1) % inner.length]
    const [ax, az] = toWorld(a), [bx, bz] = toWorld(b)
    const len = Math.hypot(bx - ax, bz - az)
    if (!farEdge(m.outline[i], m.outline[(i + 1) % m.outline.length])) {
      const lo = -BAND_DEPTH
      bandPos.push(ax, 0, az, bx, 0, bz, bx, lo, bz, ax, 0, az, bx, lo, bz, ax, lo, az)
      bandUv.push(run, 0, run + len, 0, run + len, lo, run, 0, run + len, lo, run, lo)
    }
    run += len
  })
  const bandGeo = new BufferGeometry()
  bandGeo.setAttribute('position', new Float32BufferAttribute(bandPos, 3))
  bandGeo.setAttribute('uv', new Float32BufferAttribute(bandUv, 2))
  bandGeo.computeVertexNormals()
  add(bandGeo, mats.band, 'band-tiles', band)
  group.add(band)

  // Coping: a slab round the edge, a little proud of the deck (not along an infinity edge).
  const outer = offsetOutline(m.outline, COPING.width)
  const cPos: number[] = [], cUv: number[] = []
  const y = COPING.height
  m.outline.forEach((a, i) => {
    const j = (i + 1) % m.outline.length
    if (farEdge(a, m.outline[j])) return
    const [ax, az] = toWorld(a), [bx, bz] = toWorld(m.outline[j])
    const [cx, cz] = toWorld(outer[j]), [dx, dz] = toWorld(outer[i])
    // Top face, then the small lip facing the water.
    cPos.push(ax, y, az, bx, y, bz, cx, y, cz, ax, y, az, cx, y, cz, dx, y, dz)
    cUv.push(ax, az, bx, bz, cx, cz, ax, az, cx, cz, dx, dz)
    cPos.push(ax, y, az, ax, -0.02, az, bx, -0.02, bz, ax, y, az, bx, -0.02, bz, bx, y, bz)
    cUv.push(ax, y, ax, 0, bx, 0, ax, y, bx, 0, bx, y)
  })
  const coping = new BufferGeometry()
  coping.setAttribute('position', new Float32BufferAttribute(cPos, 3))
  coping.setAttribute('uv', new Float32BufferAttribute(cUv, 2))
  coping.computeVertexNormals()
  add(coping, mats.coping, 'coping', group, true)

  add(flat(m.outline, toWorld, -m.depth), mats.floor, 'floor')

  for (const [i, s] of m.steps.entries()) {
    const h = s.top + m.depth
    const geo = new BoxGeometry(s.x1 - s.x0, h, s.y1 - s.y0)
    const [x, z] = at((s.x0 + s.x1) / 2, (s.y0 + s.y1) / 2)
    geo.translate(x, -m.depth + h / 2, z)
    add(geo, mats.step, `step-${i + 1}`, group, true)
  }

  for (const [i, l] of m.lamps.entries()) {
    const lamp = new Group()
    lamp.name = `lamp-${i + 1}`
    const [x, z] = toWorld(l)
    const geo = new SphereGeometry(0.09, 12, 8)
    geo.translate(x, -0.5, z)
    add(geo, mats.lamp, 'lamp', lamp, false, false)
    // Light into the water, a little away from the wall.
    const light = new PointLight('#FFD9A0', 0, 6, 1.6)
    const inward = new Vector3(m.len / 2 - l[0], 0, m.wid / 2 - l[1]).normalize().multiplyScalar(0.4)
    light.position.set(x + inward.x, -0.55, z + inward.z)
    lamp.add(light)
    group.add(lamp)
  }

  if (m.jacuzzi) {
    const j = m.jacuzzi
    const [x, z] = at(j.cx, j.cy)
    const jac = new Group()
    jac.name = 'jacuzzi'
    const side = new CylinderGeometry(j.r, j.r, j.height, 48)
    side.translate(x, j.height / 2, z)
    add(side, mats.jacuzziSide, 'jacuzzi-side', jac, true)
    const water = new CircleGeometry(j.r - 0.15, 48)
    water.rotateX(-Math.PI / 2)
    water.translate(x, j.height + 0.005, z)
    add(water, mats.jacuzziWater, 'jacuzzi-water', jac)
    jac.add(bubbles(mats.bubble, x, z, j.r - 0.25, j.height + 0.01))
    group.add(jac)
  }

  if (m.infinity) group.add(spill(m, toWorld, mats))

  // Size check: the 1.7 m person and the loungers.
  const [px, py] = personSpot(m)
  group.add(person(mats, ...at(px, py), shadows))
  for (const [i, l] of loungers(m).entries()) group.add(lounger(mats, l, toWorld, i))

  // Side cut: the earth and water faces along the cut, shown only in the Side cut view.
  group.add(section(m, opts.cutY, toWorld, mats))

  // Water last: see-through, so the floor and steps show.
  add(flat(m.outline, toWorld, WATER_LEVEL), mats.water, 'water', group, false, false)
  return group
}

/** A plain figure, exactly 1.7 m to the top of the head. */
function person(mats: PoolMaterials, x: number, z: number, shadows: boolean): Group {
  const g = new Group()
  g.name = 'person'
  const part = (geo: BufferGeometry, px: number, py: number) => {
    geo.translate(px, py, 0)
    const mesh = new Mesh(geo, mats.person)
    mesh.castShadow = true
    g.add(mesh)
  }
  part(new CylinderGeometry(0.07, 0.06, 0.84, 12), -0.09, 0.42) // legs
  part(new CylinderGeometry(0.07, 0.06, 0.84, 12), 0.09, 0.42)
  part(new CapsuleGeometry(0.17, 0.36, 6, 14), 0, 1.17) // body: 0.82 → 1.52 m
  part(new CylinderGeometry(0.045, 0.04, 0.6, 10), -0.23, 1.15) // arms
  part(new CylinderGeometry(0.045, 0.04, 0.6, 10), 0.23, 1.15)
  part(new SphereGeometry(0.11, 18, 12), 0, PERSON_HEIGHT - 0.11) // head, top at 1.7 m
  // A soft blob under the feet, for the tier without shadow maps.
  const shadow = new Mesh(new CircleGeometry(0.32, 24), mats.shadow)
  shadow.name = 'person-shadow'
  shadow.rotateX(-Math.PI / 2)
  shadow.position.y = 0.012
  shadow.visible = !shadows
  g.add(shadow)
  g.position.set(x, 0, z)
  return g
}

function lounger(mats: PoolMaterials, l: { x0: number; x1: number; y0: number; y1: number }, toWorld: (p: Pt) => [number, number], i: number): Group {
  const g = new Group()
  g.name = `lounger-${i + 1}`
  const w = l.y1 - l.y0
  const mesh = (geo: BufferGeometry, mat: Material) => {
    const m = new Mesh(geo, mat)
    m.castShadow = true
    m.receiveShadow = true
    return m
  }
  const seat = new BoxGeometry(LOUNGER.len - 0.55, 0.1, w)
  seat.translate((LOUNGER.len - 0.55) / 2 + 0.55, LOUNGER.height - 0.05, 0)
  g.add(mesh(seat, mats.cushion))
  const frame = new BoxGeometry(LOUNGER.len - 0.1, LOUNGER.height - 0.1, w - 0.1)
  frame.translate(LOUNGER.len / 2, (LOUNGER.height - 0.1) / 2, 0)
  g.add(mesh(frame, mats.frame))
  // Backrest at the x0 end, leaning back.
  const back = new BoxGeometry(0.7, 0.08, w)
  back.translate(-0.35, 0, 0)
  const backMesh = mesh(back, mats.cushion)
  backMesh.position.set(0.6, LOUNGER.height, 0)
  backMesh.rotation.z = -0.7
  g.add(backMesh)
  const [x, z] = toWorld([l.x0, (l.y0 + l.y1) / 2])
  g.position.set(x, 0, z)
  return g
}

/** Small bubbles on the jacuzzi water; animateBubbles() moves them. */
function bubbles(mat: Material, x: number, z: number, r: number, y: number): InstancedMesh {
  const n = 28
  const mesh = new InstancedMesh(new SphereGeometry(0.03, 6, 4), mat, n)
  mesh.name = 'bubbles'
  const base: { x: number; z: number; y: number; phase: number }[] = []
  const m = new Matrix4()
  for (let i = 0; i < n; i++) {
    // An even spread (golden angle), not random, so every render matches.
    const a = i * 2.39996, d = Math.sqrt((i + 0.5) / n) * r
    base.push({ x: x + Math.cos(a) * d, z: z + Math.sin(a) * d, y, phase: (i * 0.618) % 1 })
    m.setPosition(base[i].x, y, base[i].z)
    mesh.setMatrixAt(i, m)
  }
  mesh.userData.base = base
  return mesh
}

/** Infinity edge: a sheet of water over the far wall into a catch basin. */
function spill(m: Pool3DModel, toWorld: (p: Pt) => [number, number], mats: PoolMaterials): Group {
  const g = new Group()
  g.name = 'spill'
  const L = m.len, W = m.wid, bw = BASIN.width, bd = BASIN.depth
  const [x0, z0] = toWorld([L, 0])
  const [, z1] = toWorld([L, W])
  const sheet = new BufferGeometry()
  sheet.setAttribute('position', new Float32BufferAttribute([x0 + 0.01, WATER_LEVEL, z0, x0 + 0.01, WATER_LEVEL, z1, x0 + 0.06, -bd + 0.1, z1, x0 + 0.01, WATER_LEVEL, z0, x0 + 0.06, -bd + 0.1, z1, x0 + 0.06, -bd + 0.1, z0], 3))
  sheet.computeVertexNormals()
  const sheetMesh = new Mesh(sheet, mats.water)
  sheetMesh.name = 'spill-sheet'
  g.add(sheetMesh)
  // Basin: floor, outer wall, end walls, water.
  const basinBox = (sx: number, sy: number, sz: number, cx: number, cy: number, cz: number, mat: Material) => {
    const geo = new BoxGeometry(sx, sy, sz)
    geo.translate(cx, cy, cz)
    g.add(new Mesh(geo, mat))
  }
  const midZ = (z0 + z1) / 2, len = z1 - z0
  basinBox(bw, 0.1, len, x0 + bw / 2, -bd - 0.05, midZ, mats.wall)
  basinBox(0.12, bd, len + 0.24, x0 + bw + 0.06, -bd / 2, midZ, mats.wall)
  basinBox(bw, bd, 0.12, x0 + bw / 2, -bd / 2, z0 - 0.06, mats.wall)
  basinBox(bw, bd, 0.12, x0 + bw / 2, -bd / 2, z1 + 0.06, mats.wall)
  const basinWater = new BoxGeometry(bw, 0.01, len)
  basinWater.translate(x0 + bw / 2, -bd + 0.1, midZ)
  g.add(new Mesh(basinWater, mats.water))
  return g
}

/** The faces along the side cut: earth either side of the pool, and the water's edge. */
function section(m: Pool3DModel, cutY: number, toWorld: (p: Pt) => [number, number], mats: PoolMaterials): Group {
  const g = new Group()
  g.name = 'section'
  g.visible = false
  const spans = spansAt(m.outline, cutY)
  const b = m.bounds
  const bottom = -m.depth - 0.5
  const [, z] = toWorld([0, cutY])
  const zFace = z - 0.002 // just behind the cut plane, so it isn't cut away itself
  const toX = (x: number) => toWorld([x, cutY])[0]
  const xEnd = b.x1 + (m.infinity ? BASIN.width : 0) + 1
  // Earth: the band from the deck down past the floor, with the pool's spans cut out.
  const earth = new Shape([new Vector2(toX(b.x0 - 1), 0), new Vector2(toX(xEnd), 0), new Vector2(toX(xEnd), bottom), new Vector2(toX(b.x0 - 1), bottom)])
  for (const [x0, x1] of spans) earth.holes.push(new Path([new Vector2(toX(x0), 0), new Vector2(toX(x0), -m.depth), new Vector2(toX(x1), -m.depth), new Vector2(toX(x1), 0)]))
  const earthGeo = new ShapeGeometry(earth)
  earthGeo.translate(0, 0, zFace)
  g.add(new Mesh(earthGeo, mats.earth))
  for (const [x0, x1] of spans) {
    const water = new BoxGeometry(toX(x1) - toX(x0), m.depth + WATER_LEVEL, 0.001)
    water.translate((toX(x0) + toX(x1)) / 2, (WATER_LEVEL - m.depth) / 2, zFace)
    g.add(new Mesh(water, mats.sectionWater))
  }
  return g
}

function disposeGeometry(root: Object3D) {
  root.traverse((o) => {
    if (o instanceof Mesh) o.geometry.dispose()
  })
}
