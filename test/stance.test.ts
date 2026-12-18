import { expect, test } from "bun:test"
import * as THREE from "three"
import { faceAim, stance } from "../client/models/stance.ts"
import type { AvatarPose } from "../client/contracts.ts"
import { WEAPONS, type WeaponId } from "../shared/weapons.ts"

const p: AvatarPose = {
  x: 0,
  y: 0,
  z: 0,
  vx: 0,
  vz: 0,
  yaw: 0,
  pitch: 0,
  crouch: false,
  grounded: true,
  alive: true,
  weapon: "cramar",
  firing: false,
  carrier: false,
  shield: false,
  sgnape: false
}

test("eyes lead small turns, feet pivot on a large turn, wrap-around takes the short route", () => {
  const s = stance()
  s.step(0, p, p.weapon, true, false)
  for (let i = 0; i < 30; i++) s.step(1 / 60, { ...p, yaw: 0.36 }, p.weapon, false, false)
  const a = s.step(0, p, p.weapon, false, false)
  expect(a.yaw).toBeCloseTo(0)
  expect(a.sight).toBeCloseTo(0.36)
  const b = s.step(0.05, { ...p, yaw: 1.26 }, p.weapon, false, false)
  expect(b.yaw).toBeGreaterThan(0)
  expect(b.turn).toBeGreaterThan(0.1)
  expect(b.sight).toBeLessThan(0.8)
  s.step(0, { ...p, yaw: Math.PI - 0.05 }, p.weapon, true, false)
  expect(s.step(0.1, { ...p, yaw: -Math.PI + 0.05 }, p.weapon, false, false).sight).toBeCloseTo(0.1, 2)
})
test("both strafes lean into travel while a reversed stride keeps facing the target", () => {
  for (const side of [-1, 1]) {
    const s = stance(),
      run = { ...p, vx: side * 6.4 }
    for (let i = 0; i < 45; i++) s.step(1 / 60, run, p.weapon, !i, false)
    const a = s.step(0, run, p.weapon, false, false)
    expect(side * a.bank).toBeLessThan(-0.13)
    expect(side * a.yaw).toBeLessThan(-0.31)
    expect(a.yaw + a.sight).toBeCloseTo(0)
    for (let i = 0; i < 90; i++) s.step(1 / 60, { ...p, vz: 6 }, p.weapon, false, false)
    expect(a.yaw).toBeCloseTo(0, 3)
    expect(a.back).toBeCloseTo(1)
  }
})
test("a hit affects gait briefly, clears on reset and never moves the mounted gun", () => {
  const s = stance(),
    run = { ...p, vx: 5 }
  s.step(0, run, p.weapon, true, false)
  s.hit(60, -1, false)
  const a = s.step(0.1, run, p.weapon, false, false)
  expect(a.wound).toBeGreaterThan(0.4)
  expect(a.leg).toBe(-1)
  expect(s.step(0.01, run, "mitraie", false, false).wound).toBe(0)
  for (let i = 0; i < 360; i++) s.step(1 / 60, run, p.weapon, false, false)
  expect(a.wound).toBeLessThan(0.005)
  s.hit(25, 1, true)
  expect(s.step(0, run, p.weapon, true, false).guard).toBe(0)
})
test("weapon-specific shoulder angles and lean cannot redirect the muzzle", () => {
  const root = new THREE.Group(),
    spine = new THREE.Group(),
    gun = new THREE.Group()
  root.add(spine)
  spine.add(gun)
  const profiles = new Set<string>()
  const s = stance()
  for (const id of Object.keys(WEAPONS) as WeaponId[]) {
    const pose = { ...p, vx: -4, yaw: 1.2, pitch: 0.42, weapon: id }
    const a = s.step(0.1, pose, id, true, false)
    profiles.add([a.elbow, a.bend, a.height].join())
    root.rotation.y = a.yaw
    spine.rotation.set(-a.bend, a.shoulder, a.bank, "YXZ")
    faceAim(gun, spine, a.sight, pose.pitch, 0.01)
    const muzzle = new THREE.Vector3(0, 0, -1).applyQuaternion(gun.getWorldQuaternion(new THREE.Quaternion()))
    const expected = new THREE.Vector3(0, 0, -1).applyEuler(new THREE.Euler(pose.pitch, pose.yaw, 0, "YXZ"))
    expect(muzzle.distanceTo(expected)).toBeLessThan(1e-6)
  }
  expect(profiles.size).toBe(Object.keys(WEAPONS).length)
})

test("shoulders ease out of cover only on an open sight line and reset on teleport", () => {
  for (const sign of [-1, 1]) {
    const s = stance()
    const pose: AvatarPose = { ...p, aiming: true, surface: start => start.x * sign < -.15
      ? { dist: .52, normal: { x: 0, y: 0, z: 1 }, door: null } : null }
    for (let i = 0; i < 30; i++) s.step(1/60, pose, p.weapon, i === 0, false)
    const a = s.step(0, pose, p.weapon, false, false)
    expect(a.peek * sign).toBeGreaterThan(.9)
    expect(a.sight).toBe(0)
    expect(s.step(.1, p, p.weapon, false, false).peek * sign).toBeLessThan(.25)
    expect(s.step(0, p, p.weapon, true, false).peek).toBe(0)
  }
})

test("reversing a strafe loads the outside leg and releases it", () => {
  const s = stance()
  s.step(.016, { ...p, vx: 4 }, p.weapon, true, false)
  const next = { ...p, vx: -4 }
  expect(s.step(.016, next, p.weapon, false, false).brake).toBe(1)
  for (let i = 0; i < 45; i++) s.step(.016, next, p.weapon, false, false)
  expect(s.step(0, next, p.weapon, false, false).brake).toBeLessThan(.01)
})
