import type { Block, Building, DoorDef, V3 } from "./map.ts"

/** Single-storey huts with a clear passage down the ridge. Local +z faces
 * the gable, with the same basis as the elevation renderer. */
export type Cabin = { alongX: boolean; use: "signals" | "command" | "catch" | "nets" | "buoys" | "decoys" | "boatwright" }

export function cabinPlan(b: Building) {
  if (!b.cabin) throw new Error("Missing cabin")
  const { alongX, use } = b.cabin
  const centre: V3 = [(b.min[0] + b.max[0]) / 2, b.min[1], (b.min[2] + b.max[2]) / 2]
  const normal: V3 = alongX ? [1, 0, 0] : [0, 0, 1]
  function at(u: number, y: number, d: number): V3 {
    return [centre[0] + (alongX ? d : u), centre[1] + y, centre[2] + (alongX ? -u : d)]
  }
  const hw = alongX ? 2 : 0,
    hd = alongX ? 0 : 2
  const w = (b.max[hw] - b.min[hw]) / 2,
    d = (b.max[hd] - b.min[hd]) / 2,
    h = b.max[1] - b.min[1]
  function bounds(u: number, z: number, width: number, depth: number, top: number, bottom = 0) {
    const du = ((alongX ? -1 : 1) * width) / 2
    return { min: at(u - du, bottom, z - depth / 2), max: at(u + du, top, z + depth / 2) }
  }
  const blocks: Block[] = []
  const wall = (...args: Parameters<typeof bounds>) => blocks.push({ ...bounds(...args), mat: "legno", look: "muro" })
  const thatched = use !== "signals" && use !== "command"
  const opening = thatched ? 0.93 : 1.03,
    lintel = thatched ? 2.1 : 2.42
  for (const s of [-1, 1]) {
    if (thatched) {
      // The eaves descend almost to the mud. Overlap the courses to
      // close the roof to shots without filling the whole volume.
      wall(s * (w - 0.18), 0, 0.36, 2 * d, 1.24)
      const roof = (x: number) => h - x * 1.23
      for (let i = 0; i < 6; i++) {
        const x = i * 0.5
        wall(s * (x + 0.25), 0, 0.5, 2 * d, roof(x), roof(x + 0.5) - 0.024)
        if (x + 0.5 > opening) {
          const left = Math.max(x, opening)
          for (const j of [-1, 1]) wall((j * (x + 0.5 + left)) / 2, s * (d - 0.18), x + 0.5 - left, 0.36, roof(x))
        }
      }
    } else {
      wall(s * (w - 0.18), 0, 0.36, 2 * d, h)
      for (const j of [-1, 1]) wall((j * (w + opening)) / 2, s * (d - 0.18), w - opening, 0.36, h)
    }
    wall(0, s * (d - 0.18), opening * 2, 0.36, h, lintel)
  }
  if (!thatched) wall(0, 0, w * 2, 2 * d, h, h - 0.19)
  function piece(
    furniture: NonNullable<DoorDef["furniture"]>,
    hp: number,
    x: number,
    z: number,
    width: number,
    depth: number,
    top: number
  ): DoorDef {
    return { name: b.name + "/" + furniture, furniture, hp, ...bounds(x, z, width, depth, top) }
  }
  const props = [
    piece("table", 85, -1.59, 0, 1, 2.38, 0.84),
    piece("bench", 50, 1.77, -1.42, 0.55, 2.03, 0.47),
    piece("cupboard", 105, 1.84, 1.52, 0.5, 1.86, 1.88)
  ]
  const path = [-d - 1.42, 0, d + 1.42].map((z) => at(0, 0, z))
  return { centre, normal, at, w, d, h, opening, lintel, blocks, props, path, use }
}
