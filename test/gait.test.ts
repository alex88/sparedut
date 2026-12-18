import { expect, test } from "bun:test"
import * as THREE from "three"
import { locomotion, SHANK, THIGH } from "../client/models/gait.ts"
import { stance } from "../client/models/stance.ts"
import { partsOf } from "../client/models/people.ts"
import type { AvatarPose } from "../client/contracts.ts"
import { withCanvas } from "./viewmodel-setup.ts"
import { MOVE } from "../shared/movement.ts"

const idle: AvatarPose = {
  x: 0, y: 0, z: 0, yaw: 0, pitch: 0, vx: 0, vy: 0, vz: 0,
  crouch: false, grounded: true, alive: true, shield: false, firing: false,
  weapon: "cramar", carrier: false, sgnape: false
}

function rig() {
  const hips = new THREE.Group()
  const pelvis = new THREE.Group()
  hips.add(pelvis)
  const legs = [-1, 1].map(() => {
    const thighP = new THREE.Group(), knee = new THREE.Group(), ankle = new THREE.Group()
    hips.add(thighP)
    thighP.add(knee)
    knee.add(ankle)
    knee.position.y = -THIGH
    ankle.position.y = -SHANK
    return { thighP, knee, ankle }
  })
  const step = locomotion(hips, pelvis, legs)
  const sole = (i: number) => Math.min(...[-0.19, 0.063].map(z => legs[i].ankle.localToWorld(new THREE.Vector3(0, -0.116, z)).y))
  return { hips, legs, step, sole }
}

test("the support boot holds its ground while the other knee folds and clears the floor", () => {
  const cycle = (speed: number) => {
    const { step, legs, sole, hips } = rig()
    const pose = { ...idle, vz: -speed }
    let lift = 0, bend = 0, plants = 0, previous: number | undefined
    for (let frame = 0; frame < 180; frame++) {
      const t = frame / 120
      step(1 / 120, { ...pose, z: -t * speed }, 0, !frame)
      hips.updateMatrixWorld()
      for (let i = 0; i < 2; i++) {
        const clearance = sole(i)
        expect(clearance).toBeGreaterThan(-0.002)
        lift = Math.max(lift, clearance)
        bend = Math.max(bend, -legs[i].knee.rotation.x)
      }
      const z = legs[0].ankle.getWorldPosition(new THREE.Vector3()).z - t * speed
      if (Math.abs(sole(0)) < 1e-8) {
        if (previous !== undefined) {
          expect(z).toBeCloseTo(previous, 4)
          plants++
        }
        previous = z
      } else previous = undefined
    }
    expect(plants).toBeGreaterThan(10)
    return { lift, bend }
  }
  const walk = cycle(1.6), jog = cycle(MOVE.walk), sprint = cycle(MOVE.sprint)
  expect(walk.lift).toBeGreaterThan(0.06)
  expect(walk.bend).toBeGreaterThan(1)
  expect(jog.lift).toBeGreaterThan(walk.lift)
  expect(sprint.lift).toBeGreaterThan(jog.lift)
  expect(sprint.bend).toBeGreaterThan(2)
  expect(sprint.bend).toBeLessThan(2.5)
})

test("jump tucks the leading knee, extends on descent and absorbs impact before recovering", () => {
  const { step, hips, sole } = rig()
  step(0, idle, 0, true)
  const rest = hips.position.y
  for (let frame = 0; frame < 42; frame++) {
    step(1 / 60, { ...idle, grounded: false, vy: MOVE.jump - MOVE.gravity * frame / 60 }, 0, false)
    if (frame === 21) {
      expect(Math.max(sole(0), sole(1))).toBeGreaterThan(0.29)
      expect(Math.abs(sole(1) - sole(0))).toBeGreaterThan(0.09)
    }
  }
  expect(Math.max(sole(0), sole(1))).toBeLessThan(0.02)
  for (let n = 0; n < 5; n++) step(1 / 60, idle, 0, false)
  expect(hips.position.y).toBeLessThan(rest - 0.1)
  for (let n = 0; n < 55; n++) step(1 / 60, idle, 0, false)
  expect(hips.position.y).toBeCloseTo(rest, 3)
})

test("the stance adapts to a ramp and safely resets after sideways and backwards movement", () => {
  const { step, hips, legs, sole } = rig()
  const slope: AvatarPose["surface"] = (p) => ({ dist: p.y - p.x * 0.3, normal: new THREE.Vector3(-0.3, 1, 0).normalize(), door: null })
  step(0, { ...idle, surface: slope }, 0, true)
  const ankle = (i: number) => legs[i].ankle.getWorldPosition(new THREE.Vector3())
  expect(ankle(1).y - ankle(0).y).toBeCloseTo(0.264 * 0.3, 5)
  // Each corner lies on the actual plane, including the downhill edge.
  for (const leg of legs) for (const x of [-0.06, 0.06]) for (const z of [-0.19, 0.063]) {
    const point = leg.ankle.localToWorld(new THREE.Vector3(x, -0.116, z))
    expect(point.y).toBeCloseTo(0.3 * point.x, 5)
  }
  for (const [vx, vz] of [[6.4, 0], [0, 6.4], [-2.2, 2.2]]) {
    for (let frame = 0; frame < 50; frame++) {
      step(1 / 30, { ...idle, vx, vz, crouch: vx < 0 }, 0, false)
      expect(sole(0)).toBeGreaterThan(-0.002)
      expect(sole(1)).toBeGreaterThan(-0.002)
      for (const leg of legs) expect(leg.knee.rotation.x).toBeLessThan(0)
    }
  }
  step(0, idle, 0, true)
  expect(hips.position.y).toBeCloseTo(0.908, 2)
  expect(sole(0)).toBeCloseTo(0, 5)
  expect(sole(1)).toBeCloseTo(0, 5)
})

test("both outfits keep the boot around the ankle and its sole on the ground", () => {
  for (const team of ["benandanti", "malandanti"] as const) {
    const { boot } = partsOf(team)
    boot.computeBoundingBox()
    expect(boot.boundingBox!.max.y).toBeLessThan(0.06)
    const { step, hips, legs } = rig()
    step(0, idle, 0, true)
    hips.updateMatrixWorld()
    for (const leg of legs) {
      const bootBox = boot.boundingBox!.clone().applyMatrix4(leg.ankle.matrixWorld)
      expect(bootBox.min.y).toBeCloseTo(0, 4)
    }
  }
})

test("turning in place lifts a boot and the wounded strafe keeps both soles above ground", () => {
  const { step, hips, sole } = rig()
  const motion = stance()
  let pivot = 0, limp = 0
  for (let frame = 0; frame < 180; frame++) {
    const vx = frame < 35 ? 0 : frame < 112 ? 5 : -5
    const pose = { ...idle, yaw: frame < 4 ? 0 : 1.15, vx, vz: frame < 120 ? 0 : 3 }
    if (frame === 49) motion.hit(55, -1, false)
    const facing = motion.step(1 / 60, pose, pose.weapon, frame === 0, false)
    step(1 / 60, pose, facing.yaw, frame === 0, facing)
    if (frame < 35) pivot = Math.max(pivot, sole(0), sole(1))
    if (frame > 49 && frame < 95) limp = Math.max(limp, Math.abs(hips.position.x))
    expect(Math.min(sole(0), sole(1))).toBeGreaterThan(-.002)
  }
  expect(pivot).toBeGreaterThan(.035)
  expect(limp).toBeGreaterThan(.041)
})

test("a swinging boot clears a stair before the toe crosses its edge", () => {
  const flat = rig(), stairs = rig()
  let gain = 0
  for (let i = 0; i < 50; i++) {
    const pose = { ...idle, vz: -2.6, z: 1.24 - 2.6 * i / 120 }
    flat.step(1/120, pose, 0, !i)
    stairs.step(1/120, { ...pose, surface: at => ({
      dist: at.y - (at.z < 0 ? .2 : 0), normal: { x: 0, y: 1, z: 0 }, door: null
    }) }, 0, !i)
    for (let j = 0; j < 2; j++) gain = Math.max(gain, stairs.sole(j) - flat.sole(j))
  }
  expect(gain).toBeGreaterThan(.05)
})

test("the eye rig keeps team kit and grounded soles, with head and arms in the shadow only", async () => {
  await withCanvas(async () => {
    const { createAvatar } = await import("../client/avatars.ts")
    const body = createAvatar("benandanti", "", true)
    for (const team of ["benandanti", "malandanti"] as const) {
      body.setTeam(team)
      const parts = partsOf(team)
      for (let i = 0; i < 50; i++) body.update(1 / 60, { ...idle, crouch: team === "malandanti", pitch: -1.5 })
      const l = new THREE.Vector3(), r = new THREE.Vector3()
      body.soles(l, r)
      for (const foot of [l, r]) expect(Math.abs(foot.y)).toBeLessThan(.02)
      const visible: THREE.BufferGeometry[] = []
      const shadow: THREE.BufferGeometry[] = []
      body.object.traverseVisible(o => {
        if (o instanceof THREE.Mesh) (o.material.colorWrite ? visible : shadow).push(o.geometry)
      })
      expect(visible.filter(g => g === parts.boot)).toHaveLength(2)
      expect(visible.includes(parts.pockets[0])).toBeTrue()
      expect(shadow.includes(parts.head)).toBeTrue()
      expect(shadow.includes(parts.hand)).toBeTrue()
    }
    body.dispose()
  })
})
