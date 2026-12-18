import * as THREE from "three"
import type { Deployable } from "../../shared/weapons.ts"
import type { Release } from "../contracts.ts"
import { ramp } from "./kit.ts"
import { raiblMine, sgnapeBottle } from "./props.ts"

// Pose the free arm in the spine frame. Keeping the prop beside the hand
// lets the disc stay level even as the elbow folds back toward the belt.
export function throwing(spine: THREE.Group) {
  const grip = new THREE.Vector3()
  let bottle: THREE.Group | undefined
  let mine: ReturnType<typeof raiblMine> | undefined
  let prop: THREE.Group | undefined
  const flight = {
    kind: "sgnape" as Deployable, fraction: 1, scale: 1,
    origin: new THREE.Vector3(), rotation: new THREE.Quaternion()
  }
  let elapsed = 0, releaseAt = 0
  let weight = 0
  let bend = 0
  function reset() {
    if (prop) prop.visible = false
    prop = undefined
    weight = bend = 0
    flight.fraction = 1
  }
  return {
    reset,
    dispose() { mine?.light.dispose() },
    start(kind: Deployable) {
      reset()
      prop = kind === "mine" ? (mine ??= raiblMine()).g : (bottle ??= sgnapeBottle())
      if (!prop.parent) spine.add(prop)
      prop.visible = false
      flight.kind = kind
      flight.fraction = -1
      elapsed = 0
      releaseAt = kind === "mine" ? .207 : .22
    },
    get release(): Release | null { return flight.fraction < 1 ? flight : null },
    get bend() { return bend },
    step(dt: number) {
      if (!prop) return 0
      elapsed += dt
      const planting = flight.kind === "mine"
      const p = elapsed / (planting ? .47 : .58)
      if (p >= 1) {
        reset()
        return 0
      }
      weight = ramp(p, 0, .15) - ramp(p, .68, 1)
      const lift = ramp(p, .13, .29)
      const reach = ramp(p, .26, .53)
      const follow = ramp(p, .52, .78)
      prop.visible = p >= .13 && elapsed < releaseAt
      if (planting) {
        bend = .39 * (ramp(p, .04, .45) - ramp(p, .56, .94))
        grip.set(-.22 - .12 * lift, .04 + .14 * lift - .2 * reach, -.19 - .12 * lift - .11 * reach + .25 * follow)
        prop.rotation.set(bend, 0, -.07)
        prop.scale.setScalar(.45)
      } else {
        bend = -.095 * lift + .29 * reach - .195 * follow
        grip.set(-.22 - .21 * lift + .11 * reach, .04 + .68 * lift - .19 * reach - .39 * follow,
          -.19 + .28 * lift - .63 * reach + .32 * follow)
        prop.rotation.set(.64 * lift - 1.48 * reach, 0, .22)
      }
      return weight
    },
    pose(target: THREE.Vector3) {
      if (!prop) return
      target.lerp(grip, weight)
      prop.position.copy(target)
      prop.position.y += flight.kind === "mine" ? .042 : -.044
      prop.position.z -= .036
      if (elapsed < releaseAt) return
      if (flight.fraction < 0) {
        prop.localToWorld(flight.origin.set(0, flight.kind === "mine" ? 0 : .11, 0))
        prop.getWorldQuaternion(flight.rotation)
        flight.scale = prop.scale.x
      }
      flight.fraction = ramp(elapsed - releaseAt, 0, .1)
    }
  }
}
