import { expect, test } from "bun:test"
import * as THREE from "three"
import { MAPS } from "../shared/maps/index.ts"
import { createPhysicsWorld, initPhysics } from "../shared/physics.ts"
import { ambience, footfall, roomImpulse } from "../client/audio/location-sounds.ts"
import { emitters, enclosure, footing, propagation } from "../client/audio/soundscape.ts"
import { surfaceIndex } from "../client/effects/surfaces.ts"
import { groundTiles } from "../client/world/ground.ts"

function energy(b: Float32Array) {
  return b.reduce((sum, v) => sum + v * v, 0)
}

test("actual ceiling and wall probes distinguish the Duomo, the open square and galleries", async () => {
  await initPhysics()
  const city = createPhysicsWorld(MAPS.glemone)
  const mine = createPhysicsWorld(MAPS.predil)
  expect(enclosure([0, 7.63, -83], city.raycast)).toBeGreaterThan(0.67)
  expect(enclosure([0, 7.63, -39], city.raycast)).toBeLessThan(0.2)
  expect(enclosure([-32, 7.63, -70], mine.raycast)).toBeGreaterThan(0.57)
})

test("footsteps use the contact face and terrain skin including snow shelter and submerged ground", () => {
  const root = new THREE.Group()
  const plank = new THREE.Mesh(new THREE.BoxGeometry(1, 0.08, 1), new THREE.MeshLambertMaterial())
  plank.material.name = "legno"
  plank.position.set(1, 0.04, 1)
  root.add(plank)
  const find = surfaceIndex(root, [{ x: 0, z: 0, y: 0, width: 5, length: 5, stone: "prato", rise: 0, edges: [0, 0, 0, 0] }], [])
  const hit = (x: number) => find([x, 0.24, 1], [x, 0, 1])!.strike
  expect(footing(MAPS.osoppo, [1, 0, 1], hit(1).surface, hit(1).scan)).toBe("wood")
  expect(footing(MAPS.osoppo, [2, 0, 1], hit(2).surface, hit(2).scan)).toBe("grass")
  expect(footing(MAPS.maran, [-12, 0, -5])).toBe("wood")
  expect(footing(MAPS.maran, [-12, -1, -5])).toBe("water")
  expect(footing(MAPS.trincee, [0, 0, 1], "soil", "limo")).toBe("mud")
  const predil = surfaceIndex(new THREE.Group(), groundTiles(MAPS.predil), [])
  const inMine = predil([-32, 6.24, -70], [-32, 6, -70])!.strike
  expect(footing(MAPS.predil, [-32, 6, -70], inMine.surface, inMine.scan)).toBe("gravel")
  expect(footing(MAPS.predil, [11, 3, 14], "soil", "ghiaia")).toBe("snow")
})

test("shots travel at acoustic speed and distant reports lose top end", () => {
  const local = propagation(0),
    far = propagation(100)
  expect(local.delay).toBe(0)
  expect(far.delay).toBeCloseTo(0.292, 3)
  expect(far.cutoff).toBeLessThan(local.cutoff * 0.25)
  expect(far.echo).toBeGreaterThan(local.echo)
})

test("samples are bounded, distinct across materials and vary across steps", () => {
  const signatures = new Set<number>()
  for (const kind of ["wood", "metal", "stone", "grass", "water", "mud", "gravel", "snow"] as const) {
    for (let i = 0; i < 5; i++) {
      const b = footfall(kind, i)
      expect(b.every((v) => Number.isFinite(v) && Math.abs(v) <= 0.8)).toBe(true)
      signatures.add(energy(b))
    }
  }
  expect(signatures.size).toBe(40)
  const left = roomImpulse(48000, 0),
    right = roomImpulse(48000, 1)
  expect(energy(left.slice(0, 480))).toBe(0)
  expect(energy(left)).not.toBe(energy(right))
  expect(energy(left.slice(-24000))).toBeLessThan(energy(left.slice(0, 24000)) * 0.002)
})

test("every map has positioned ambience, with distinct seamless loops", () => {
  const sounds = new Set<string>()
  for (const map of Object.values(MAPS)) {
    const sources = emitters(map)
    expect(sources.length).toBeGreaterThanOrEqual(2)
    for (const {
      kind,
      at: [x, , z]
    } of sources) {
      expect(x >= map.bounds.minX && x <= map.bounds.maxX && z >= map.bounds.minZ && z <= map.bounds.maxZ).toBe(true)
      if (sounds.has(kind)) continue
      sounds.add(kind)
      const b = ambience(kind)
      expect(b.every((v) => Number.isFinite(v) && Math.abs(v) < 0.65)).toBe(true)
      expect(energy(b)).toBeGreaterThan(1)
      expect(Math.abs(b[0] - b[b.length - 1])).toBeLessThan(0.02)
    }
  }
  expect(sounds.size).toBe(6)
})
