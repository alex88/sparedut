import { expect, test } from "bun:test"
import { roomPlan, storey } from "../shared/interior.ts"
import type { V3 } from "../shared/map.ts"
import { MAPS } from "../shared/maps/index.ts"
import { initPhysics, createPhysicsWorld } from "../shared/physics.ts"
import { NAV_GRAPHS } from "../server/nav-graphs.ts"

const point = ([x, y, z]: V3) => ({ x, y, z })
for (const map of Object.values(MAPS))
  for (const building of map.buildings.filter((b) => b.room)) {
    test(`Open doors, solid beams and a two-way stair route in ${building.name}`, async () => {
      await initPhysics()
      const physics = createPhysicsWorld(map)
      const { at, path, blocks } = roomPlan(building)
      expect(blocks.every((b) => b.min.every((v, i) => v < b.max[i]))).toBe(true)
      const visible = (a: V3, b: V3) => physics.lineOfSight(point(a), point(b))
      for (const y of [0, storey]) {
        expect(visible(at(-1.2, y + 1.6, 0), at(4, y + 1.6, 0))).toBe(true)
        expect(visible(at(-1.2, y + 1.6, 3), at(4, y + 1.6, 3))).toBe(false)
        expect(visible(at(2, y + 0.68, 2), at(2, y + 0.68, 4))).toBe(false)
      }
      for (const z of [-1, 1]) {
        expect(visible(at(5, 1.6, z * 5.7), at(5, 1.6, z * 6.4))).toBe(false)
      }
      expect(visible(at(4, 1.6, 0), at(4, 5, 0))).toBe(false)
      expect(visible(at(-1.1, storey + 0.51, 0), at(-2.2, storey + 0.51, 0))).toBe(false)
      const start = map.navPoints.findIndex((v) => v.every((n, i) => n === path[0][i]))
      for (let i = 1; i < path.length; i++) {
        const edges = NAV_GRAPHS[map.id]!.edges
        expect(edges[start + i - 1]).toContain(start + i)
        expect(edges[start + i]).toContain(start + i - 1)
      }
    })
  }
