import { expect, test } from "bun:test"
import * as THREE from "three"
import { orient, rng } from "../client/world/geo.ts"
import { cason, guesthouse, hide } from "../client/world/lagoon.ts"
import type { K, SceneryKit } from "../client/world/scenery.ts"
import { byTrail, craters, runoff } from "../client/world/ground-weather.ts"
import { groundTiles, isGround, scans } from "../client/world/ground.ts"
import { finishes } from "../client/world/surfaces.ts"
import { sandbags } from "../client/world/weathered.ts"
import { workyard } from "../client/world/workyards.ts"
import { MAPS } from "../shared/maps/index.ts"
import { CASONS, insidePoly, LAND, LANDS, OPENINGS } from "../shared/maps/maran.ts"
import { GLEMONE } from "../shared/maps/glemone.ts"
import { LAVERIE } from "../shared/maps/predil.ts"
import { TRINCEE } from "../shared/maps/trincee.ts"

test("regional surface scans have a matching full-resolution normal map", async () => {
  const paving = new Set(Object.keys(scans))
  const skins = new Set(["canne", "ruderi", "lamiera", "mattoni", ...paving, ...Object.values(finishes).flatMap(Object.values)])
  for (const skin of skins) {
    const metadata = (channel: string) => new Bun.Image(Bun.file(new URL(`../client/public/tex/${skin}_${channel}.webp`, import.meta.url))).metadata()
    const { width, height } = await metadata("d")
    expect(Math.min(width, height)).toBeGreaterThanOrEqual(2048)
    expect(await metadata("n")).toMatchObject({ width, height, format: "webp" })
    if (paving.has(skin)) expect(await metadata("h")).toMatchObject({ width: 1024, height: 1024, format: "webp" })
  }
})

test("Glemone paves each square metre once and meets all six ramps at their collision heights", () => {
  const { bounds, blocks } = GLEMONE
  const wedges = GLEMONE.wedges.filter(w => isGround(GLEMONE.id, w.mat))
  expect(wedges).toHaveLength(6)
  const terraces = blocks.filter(b => b.look === "terreno" && b.mat === "porfido")
  const width = bounds.maxX - bounds.minX
  const cover = new Uint8Array(width * (bounds.maxZ - bounds.minZ))
  const sloping = new Set()
  for (const tile of groundTiles(GLEMONE)) {
    const { x, y, z, rise } = tile
    const ramp = wedges.find(w => x >= w.x0 && x < w.x1 && z >= w.z0 && z < w.z1)
    if (ramp) {
      sloping.add(ramp)
      expect(x + tile.width).toBeLessThanOrEqual(ramp.x1)
      expect(z + 2).toBeLessThanOrEqual(ramp.z1)
      const height = (at: number) => ramp.y0 + (ramp.y1 - ramp.y0) * (at - ramp.z0) / (ramp.z1 - ramp.z0)
      expect(y).toBeCloseTo(height(z))
      expect(y + rise).toBeCloseTo(height(z + 2))
    } else {
      expect(terraces.find(b => b.min[2] <= z && z < b.max[2])?.max[1]).toBe(y)
      expect(rise).toBe(0)
    }
    for (let i = 0; i < tile.width; i++) for (let j = 0; j < 2; j++) {
      cover[(z + j - bounds.minZ) * width + x + i - bounds.minX]++
    }
  }
  expect(sloping.size).toBe(wedges.length)
  expect(cover.every(count => count === 1)).toBe(true)
})

test("rainfall pools leave about 70% of the original Glemone footprint", () => {
  // The ellipse areas share a factor of pi, which cancels in the ratio.
  const extent = runoff.glemone.reduce((sum, [, , w, d]) => sum + w * d, 0)
  expect(runoff.glemone.length).toBe(Math.round(43 * 0.7))
  expect(Math.abs(extent / 276.584 - 0.7)).toBeLessThan(0.01)
  expect(runoff.sagre).toHaveLength(0)
})

for (const map of [MAPS.osoppo, MAPS.venzone, MAPS.trincee, MAPS.predil, MAPS.sagre]) {
  test(`${map.id} terrain covers each strip once and follows terrace and ramp endpoints`, () => {
    const { minX, minZ, maxX, maxZ } = map.bounds
    const steps = map.blocks.filter(b => b.look === "terreno" && isGround(map.id, b.mat))
    const slopes = map.wedges.filter(w => isGround(map.id, w.mat))
    let x = minX, z = minZ, nextRow = minZ
    for (const tile of groundTiles(map)) {
      if (x === maxX) {
        x = minX
        z = nextRow
      }
      if (x === minX) nextRow = z + tile.length
      expect(tile.x).toBe(x)
      expect(tile.z).toBe(z)
      expect(tile.z + tile.length).toBeCloseTo(nextRow, 6)
      const slope = slopes.find(w => x >= w.x0 && x < w.x1 && z >= w.z0 && z < w.z1)
      if (slope) {
        const height = (at: number) => slope.y0 + (slope.y1 - slope.y0) * (at - slope.z0) / (slope.z1 - slope.z0)
        expect(tile.y).toBeCloseTo(height(z), 6)
        expect(tile.y + tile.rise).toBeCloseTo(height(nextRow), 6)
      } else {
        const under = steps.filter(b => x >= b.min[0] && x < b.max[0] && z >= b.min[2] && z < b.max[2])
        expect(tile.y).toBe(Math.max(...under.map(b => b.max[1])))
        expect(tile.rise).toBe(0)
      }
      x += tile.width
    }
    expect(x).toBe(maxX)
    expect(nextRow).toBe(maxZ)
  })
}

test("Maran follows the irregular banks without covering the channels", () => {
  const dryArea = LANDS.reduce((sum, { poly }) => sum + Math.abs(poly.reduce((area, [x, z], i) => {
    const [u, v] = poly[(i + 1) % poly.length]
    return area + (x * v - z * u) / 2
  }, 0)), 0)
  let tiled = 0
  for (const { x, y, z, width, endWidth = width, shift = 0, length } of groundTiles(MAPS.maran)) {
    const mean = (width + endWidth) / 2
    const cx = x + (shift + mean) / 2, cz = z + length / 2
    expect(LANDS.some(({ poly }) => insidePoly(poly, cx, cz))).toBe(true)
    expect(y).toBe(LAND)
    tiled += mean * length
  }
  expect(tiled).toBeCloseTo(dryArea, 5)
})

test("walking routes stay clear of field planting and shell holes stay off the trench floor", () => {
  expect(byTrail("osoppo", 0, -4)).toBe(true)
  expect(byTrail("maran", 19.5, -16)).toBe(true)
  expect(craters.length).toBeGreaterThan(0)
  const trench = groundTiles(TRINCEE).filter(t => t.y === 0 || t.rise !== 0)
  for (const { x, z, radius } of craters) {
    expect(trench.some(t =>
      x + radius > t.x && x - radius < t.x + t.width &&
      z + radius > t.z && z - radius < t.z + t.length
    )).toBe(false)
  }
})

// Record the transformed parts before the renderer flattens them into material batches.
function record() {
  const parts: { key: K; box: THREE.Box3 }[] = []
  const kit = {
    B: {
      prop() { return this },
      add(key: K, g: THREE.BufferGeometry) {
        g.computeBoundingBox()
        const box = g.boundingBox!
        if (box.isEmpty() || ![...box.min, ...box.max].every(Number.isFinite)) throw new Error(`Invalid ${key} geometry`)
        parts.push({ key, box })
      }
    },
    orient,
    C: (hex: string) => new THREE.Color(hex)
  } as unknown as SceneryKit
  return { kit, parts }
}

test("Maran's new shutters and joinery leave the original openings clear", () => {
  const { kit, parts } = record()
  guesthouse(kit)
  hide(kit)
  expect(parts.some((p) => p.key === "coppi")).toBe(true)
  expect(parts.some((p) => p.key === "canne")).toBe(true)
  for (const o of OPENINGS) {
    const clear = new THREE.Box3(new THREE.Vector3(...o.min), new THREE.Vector3(...o.max)).expandByScalar(-0.005)
    // Include the space immediately outside the opening on either side.
    clear.expandByVector(o.alongX ? new THREE.Vector3(0, 0, 0.24) : new THREE.Vector3(0.24, 0, 0))
    expect(parts.filter((p) => p.box.intersectsBox(clear))).toEqual([])
  }
})

test("reed roofs reach both ends of each hut, in either ridge orientation", () => {
  expect(MAPS.maran.buildings.filter(b => b.cabin)).toHaveLength(CASONS.length)
  for (const [i, c] of CASONS.entries()) {
    const { kit, parts } = record()
    cason(kit, MAPS.maran.buildings[i])
    const cover = new THREE.Box3()
    for (const p of parts) if (p.key === "canne") cover.union(p.box)
    expect(cover.min.x).toBeLessThan(c.minX)
    expect(cover.min.z).toBeLessThan(c.minZ)
    expect(cover.max.x).toBeGreaterThan(c.maxX)
    expect(cover.max.z).toBeGreaterThan(c.maxZ)
  }
})

test("Predil's washery façades clear both galleries and recess the glazed bays", () => {
  for (const l of LAVERIE) {
    const { kit, parts } = record()
    const y = l.floor + l.slab + 0.4
    workyard(kit, [l.minX, y, l.minZ], [l.maxX, l.floor + l.top, l.maxZ], "washery")
    expect(parts.every((p) => p.box.min.y >= y - 0.001)).toBe(true)
    const panes = parts.filter((p) => p.key === "vetro" && p.box.max.y < l.floor + l.top)
    expect(panes.length).toBeGreaterThan(0)
    for (const { box } of panes) {
      expect(box.min.x).toBeGreaterThan(l.minX)
      expect(box.min.z).toBeGreaterThan(l.minZ)
      expect(box.max.x).toBeLessThan(l.maxX)
      expect(box.max.z).toBeLessThan(l.maxZ)
    }
  }
})

test("staggered sacks follow the parapet and dugout blocks without closing ramp gaps", () => {
  const random = rng(65)
  const blocks = TRINCEE.blocks.filter((b) => b.mat === "sacs")
  expect(blocks.length).toBeGreaterThan(1)
  for (const b of blocks) {
    const { kit, parts } = record()
    sandbags(kit.B, b, random)
    const bounds = new THREE.Box3()
    for (const p of parts) bounds.union(p.box)
    expect(bounds.min.distanceTo(new THREE.Vector3(...b.min))).toBeLessThan(0.12)
    expect(bounds.max.distanceTo(new THREE.Vector3(...b.max))).toBeLessThan(0.12)
  }
})
