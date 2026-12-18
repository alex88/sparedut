import { expect, test } from "bun:test"
import * as THREE from "three"
import { instances } from "../client/instances.ts"
import { Batch } from "../client/world/geo.ts"
import { effectsBudget, resolutionStep } from "../client/perf.ts"
import { bc1 } from "../client/world/blocks.ts"
import { detail, entrances, occluded, staticRanges, visibility, wallScreen } from "../client/world/visibility.ts"
import { roomPlan } from "../shared/interior.ts"
import { cabinPlan } from "../shared/cabin.ts"
import { MAPS } from "../shared/maps/index.ts"

test("adjust resolution for sustained load and recover on a capped 60 Hz display", () => {
  const steady = Array(120).fill(1000 / 60)
  expect(resolutionStep(steady, 0.75, 0.75, 1, 7000)).toBeGreaterThan(0.75)
  steady[14] = 85
  expect(resolutionStep(steady, 1, 0.75, 1, 4500)).toBe(1)
  expect(resolutionStep(Array(45).fill(33), 1, 0.75, 1, 1500)).toBe(0.8)
  expect(resolutionStep(Array(120).fill(35), 0.75, 0.75, 1, 4000)).toBe(0.75)
})

test("a solid wall has to cover the entire cluster from the eye", () => {
  const screen = wallScreen({ min: [-3, 0, -6], max: [3, 6, -5], look: "muro", mat: "pietra" })!
  const box = new THREE.Box3(new THREE.Vector3(-1, 1, -10), new THREE.Vector3(1, 2, -8))
  expect(occluded(new THREE.Vector3(0, 2, 0), box, screen)).toBe(true)
  expect(occluded(new THREE.Vector3(0, 2, -7), box, screen)).toBe(false)
  expect(occluded(new THREE.Vector3(0, 2, 0), box.expandByPoint(new THREE.Vector3(7, 2, -7)), screen)).toBe(false)
})

test("instance detail recovers after turning, with original colours and full geometry up close", () => {
  const root = new THREE.Group(),
    mesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.2), new THREE.MeshLambertMaterial(), 2)
  for (let i = 0; i < 2; i++) {
    mesh.setMatrixAt(i, new THREE.Matrix4().makeTranslation(0, 0, i === 0 ? -3 : 15))
    mesh.setColorAt(i, new THREE.Color(i ? 0x00ff00 : 0xff0000))
  }
  root.add(detail(mesh, 20, new THREE.OctahedronGeometry(0.2)))
  const update = visibility(root, { ...MAPS.glemone, blocks: [] })
  const cam = new THREE.PerspectiveCamera(70, 1, 0.1, 100)
  const far = root.children[1] as THREE.InstancedMesh
  update(cam, "media")
  expect(mesh.count).toBe(1)
  expect(far.count).toBe(0)
  cam.rotation.y = Math.PI
  cam.updateMatrixWorld()
  update(cam, "media")
  expect(mesh.count).toBe(0)
  expect(far.count).toBe(1)
  cam.position.z = 12
  cam.updateMatrixWorld()
  update(cam, "media")
  expect(mesh.count).toBe(1)
  const tint = new THREE.Color()
  mesh.getColorAt(0, tint)
  expect(tint.getHex()).toBe(0x00ff00)
})

test("BC1 stores 4x4 blocks with correct endpoint indices, including the last mips", () => {
  const pixels = new Uint8ClampedArray(64)
  pixels.fill(255, 32)
  const data = bc1(pixels, 4, 4)
  expect(Array.from(data)).toEqual([255, 255, 0, 0, 85, 85, 0, 0])
  expect(bc1(pixels, 1, 1)).toHaveLength(8)
  expect(bc1(new Uint8ClampedArray(512 * 512 * 4), 512, 512)).toHaveLength(131072)
})

test("effect pools skip empty uploads and send only the latest active transforms and colours", () => {
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial(), 4096)
  mesh.setColorAt(0, new THREE.Color())
  instances(mesh, 128)
  instances(mesh, 7)
  expect(mesh.instanceMatrix.updateRanges).toEqual([{ start: 0, count: 7 * 16 }])
  expect(mesh.instanceColor!.updateRanges).toEqual([{ start: 0, count: 7 * 3 }])
  const version = mesh.instanceMatrix.version
  instances(mesh, 0)
  expect(mesh.visible).toBe(false)
  expect(mesh.instanceMatrix.version).toBe(version)
  instances(mesh, 1)
  expect(mesh.visible).toBe(true)
})

test("throttle effects under sustained pressure and recover gradually", () => {
  const scale = effectsBudget()
  for (let i = 0; i < 35; i++) expect(scale(i === 4 ? 235 : 16, true)).toBe(1)
  expect(scale(16, true)).toBe(1)
  for (let i = 0; i < 144; i++) scale(32, true)
  expect(scale(32, true)).toBe(0.55)
  for (let i = 0; i < 144; i++) scale(16, true)
  expect(scale(16, true)).toBeGreaterThan(0.55)
  expect(scale(50, false)).toBe(1)
})

test("indexed and loose primitives share a material batch with correct tints and HDR", () => {
  const b = new Batch({ wood: 1, light: 1 })
  b.add("wood", new THREE.BoxGeometry(), new THREE.Color(0.4, 0.055, 0.23))
  b.add("wood", new THREE.PlaneGeometry().toNonIndexed())
  b.add("light", new THREE.BoxGeometry(), new THREE.Color(3, 1, 0.5))
  const [wood, light] = b.build({ wood: new THREE.MeshLambertMaterial(), light: new THREE.MeshBasicMaterial() })
  const g = wood.geometry
  expect(g.index!.count).toBe(42)
  expect(g.attributes.position.count).toBe(30)
  expect(g.attributes.normal.getX(0)).toBe(1)
  expect(g.attributes.color.getY(0)).toBeCloseTo(0.055, 4)
  expect(light.geometry.attributes.color.getX(0)).toBe(3)
  const bytes = Object.values(g.attributes).reduce((n, a) => n + a.array.byteLength, g.index!.array.byteLength)
  expect(bytes).toBeLessThan(42 * 44 * 0.6)
})

test("occlusion hides the furniture together while the parent retains its broken state", () => {
  const root = new THREE.Group(),
    group = new THREE.Group()
  const mesh = new THREE.Mesh(new THREE.BoxGeometry().translate(0, 1, -10))
  mesh.userData.prop = "table"
  group.add(mesh)
  root.add(group)
  const update = visibility(root, { ...MAPS.glemone, blocks: [{ min: [-3, 0, -6], max: [3, 6, -5], look: "muro", mat: "pietra" }] })
  const camera = new THREE.PerspectiveCamera()
  camera.position.set(0, 2, 0)
  camera.updateMatrixWorld()
  update(camera, "alta")
  expect(mesh.visible).toBeFalse()
  group.visible = false
  camera.position.z = -8
  camera.updateMatrixWorld()
  update(camera, "alta")
  expect(mesh.visible).toBeTrue()
  expect(group.visible).toBeFalse()
})

test("static scenery keeps index order, recovers on turn, and casts complete shadows", () => {
  const geo = new THREE.BufferGeometry()
  geo.setAttribute("position", new THREE.Float32BufferAttribute([
    -1, 0, -8, 1, 0, -8, 0, 1, -8,
    -1, 0, 8, 1, 0, 8, 0, 1, 8
  ], 3))
  const original = Array.from({ length: 3 * 192 }, (_, i) => (i < 288 ? 0 : 3) + i % 3)
  geo.setIndex(original)
  const mesh = new THREE.Mesh(geo)
  const refresh = staticRanges(mesh)
  const camera = new THREE.PerspectiveCamera()
  const draw = (mirror = false) => {
    camera.updateMatrixWorld()
    const vp = new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    refresh(camera.position, new THREE.Frustum().setFromProjectionMatrix(vp), mirror)
  }
  const visible = () => Array.from(geo.index!.array.slice(geo.drawRange.start, geo.drawRange.start + geo.drawRange.count))
  draw()
  expect(visible()).toEqual(original.slice(0, 288))
  const version = geo.index!.version
  draw()
  expect(geo.index!.version).toBe(version)
  const pass = [null, mesh, camera, camera, geo, mesh.material, null] as unknown as Parameters<typeof mesh.onBeforeShadow>
  mesh.onBeforeShadow(...pass)
  expect(visible()).toEqual(original)
  mesh.onAfterShadow(...pass)
  expect(visible()).toEqual(original.slice(0, 288))
  camera.rotation.y = Math.PI
  draw()
  expect(visible()).toEqual(original.slice(288))
  draw(true)
  expect(visible()).toEqual(original)
})

test("furniture can be seen through the room door and either end of a cabin", () => {
  for (const map of Object.values(MAPS)) {
    const blocked = entrances(map)
    for (const b of map.buildings) {
      if (!b.room && !b.cabin) continue
      const plan = b.room ? roomPlan(b) : cabinPlan(b)
      const table = plan.props[0]
      const box = new THREE.Box3(new THREE.Vector3(...table.min), new THREE.Vector3(...table.max))
      const hidden = blocked.get(table.name)!
      if ("stair" in plan) {
        expect(hidden(new THREE.Vector3(...plan.at(-.6, 1.5, 0)), box)).toBeFalse()
        expect(hidden(new THREE.Vector3(...plan.at(-5, 1.5, 5)), box)).toBeTrue()
        expect(hidden(new THREE.Vector3(...plan.at(4, 1.5, 0)), box)).toBeFalse()
      } else {
        for (const sign of [-1, 1]) {
          expect(hidden(new THREE.Vector3(...plan.at(0, 1.5, sign * (plan.d + .5))), box)).toBeFalse()
          expect(hidden(new THREE.Vector3(...plan.at(-6, 1.5, sign * (plan.d + .5))), box)).toBeTrue()
        }
      }
    }
  }
})
