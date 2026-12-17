import { expect, test } from "bun:test"
import * as THREE from "three"
import { MAPS } from "../shared/maps/index.ts"
import { Batch } from "../client/world/geo.ts"
import { elevation } from "../client/world/masonry.ts"
import type { K } from "../client/world/scenery.ts"
import { landmarks, stove } from "../client/world/places.ts"

for (const map of Object.values(MAPS)) {
  test("Finite, batched regional details in " + map.id, () => {
    const B = new Batch<K>(new Proxy({} as Record<K, number>, { get: () => 1 }))
    const kit = { map, B, C: (x: string) => new THREE.Color(x) }
    landmarks(kit)
    if (map.id === "sagre") stove(elevation(kit, [0, 0, 0], [0, 0, 1]))
    const meshes = B.build({} as Record<K, THREE.Material>)
    expect(meshes.length).toBeGreaterThan(0)
    let triangles = 0
    for (const mesh of meshes) {
      const g = mesh.geometry
      for (const attr of Object.values(g.attributes)) expect(attr.array.every(Number.isFinite)).toBe(true)
      triangles += g.attributes.position.count / 3
      if (map.id === "glemone") {
        g.computeBoundingBox()
        expect(g.boundingBox!.min.y).toBeGreaterThan(16)
      }
      g.dispose()
    }
    expect(triangles).toBeLessThan(26000)
  })
}
