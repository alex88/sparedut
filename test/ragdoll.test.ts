import { expect, test } from "bun:test"
import * as THREE from "three"
import { collapse } from "../client/models/ragdoll.ts"
import type { AvatarPose } from "../client/contracts.ts"

const pose: AvatarPose = {
  x: 0, y: 0, z: 0, yaw: 0, pitch: 0, vx: 0.3, vz: 0.2,
  crouch: false, grounded: true, alive: true, shield: false, firing: false,
  weapon: "cramar", carrier: false, sgnape: false
}

function rig(y = 0) {
  const part = (parent: THREE.Object3D, x: number, y: number, z = 0) => {
    const node = new THREE.Group()
    node.position.set(x, y, z)
    parent.add(node)
    return node
  }
  const object = new THREE.Group()
  object.position.y = y
  const body = part(object, 0, 0)
  const hips = part(body, 0, 0.92)
  const spine = part(hips, 0, 0.06)
  const neck = part(spine, 0, 0.56)
  const legs = [-1, 1].map((s) => {
    const thighP = part(hips, s * 0.094, -0.02)
    return { thighP, knee: part(thighP, 0, -0.44) }
  })
  const arms = [1, -1].map((s) => ({
    s, a: part(spine, s * 0.195, 0.444), lower: part(spine, s * 0.23, 0.2, -0.185),
    h: part(spine, s * 0.08, 0.21, -0.43)
  }))
  return { object, body, hips, spine, neck, legs, arms }
}

test("a fall articulates the limbs, settles and gives the rig back for respawn", () => {
  const player = rig()
  const fall = collapse(player, pose)
  for (let i = 0; i < 120; i++) {
    fall.update(1 / 60)
    expect(fall.center.y).toBeGreaterThanOrEqual(0.158)
  }
  expect(fall.center.y).toBeLessThan(0.29)
  expect(player.legs[0].knee.quaternion.angleTo(player.legs[1].knee.quaternion)).toBeGreaterThan(0.01)
  for (const { a, h, lower } of player.arms) {
    expect(a.position.distanceTo(lower.position)).toBeCloseTo(0.31, 5)
    expect(lower.position.distanceTo(h.position)).toBeCloseTo(0.285, 5)
  }
  fall.reset()
  expect(player.hips.position.toArray()).toEqual([0, 0.92, 0])
  for (const n of [player.neck, player.hips, player.spine, ...player.legs.flatMap(l => [l.thighP, l.knee])]) {
    expect(n.quaternion.toArray()).toEqual([0, 0, 0, 1])
  }
})

test("airborne falls use map ground and give the same result at different display rates", () => {
  const run = (fps: number) => {
    const fall = collapse(rig(4), { ...pose, grounded: false, vy: -2 }, (o, d, length) =>
      d.y === -1 && o.y - 1.8 <= length ? { dist: o.y - 1.8, normal: { x: 0, y: 1, z: 0 }, door: null } : null
    )
    for (let i = 0; i < fps * 2; i++) fall.update(1 / fps)
    expect(fall.center.y).toBeGreaterThanOrEqual(1.958)
    expect(fall.center.y).toBeLessThan(2.18)
    return fall.center
  }
  expect(run(30).distanceTo(run(120))).toBeLessThan(0.00001)
})

test("a running fall cannot launch again after the hips hit the ground", () => {
  // These directions used to convert knee corrections into upwards motion,
  // sometimes more than a second after the body had already landed.
  for (const [yaw, vx, vz] of [[4.41, 2.06, -4.56], [1.15, 1.35, -4.81], [3.6, 5, -0.07]]) {
    for (const fps of [30, 60, 120]) {
      const player = rig()
      player.object.rotation.y = yaw
      const fall = collapse(player, { ...pose, yaw, vx, vz })
      let lowest = Infinity
      let rebound = 0
      for (let frame = 0; frame < 3 * fps; frame++) {
        fall.update(1 / fps)
        lowest = Math.min(lowest, fall.center.y)
        if (lowest < 0.2) rebound = Math.max(rebound, fall.center.y - lowest)
      }
      expect(lowest).toBeLessThan(0.2)
      expect(rebound).toBeLessThan(0.06)
    }
  }
})

test("an exposed fall travels away from a blast, while a resting body only slides", () => {
  const pushed = collapse(rig(), pose)
  const control = collapse(rig(), pose)
  pushed.shock([-1, 0, 0], 5)
  for (let i = 0; i < 140; i++) {
    pushed.update(1/60)
    control.update(1/60)
  }
  expect(pushed.center.x - control.center.x).toBeGreaterThan(.45)
  const rest = pushed.center.clone()
  pushed.shock([rest.x - .7, 0, rest.z], 6)
  for (let i = 0; i < 60; i++) {
    pushed.update(1/60)
    expect(pushed.center.y - rest.y).toBeLessThan(.06)
  }
  expect(pushed.center.x).toBeGreaterThan(rest.x)
})
