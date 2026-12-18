import { beforeAll, expect, test } from "bun:test"
import { bulletCrack } from "../client/audio/location-sounds.ts"
import { blastShock, flyby, openings, soundPath } from "../client/audio/paths.ts"
import { propagation, roomProfile } from "../client/audio/soundscape.ts"
import { MAPS } from "../shared/maps/index.ts"
import { createPhysicsWorld, initPhysics } from "../shared/physics.ts"

beforeAll(async () => { await initPhysics() })

test("a report behind the Duomo facade bends through a real portal and arrives from the opening", () => {
  const { raycast } = createPhysicsWorld(MAPS.glemone)
  const ear = [0, 7.63, -72] as const, shot = [6, 7.63, -52] as const
  const doors = openings(MAPS.glemone)
  const straight = soundPath(ear, [0, 7.63, -52], doors, raycast)
  const blocked = soundPath(ear, shot, [], raycast)
  const bend = soundPath(ear, shot, doors, raycast)
  expect(straight.gain).toBe(1)
  expect(bend.gain).toBeGreaterThan(blocked.gain)
  expect(bend.gain).toBeLessThan(straight.gain)
  expect(bend.distance).toBeGreaterThan(blocked.distance)
  expect(bend.at[0]).toBe(0)
  expect(bend.cutoff).toBeGreaterThan(blocked.cutoff)
})

test("destroying and resetting the shed door changes sound transmission immediately", () => {
  const shed = createPhysicsWorld(MAPS.sagre)
  const doors = openings(MAPS.sagre)
  const path = () => soundPath([-78, 1.3, -4], [-78, 1.3, -8], doors, shed.raycast)
  expect(path().gain).toBeLessThan(.5)
  shed.setDoors([false])
  expect(path().gain).toBe(1)
  shed.setDoors([true])
  expect(path().gain).toBeLessThan(.5)
  const church = createPhysicsWorld(MAPS.glemone)
  expect(roomProfile([0, 7.63, -83], church.raycast).reflection).toBeGreaterThan(roomProfile([-78, 1.3, -8], shed.raycast).reflection)
})

test("the nearest passing round cracks before the muzzle report, never beyond impact or through a wall", () => {
  const ear = [0, 0, 0] as const, from = [1, 0, -30] as const
  const pass = flyby(ear, from, [[3, 0, 30], [1, 0, 30]])!
  expect(pass.at).toEqual([1, 0, 0])
  expect(pass.delay).toBeLessThan(propagation(30).delay)
  expect(flyby(ear, from, [[1, 0, -1]])).toBeUndefined()
  expect(flyby(ear, from, [[14, 0, 30]])).toBeUndefined()
  expect(flyby(ear, from, [[1, 0, 30]], () => ({ dist: .2, normal: { x: 1, y: 0, z: 0 }, door: null }))).toBeUndefined()
  const b = bulletCrack()
  expect(b.some(v => v > .3)).toBe(true)
  expect(b.every(v => Math.abs(v) < .8)).toBe(true)
})

test("a wall softens blast shock and distant explosions leave hearing clear", () => {
  expect(blastShock(14, 1)).toBe(0)
  expect(blastShock(100, 1)).toBe(0)
  expect(blastShock(2, 1)).toBeGreaterThan(blastShock(2, .33))
  expect(blastShock(10, 1)).toBeLessThan(blastShock(2, 1))
})
