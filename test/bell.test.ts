import { expect, test } from "bun:test"
import * as THREE from "three"
import { hangingBell } from "../client/models/bell.ts"
import { stepDistance } from "../client/firstperson.ts"

function tower(eye?: THREE.Camera) {
  const beam = new THREE.Group()
  const bell = new THREE.Group()
  beam.add(bell)
  return { beam, bell, update: hangingBell(bell, eye) }
}

test("the bell lags a moving beam, swings on after stopping and settles at different frame rates", () => {
  const peaks = [30, 60, 120].map((fps) => {
    const { beam, bell, update } = tower()
    let peak = 0
    for (let i = 0; i <= 3 * fps; i++) {
      const phase = i / fps * Math.PI * 6.08 / stepDistance(false)
      beam.position.x = 0.008 * Math.sin(phase)
      update(1 / fps)
      peak = Math.max(peak, Math.abs(bell.rotation.z))
    }
    const angles = []
    for (let i = 0; i < 3 * fps; i++) {
      update(1 / fps)
      angles.push(bell.rotation.z)
    }
    expect(peak).toBeGreaterThan(0.06)
    expect(Math.max(...angles)).toBeGreaterThan(0.01)
    expect(Math.min(...angles)).toBeLessThan(-0.01)
    expect(Math.abs(bell.rotation.z)).toBeLessThan(0.001)
    return peak
  })
  expect(Math.max(...peaks) - Math.min(...peaks)).toBeLessThan(0.01)
})

test("a tilted tower hangs plumb in world and eye space, stays inside its stops and pauses", () => {
  const eye = new THREE.PerspectiveCamera()
  const held = tower(eye)
  const other = tower()
  eye.rotation.z = 0.2
  other.beam.rotation.z = 0.2
  for (const { beam, bell, update } of [held, other]) {
    for (let i = 0; i < 180; i++) update(1 / 60)
    expect(bell.rotation.z).toBeCloseTo(-0.2, 3)
    const settled = bell.rotation.z
    beam.position.x += 1
    beam.rotation.z += 1
    update(0)
    expect(bell.rotation.z).toBe(settled)
    for (let i = 0; i < 30; i++) {
      update(0.1)
      expect(Math.abs(bell.rotation.z)).toBeLessThanOrEqual(0.39)
    }
  }
})
