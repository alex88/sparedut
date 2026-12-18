import { expect, test } from "bun:test"
import * as THREE from "three"
import { destruction } from "../client/effects/destruction.ts"
import { MAPS } from "../shared/maps/index.ts"
import { createPhysicsWorld, initPhysics } from "../shared/physics.ts"

test("Glass, a whole hinged shutter, occluded blasts, fragment lifetime and reset", () => {
  const root = new THREE.Group()
  function target(x: number, n: number) {
    const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial(), n)
    for (let i = 0; i < n; i++) mesh.setMatrixAt(i, new THREE.Matrix4().makeScale(1, 2, 0.07).setPosition(x, 2, i * 0.02))
    root.add(mesh)
    return mesh
  }
  const pane = target(0, 1),
    shutter = target(2, 4)
  pane.userData.panes = true
  shutter.userData.leaves = [0]
  let shadows = 0
  const damage = destruction(
    root,
    () => 0,
    () => shadows++
  )
  damage.blast([0, 2, 3], 6, () => ({ dist: 0.6, door: null, normal: { x: 0, y: 0, z: 1 } }))
  expect(shadows).toBe(0)
  expect(damage.shot([0, 2, 3], [0, 2, 0])?.surface).toBe("glass")
  expect(damage.shot([0, 2, 3], [0, 2, 0])).toBeNull()
  damage.blast([2, 2, 2], 4, () => null)
  expect(shutter.userData.removed.size).toBe(4)
  expect(shadows).toBe(2)
  const batches = () => root.children.filter((m) => m.name === "fragments" && m.visible)
  damage.update(0.01)
  expect(batches().length).toBe(3)
  for (let i = 0; i < 240; i++) damage.update(1 / 30)
  expect(batches()).toHaveLength(0)
  damage.reset()
  expect(shutter.userData.removed.size).toBe(0)
  expect(damage.shot([2, 2, 3], [2, 2, 0])?.surface).toBe("wood")
})

test("Standing furniture blocks a shot until the server breaks it, then respawns with the round", async () => {
  await initPhysics()
  let checked = 0
  for (const map of Object.values(MAPS)) {
    if (!map.doors.some((d) => d.furniture)) continue
    const physics = createPhysicsWorld(map)
    for (const [i, d] of map.doors.entries()) {
      if (!d.furniture) continue
      const origin = { x: (d.min[0] + d.max[0]) / 2, y: d.max[1] + 0.12, z: (d.min[2] + d.max[2]) / 2 }
      const hit = () => physics.raycast(origin, { x: 0, y: -1, z: 0 }, 0.24)?.door
      expect(hit()).toBe(i)
      physics.setDoors(map.doors.map((_, j) => i !== j))
      expect(hit()).toBeUndefined()
      physics.setDoors(map.doors.map(() => true))
      expect(hit()).toBe(i)
      checked++
    }
  }
  const rooms = Object.values(MAPS).flatMap(map => map.buildings.filter(b => b.room))
  expect(rooms.length).toBeGreaterThanOrEqual(11)
  const cabins = Object.values(MAPS).flatMap(map => map.buildings.filter(b => b.cabin))
  expect(cabins.length).toBeGreaterThanOrEqual(2)
  expect(checked).toBe(rooms.length * 6 + cabins.length * 3)
})
