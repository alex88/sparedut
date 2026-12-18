import * as THREE from "three"
import type { Building } from "../../shared/map.ts"
import { furnish } from "./interior.ts"
import { elevation } from "./masonry.ts"
import { boxAt, orient, quad, tri, type V } from "./geo.ts"
import type { SceneryKit, K } from "./scenery.ts"

type Style = "barracks" | "hut" | "washery" | "hoist" | "warehouse"
const frame = "#443e38",
  rust = "#96573a",
  sill = "#c8bfaa",
  timber = "#966d46"

/** The saw teeth run across the valley. The tall north lights stand
 * vertically between sloping corrugated sheets. */
function northLights({ B, C }: SceneryKit, min: V, max: V) {
  const [x0, , z0] = min,
    [x1, y, z1] = max
  const n = Math.round((z1 - z0) / 8)
  const bay = (z1 - z0) / n
  for (let i = 0; i < n; i++) {
    const a = z0 + bay * i,
      b = a + bay
    const h = y + 2.25
    const vertices = [x0 - 0.24, x1 + 0.24]
    for (const x of [x0, x1]) {
      B.add("mattoni", orient(tri([x, y, a], [x, h, a], [x, y, b]), [x === x0 ? -1 : 1, 0, 0]), C("#ac7965"))
    }
    const [l, r] = vertices
    B.add("lamiera", quad([l, h, a], [l, y, b], [r, y, b], [r, h, a], bay / 3, (r - l) / 3), C("#9c8979"))
    B.add("vetro", quad([l, y, a], [l, h, a], [r, h, a], [r, y, a]), C("#d5e9fb"))
    const f = elevation({ B, C }, [r, y, a], [0, 0, -1])
    for (const j of [0, 1.08, 2.25]) f.block("ferro", frame, (r - l) / 2, j, 0.015, r - l, 0.095, 0.15)
    for (let j = 0; j <= 16; j++) {
      const x = ((r - l) * j) / 16
      f.block("ferro", rust, x, 1.12, 0.025, 0.089, 2.29, 0.17)
      if (j % 2 === 0) f.rod([x, 2.28, 0], [x, 0.03, -bay], 0.07, "ferro", frame, 5)
    }
  }
}

/** Build the solid around the openings, leaving a deep reveal at each pane.
 * No windows, doors or brickwork extend into the open gallery below the slab. */
export function workyard(kit: SceneryKit, min: V, max: V, style: Style, building?: Building) {
  const { B, C } = kit
  const [x0, y0, z0] = min,
    [x1, y1, z1] = max
  const h = y1 - y0,
    w = x1 - x0,
    d = z1 - z0
  const hut = style === "hut",
    yard = style === "washery",
    barracks = style === "barracks"
  const mill = yard || style === "hoist"
  const mat: K = hut ? "legno" : barracks ? "intonaco" : "mattoni"
  const tint = hut ? "#897154" : barracks ? "#d1ac76" : "#bf846e"
  const floors = hut || style === "hoist" ? 1 : yard ? 2 : 3
  const band = h / floors
  const sides: [V, V, number][] = [
    [[x0, y0, z1], [0, 0, 1], w],
    [[x1, y0, z0], [0, 0, -1], w],
    [[x1, y0, z1], [1, 0, 0], d],
    [[x0, y0, z0], [-1, 0, 0], d]
  ]
  const room = building?.room
  if (building && room) furnish(B, building, room, kit.root)
  for (const [origin, normal, len] of sides) {
    if (building?.cabin && normal[0]) continue
    if (room && normal[0] === (room.side === "east" ? 1 : -1)) continue
    const { block, rod, add, arch, gate, lantern } = elevation(kit, origin, normal)
    const entrance = !building?.cabin && !yard && (hut ? normal[2] * z0 < 0 : normal[0] * x0 < 0 || normal[2] * z0 < 0 || (style === "hoist" && normal[2] === 1))
    let count = Math.max(1, Math.round(len / (yard ? 4.8 : 3.1)))
    if (entrance && count % 2 === 0) count++
    const span = len / count
    const trim: K = hut ? "legno" : mill ? "ferro" : "pietraChiara"
    const edge = hut ? "#b9986d" : mill ? "#705449" : sill
    for (let i = 0; i < count; i++) {
      const left = i * span,
        mid = left + span / 2
      for (let j = 0; j < floors; j++) {
        const entry = entrance && i === (count - 1) / 2 && j === 0
        const base = j * band
        const bottom = entry ? 0.04 : hut ? 0.98 : base + band * (mill ? 0.14 : 0.24)
        const top = entry ? Math.min(3.2, band * 0.79) : base + band * (hut ? 0.62 : mill ? 0.83 : 0.79)
        const width = entry ? Math.min(2.84, span * 0.74) : span * (mill ? 0.78 : hut ? 0.42 : 0.43)
        const height = top - bottom,
          center = (top + bottom) / 2
        // Four strips meet exactly at the edges of each aperture.
        const pier = (span - width) / 2
        for (const s of [-1, 1]) {
          const x = mid + (s * (width + pier)) / 2
          block(mat, tint, x, base + band / 2, -0.18, pier, band, 0.36)
          block(trim, edge, mid + s * (width / 2 + 0.054), center, 0.044, 0.116, height + 0.046, 0.131)
        }
        block(mat, tint, mid, (base + bottom) / 2, -0.18, width, bottom - base, 0.36)
        block(mat, tint, mid, (top + base + band) / 2, -0.18, width, base + band - top, 0.36)
        block(trim, edge, mid, bottom - 0.053, 0.025, width + 0.42, 0.13, 0.34)
        block(trim, edge, mid, top + 0.083, 0.026, width + 0.34, 0.152, 0.25)
        if (entry) {
          gate(mid, bottom, -0.22, width, height, hut ? "#6a5544" : "#4d5e50")
          lantern(mid + width / 2 + 0.32, top - 0.24)
          if (!hut) {
            for (let s = -1; s <= 1; s += 2) rod([mid + s * width * 0.51, top + 0.24, 0.95], [mid + s * width * 0.51, top - 0.27, 0.01], 0.035)
            add("lamiera", new THREE.BoxGeometry(width + 0.74, 0.093, 1.1).rotateX(0.18).translate(mid, top + 0.31, 0.42), "#8c796a")
          }
        } else {
          block("vetro", "#bac9cc", mid, center, -0.21, width, height, 0.07)
          const nx = mill ? 6 : 2,
            ny = mill ? 5 : 3
          for (let a = 1; a < nx; a++) block("ferro", frame, mid + width * (a / nx - 0.5), center, -0.106, a === nx / 2 ? 0.07 : 0.038, height, 0.124)
          for (let a = 1; a < ny; a++) block("ferro", frame, mid, bottom + (height * a) / ny, -0.101, width, 0.045, 0.086)
          if (barracks) {
            arch(mid, top + 0.17, 0.13, width * 0.51, 0.147, 0, 7)
            for (const s of [-1, 1]) {
              const x = mid + s * width * 0.79
              block("legno", "#566151", x, center, 0.081, width * 0.43, height, 0.094)
              for (let a = 0; a < 8; a++) block("legno", "#6a7762", x, bottom + (height * (a + 0.5)) / 8, 0.15, width * 0.37, 0.092, 0.055)
            }
          }
        }
      }
      if (i) block(mill ? "mattoni" : trim, mill ? "#9d6652" : edge, left, h * 0.49, 0.048, mill ? 0.32 : 0.139, h * 0.98, 0.161)
    }
    for (let j = 1; j <= floors; j++) {
      block(trim, edge, len / 2, band * j - 0.19, 0.041, len + 0.21, 0.16, 0.29)
      block(trim, edge, len / 2, band * j - 0.306, 0.011, len + 0.17, 0.062, 0.174)
    }
    for (const x of [0.2, len - 0.2]) {
      rod([x, 0.11, 0.21], [x, h, 0.21], 0.069, "ferro", "#64534a")
      for (let y = 0.4; y < h; y += 1.75) rod([x, y, 0.21], [x, y + 0.093, 0.21], 0.094, "ferro", rust)
    }
    for (let i = 0; i < Math.floor(len / 0.55); i++) block(hut ? "legno" : trim, edge, (i + 0.5) * 0.55, h - 0.19, 0.203, 0.115, 0.15, 0.41)
    if (barracks)
      for (const x of [0.22, len - 0.22])
        for (let i = 0; i < 22; i++) block("pietraChiara", i % 2 ? sill : "#a69884", x, ((i + 0.5) * h) / 22, 0.082, i % 2 ? 0.54 : 0.77, h / 22 - 0.022, 0.21)
    if (hut) {
      for (const x of [0.14, len - 0.14]) block("legno", timber, x, h / 2, 0.161, 0.23, h, 0.19)
      for (let i = 0; i < 4; i++) block("legno", i % 2 ? "#61503b" : timber, len / 2, 0.083 + i * 0.178, 0.105, len + 0.08, 0.163, 0.16)
    }
  }
  if (yard) northLights(kit, min, max)
  else if (style !== "hoist") kit.roof(x0, z0, x1, z1, y1, C(tint), hut ? 1.14 : 3.17, mat)
  else B.add("lamiera", boxAt([x0 - 0.15, y1 - 0.14, z0 - 0.15], [x1 + 0.15, y1 + 0.05, z1 + 0.15]), C("#7e736d"))
}
