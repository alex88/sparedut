import { streetBays } from "../client/world/facades.ts"
import * as THREE from "three"
import { councilFront, plazaWall } from "../client/world/maps/glemone.ts"
import { expect, test } from "bun:test"
import { COMUNE, GLEMONE } from "../shared/maps/glemone.ts"
import { CAPSULE_RADIUS, STAND_HEIGHT } from "../shared/physics.ts"

test("Glemone spawn points clear the new building returns and tree wells", () => {
  for (const {
    at: [x, y, z]
  } of Object.values(GLEMONE.spawns).flat()) {
    const inside = GLEMONE.blocks.filter(({ min, max }) => {
      if (max[1] <= y || min[1] >= y + STAND_HEIGHT) return false
      const dx = Math.max(min[0] - x, 0, x - max[0])
      const dz = Math.max(min[2] - z, 0, z - max[2])
      return dx * dx + dz * dz < CAPSULE_RADIUS * CAPSULE_RADIUS
    })
    expect(inside).toEqual([])
  }
})

test("the three churchyard walls expose one stone surface across the top", () => {
  const walls = GLEMONE.blocks.filter(b => b.look === "cassa" && b.mat === "pietraChiara")
  expect(walls).toHaveLength(3)
  for (const wall of walls) {
    const [x0, , z0] = wall.min
    const [x1, top, z1] = wall.max
    const triangles: THREE.Mesh[] = []
    const material = new THREE.MeshBasicMaterial()
    plazaWall({ add: (_, g) => triangles.push(new THREE.Mesh(g, material)) }, wall)
    // Offset from the triangle diagonals to avoid counting the same shared edge twice.
    for (const u of [0.03, 0.31, 0.58, 0.97]) for (const v of [0.11, 0.47, 0.89]) {
      const origin = new THREE.Vector3(x0 + u * (x1 - x0), top + 1, z0 + v * (z1 - z0))
      const hits = new THREE.Raycaster(origin, new THREE.Vector3(0, -1, 0)).intersectObjects(triangles)
      expect(hits).toHaveLength(1)
      expect(hits[0].point.y).toBeCloseTo(top, 5)
    }
    for (const mesh of triangles) mesh.geometry.dispose()
    material.dispose()
  }
})

test("the loggia windows have a single continuous surface with real reveals", () => {
  const mesh = new THREE.Mesh(councilFront().geometry(), new THREE.MeshBasicMaterial())
  const { minX, maxX, minZ, loggiaHeight, floor } = COMUNE
  for (let i = 0; i < 3; i++) {
    for (const center of [0.205, 0.51, 0.813]) {
      for (const u of [center, center + 0.078, center + 0.133]) {
        const x = maxX - ((maxX - minX) / 3) * (i + (u - 0.005) / 0.99)
        const ray = new THREE.Raycaster(new THREE.Vector3(x, floor + loggiaHeight + 3.17, 0), new THREE.Vector3(0, 0, 1))
        const hits = ray.intersectObject(mesh)
        expect(hits).toHaveLength(1)
        expect(hits[0].point.z - minZ).toBeCloseTo(u === center ? 0.182 : u < center + 0.1 ? -0.085 : 0, 4)
      }
    }
  }
  mesh.geometry.dispose()
  mesh.material.dispose()
})

test("the photographed shop bays leave solid masonry between openings", () => {
  for (let tile = 0; tile < 4; tile++) for (const trade of [true, false]) {
    const bays = streetBays(trade, tile)
    expect(bays.filter((bay) => bay.kind === "door")).toHaveLength(1)
    let edge = 0.005
    for (const bay of bays) {
      expect(bay.u - bay.r).toBeGreaterThan(edge + 0.012)
      expect(bay.bottom).toBeGreaterThan(0.016)
      expect(bay.top).toBeGreaterThan(bay.bottom)
      expect(bay.top).toBeLessThan(0.986)
      edge = bay.u + bay.r
    }
    expect(edge).toBeLessThan(0.989)
  }
})
