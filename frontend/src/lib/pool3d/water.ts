/** Water and light under water. Nothing is downloaded: the ripple normals and the caustics are
 *  made in code.
 *
 *  - Water surface: MeshPhysicalMaterial with transmission. Three.js draws the pool's floor, walls
 *    and steps to an offscreen image and bends it through the surface (screen-space refraction,
 *    any outline), darkens it with depth (Beer–Lambert, via thickness and attenuation) and reflects
 *    the sky with Fresnel. We add two ripple layers drifting in different directions and up to four
 *    tap ripples.
 *  - Caustics: a moving light pattern added to the floor, walls and steps below the water line. */

import {
  Color, DataTexture, MeshPhysicalMaterial, RepeatWrapping, RGBAFormat, UnsignedByteType, Vector2, Vector4,
  type MeshStandardMaterial, type WebGLProgramParametersWithUniforms,
} from 'three'

export const WATER_LEVEL = -0.12
export const MAX_RIPPLES = 4
/** Seconds a tap ripple lasts. */
export const RIPPLE_LIFE = 3

/** Shared by every water and underwater material of one scene. */
export interface WaterUniforms {
  uTime: { value: number }
  uRipples: { value: Vector4[] }
  uCaustic: { value: number }
}

export function waterUniforms(): WaterUniforms {
  return {
    uTime: { value: 0 },
    uRipples: { value: Array.from({ length: MAX_RIPPLES }, () => new Vector4(0, 0, -100, 0)) },
    uCaustic: { value: 0 },
  }
}

/** Tap ripples: a small ring buffer of (x, z, start time, strength). */
export function addRipple(u: WaterUniforms, x: number, z: number, now: number): void {
  const list = u.uRipples.value
  // Reuse the oldest slot.
  let oldest = 0
  for (let i = 1; i < list.length; i++) if (list[i].z < list[oldest].z) oldest = i
  list[oldest].set(x, z, now, 1)
}

export function activeRipples(u: WaterUniforms, now: number): number {
  return u.uRipples.value.filter((r) => r.w > 0 && now - r.z >= 0 && now - r.z < RIPPLE_LIFE).length
}

/** A tileable normal map of soft ripples (a sum of waves with whole-number frequencies, so it repeats). */
export function rippleNormalMap(size = 128): DataTexture {
  const data = new Uint8Array(size * size * 4)
  const waves = [[1, 2, 0.9, 0.3], [3, -1, 0.5, 1.7], [-2, 3, 0.35, 4.1], [5, 4, 0.18, 2.3], [-6, 5, 0.12, 5.2], [7, -7, 0.08, 0.9]]
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = (x / size) * Math.PI * 2, v = (y / size) * Math.PI * 2
      let dx = 0, dy = 0
      for (const [kx, ky, a, ph] of waves) {
        const c = Math.cos(kx * u + ky * v + ph) * a
        dx += c * kx
        dy += c * ky
      }
      const nx = -dx * 0.08, ny = -dy * 0.08
      const len = Math.hypot(nx, ny, 1)
      const i = (y * size + x) * 4
      data[i] = Math.round(((nx / len) * 0.5 + 0.5) * 255)
      data[i + 1] = Math.round(((ny / len) * 0.5 + 0.5) * 255)
      data[i + 2] = Math.round(((1 / len) * 0.5 + 0.5) * 255)
      data[i + 3] = 255
    }
  }
  const tex = new DataTexture(data, size, size, RGBAFormat, UnsignedByteType)
  tex.wrapS = tex.wrapT = RepeatWrapping
  tex.repeat.set(1 / 3, 1 / 3) // one tile every 3 m
  tex.needsUpdate = true
  return tex
}

const WORLD_POS_VERTEX = /* glsl */ `
#include <project_vertex>
vWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`

const RIPPLE_NORMALS = /* glsl */ `
#ifdef USE_NORMALMAP_TANGENTSPACE
  vec3 mapN = texture2D(normalMap, vNormalMapUv + uTime * vec2(0.021, 0.013)).xyz * 2.0 - 1.0;
  vec3 mapN2 = texture2D(normalMap, vNormalMapUv * 1.73 + uTime * vec2(-0.017, 0.024)).xyz * 2.0 - 1.0;
  mapN = vec3((mapN.xy + mapN2.xy) * normalScale, 1.0);
  for (int i = 0; i < ${MAX_RIPPLES}; i++) {
    vec4 r = uRipples[i];
    float age = uTime - r.z;
    if (r.w <= 0.0 || age < 0.0 || age > ${RIPPLE_LIFE.toFixed(1)}) continue;
    vec2 d = vWPos.xz - r.xy;
    float dist = length(d) + 1e-4;
    float x = dist - age * 1.1;
    float g = cos(x * 14.0) * exp(-x * x * 6.0) * exp(-age * 1.2) * r.w;
    mapN.x += d.x / dist * g;
    mapN.y -= d.y / dist * g;
  }
  normal = normalize(tbn * mapN);
#endif`

/** The water surface. `depth` drives the absorption: deeper water is darker and bluer. */
export function waterMaterial(u: WaterUniforms, opts: { depth: number; tint: string; normalMap: DataTexture }): MeshPhysicalMaterial {
  const m = new MeshPhysicalMaterial({
    color: '#FFFFFF',
    metalness: 0,
    roughness: 0.04,
    transmission: 1,
    ior: 1.333,
    thickness: opts.depth,
    attenuationColor: new Color(opts.tint),
    attenuationDistance: 2.2,
    specularIntensity: 1,
    normalMap: opts.normalMap,
    normalScale: new Vector2(0.16, 0.16),
  })
  m.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms) => {
    Object.assign(shader.uniforms, u)
    shader.vertexShader = shader.vertexShader
      .replace('void main() {', 'varying vec3 vWPos;\nvoid main() {')
      .replace('#include <project_vertex>', WORLD_POS_VERTEX)
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', `varying vec3 vWPos;\nuniform float uTime;\nuniform vec4 uRipples[${MAX_RIPPLES}];\nvoid main() {`)
      .replace('#include <normal_fragment_maps>', RIPPLE_NORMALS)
  }
  m.customProgramCacheKey = () => 'spbk-water'
  return m
}

const CAUSTIC_FN = /* glsl */ `
varying vec3 vWPos;
uniform float uTime;
uniform float uCaustic;
float spbkCaustic(vec2 p, float t) {
  vec2 q = mod(p * 0.55 * 6.28318, 6.28318) - 250.0;
  vec2 i = q;
  float c = 1.0;
  for (int n = 0; n < 4; n++) {
    float tt = t * (1.0 - (3.5 / float(n + 1)));
    i = q + vec2(cos(tt - i.x) + sin(tt + i.y), sin(tt - i.y) + cos(tt + i.x));
    c += 1.0 / length(vec2(q.x / (sin(i.x + tt) / 0.005), q.y / (cos(i.y + tt) / 0.005)));
  }
  c /= 4.0;
  c = 1.17 - pow(c, 1.4);
  return pow(abs(c), 8.0);
}
void main() {`

const CAUSTIC_APPLY = /* glsl */ `
#include <color_fragment>
if (uCaustic > 0.0 && vWPos.y < ${WATER_LEVEL.toFixed(2)}) {
  // Fades a little with depth; the pattern slides with height so walls get it too.
  float k = spbkCaustic(vWPos.xz + vec2(vWPos.y * 0.35), uTime * 0.55) * uCaustic * clamp(1.0 + vWPos.y * 0.25, 0.4, 1.0);
  diffuseColor.rgb += diffuseColor.rgb * k;
}`

/** Adds moving caustics below the water line to a floor, wall or step material. */
export function withCaustics<T extends MeshStandardMaterial>(m: T, u: WaterUniforms): T {
  m.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms) => {
    Object.assign(shader.uniforms, u)
    shader.vertexShader = shader.vertexShader
      .replace('void main() {', 'varying vec3 vWPos;\nvoid main() {')
      .replace('#include <project_vertex>', WORLD_POS_VERTEX)
    shader.fragmentShader = shader.fragmentShader.replace('void main() {', CAUSTIC_FN).replace('#include <color_fragment>', CAUSTIC_APPLY)
  }
  m.customProgramCacheKey = () => 'spbk-caustics'
  return m
}
