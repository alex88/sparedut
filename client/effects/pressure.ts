import * as THREE from "three"
import type { PhysicsWorld } from "../../shared/physics.ts"

const ray = new THREE.Vector3()

/** Visual pressure only. The host still determines all damage and breakage.
 * The object being struck can itself be the first hit on this ray. */
export function pressure(origin: THREE.Vector3, target: THREE.Vector3, radius: number, trace?: PhysicsWorld["raycast"], self?: number) {
  const d = ray.subVectors(target, origin).length()
  if (d >= radius) return 0
  if (trace && d > .05) {
    const hit = trace(origin, ray.divideScalar(d), d)
    if (hit && hit.door !== self && hit.dist < d - .08) return 0
  }
  return (1 - d / radius) ** 1.4
}

/** Three short pulses cover overlapping detonations. Updating age from
 * simulation delta freezes the travelling front when an offline game pauses. */
export function pressureWaves() {
  const centres = Array.from({ length: 3 }, () => new THREE.Vector4(0,0,0,0))
  const ages = new THREE.Vector3()
  let next = 0
  return {
    centres, ages,
    fire(at: readonly number[], radius: number) {
      centres[next].set(at[0], at[1], at[2], radius)
      ages.setComponent(next, 0)
      next = (next + 1) % centres.length
    },
    step(dt: number) {
      for (let i = 0; i < centres.length; i++) {
        const c = centres[i]
        if (c.w <= 0) continue
        const age = ages.getComponent(i) + dt
        if (age > .79 + c.w / 28) c.w = 0
        ages.setComponent(i, age)
      }
    },
    reset() { for (const c of centres) c.w = 0 }
  }
}
