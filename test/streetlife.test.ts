import { expect, test } from "bun:test"
import * as THREE from "three"
import { MAPS } from "../shared/maps/index.ts"
import { streetLife } from "../client/world/streetlife.ts"
import { windShader } from "../client/world/wind.ts"

test("pottery slides when kicked, shatters along a shot and returns on reset", () => {
  const root = new THREE.Group()
  let pieces = 0
  const life = streetLife(
    root,
    MAPS.glemone,
    () => 0,
    (_p, _n, n) => {
      pieces += n
    }
  )
  const mesh = root.getObjectByName("street-pottery") as THREE.InstancedMesh
  const count = mesh.count
  expect(count).toBeGreaterThan(0)
  const point = () => {
    const m = new THREE.Matrix4()
    mesh.getMatrixAt(0, m)
    return new THREE.Vector3().setFromMatrixPosition(m)
  }
  const { x, y, z } = point()
  life.update(0.04, 1, [{ x: x - 0.23, y: 0, z }])
  expect(point().x).toBeGreaterThan(x)
  life.reset()
  expect(life.shot([x, y, z - 2], [x, y, z - 0.4])).toBeNull()
  expect(life.shot([x, y, z - 2], [x, y, z + 1])?.surface).toBe("brick")
  life.update(0.01, 2)
  expect(pieces).toBe(12)
  expect(mesh.count).toBe(count - 1)
  life.reset()
  expect(mesh.count).toBe(count)
  expect(point().x).toBe(x)
  life.blast([x + 0.4, y, z], 4, () => ({ dist: 0.1, door: null, normal: { x: 1, y: 0, z: 0 } }))
  expect(pieces).toBe(12)
  life.blast([x + 0.4, y, z], 4, () => null)
  expect(pieces).toBe(24)
})

test("shop signs swing on impact and damp back to the wind", () => {
  const root = new THREE.Group()
  const life = streetLife(
    root,
    MAPS.glemone,
    () => 0,
    () => {}
  )
  const mesh = root.getObjectByName("shop-signs") as THREE.InstancedMesh
  const m = new THREE.Matrix4()
  mesh.getMatrixAt(0, m)
  const { x, y, z } = new THREE.Vector3().setFromMatrixPosition(m)
  expect(life.shot([x, y - 0.5, z - 2], [x, y - 0.5, z + 2])?.surface).toBe("wood")
  life.update(0.1, 0)
  mesh.getMatrixAt(0, m)
  expect(Math.abs(m.elements[6])).toBeGreaterThan(0.1)
  for (let i = 0; i < 100; i++) life.update(0.1, i * 0.1)
  mesh.getMatrixAt(0, m)
  expect(Math.abs(m.elements[6])).toBeLessThan(0.08)
  expect(windShader("#include <begin_vertex>", "grass")).toContain("origin-uWalkers")
  expect(windShader("#include <begin_vertex>", "crown")).not.toContain("origin-uWalkers")
})
