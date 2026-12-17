import { expect, test } from "bun:test"
import * as THREE from "three"
import { subdivide } from "../client/models/cloth.ts"
import { handLighting } from "../client/models/lighting.ts"

test("cloth tessellation preserves the turned hems and only splits long spans", () => {
  const pattern = [[0, 0.1], [0.09, 0.18], [0.08, 0.19]]
  const refined = subdivide(pattern, 0, 0.025)
  expect(refined).toHaveLength(6)
  expect(refined[0]).toBe(pattern[0])
  expect(refined[4]).toBe(pattern[1])
  expect(refined[5]).toBe(pattern[2])
  expect(refined[2][1]).toBeCloseTo(0.14)
  for (let i = 1; i < refined.length; i++) expect(Math.abs(refined[i][0] - refined[i - 1][0])).toBeLessThanOrEqual(0.025)
})

test("first-person light follows the world through a turn and fades under cover", () => {
  const view = new THREE.PerspectiveCamera()
  const scene = new THREE.Scene()
  const light = {
    sun: new THREE.DirectionalLight(0xffebce, 3.5),
    hemisphere: new THREE.HemisphereLight(0xceefff, 0xbb8270, 1.6),
    direction: new THREE.Vector3(-0.75, 0.61, 0.41).normalize(),
    environment: new THREE.Texture()
  }
  const update = handLighting(scene, view)
  const key = scene.children.find((o): o is THREE.DirectionalLight => o instanceof THREE.DirectionalLight)!
  update(1 / 60, light, () => null)
  const outside = scene.environmentIntensity
  expect(key.intensity).toBeCloseTo(light.sun.intensity)
  expect(key.position.distanceTo(light.direction)).toBeLessThan(0.00001)
  view.rotation.set(0.25, 1.47, 0)
  update(1 / 60, light, () => null)
  expect(key.position.clone().applyQuaternion(view.quaternion).distanceTo(light.direction)).toBeLessThan(0.00001)
  const roof = () => ({ normal: { x: 0, y: -1, z: 0 }, door: null, dist: 1.2 })
  update(1 / 60, light, roof)
  expect(key.intensity).toBeGreaterThan(0)
  expect(key.intensity).toBeLessThan(light.sun.intensity)
  for (let i = 0; i < 60; i++) update(1 / 60, light, roof)
  expect(key.intensity).toBeCloseTo(0, 4)
  expect(scene.environmentIntensity).toBeLessThan(outside)
  expect(scene.environmentIntensity).toBeGreaterThan(0)
  light.environment.dispose()
})
