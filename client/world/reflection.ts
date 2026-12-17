import * as THREE from "three"
import { Reflector } from "three/addons/objects/Reflector.js"
import type { Quality } from "../contracts.ts"

/** A single clipped reflection camera per body of water. Its projection
 * stays paired with the last completed texture between refreshes. */
export function reflection(height: number) {
  const mirror = new Reflector(new THREE.BufferGeometry(), {
    textureWidth: 512,
    textureHeight: 288,
    clipBias: 0.002,
    multisample: 0
  })
  mirror.rotation.x = -Math.PI / 2
  mirror.position.y = height
  mirror.updateMatrixWorld()
  const material = mirror.material as THREE.ShaderMaterial
  const waves: THREE.Mesh[] = []
  const active = { value: false }
  let enabled = false
  let next = -Infinity

  return {
    uniforms: {
      uReflected: { value: mirror.getRenderTarget().texture },
      uProjection: material.uniforms.textureMatrix,
      uMirror: active
    },
    setQuality(q: Quality) {
      enabled = q === "alta"
      active.value = false
      next = -Infinity
    },
    install(root: THREE.Group, water: THREE.Material, time: { value: number }) {
      root.traverse((o) => {
        if (o instanceof THREE.Mesh && o.material.onBeforeCompile === water.onBeforeCompile) waves.push(o)
      })
      for (const mesh of waves) {
        mesh.onBeforeRender = (renderer, scene, camera, geometry, mat, group) => {
          // Skip AO, cube captures and the reflection pass itself.
          const target = renderer.getRenderTarget()
          if (!enabled || (target && target.texture?.name !== "world-hdr") || scene.overrideMaterial) return
          if (camera.position.y <= height) {
            active.value = false
            return
          }
          if (active.value && time.value < next && time.value > next - 0.1) return
          next = time.value + 1 / 15
          const visible = waves.filter((o) => o.visible)
          for (const o of visible) o.visible = false
          try {
            mirror.onBeforeRender(renderer, scene, camera, geometry, mat, group)
            active.value = true
          } finally {
            for (const o of visible) o.visible = true
          }
        }
      }
    },
    dispose() {
      mirror.dispose()
      mirror.geometry.dispose()
    }
  }
}

export const reflectionShader = `
  if (uMirror) {
    // The reflector is a horizontal plane, with local Y along world -Z.
    vec4 projected = uProjection * vec4(w.x, -w.y, 0., 1.);
    vec2 sampleAt = projected.xy/max(.001,projected.w);
    vec3 eyeRay = normalize(cameraPosition - vWave);
    float fresnel = .15 + .63 * pow(1.-clamp(eyeRay.y,0.,1.), 3.);
    vec2 edge = smoothstep(vec2(.0),vec2(.055),min(sampleAt,1.-sampleAt));
    vec2 perturb = ripple*vec2(.004,.012) + .0021*sin(w.yx*19.+uT*1.6);
    vec3 reflected = texture2D(uReflected, sampleAt+perturb).rgb;
    outgoingLight = mix(outgoingLight,reflected,fresnel*edge.x*edge.y*step(.0,projected.w));
  }
  #include <opaque_fragment>
`
