import { expect, test } from "bun:test"
import * as THREE from "three"
import { orient, rng } from "../client/world/geo.ts"
import { cason, guesthouse, hide } from "../client/world/lagoon.ts"
import type { K, SceneryKit } from "../client/world/scenery.ts"
import { finishes } from "../client/world/surfaces.ts"
import { sandbags } from "../client/world/weathered.ts"
import { workyard } from "../client/world/workyards.ts"
import { CASONS, OPENINGS } from "../shared/maps/maran.ts"
import { LAVERIE } from "../shared/maps/predil.ts"
import { TRINCEE } from "../shared/maps/trincee.ts"

test("regional surface scans have a matching full-resolution normal map", async () => {
  const skins = new Set(["canne", "ruderi", "lamiera", "mattoni", ...Object.values(finishes).flatMap(Object.values)])
  for (const skin of skins) {
    const metadata = (channel: string) => new Bun.Image(Bun.file(new URL(`../client/public/tex/${skin}_${channel}.webp`, import.meta.url))).metadata()
    const { width, height } = await metadata("d")
    expect(Math.min(width, height)).toBeGreaterThanOrEqual(2048)
    expect(await metadata("n")).toMatchObject({ width, height, format: "webp" })
  }
})

// Record the transformed parts before the renderer flattens them into material batches.
function record() {
  const parts: { key: K; box: THREE.Box3 }[] = []
  const kit = {
    B: {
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
  for (const c of CASONS) {
    const { kit, parts } = record()
    cason(kit, c)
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
