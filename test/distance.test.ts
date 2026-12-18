import { expect, test } from "bun:test"
import * as THREE from "three"
import { actors, compactOutfit, compactPart, distant } from "../client/models/distance.ts"
import { partsOf } from "../client/models/people.ts"
import { visibility } from "../client/world/visibility.ts"
import { MAPS } from "../shared/maps/index.ts"

test("scope and distance hysteresis keep close detail without oscillating at the boundary", () => {
  expect(distant(25, 75, "bassa", false)).toBe(true)
  expect(distant(22, 75, "bassa", true)).toBe(true)
  expect(distant(22, 75, "bassa", false)).toBe(false)
  expect(distant(18, 75, "bassa", true)).toBe(false)
  expect(distant(50, 75, "alta", false)).toBe(true)
  expect(distant(50, 20, "alta", true)).toBe(false)
})

test("moving actors update independently of the static visibility cache", () => {
  const scene = new THREE.Scene(), root = new THREE.Group(), actor = new THREE.Group()
  scene.add(root, actor)
  const update = visibility(root, MAPS.glemone)
  const camera = new THREE.PerspectiveCamera(75)
  const levels: boolean[] = []
  actors.set(actor, (cam, q) => levels.push(distant(actor.position.distanceTo(cam.position), cam.fov, q, false)))
  update(camera, "media")
  actor.position.z = -60
  update(camera, "media")
  expect(levels).toEqual([false, true])
})

test("the distant outfit keeps both teams' silhouettes, colour and UV layers with fewer vertices", () => {
  for (const team of ["benandanti", "malandanti"] as const) {
    const full = partsOf(team)
    const compact = compactOutfit(full)
    expect(compactOutfit(full)).toBe(compact)
    let before = 0, after = 0
    for (const [part, reduced] of Object.entries(compact)) {
      const original = full[part as keyof typeof compact]
      const count = reduced.attributes.position.count
      before += original.attributes.position.count
      after += count
      expect(count).toBeGreaterThan(0)
      for (const attribute of ["uv", "color", "normal"]) expect(reduced.attributes[attribute].count).toBe(count)
      if (part === "torso") continue // the combined jacket includes the cloak and pockets
      original.computeBoundingBox()
      reduced.computeBoundingBox()
      for (const end of ["min", "max"] as const)
        expect(original.boundingBox![end].distanceTo(reduced.boundingBox![end])).toBeLessThan(.045)
    }
    expect(after).toBeLessThan(before * .55)
    expect(full.head.morphAttributes.position?.length ?? 0).toBeGreaterThan(0)
    expect(compact.head.morphAttributes.position).toBeUndefined()
  }
})

test("clustering also accepts an indexed part without modifying its source", () => {
  const part = new THREE.BoxGeometry(1, 1, 1)
  expect(compactPart(part).attributes.position.count).toBe(part.index!.count)
  expect(part.index!.count).toBe(36)
})
