import { expect, test } from "bun:test"
import { readFileSync } from "node:fs"
import { ROOM_MAP_IDS } from "../shared/maps/index.ts"
import { WEAPON_IDS } from "../shared/weapons.ts"

const asset = (file: string) => readFileSync(new URL(`../client/public/${file}`, import.meta.url))

test("each selectable map and each armoury entry has a local picture", () => {
  for (const id of [...ROOM_MAP_IDS, ...WEAPON_IDS]) {
    expect(asset(`catalog/${id}.webp`).toString("ascii", 8, 12)).toBe("WEBP")
  }
})

const movingParts = {
  mandi: ["slide", "mag"],
  cramar: ["mag", "pouch", "bolt"],
  doplete: ["barrels", "shells0", "shells1"],
  cjampanili: ["bolt", "bell"],
  mulin: ["spinner", "mag"],
  miedi: ["pouch"],
  gjalinis: ["lid", "frico"],
  lanciafrico: ["frico"],
  motosee: ["chain"],
  panel: [],
  mescul: [],
  mitraie: []
}

test("both model sets have the animated meshes, colours and markers the player rig needs", () => {
  for (const id of WEAPON_IDS) {
    for (const folder of ["models", "carvings"]) {
      const file = asset(`${folder}/${id}.glb`)
      expect(file.toString("ascii", 0, 4)).toBe("glTF")
      // The first chunk after the GLB header is the glTF JSON document.
      const model = JSON.parse(file.toString("utf8", 20, 20 + file.readUInt32LE(12)))
      const nodes = model.nodes as { name: string; mesh?: number; translation?: number[] }[]
      const meshes = nodes.filter((n) => n.mesh !== undefined).map((n) => n.name)
      for (const name of ["body", ...movingParts[id]]) expect(meshes).toContain(name)
      for (const name of id === "mandi" || id === "gjalinis" ? ["muzzle"] : ["muzzle", "left"]) {
        expect(nodes.find((n) => n.name === name)?.translation).toHaveLength(3)
      }
      if (folder === "models") expect(meshes).toContain("far")
      else expect(model.images).toBeUndefined()
      for (const mesh of model.meshes) {
        for (const part of mesh.primitives) expect(part.attributes.COLOR_0).toBeDefined()
      }
    }
  }
})

test("the Glemone elevations, mountain panorama and player patterns ship locally", () => {
  for (const path of ["glemone/borgo", "glemone/cjasis", "glemone/duomo", "glemone/prealpi", "viandants"]) {
    expect(asset(path + ".webp").toString("ascii", 8, 12)).toBe("WEBP")
  }
})

test("the Cjampanili keeps its campanile in first person and at a distance", () => {
  for (const folder of ["models", "carvings"]) {
    const file = asset(`${folder}/cjampanili.glb`)
    const model = JSON.parse(file.toString("utf8", 20, 20 + file.readUInt32LE(12)))
    if (folder === "models") {
      const finishes = model.materials.map((m: { name: string }) => m.name)
      for (const finish of ["cut limestone", "glazed tiles", "gilding"]) expect(finishes).toContain(finish)
    }
    for (const node of model.nodes) {
      if (node.name === "bell") {
        expect(node.translation[1]).toBeCloseTo(0.236, 5)
        expect(node.translation[2]).toBeCloseTo(-0.021, 5)
      }
      if (node.name !== "body" && node.name !== "far") continue
      const heights = model.meshes[node.mesh].primitives.map((p: { attributes: { POSITION: number } }) => model.accessors[p.attributes.POSITION].max[1])
      // A replacement body without the clock, belfry and spire stops at about 0.16.
      expect(Math.max(...heights)).toBeGreaterThan(0.28)
    }
  }
})
