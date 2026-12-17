import { expect, test } from "bun:test"
import * as THREE from "three"
import { createScars } from "../client/effects/scars.ts"
import { surfaceIndex } from "../client/effects/surfaces.ts"
import { fragments } from "../client/effects/fragments.ts"
import { breakableDoor } from "../client/world/door.ts"
import { groundTiles } from "../client/world/ground.ts"
import { MAPS } from "../shared/maps/index.ts"

function face(name: string) {
  return new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshLambertMaterial({ name }))
}

test("a round stops at the visible pane or hardware before the collision wall and clips to its edges", () => {
  const town = new THREE.Group()
  const pane = face("vetro")
  const wall = face("facciata")
  const rail = new THREE.InstancedMesh(new THREE.BoxGeometry(0.06, 1, 0.1), new THREE.MeshStandardMaterial({ name: "ferro" }), 2)
  rail.setMatrixAt(0, new THREE.Matrix4().makeTranslation(-0.2, 0, 0.18))
  rail.setMatrixAt(1, new THREE.Matrix4().makeTranslation(0.2, 0, 0.18))
  pane.position.z = 0.1
  pane.scale.setScalar(0.54)
  town.add(wall, pane, rail)
  const trace = surfaceIndex(town, [], [])
  expect(trace([0, 0, 5], [0, 0, 0])!.strike.surface).toBe("glass")
  expect(trace([0, 0, 5], [0.8, 0, 0])!.strike.surface).toBe("plaster")
  const iron = trace([0.2, 0, 5], [0.2, 0, -0.003])!
  expect(iron.strike.surface).toBe("metal")
  expect(iron.strike.point.z).toBeCloseTo(0.23)
  expect(iron.strike.normal.z).toBeCloseTo(1)
  expect(iron.strike.direction.z).toBeCloseTo(-1)
  const scar = iron.project(0.4, 0.8)
  scar.computeBoundingBox()
  expect(scar.boundingBox!.min.x).toBeCloseTo(0.17)
  expect(scar.boundingBox!.max.x).toBeCloseTo(0.23)
  expect(trace([0, 0, 5], [0, 0, 2])).toBeNull()
  expect(trace([0.8, 0, -2], [0.8, 0, 0])).toBeNull()
  expect(trace([0, 0, 0], [0, 0, 0])).toBeNull()
})

test("ground shots follow the same slope and material as the terrain in every map", () => {
  for (const map of Object.values(MAPS)) {
    const tiles = groundTiles(map)
    const trace = surfaceIndex(new THREE.Group(), tiles, [])
    const { x, y, z, width, length, rise, shift = 0, endWidth = width } = tiles.find((t) => t.rise !== 0) ?? tiles[0]
    const X = x + shift / 2 + (width + endWidth) / 4, Z = z + length / 2
    const hit = trace([X, y + 4, Z], [X, y + rise / 2, Z])!
    expect(hit.strike.normal.y).toBeCloseTo(length / Math.hypot(length, rise))
    expect(hit.strike.normal.z).toBeCloseTo(-rise / Math.hypot(length, rise))
    expect(hit.strike.point.y).toBeCloseTo(y + rise / 2)
    expect(["soil", "stone"]).toContain(hit.strike.surface)
    expect(hit.project(0.3, 0.2).attributes.position.count).toBeGreaterThan(0)
  }
})

test("a long burst stays in one bounded batch, while a movable mark follows its panel and goes away with it", () => {
  const root = new THREE.Group()
  const board = face("legno")
  board.position.z = 0.14
  root.add(face("intonaco"), board)
  const scars = createScars(root, [], [board], new THREE.CanvasTexture())
  scars.quality("bassa")
  const at = () => scars.impact([0, 0, 2], [0, 0, 0], "cramar")
  expect(at()!.surface).toBe("wood")
  board.position.z += 0.05
  expect(board.children[0].getWorldPosition(new THREE.Vector3()).z).toBeCloseTo(0.19)
  board.visible = false
  scars.update()
  expect(board.children).toHaveLength(0)
  const geo = (root.getObjectByName("impact:scars") as THREE.Mesh).geometry
  expect(at()!.surface).toBe("plaster")
  const single = geo.drawRange.count
  expect(single).toBeGreaterThan(0)
  for (let i = 0; i < 114; i++) at()
  expect(geo.drawRange.count).toBe(single * 96)
  expect(root.children).toHaveLength(3)
  scars.clear()
  expect(geo.drawRange.count).toBe(0)
})

for (const map of [MAPS.sagre, MAPS.maran]) {
  test(map.id + " door separates at zero health, rests on the threshold, and resets without replay on a late join", () => {
    const def = map.doors[0]
    const door = breakableDoor(def, new THREE.Texture())
    const root = new THREE.Group()
    root.add(door.g)
    const trace = surfaceIndex(root, [], [door.g])
    const center = door.g.position.clone()
    center.y += 1
    const traceDoor = () => trace(center.clone().add(new THREE.Vector3(0, 0, 2).applyQuaternion(door.g.quaternion)).toArray(), center.toArray())
    door.update(0, 1 / 60)
    expect(door.g.visible).toBe(false)
    door.update(1, 1 / 60)
    const rest = door.g.children.map((p) => p.position.clone())
    expect(traceDoor()!.strike.surface).toBe("wood")
    door.update(0.22, 1 / 60)
    expect(door.g.children[0].position.z).not.toBe(0)
    door.update(0, 0.1)
    expect(traceDoor()).toBeNull()
    expect(door.g.visible).toBe(true)
    for (let i = 0; i < 180; i++) door.update(0, 1 / 60)
    const pile = new THREE.Box3().setFromObject(door.g)
    expect(pile.min.y).toBeGreaterThan(def.min[1] - 0.01)
    expect(pile.max.y).toBeLessThan(def.min[1] + 0.4)
    for (let i = 0; i < 70; i++) door.update(0, 0.1)
    expect(door.g.visible).toBe(false)
    door.reset()
    expect(door.g.children.map((p) => p.position)).toEqual(rest)
  })
}

test("sparks spray out of iron only, chips leave the face and both expire", () => {
  const scene = new THREE.Scene()
  const fx = fragments(scene)
  const up = new THREE.Vector3(0, 1, 0)
  const hit = { point: new THREE.Vector3(0, 1, 0), normal: new THREE.Vector3(0, 0, 1), direction: new THREE.Vector3(0, 0, -1), scale: 1 }
  const chips = scene.getObjectByName("blast:chips") as THREE.InstancedMesh
  const sparks = scene.getObjectByName("blast:cinders") as THREE.InstancedMesh
  for (const surface of ["wood", "soil", "stone", "brick", "glass", "plaster", "fibre", "metal"] as const) {
    fx.strike({ ...hit, surface }, 0, up, "alta")
    fx.update(0.04)
    expect(chips.count).toBeGreaterThan(0)
    expect(sparks.count > 0).toBe(surface === "metal")
    for (let i = 0; i < chips.count; i++) {
      const m = new THREE.Matrix4()
      chips.getMatrixAt(i, m)
      expect(m.elements[14]).toBeGreaterThan(0)
    }
    fx.update(2)
    expect(chips.count + sparks.count).toBe(0)
  }
})
