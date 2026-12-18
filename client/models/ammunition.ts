import * as THREE from "three"
import type { WeaponId } from "../../shared/weapons.ts"
import { put, std } from "./kit.ts"

// Local -Z points down the bore. A recessed primer, extractor groove
// and hollow mouth keep the tumbling case readable from either end.
export function cartridge(long: boolean, live: boolean) {
  const part = new THREE.Group()
  const brass = std("case-brass", { color: 0xe6b960, metalness: .72, roughness: .32 })
  const copper = std("round-copper", { color: 0xb36a40, metalness: .69, roughness: .42 })
  const primer = std("case-base", { color: 0xa99974, metalness: .62, roughness: .43 })
  const shape = [[0, 0], [5.8, 0], [5.8, 1.4], [4.8, 1.6], [4.8, 2.5], [5.6, 3]]
  if (long) shape.push([5.4, 36], [4.2, 40], [4.2, 46], [3.7, 46], [3.7, 36], [0, 36])
  else shape.push([5.3, 21], [4.7, 21], [4.7, 12], [0, 12])
  const profile = shape.map(([r, y]) => new THREE.Vector2(r * .001, y * .001))
  put(part, new THREE.LatheGeometry(profile, 14), brass, 0, 0, 0, -Math.PI / 2)
  put(part, new THREE.CylinderGeometry(.0025, .0025, .0008, 10), primer, 0, 0, 0, Math.PI / 2)
  if (live) put(part, new THREE.CylinderGeometry(long ? .0006 : .0027, long ? .004 : .005, long ? .018 : .009, 12), copper, 0, 0, long ? -.055 : -.025, -Math.PI / 2)
  return part
}

export function charger(rig: THREE.Group) {
  const tray = new THREE.Group()
  tray.name = "charger"
  rig.add(tray)
  const round = cartridge(true, true)
  for (let i = 0; i < 5; i++) tray.add(round.clone())
  return tray
}

/** Once clear of the receiver the cases fly independently of the weapon.
 * Pool covers a full-speed Mulin burst without creating meshes per shot. */
export function ejector(rig: THREE.Group, parent: THREE.Object3D) {
  const short = cartridge(false, false), long = cartridge(true, false)
  const cases = Array.from({ length: 8 }, () => {
    const o = new THREE.Group()
    o.name = "spent-case"
    o.add(short.clone(), long.clone())
    o.visible = false
    parent.add(o)
    return { o, velocity: new THREE.Vector3() }
  })
  let serial = 0
  return {
    eject(id: WeaponId) {
      const { o, velocity } = cases[serial++ % cases.length]
      const rifle = id === "cjampanili"
      o.visible = true
      o.children[0].visible = !rifle
      o.children[1].visible = rifle
      if (id === "mulin") o.position.set(.13, .028, -.08)
      else if (id === "mandi") o.position.set(.021, .082, -.036)
      else if (rifle) o.position.set(.028, .077, .035)
      else o.position.set(.026, .068, -.079)
      o.position.applyQuaternion(rig.quaternion).add(rig.position)
      o.quaternion.copy(rig.quaternion)
      velocity.set(1.37 + .33 * Math.sin(serial * 2.1), id === "mulin" ? -.57 : 1.19 + .18 * Math.cos(serial), .28)
      velocity.applyQuaternion(rig.quaternion)
    },
    step(dt: number) {
      for (const { o, velocity } of cases) if (o.visible) {
        o.position.addScaledVector(velocity, dt)
        o.position.y -= 4.905 * dt * dt
        velocity.y -= 9.81 * dt
        o.rotation.x += 24 * dt
        o.rotation.y -= 17 * dt
        o.visible = o.position.y > -.69 && o.position.z < -.055 && o.position.x < 1
      }
    }
  }
}
