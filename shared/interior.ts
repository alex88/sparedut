import type { Block, Building, DoorDef, Mat, V3, Wedge } from "./map.ts"

export type Interior = {
  side: "east" | "west" | "north" | "south"
  reverse?: boolean
  use:
    | "weaver"
    | "kitchen"
    | "study"
    | "inn"
    | "gallery"
    | "archive"
    | "clockmaker"
    | "survey"
    | "lampHouse"
    | "hearth"
    | "minerals"
    | "apothecary"
    | "mason"
    | "zucca"
    | "candles"
    | "infirmary"
    | "garrison"
    | "cheese"
    | "salumi"
    | "bread"
    | "wine"
}
export const storey = 3.6
export const bay = 6

/** Local coordinates are depth from the street, height and metres along the frontage.
 * The visible room, physics, impact tests and bot paths all use this plan. */
export function roomPlan(b: Building) {
  if (!b.room) throw new Error("Missing room type")
  const { side, reverse } = b.room
  const across = side === "north" || side === "south"
  const depth = across ? 2 : 0,
    along = across ? 0 : 2
  const inward = side === "east" || side === "south" ? -1 : 1
  const front = inward === -1 ? b.max[depth] : b.min[depth],
    base = b.min[1],
    centre = (b.min[along] + b.max[along]) / 2
  const width = b.max[depth] - b.min[depth],
    half = (b.max[along] - b.min[along]) / 2,
    height = b.max[1] - base
  if (half <= bay || height <= 7.2 || width <= 8.6) throw new Error("Insufficient wall clearance in " + b.name)
  function at(d: number, h: number, z: number): V3 {
    const x = front + inward * d,
      u = centre + (reverse ? -z : z)
    return across ? [u, base + h, x] : [x, base + h, u]
  }
  const bounds = (a: V3, c: V3) => ({
    min: at(inward === -1 ? c[0] : a[0], a[1], reverse ? c[2] : a[2]),
    max: at(inward === -1 ? a[0] : c[0], c[1], reverse ? a[2] : c[2])
  })
  const blocks: Block[] = []
  function solid(a: V3, c: V3, mat: Mat = b.mat) {
    blocks.push({ ...bounds(a, c), mat, look: "muro" })
  }
  // Keep the rest of the terrace solid. Its unbroken side and rear elevations are drawn as before.
  solid([0, 0, -half], [width, height, -bay])
  solid([0, 0, bay], [width, height, half])
  const shell = blocks.length
  solid([8.6, 0, -bay], [width, height, bay])
  solid([0, 7.2, -bay], [8.6, height, bay])
  for (const y of [0, storey]) {
    solid([0, y, -bay], [0.48, y + 2.86, -1.23])
    solid([0, y, 1.23], [0.48, y + 2.86, bay])
    solid([0, y + 2.86, -bay], [0.48, y + storey, bay])
  }
  solid([0.48, storey - 0.24, -bay], [6.35, storey, bay], "legno")
  solid([6.35, storey - 0.24, 3.55], [8.6, storey, bay], "legno")
  solid([-1.83, storey - 0.24, -2.62], [0, storey, 2.62], "pietraChiara")
  solid([-1.83, storey, -2.62], [-1.69, storey + 0.91, 2.62], "legno")
  for (const z of [-2.62, 2.48]) solid([-1.69, storey, z], [0, storey + 0.91, z + 0.14], "legno")
  const furniture = blocks.length
  for (const y of [0, storey]) {
    solid([1.3, y, 2.52], [3.68, y + 0.84, 3.72], "legno")
    solid([1.36, y, 4.04], [3.62, y + 0.48, 4.52], "legno")
    solid([1.68, y, -5.97], [4.32, y + 2.18, -5.5], "legno")
  }
  const flight = bounds([6.35, 0, -3.85], [8.6, storey, 3.55])
  const stair: Wedge = {
    ...(across ? ({ axis: "x" } as const) : {}),
    x0: flight.min[0],
    x1: flight.max[0],
    z0: flight.min[2],
    z1: flight.max[2],
    y0: reverse ? base + storey : base,
    y1: reverse ? base : base + storey,
    mat: "legno"
  }
  const path = [
    at(-2.2, 0, 0),
    at(4.75, 0, 0),
    at(5, 0, -4.65),
    at(7.46, 0, -4.65),
    at(7.46, storey, 4.55),
    at(5, storey, 4.55),
    at(5, storey, 0),
    at(-0.86, storey, 0)
  ]
  const props: DoorDef[] = blocks.slice(furniture).map(({ min, max }, i) => {
    const item = (["table", "bench", "cupboard"] as const)[i % 3]
    return { min, max, furniture: item, name: b.name + "/" + Math.floor(i / 3) + "/" + item, hp: [85, 50, 105][i % 3] }
  })
  return { props, blocks, stair, shell, furniture, path, at, bounds, half, height }
}
