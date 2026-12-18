import { expect, test } from "bun:test"
import * as THREE from "three"
import { pressure, pressureWaves } from "../client/effects/pressure.ts"
import { breakableDoor } from "../client/world/door.ts"

test("solid cover blocks pressure and a struck door doesn't occlude itself", () => {
  const centre = new THREE.Vector3()
  const at = new THREE.Vector3(2, 0, 0)
  const wall = { dist: 1, door: null, normal: { x: -1, y: 0, z: 0 } }
  expect(pressure(centre, at, 5, () => wall)).toBe(0)
  expect(pressure(centre, at, 5, () => ({ ...wall, door: 3 }), 3)).toBeGreaterThan(.1)
  expect(pressure(centre, at, 2)).toBe(0)
})

test("foliage pulses are bounded, stay still on pause and clear between rounds", () => {
  const waves = pressureWaves()
  for (let i = 0; i < 10; i++) waves.fire([i, 1, 0], 5)
  expect(waves.centres).toHaveLength(3)
  expect(waves.centres[0].x).toBe(9)
  waves.step(.2)
  waves.step(0)
  expect(waves.ages.x).toBe(.2)
  waves.step(1)
  expect(waves.centres.every(c => c.w === 0)).toBeTrue()
  waves.fire([1, 0, 0], 3)
  waves.reset()
  expect(waves.centres.every(c => c.w === 0)).toBeTrue()
})

test("a door flexes, settles, then scatters outward only when the host breaks it", () => {
  const door = breakableDoor({ name: "test", min: [-1, 0, -.05], max: [1, 2, .05], hp: 100 }, new THREE.Texture())
  door.update(1, .016)
  door.shock(new THREE.Vector3(0, 0, 1))
  door.update(.8, .045)
  expect(door.g.rotation.x).toBeGreaterThan(.01)
  expect(door.g.userData.broken).toBeFalse()
  for (let i = 0; i < 120; i++) door.update(.8, 1/60)
  expect(door.g.rotation.x).toBe(0)
  door.shock(new THREE.Vector3(0, 0, -1))
  for (let i = 0; i < 13; i++) door.update(0, 1/60)
  expect(door.g.children.every(o => o.position.z < 0)).toBeTrue()
  door.reset()
  expect(door.g.children.every(o => o.position.z === 0)).toBeTrue()
})
