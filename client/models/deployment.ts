import * as THREE from "three"
import type { Deployable } from "../../shared/weapons.ts"
import type { Release } from "../contracts.ts"
import type { Arm } from "./hands.ts"
import type { RigOffset } from "./handling.ts"
import { bump, ramp } from "./kit.ts"
import { raiblMine, sgnapeBottle } from "./props.ts"

// Finish before the next permitted launch of the same item. The swing
// continues beyond the release so the hand still has velocity as it opens.
const timing = {
  sgnape: { duration: 0.62, release: 0.44 },
  mine: { duration: 0.48, release: 0.54 }
}

export function deployment(left: Arm, camera: THREE.PerspectiveCamera, toWorld: (point: THREE.Vector3) => number) {
  const bottle = sgnapeBottle()
  bottle.name = "sgnape-bottle"
  bottle.position.set(0.006, -0.044, -0.025)
  bottle.rotation.set(-0.15, 0, 0.08)
  bottle.scale.setScalar(0.86)
  const mine = raiblMine().g
  mine.position.set(0.012, 0, -0.051)
  mine.rotation.z = -Math.PI / 2
  mine.scale.setScalar(0.43)
  left.root.add(bottle, mine)
  const target = new THREE.Vector3()
  const rotation = new THREE.Quaternion()
  const angles = new THREE.Euler()
  const transfer = {
    kind: "sgnape" as Deployable, origin: new THREE.Vector3(),
    rotation: new THREE.Quaternion(), scale: 1, fraction: 1
  }
  let elapsed = 0, p = 1

  function reset() {
    p = transfer.fraction = 1
    bottle.visible = mine.visible = false
  }
  reset()

  return {
    reset,
    start(kind: Deployable) {
      reset()
      transfer.kind = kind
      transfer.fraction = -1
      elapsed = p = 0
    },
    get active() { return p < 1 },
    get release(): Release | null { return transfer.fraction < 1 ? transfer : null },
    step(dt: number, offset: RigOffset) {
      if (p === 1) return
      elapsed += dt
      const planting = transfer.kind === "mine"
      p = Math.min(1, elapsed / timing[transfer.kind].duration)
      if (p === 1) return reset()
      // Tuck the weapon to the right as the left hand reaches down.
      const dip = ramp(p, 0, 0.26) - ramp(p, 0.57, 1)
      offset.px += 0.052 * dip
      offset.py -= (planting ? 0.082 : 0.068) * dip
      offset.rx -= (planting ? 0.21 : 0.13) * dip
      offset.rz -= 0.19 * dip
    },
    pose(rig: THREE.Group, inverseRig: THREE.Quaternion, supporting: boolean) {
      left.root.visible = supporting || p < 1
      if (p === 1) return
      const planting = transfer.kind === "mine"
      const { duration, release } = timing[transfer.kind]
      const carrying = p >= 0.1 && p < release
      mine.visible = planting && carrying
      bottle.visible = !planting && carrying
      const weight = supporting ? ramp(p, 0, 0.1) - ramp(p, 0.75, 1) : 1
      const lift = ramp(p, 0.1, planting ? 0.34 : 0.29)
      const reach = planting ? ramp(p, 0.3, 0.68) : ramp(p, 0.26, 0.55)
      const lower = ramp(p, 0.55, 0.86)
      const open = ramp(p, release - 0.058, release + 0.044) - ramp(p, 0.74, 0.96)

      if (planting) {
        // Present the top of the disc in the upturned palm, extend it low
        // and roll the supporting fingers out from under the near rim.
        target.set(-0.24 + 0.054 * lift + 0.097 * reach - 0.15 * lower,
          -0.37 + 0.236 * lift - 0.147 * reach - 0.101 * lower,
          -0.36 - 0.082 * lift - 0.235 * reach + 0.304 * lower)
        angles.set(0.38 * lift - 0.65 * reach, -0.19 * lift, 1.53 - 0.49 * open)
        left.pose(0, 0, 0, weight, 0.34 - 0.29 * open, 0.25 - 0.22 * open, 0.67 - 0.6 * open)
      } else {
        // Wind back outside the sight, accelerate up and forward, then
        // let the wrist fall through the arc before returning to the grip.
        target.set(-0.25 + 0.048 * lift + 0.124 * reach - 0.16 * lower,
          -0.37 + 0.27 * lift + 0.094 * reach + 0.05 * bump(p, 0.28, 0.58) - 0.37 * lower,
          -0.36 - 0.045 * lift - 0.323 * reach + 0.35 * lower)
        angles.set(0.61 * lift - 1.31 * reach + 0.6 * lower, -0.16 * lift, 0.33 * lift - 0.58 * reach)
        left.pose(-0.13, 0, -0.05, weight, 0.94 - 0.89 * open, 0.86 - 0.82 * open, 0.95 - 0.78 * open)
      }
      // The weapon may still be switching, recoiling or reloading. Work
      // in eye space and blend back to its actual grip on this frame.
      target.x *= Math.min(1, camera.aspect / 1.1)
      left.root.position.lerp(target.sub(rig.position).applyQuaternion(inverseRig), weight)
      rotation.setFromEuler(angles).premultiply(inverseRig)
      left.root.quaternion.slerp(rotation, weight)

      if (p < release) return
      if (transfer.fraction < 0) {
        // Capture once, so turning after release cannot steer the projectile.
        const prop = planting ? mine : bottle
        prop.localToWorld(transfer.origin.set(0, planting ? 0 : 0.11, 0))
        transfer.scale = prop.scale.x * toWorld(transfer.origin)
        prop.getWorldQuaternion(transfer.rotation).premultiply(camera.quaternion)
      }
      transfer.fraction = ramp(elapsed - release * duration, 0, 0.092)
    }
  }
}
