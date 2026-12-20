/** Can this phone show the 3D view? Tiny on purpose: it ships with the designer, the 3D code doesn't.
 *  No for "lite" phones (data saver, 2G, low memory; see base.html) and for browsers without WebGL. */

let cached: boolean | undefined

export function supports3D(doc: Document = document): boolean {
  if (doc.documentElement.classList.contains('lite')) return false
  if (cached !== undefined) return cached
  try {
    const canvas = doc.createElement('canvas')
    const gl = canvas.getContext('webgl2') ?? canvas.getContext('webgl')
    cached = !!gl
    // Hand the test context back straight away; phones allow only a few at once.
    ;(gl as WebGLRenderingContext | null)?.getExtension('WEBGL_lose_context')?.loseContext()
  } catch {
    cached = false
  }
  return cached
}

/** For tests. */
export function resetSupports3D(): void {
  cached = undefined
}
