/** Runoff and worn paths in metres. The same registration drives displaced
 * material layers, surface moisture and planting clearances. */
import * as THREE from "three"
import type { MapDef, MapId } from "../../shared/map.ts"
import { GLEMONE, LINDENS } from "../../shared/maps/glemone.ts"
import { PATHS } from "../../shared/maps/maran.ts"
import { MONT, LAVERIE } from "../../shared/maps/predil.ts"
import { CUTS } from "../../shared/maps/trincee.ts"
import { rng } from "./geo.ts"

type Pool = readonly [number, number, number, number, number?]
type Trail = readonly (readonly [number, number])[]

// Thirty sites remain in Glemone. Keep the fountain spill and the foot
// of each ramp wet, leaving the centres of the two plazas mostly dry.
export const runoff: Record<MapId, readonly Pool[]> = {
  glemone: [
    [-14, -36.8, 4.4, 1.7, -0.45],
    [12.4, -36.6, 3.8, 1.6, 0.24],
    [8, -37.4, 2.2, 1.2],
    [-6.4, -41, 3.9, 1.36, -0.17],
    [-10.3, -52, 2.4, 4, 0.34],
    [23, -51.8, 5.6, 1.4],
    [16, -71, 1.3, 4],
    [-2.4, 1.3, 1.4, 3.3],
    [2.5, 0.4, 1.9, 3.3, -0.6],
    [2.6, -3.3, 1.4, 3.1, 0.23],
    [0.5, 4.9, 2.4, 1.3],
    [24.7, 30, 4, 1.6, 0.32],
    [26.5, 26, 1, 3],
    [-3.4, 24, 1.9, 4.6, 0.13],
    [12, 51, 2.1, 4.5, -0.4],
    [-10, 52, 4, 1.6, 0.41],
    [-12.7, 67, 4.3, 2.1, -0.56],
    [-2.8, 64, 2.2, 3.6, 0.11],
    [3.3, 63, 2.3, 3.8],
    [22, 77.5, 5, 1.7],
    [-22, -11, 2.5, 4],
    [26, 1, 1.6, 4.6],
    [-16, 1.1, 3.3, 1.8],
    ...GLEMONE.wedges.filter(w => w.mat === "porfido").map((w) => [w.x0 + 1.1, w.z1 + 2, 1.7, 3.1, -0.36] as const),
    [4, 20.7, 1.6, 4, 0.22]
  ],
  venzone: [
    [-2.4, 1, 1.7, 3.4, 0.4],
    [-5.7, -2.5, 2.4, 1.4],
    [2.5, 13, 1.3, 3.6, 0.18],
    [-2, 22, 1.5, 3.1],
    [5.4, -34, 3.8, 1.7, -0.3],
    [14, -45, 4.2, 1.2],
    [24, -32, 3.3, 1.6],
    [-9, -26, 3.1, 1.4],
    [-2.8, -60, 1.6, 5.3, -0.17],
    [2.4, -75, 1, 3.4],
    [-15, 55, 4, 1.7, -0.35],
    [-2, 58, 1.6, 3, 0.1],
    [3.7, 42, 1.2, 4.7],
    [-12, 26, 4, 1.7],
    [20, 5, 3.5, 1.6],
    [0, 90, 4.1, 1.7]
  ],
  osoppo: [
    [-19, 70, 3.2, 1.1, 0.2],
    [24, -68, 2, 3],
    [-1, -78, 2.3, 1.4],
    [20, 90, 3.7, 1.4]
  ],
  predil: [
    [-3.4, -17, 2, 3.4],
    [4, 40, 4, 1.7, 0.45],
    [18, 46, 3.8, 1.1],
    [12, 7, 3, 1.7, -0.3],
    [-28, -55, 1.7, 3]
  ],
  trincee: [
    [-1.2, 63, 1.05, 3.4],
    [1.3, -56, 0.86, 4.3],
    [13, 80, 2.8, 1.1],
    [-5, -79, 3, 1.3],
    [1.3, 82, 1.8, 3.9],
    [-21, 39.6, 2.1, 0.57],
    [23, -39.55, 3, 0.65]
  ],
  maran: [
    [-13, 69, 2.9, 1.5],
    [21, 1, 3, 1.6, 0.2],
    [3, 12, 1.2, 3.8],
    [34, 42, 2.6, 1.4],
    [-32, -48, 3.4, 1.6],
    [-6, -55, 1.2, 3.4]
  ],
  sagre: []
}

// The worn road continues through all three rampart gates at Osoppo.
/** Decorative rails, besides the cjar's: inside the galarie, under the hopper, towards the shaft and the washery. */
export const SIDINGS: readonly Trail[] = [
  [
    [-27, -64],
    [-27, -70],
    [-16, -70],
    [-16, -82],
    [-12, -82],
    [-5, -82]
  ],
  [
    [-27, -70],
    [-38, -70],
    [-38, -92],
    [-16, -92],
    [-16, -82]
  ],
  [
    [-27, -50],
    [-34, -44],
    [-34, -36]
  ],
  [
    [0, -14],
    [10, -2]
  ],
  [
    [0, 46],
    [18, 49],
    [30, 49]
  ]
]

const militaryRoad: Trail[] = [
  [
    [0, -50],
    [0, -34],
    [2, -19],
    [0, -4],
    [-1, 13],
    [0, 33],
    [0, 50]
  ],
  [
    [-25, -48],
    [-25, -35],
    [-19, -27],
    [-9, -23],
    [2, -19],
    [11, -24],
    [25, -35],
    [25, -48]
  ],
  [
    [-25, 48],
    [-25, 34],
    [-17, 23],
    [-9, 16],
    [-1, 13],
    [14, 20],
    [25, 34],
    [25, 48]
  ],
  [
    [-16, 0],
    [-10, 1],
    [0, -4],
    [14, -1],
    [26, 1]
  ]
]

export function trails(id: MapId): readonly Trail[] {
  if (id === "maran") return PATHS
  if (id === "osoppo") return militaryRoad
  return []
}

export function byTrail(id: MapId, x: number, z: number) {
  for (const path of trails(id)) {
    for (let i = 1; i < path.length; i++) {
      const [a, b] = path[i - 1],
        [c, d] = path[i],
        u = c - a,
        v = d - b
      const t = THREE.MathUtils.clamp(((x - a) * u + (z - b) * v) / (u * u + v * v), 0, 1)
      if (Math.hypot(x - a - u * t, z - b - v * t) < (id === "maran" ? 0.93 : 1.55)) return true
    }
  }
  return false
}

export const craters = (() => {
  const r = rng(1917)
  const sites: { x: number; z: number; radius: number }[] = []
  for (let i = 0; i < 36; i++) {
    const x = -40 + r() * 80,
      z = -33 + r() * 66,
      radius = 1.1 + r() * 2.2
    if (CUTS.some(([x0, z0, x1, z1]) => x > x0 - radius - 1 && x < x1 + radius + 1 && z > z0 - radius - 1 && z < z1 + radius + 1)) continue
    if (Math.abs(x) < 2 || sites.some((p) => Math.hypot(p.x - x, p.z - z) < p.radius + radius)) continue
    sites.push({ x, z, radius })
  }
  return sites
})()

// R holds wet hollows, G the local surface mask, B the building heights used for reflections.
export function streetMap(map: MapDef) {
  const { minX, minZ, maxX, maxZ } = map.bounds
  const c = document.createElement("canvas")
  const scale = Math.min(7, 2048 / Math.max(maxX - minX, maxZ - minZ))
  c.width = (maxX - minX) * scale
  c.height = (maxZ - minZ) * scale
  const g = c.getContext("2d")!
  g.fillStyle = "black"
  g.fillRect(0, 0, c.width, c.height)
  g.scale(scale, scale)
  g.translate(-minX, -minZ)
  g.globalCompositeOperation = "lighten"
  for (const { min, max, look } of map.blocks) {
    if (look !== "muro" || map.id === "predil") continue
    g.fillStyle = "rgb(0,0," + Math.round((max[1] * 255) / 32) + ")"
    g.fillRect(min[0], min[2], max[0] - min[0], max[2] - min[2])
  }
  const pool = (x: number, z: number, w: number, d: number, angle = 0, shade = false) => {
    g.save()
    g.translate(x, z)
    g.rotate(angle)
    g.scale(w, d)
    const gradient = g.createRadialGradient(0, 0, 0, 0, 0, 1)
    gradient.addColorStop(0, shade ? "#00ff00" : "#ff0000")
    gradient.addColorStop(0.4, shade ? "#00b000" : "#cd0000")
    gradient.addColorStop(1, "black")
    g.fillStyle = gradient
    g.fillRect(-1, -1, 2, 2)
    g.restore()
  }
  if (map.id === "glemone") for (const [x, , z] of LINDENS) pool(x, z, 1.97, 1.97, 0, true)

  for (const [x, z, w, d, a] of runoff[map.id]) pool(x, z, w, d, a)
  const line = (path: Trail, width: number) => {
    g.beginPath()
    for (const [x, z] of path) g.lineTo(x, z)
    g.lineCap = g.lineJoin = "round"
    for (const [size, tint] of [
      [1.48, "#003300"],
      [1.2, "#008800"],
      [1, "#00ce00"],
      [0.71, "#00ff00"]
    ] as const) {
      g.strokeStyle = tint
      g.lineWidth = width * size
      g.stroke()
    }
  }
  for (const path of trails(map.id)) line(path, map.id === "maran" ? 1.85 : 3.1)
  if (map.id === "predil") {
    line(
      map.track.map((p) => [p[0], p[2]]),
      2.6
    )
    for (const siding of SIDINGS) line(siding, 1.9)
    // The third channel is unused for reflections here. Use it to mask
    // snowfall under the mountain and inside the covered rail sheds.
    g.fillStyle = "#0000ff"
    for (const b of [MONT, ...LAVERIE]) g.fillRect(b.minX, b.minZ, b.maxX - b.minX, b.maxZ - b.minZ)
  }
  if (map.id === "trincee")
    for (const { x, z, radius } of craters) {
      pool(x, z, radius * 1.35, radius * 1.35, 0, true)
      if (radius > 2.45) pool(x, z, radius * 0.76, radius * 0.6)
    }
  const texture = new THREE.CanvasTexture(c)
  texture.flipY = false
  return texture
}
