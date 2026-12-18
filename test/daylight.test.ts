import { expect, test } from "bun:test"
import * as THREE from "three"
import { GLEMONE } from "../shared/maps/glemone.ts"
import { PREDIL } from "../shared/maps/predil.ts"
import { apertures, roomLight } from "../client/world/shafts.ts"
import { MAPS } from "../shared/maps/index.ts"
import { daylight, registerSun } from "../client/world/daylight.ts"
import { irradianceGrid, sampleLight } from "../client/world/irradiance.ts"
import { footShadows, placeShadows } from "../client/world/contact.ts"

const sun = new THREE.Vector3(-0.75, 0.61, 0.41).normalize()

test("daylight fades through the open cathedral doors, with bounce near sunlit paving", () => {
  const grid = irradianceGrid(GLEMONE, sun)
  const at = (x: number, y: number, z: number) => sampleLight(grid, new THREE.Vector3(x, y, z), new THREE.Vector2())
  const nave = at(0, 8, -85)
  const door = at(0, 8, -62)
  const plaza = at(-8, 8, -39)
  expect(plaza.x).toBeGreaterThan(0.9)
  expect(nave.x).toBeLessThan(0.05)
  expect(door.x).toBeGreaterThan(nave.x)
  expect(door.x).toBeLessThan(plaza.x)
  expect(at(0, 2, 64).y).toBeGreaterThan(nave.y)
  expect(at(0, 200, 0).toArray()).toEqual([1, 0])
  // Sample the same metre boundaries as a linearly filtered GPU texture.
  const a = at(0.5, 8.5, -62.5),
    b = at(0.5, 8.5, -61.5)
  expect(at(0.5, 8.5, -62).x).toBeCloseTo((a.x + b.x) / 2, 6)
})

test("quality changes and room switches update indirect illumination for the hand camera", () => {
  const scene = new THREE.Scene()
  const lookup = daylight()
  const source = new THREE.DirectionalLight()
  const point = new THREE.Vector3(-8, 8, -39),
    light = new THREE.Vector2()
  const first = registerSun(scene, GLEMONE, source, sun)
  lookup.setQuality("bassa")
  lookup.prepare(scene)
  expect(first.sample(point, light)).toBe(false)
  lookup.setQuality("media")
  lookup.prepare(scene)
  expect(first.sample(point, light)).toBe(true)
  expect(light.x).toBeGreaterThan(0.9)
  const second = registerSun(scene, PREDIL, source, new THREE.Vector3(-0.45, 0.62, 0.62).normalize())
  first.dispose()
  lookup.prepare(scene)
  expect(first.sample(point, light)).toBe(false)
  expect(second.sample(point.set(-27, 7.7, -71), light)).toBe(true)
  expect(light.x).toBeLessThan(0.05)
  lookup.setQuality("bassa")
  lookup.prepare(scene)
  expect(second.sample(point, light)).toBe(false)
  second.dispose()
})

test("each contact follows its own boot, lies along the ramp and fades in the air", () => {
  const shadow = footShadows()
  const object = new THREE.Group()
  object.rotation.y = 0.7
  const avatar = {
    object,
    soles(left: THREE.Vector3, right: THREE.Vector3) {
      left.set(-0.12, 0, 0)
      right.set(0.12, 0.42, 0)
    }
  }
  const n = new THREE.Vector3(0, 1, 0.375).normalize()
  const ground = () => ({ normal: n, door: null, dist: 0.3 })
  placeShadows(shadow, avatar, ground, false)
  expect(shadow.visible).toBe(true)
  const up = new THREE.Vector3(0, 1, 0).applyQuaternion(shadow.quaternion)
  expect(up.distanceTo(n)).toBeLessThan(0.0001)
  const { left, right, weight } = shadow.material.uniforms
  expect(left.value.y).toBeLessThan(0.01)
  expect(right.value.y).toBeGreaterThan(0.3)
  const planted = weight.value
  placeShadows(shadow, avatar, () => ({ ...ground(), dist: 1.55 }), false)
  expect(weight.value).toBeLessThan(planted * 0.25)
  placeShadows(shadow, avatar, () => null, true)
  expect(shadow.visible).toBe(false)
  shadow.material.dispose()
})

test("every furnished map clips daylight to the occupied floor and the sun-facing side", () => {
  const sun = new THREE.DirectionalLight(0xffeed9, 3)
  for (const map of Object.values(MAPS)) {
    const field = roomLight(map)
    const fronts = apertures(map)
    expect(fronts.length).toBeGreaterThan(0)
    for (const f of fronts) {
      const eye = f.origin.clone().addScaledVector(f.inward, 1)
      eye.y += 1.6
      const dir = f.inward.clone().negate().setY(.5).normalize()
      field.update(eye, sun, dir)
      expect(field.uniforms.beamPower.value).toBeGreaterThan(.8)
      expect(field.uniforms.beamOrigin.value.equals(f.origin)).toBeTrue()
      expect(field.uniforms.beamSlope.value.y).toBeCloseTo(.5)
      sun.userData.night = 1
      field.update(eye, sun, dir)
      expect(field.uniforms.beamPower.value).toBe(0)
      sun.userData.night = 0
      field.update(eye.setY(1000), sun, dir)
      expect(field.uniforms.beamPower.value).toBe(0)
    }
  }
})
