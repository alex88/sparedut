import { expect, test } from "bun:test"
import * as THREE from "three"
import { sampleOffset, canReuse, optics, reflections } from "../client/world/optics.ts"

test("the jitter sequence stays inside one pixel and repeats", () => {
  for (const base of [2, 3]) {
    const offsets = Array.from({ length: 8 }, (_, i) => sampleOffset(i, base))
    expect(new Set(offsets).size).toBe(8)
    expect(offsets.every((v, i) => Math.abs(v) < 0.5 && v === sampleOffset(i + 8, base))).toBe(true)
  }
})
test("discontinuous camera motion rejects history", () => {
  const start = new THREE.Matrix4()
  expect(canReuse(start, new THREE.Matrix4().makeTranslation(0.1, 0, 0.1), 0.02)).toBe(true)
  expect(canReuse(start, start, 0.6)).toBe(false)
  expect(canReuse(start, new THREE.Matrix4().makeTranslation(15, 0, 0), 0.02)).toBe(false)
  expect(canReuse(start, new THREE.Matrix4().makeRotationY(0.94), 0.02)).toBe(false)
})
test("temporal resolve restores the weapon projection, resets on map changes or resize and never samples its active target", () => {
  let w = 480
  const camera = new THREE.PerspectiveCamera(73, 1.8, 0.12, 2500)
  const original = camera.projectionMatrix.clone()
  const world = new THREE.Scene()
  const history = reflections(world)
  world.fog = new THREE.FogExp2(0)
  let target: THREE.WebGLRenderTarget | null = null
  const renderer = {
    getDrawingBufferSize(v: THREE.Vector2) {
      return v.set(w, 270)
    },
    setRenderTarget(rt: THREE.WebGLRenderTarget | null) {
      target = rt
    },
    clear() {},
    render(item: THREE.Object3D) {
      if (item === world) {
        expect(camera.projectionMatrix.equals(original)).toBe(false)
        expect(target?.texture.name).toBe("world-hdr")
      } else expect(target?.texture).not.toBe(history.lastFrame.value)
    }
  } as unknown as THREE.WebGLRenderer
  const post = optics(renderer)
  function frame() {
    post.draw(world, camera)
    expect(camera.projectionMatrix.equals(original)).toBe(true)
    expect(target).toBeNull()
    return history.hasFrame.value
  }
  expect(frame()).toBe(false)
  expect(frame()).toBe(true)
  w = 512
  expect(frame()).toBe(false)
  expect(frame()).toBe(true)
  world.fog = new THREE.FogExp2(0)
  expect(frame()).toBe(false)
  post.reset()
  expect(frame()).toBe(false)
  post.reset()
})
