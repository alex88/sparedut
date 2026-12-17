import { expect, test } from "bun:test"
import * as THREE from "three"
import { partsOf } from "../client/models/people.ts"
import { followThrough, blink } from "../client/models/tailoring.ts"
import type { AvatarPose } from "../client/contracts.ts"

const rest: AvatarPose = {
  x: 0, y: 0, z: 0, yaw: 0, pitch: 0, vx: 0, vy: 0, vz: 0, grounded: true,
  crouch: false, alive: true, shield: false, firing: false, weapon: "cramar", carrier: false, sgnape: false
}

for (const team of ["benandanti", "malandanti"] as const) {
  test(team + " blinks in the lids only and keeps independent gear motion on the shared outfit", () => {
    const { head, gear, pockets } = partsOf(team)
    const lids = head.morphAttributes.position![0]
    let top = 0, bottom = 0
    for (let i = 0; i < lids.count; i++) {
      if (lids.getY(i) === 0) continue
      const y = head.attributes.position.getY(i)
      if (y < .13 || y > .17) throw new Error("rigid part moved with lid")
      top = Math.min(top, lids.getY(i))
      bottom = Math.max(bottom, lids.getY(i))
    }
    expect(top).toBeLessThan(-.006)
    expect(bottom).toBeGreaterThan(.003)
    expect(blink(.1, 0)).toBe(1)
    expect(blink(.28, 0)).toBe(0)
    const pack = new THREE.Mesh(gear), still = new THREE.Mesh(gear)
    const belt = pockets.map((g) => new THREE.Mesh(g))
    const update = followThrough(pack, belt, .9)
    update(0, rest, 0, 0, 0, 0, true)
    for (let i = 1; i < 30; i++) update(1/60, { ...rest, vz: -7 }, i/30, 1, 1, i/60, false)
    expect(belt[0].rotation.x).not.toBe(belt[1].rotation.x)
    expect(pack.rotation.y).not.toBe(0)
    if (team === "malandanti") {
      expect(pack.morphTargetInfluences![0]).toBeGreaterThan(.5)
      expect(still.morphTargetInfluences![0]).toBe(0)
    }
    const position = pack.position.clone()
    update(0, rest, 0, 0, 0, 0, false)
    expect(position).toEqual(pack.position)
    for (let i = 0; i < 120; i++) update(1/60, rest, 0, 0, 0, 2, false)
    expect(pack.position.y).toBeCloseTo(.455, 5)
    expect(pack.rotation.y).toBeCloseTo(0, 5)
  })
}
