/** Bloom on sun glints, for the High tier only. Its own small chunk, loaded when a phone or
 *  computer turns out fast enough; never loaded on the Phone or Low tiers. */

import type { Camera, Scene, WebGLRenderer } from 'three'
import { Vector2 } from 'three'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js'
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js'

export function createBloom(renderer: WebGLRenderer, scene: Scene, camera: Camera) {
  const composer = new EffectComposer(renderer)
  composer.addPass(new RenderPass(scene, camera))
  // Only the brightest highlights (the sun on the water) bloom, and softly.
  composer.addPass(new UnrealBloomPass(new Vector2(256, 256), 0.25, 0.35, 2.2))
  composer.addPass(new OutputPass())
  return {
    render: () => composer.render(),
    setSize: (w: number, h: number) => composer.setSize(w, h),
    dispose: () => composer.dispose(),
  }
}
