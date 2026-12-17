import { expect, test } from "bun:test"
import * as THREE from "three"
import { MAPS } from "../shared/maps/index.ts"
import { animatePlants, WIND } from "../client/world/wind.ts"
import { chimneySmoke, flock } from "../client/world/airborne.ts"
import { reflection } from "../client/world/reflection.ts"

test("each flock banks while staying above the playing field", () => {
  for (const map of Object.values(MAPS)) {
    const { birds, update } = flock(map, { value: 0 })
    const m = new THREE.Matrix4()
    const previous = new THREE.Vector3()
    for (let frame = 0; frame < 181; frame++) {
      update(frame * 0.2)
      birds.getMatrixAt(0, m)
      const p = new THREE.Vector3().setFromMatrixPosition(m)
      expect(p.y).toBeGreaterThan(12)
      if (frame) {
        const velocity = p.clone().sub(previous).multiplyScalar(5)
        expect(velocity.length()).toBeGreaterThan(4)
        expect(velocity.length()).toBeLessThan(12)
        expect(velocity.normalize().dot(new THREE.Vector3().setFromMatrixColumn(m, 2).normalize())).toBeGreaterThan(0.94)
      }
      previous.copy(p)
    }
  }
})

test("smoke starts at its own stack and plants share motion with their shadows", () => {
  const flow = new THREE.Vector2(...WIND.glemone)
  const time = { value: 1 }
  const flues = [
    [1, 2, 3],
    [-1, 4, 0]
  ] as const
  const smoke = chimneySmoke(flues, flow, time)
  const m = new THREE.Matrix4()
  for (let i = 0; i < smoke.count; i++) {
    smoke.getMatrixAt(i, m)
    expect(new THREE.Vector3().setFromMatrixPosition(m).toArray()).toEqual([...flues[Math.floor(i / 16)]])
  }
  const reed = new THREE.MeshLambertMaterial({ alphaTest: 0.35 })
  reed.userData.wind = "reed"
  const plants = new THREE.InstancedMesh(new THREE.PlaneGeometry(), reed, 1)
  plants.castShadow = true
  const gravel = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshLambertMaterial(), 1)
  animatePlants(new THREE.Group().add(plants, gravel), flow, time)
  expect(gravel.material.onBeforeCompile).toBe(THREE.Material.prototype.onBeforeCompile)
  expect(plants.customDepthMaterial).toBeDefined()
  for (const pass of [reed, plants.customDepthMaterial!]) {
    const sh = { uniforms: {}, vertexShader: "#include <begin_vertex>" } as THREE.WebGLProgramParametersWithUniforms
    pass.onBeforeCompile(sh, {} as THREE.WebGLRenderer)
    expect(sh.uniforms.uBreezeTime).toBe(time)
    expect(sh.uniforms.uFlow.value).toBe(flow)
    expect(sh.vertexShader).toContain("instanceMatrix")
  }
})

test("water skips low quality, submerged views and auxiliary passes", () => {
  const mirror = reflection(0)
  const surface = new THREE.Mesh(new THREE.PlaneGeometry(), new THREE.MeshStandardMaterial())
  const time = { value: 1 }
  mirror.install(new THREE.Group().add(surface), surface.material, time)
  const camera = new THREE.PerspectiveCamera()
  const scene = new THREE.Scene()
  let target = false
  let renders = 0
  const renderer = {
    getRenderTarget: () => target,
    setRenderTarget() {},
    shadowMap: {},
    xr: {},
    state: { buffers: { depth: { setMask() {} } } },
    render() {
      expect(surface.visible).toBe(false)
      renders++
    }
  } as unknown as THREE.WebGLRenderer
  function draw(y: number) {
    camera.position.y = y
    camera.updateMatrixWorld()
    surface.onBeforeRender(renderer, scene, camera, surface.geometry, surface.material, new THREE.Group())
    expect(surface.visible).toBe(true)
  }
  mirror.setQuality("media")
  draw(2)
  mirror.setQuality("alta")
  draw(-1)
  target = true
  draw(2)
  expect(renders).toBe(0)
  target = false
  for (let i = 0; i < 60; i++) {
    time.value = 1 + i / 60
    draw(2)
  }
  expect(renders).toBeGreaterThan(10)
  expect(renders).toBeLessThanOrEqual(15)
  mirror.dispose()
})
