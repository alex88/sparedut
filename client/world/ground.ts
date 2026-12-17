/** Terrain skins follow the simulation's terraces, ramps and shoreline. Distances in metres. */
import type { MapDef, Mat, MapId } from "../../shared/map.ts"
import { SQUARE } from "../../shared/maps/sagre.ts"
import { LAND, LANDS } from "../../shared/maps/maran.ts"

export const scans = {
  ventaglio: { base: "porfido", repeat: 4.85 },
  selci: { base: "porfido", repeat: 2.33 },
  selciato: { base: "porfido", repeat: 2.48 },
  lastricato: { base: "porfido", repeat: 3.28 },
  prato: { base: "erba", repeat: 4.8 },
  sentiero: { base: "terra", repeat: 3.75 },
  ghiaia: { base: "terra", repeat: 4.1 },
  limo: { base: "terra", repeat: 3.15 },
  fango: { base: "terra", repeat: 3.6 },
  neve: { base: "terra", repeat: 4.1 }
} as const
export type Scan = keyof typeof scans

export function isGround(id: MapId, mat: Mat) {
  // The lagoon's rectangular terrain is the submerged bed. Its dry land is polygonal.
  return id !== "maran" && (mat === "porfido" || mat === "erba" || mat === "terra")
}

export interface GroundTile {
  x: number
  y: number
  z: number
  width: number
  length: number
  rise: number
  stone: Scan
  // Distance to the four edges where the displacement must join a different surface.
  edges: [number, number, number, number]
  // On tidal islands the two ends of a strip can have different widths.
  shift?: number
  endWidth?: number
}

function skin(id: MapId, mat: Mat, x: number, z: number, y: number): Scan {
  switch (id) {
    case "glemone":
      return z < -28 || z >= 46 ? "ventaglio" : "selci"
    case "venzone":
      return mat === "erba" ? "prato" : Math.abs(x) < 3 || Math.abs(z) < 12 ? "selciato" : "lastricato"
    case "sagre":
      return x >= SQUARE.minX ? "ventaglio" : "selciato"
    case "predil":
      return "ghiaia"
    case "osoppo":
      return mat === "erba" ? "prato" : "sentiero"
    case "trincee":
      return mat === "erba" ? "prato" : y === 0 ? "limo" : "fango"
    case "maran":
      return mat === "erba" ? "prato" : "limo"
  }
}

/** Subdivide between every material, height and ramp boundary. Aligned cuts on
 * both axes mean that adjacent displaced tiles also share the same vertices. */
function cuts(points: number[]) {
  const edges = [...new Set(points)].sort((a, b) => a - b)
  const result = [edges[0]]
  for (let i = 1; i < edges.length; i++) {
    for (let x = edges[i - 1] + 2; x < edges[i] - 1e-6; x += 2) result.push(x)
    result.push(edges[i])
  }
  return result
}
export function groundTiles(map: MapDef): GroundTile[] {
  if (map.id === "maran") return tidalFlats()
  const slabs = map.blocks.filter((b) => b.look === "terreno" && isGround(map.id, b.mat))
  const ramps = map.wedges.filter((w) => isGround(map.id, w.mat))
  const xs = cuts([
    ...slabs.flatMap((b) => [b.min[0], b.max[0]]),
    ...ramps.flatMap((w) => [w.x0, w.x1]),
    ...(map.id === "venzone" ? [-3, 3] : map.id === "sagre" ? [SQUARE.minX] : [])
  ])
  const zs = cuts([
    ...slabs.flatMap((b) => [b.min[2], b.max[2]]),
    ...ramps.flatMap((w) => [w.z0, w.z1]),
    ...(map.id === "venzone" ? [-12, 12] : map.id === "glemone" ? [46] : [])
  ])
  slabs.sort((a, b) => b.max[1] - a.max[1])
  const tiles: GroundTile[] = []
  const stride = xs.length - 1
  for (let j = 0; j < zs.length - 1; j++) {
    const z = zs[j],
      length = zs[j + 1] - z
    for (let i = 0; i < stride; i++) {
      const x = xs[i],
        width = xs[i + 1] - x
      const slab = slabs.find((b) => x >= b.min[0] && x < b.max[0] && z >= b.min[2] && z < b.max[2])!
      const ramp = ramps.find((w) => x >= w.x0 && x < w.x1 && z >= w.z0 && z < w.z1)
      const slope = ramp ? (ramp.y1 - ramp.y0) / (ramp.z1 - ramp.z0) : 0
      const y = ramp ? ramp.y0 + slope * (z - ramp.z0) : slab.max[1]
      const tile: GroundTile = {
        x,
        y,
        z,
        width,
        length,
        rise: slope * length,
        stone: skin(map.id, ramp?.mat ?? slab.mat, x + width / 2, z + length / 2, y),
        edges: [1, 1, 1, 1]
      }
      const west = tiles[tiles.length - 1],
        north = tiles[tiles.length - stride]
      if (i && west.stone === tile.stone && west.y === y && west.rise === tile.rise) west.edges[2] = tile.edges[0] = 0
      if (j && north.stone === tile.stone && Math.abs(north.y + north.rise - y) < 1e-5) north.edges[3] = tile.edges[1] = 0
      tiles.push(tile)
    }
  }
  return tiles
}

// Slice the actual land polygons at vertex rows. Even/odd crossings handle
// concave banks without drawing a sheet of grass across navigable channels.
function tidalFlats() {
  const tiles: GroundTile[] = []
  for (const { poly, mat } of LANDS) {
    const zs = cuts(poly.map((p) => p[1]))
    for (let j = 0; j < zs.length - 1; j++) {
      const z = zs[j],
        end = zs[j + 1],
        mid = (z + end) / 2
      const sides = poly
        .flatMap(([x0, z0], i) => {
          const [x1, z1] = poly[(i + 1) % poly.length]
          if (z0 > mid === z1 > mid) return []
          const at = (v: number) => x0 + ((x1 - x0) * (v - z0)) / (z1 - z0)
          return [{ a: at(z), b: at(end), m: at(mid) }]
        })
        .sort((l, r) => l.m - r.m)
      for (let k = 0; k < sides.length; k += 2) {
        const left = sides[k],
          right = sides[k + 1]
        const span = right.a - left.a,
          far = right.b - left.b
        const n = Math.ceil(Math.max(span, far, Math.abs(left.b - left.a), Math.abs(right.b - right.a)) / 2)
        for (let i = 0; i < n; i++) {
          const x = left.a + (i * span) / n
          tiles.push({
            x,
            y: LAND,
            z,
            length: end - z,
            width: span / n,
            shift: left.b + (i * far) / n - x,
            endWidth: far / n,
            rise: 0,
            stone: skin("maran", mat, x, z, LAND),
            edges: [Number(i === 0), 1, Number(i === n - 1), 1]
          })
        }
      }
    }
  }
  return tiles
}
