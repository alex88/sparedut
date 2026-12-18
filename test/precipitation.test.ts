import { expect, test } from "bun:test"
import * as THREE from "three"
import { catchment, weatherAt, weather } from "../client/world/weather.ts"
import { MAPS, MAP_IDS } from "../shared/maps/index.ts"
import { cabinPlan } from "../shared/cabin.ts"
import type { V3 } from "../shared/map.ts"
import { roomPlan } from "../shared/interior.ts"

test("rain starts before wetting, ends before drying, and snow accumulates in the mountains", () => {
  expect(weatherAt("glemone", 0).wet).toBe(0)
  expect(weatherAt("glemone", 41).rain).toBeGreaterThan(0)
  expect(weatherAt("glemone", 41).wet).toBe(0)
  expect(weatherAt("glemone", 130).wet).toBeGreaterThan(0.6)
  expect(weatherAt("glemone", 130).rain).toBe(0)
  expect(weatherAt("glemone", 204)).toEqual(weatherAt("glemone", 0))
  expect(weatherAt("predil", 100).rain).toBe(0)
  expect(weatherAt("predil", 100).flakes).toBeGreaterThan(0.65)
  expect(weatherAt("predil", 176).pack).toBeGreaterThan(weatherAt("predil", 85).pack)
  for (const id of MAP_IDS) {
    let last = weatherAt(id, 0)
    for (let i = 1; i < 660; i++) {
      const now = weatherAt(id, i)
      if (Math.max(Math.abs(now.wet - last.wet), Math.abs(now.cloud - last.cloud), Math.abs(now.pack - last.pack)) > 0.065)
        throw new Error(id + " discontinuity at " + i)
      last = now
    }
  }
})
test("rain is caught by each ceiling without sheltering the open street", () => {
  for (const map of Object.values(MAPS)) {
    const { w, rect, data } = catchment(map)
    const top = ([x, , z]: V3) => data[Math.floor((x - rect.x) * 2) + Math.floor((z - rect.y) * 2) * w]
    for (const b of map.buildings.filter((b) => b.room)) {
      const { at } = roomPlan(b)
      const y = b.min[1]
      expect(top(at(3, 0, 0))).toBeGreaterThan(y + 7)
      expect(top(at(-2.5, 0, 0))).toBeLessThan(y + 1)
      expect(top(at(-1, 0, 0))).toBeCloseTo(y + 3.6)
    }
    for (const b of map.buildings.filter(b => b.cabin)) {
      const { at, d } = cabinPlan(b)
      expect(top(at(0, 0, 0))).toBeCloseTo(b.max[1])
      for (const s of [-1, 1]) expect(top(at(0, 0, s * (d + 0.75)))).toBeLessThan(b.min[1] + 1)
    }
  }
})
test("storm light honours reduced motion and changing the fog base survives weather cycles", () => {
  const root = new THREE.Group(),
    sun = new THREE.DirectionalLight(),
    hemi = new THREE.HemisphereLight(),
    fog = new THREE.FogExp2(0, 0.01)
  const storm = weather(root, MAPS.trincee, sun, hemi, fog)
  storm.setQuality("media")
  const time = 0.36 * 156 + 0.06
  storm.update(time, false)
  expect(storm.uniforms.uClimate.value.w).toBeGreaterThan(0.5)
  storm.update(time, true)
  expect(storm.uniforms.uClimate.value.w).toBe(0)
  expect(root.children.every((o) => !o.visible)).toBe(true)
  fog.density *= 2
  storm.update(156, true)
  expect(fog.density).toBeCloseTo(0.02, 6)
  expect(sun.intensity).toBeCloseTo(1)
  storm.dispose()
})
