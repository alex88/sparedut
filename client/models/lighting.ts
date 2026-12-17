import * as THREE from "three"
import type { Daylight } from "../contracts.ts"
import type { PhysicsWorld } from "../../shared/physics.ts"

/** The hands are rendered by their own camera. Transform the world's sun and
 * sky into that camera's space, sampling visibility across the player's width. */
export function handLighting(scene: THREE.Scene, eye: THREE.PerspectiveCamera) {
  const sky = new THREE.HemisphereLight(0xc1ddff, 0x684d3f, 1.42)
  const key = new THREE.DirectionalLight(0xffd69f, 2.45)
  const bounce = new THREE.DirectionalLight(0xffe6c6, 0.58)
  const rim = new THREE.DirectionalLight(0xbadfff, 0.86)
  key.position.set(-1.2, 1.4, 0.6)
  bounce.position.set(0.45, -0.5, 1)
  rim.position.set(1, 0.3, -1)
  scene.add(sky, key, bounce, rim)
  const point = new THREE.Vector3()
  const across = new THREE.Vector3()
  const up = new THREE.Vector3(0, 1, 0)
  const inverse = new THREE.Quaternion()
  let sunlight = 1
  const local = new THREE.Vector2()
  let reflected = 0
  let openSky = 1
  let previous: Daylight | undefined
  return (dt: number, light: Daylight, trace: PhysicsWorld["raycast"]) => {
    const { direction, sun, hemisphere, environment } = light
    inverse.copy(eye.quaternion).invert()
    across.set(1, 0, 0).applyQuaternion(eye.quaternion)
    let visible = 0
    for (const x of [-0.19, 0, 0.19]) {
      point.copy(eye.position).addScaledVector(across, x)
      point.y -= 0.16
      if (!trace(point, direction, 124)) visible += 1 / 3
    }
    const ceiling = trace(eye.position, up, 28)
    const baked = light.indirect?.(eye.position, local)
    const exposure = baked ? .27 + .73 * local.x : ceiling ? THREE.MathUtils.smoothstep(ceiling.dist, 1.4, 25) * 0.38 + 0.39 : 1
    const blend = previous === light ? 1 - Math.exp(-dt * 14) : 1
    previous = light
    sunlight += (visible - sunlight) * blend
    openSky += (exposure - openSky) * blend
    reflected += ((baked ? local.y : 0) - reflected) * blend

    key.position.copy(direction).applyQuaternion(inverse)
    key.color.copy(sun.color)
    key.intensity = sun.intensity * sunlight
    sky.position.copy(up).applyQuaternion(inverse)
    sky.color.copy(hemisphere.color)
    sky.groundColor.copy(hemisphere.groundColor)
    sky.intensity = hemisphere.intensity * (0.32 + openSky * 0.74)
    bounce.color.copy(hemisphere.groundColor)
    bounce.intensity = 0.34 * sky.intensity + reflected * 0.31 * sun.intensity
    rim.color.copy(hemisphere.color)
    rim.intensity = 0.47 * openSky
    scene.environment = environment
    scene.environmentRotation.setFromQuaternion(inverse)
    scene.environmentIntensity = 0.17 + openSky * 0.31 + sunlight * 0.18
  }
}
