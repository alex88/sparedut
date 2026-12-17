import { expect, test } from "bun:test"
import * as THREE from "three"
import { createBlasts } from "../client/effects/blast.ts"
import type { P3 } from "../client/contracts.ts"

const at: P3 = [0, 0.1, 0]

function fixture() {
  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera()
  camera.position.set(0, 1, 12)
  const fx = createBlasts(scene)
  const active = (name: string) =>
    scene.children.filter((o) => o.name === "blast:" + name && o.visible) as THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>[]
  const count = (name: string) => (scene.getObjectByName("blast:" + name) as THREE.InstancedMesh).count
  const tick = (dt: number) => fx.update(dt, camera)
  return { scene, camera, fx, active, count, tick }
}

test("a surface burst follows the slope, lifts, dissipates and leaves a cooling mark", () => {
  const { fx, active, tick, count } = fixture()
  const normal = new THREE.Vector3(0.2, 1, -0.4).normalize()
  fx.start(at, "frico", 4.5, 0, normal)
  tick(0.06)
  const [air] = active("plume")
  const [floor] = active("ground")
  expect(air.geometry.type).toBe("BoxGeometry")
  expect(air.material.uniforms.field.value).toBe(floor.material.uniforms.field.value)
  expect(air.material.uniforms.field.value.isData3DTexture).toBe(true)
  expect(count("chips")).toBeGreaterThan(0)
  expect(count("cinders")).toBeGreaterThan(0)
  expect(count("ejecta")).toBeGreaterThan(0)
  for (const mesh of [floor, ...active("residue")]) {
    expect(new THREE.Vector3(0, 1, 0).applyQuaternion(mesh.quaternion).distanceTo(normal)).toBeLessThan(1e-6)
  }
  const first = air.position.y
  tick(2.6)
  expect(air.position.y).toBeGreaterThan(first)
  expect(air.material.uniforms.fade.value).toBeLessThan(0.5)
  expect(floor.material.uniforms.extent.value).toBeLessThan(0.6)
  expect(floor.material.uniforms.rise.value).toBeGreaterThan(1)
  tick(3.35)
  expect(active("plume")).toHaveLength(0)
  expect(floor.material.uniforms.fade.value).toBeLessThan(0.6)
  tick(1)
  expect(active("ground")).toHaveLength(0)
  expect(active("residue")).toHaveLength(1)
  expect(count("cinders")).toBe(0)
  tick(17)
  expect(active("residue")).toHaveLength(0)
})

test("airbursts and feathers leave the surface intact", () => {
  const { fx, active, count, tick } = fixture()
  fx.start([0, 5, 0], "sgnape", 4, 0)
  tick(0.2)
  expect(active("plume")[0].material.uniforms.blue.value).toBe(1)
  expect(active("ground")).toHaveLength(0)
  tick(7)
  fx.start(at, "gjaline", 3, 0)
  tick(0.3)
  expect(active("plume")[0].material.uniforms.ivory.value).toBe(1)
  expect(count("feathers")).toBeGreaterThan(0)
  expect(count("chips")).toBe(0)
  expect(count("cinders")).toBe(0)
  expect(active("ground")).toHaveLength(0)
  expect(active("residue")).toHaveLength(0)
  tick(5)
  expect(count("feathers")).toBe(0)
})

test("repeated effects reuse fixed pools and scale down with quality and distance", () => {
  const { fx, scene, camera, active, count, tick } = fixture()
  const size = scene.children.length
  fx.quality("alta")
  for (let i = 0; i < 30; i++) fx.start(at, "mine", 4, 0)
  tick(0.04)
  expect(active("plume")).toHaveLength(7)
  expect(active("residue")).toHaveLength(12)
  const steps = () => active("plume")[0].material.uniforms.steps.value
  const near = steps()
  camera.position.z = 100
  tick(0.04)
  expect(steps()).toBeLessThan(near)
  camera.position.z = 12
  fx.quality("bassa")
  tick(0.04)
  expect(active("plume")).toHaveLength(3)
  expect(active("ground")).toHaveLength(3)
  expect(steps()).toBeLessThan(near)
  expect(scene.children.length).toBe(size)
  tick(30)
  fx.impact(at)
  tick(0.06)
  expect(count("chips")).toBeGreaterThan(0)
  expect(count("ejecta")).toBeGreaterThan(0)
  expect(active("plume")).toHaveLength(0)
  tick(1)
  expect(count("chips")).toBe(0)
  expect(count("ejecta")).toBe(0)
})
