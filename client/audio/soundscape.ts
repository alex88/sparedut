import type { MapDef } from "../../shared/map.ts"
import type { PhysicsWorld } from "../../shared/physics.ts"
import { BOARDWALKS, WATER } from "../../shared/maps/maran.ts"
import { LINDENS } from "../../shared/maps/glemone.ts"
import { LAVERIE, MONT } from "../../shared/maps/predil.ts"
import type { P3 } from "../contracts.ts"
import type { Surface } from "../effects/surfaces.ts"
import { byTrail, SIDINGS } from "../world/ground-weather.ts"
import type { Scan } from "../world/ground.ts"

export type Footing = "stone" | "wood" | "metal" | "gravel" | "grass" | "mud" | "water" | "snow"

function nearSegment(x: number, z: number, a: number, b: number, c: number, d: number, width: number) {
  const u = a - c,
    v = b - d
  const t = Math.max(0, Math.min(1, ((x - c) * u + (z - d) * v) / (u * u + v * v || 1)))
  return Math.hypot(x - c - u * t, z - d - v * t) < width
}

export function footing(map: MapDef, [x, y, z]: P3, surface?: Surface, scan?: Scan): Footing {
  if (map.id === "maran") {
    if (y < WATER) return "water"
    // The seams between the individually modelled planks are narrower than a boot.
    if (y < 0.16 && BOARDWALKS.some((w) => x >= w.minX && x <= w.maxX && z >= w.minZ && z <= w.maxZ)) return "wood"
  }
  if (surface === "metal" || surface === "wood") return surface
  if (scan === "prato" && byTrail(map.id, x, z)) return map.id === "maran" ? "mud" : "gravel"
  if (surface === "fibre" || scan === "prato") return "grass"
  if (scan === "limo" || scan === "fango") return "mud"
  if (map.id === "predil" && scan === "ghiaia") {
    const covered = [MONT, ...LAVERIE].some((b) => x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ)
    if (!covered) {
      const rail = map.track.some(([a, , b], i) => {
        if (!i) return false
        const [c, , d] = map.track[i - 1]
        return nearSegment(x, z, a, b, c, d, 1.3)
      })
      if (rail) return "gravel"
      for (const siding of SIDINGS) {
        for (let i = 1; i < siding.length; i++) {
          const [a, b] = siding[i],
            [c, d] = siding[i - 1]
          if (nearSegment(x, z, a, b, c, d, 0.95)) return "gravel"
        }
      }
      return "snow"
    }
  }
  if (scan === "neve") return "snow"
  if (surface === "soil" || scan === "sentiero" || scan === "ghiaia") return "gravel"
  return "stone"
}

/** Throttled probes of the actual collision scene include open doors, the
 * vaulted churches and the covered galleries. A narrow street stays open. */
export function roomProfile([x, y, z]: P3, ray: PhysicsWorld["raycast"]) {
  const origin = { x, y, z }
  const ceiling = ray(origin, { x: 0, y: 1, z: 0 }, 26)
  let walls = 0, span = ceiling?.dist ?? 18
  for (const [dx, dz] of [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1]
  ]) {
    const hit = ray(origin, { x: dx, y: 0, z: dz }, 18)
    span += hit?.dist ?? 18
    if (hit) walls += 1 - (0.5 * hit.dist) / 18
  }
  const enclosed = ceiling ? Math.min(1, 0.41 + walls * 0.14 + Math.min(0.13, ceiling.dist * 0.012)) : walls * 0.047
  return { enclosed, reflection: Math.max(.008, 2 * span / 5 / 343) }
}

export function enclosure(at: P3, ray: PhysicsWorld["raycast"]) {
  return roomProfile(at, ray).enclosed
}

/** Travel time and air absorption belong to the source, independent of the
 * listener's room. Preserve the immediate attack of the local weapon. */
export function propagation(metres: number) {
  const distance = Math.max(0, metres)
  return {
    delay: distance / 343,
    cutoff: 920 + 14500 / (1 + (distance / 38) ** 2),
    echo: Math.min(0.37, 0.075 + distance * 0.0021)
  }
}

export type Ambience = "wind" | "fountain" | "waves" | "insects" | "stove" | "drips"
export interface Emitter {
  kind: Ambience
  at: P3
  gain: number
  radius: number
}

/** Local emitters only. No loop follows the listener around the map. */
export function emitters(map: MapDef) {
  const sources: Emitter[] = []
  const add = (kind: Ambience, at: P3, gain: number, radius: number) => sources.push({ kind, at, gain, radius })
  for (const b of map.blocks) {
    if (b.look === "fontana") add("fountain", [(b.min[0] + b.max[0]) / 2, b.max[1], (b.min[2] + b.max[2]) / 2], 0.19, 5)
  }
  switch (map.id) {
    case "glemone":
      for (const i of [1, 4, 9]) {
        const [x, y, z] = LINDENS[i]
        add("wind", [x, y + 4, z], 0.085, 12)
      }
      break
    case "maran":
      add("waves", [-15, 0.1, 0], 0.17, 20)
      add("waves", [15, 0.1, 50], 0.17, 19)
      add("waves", [-15, 0.1, -38], 0.16, 18)
      add("insects", [32, 1, -17], 0.076, 12)
      break
    case "predil":
      add("drips", [(MONT.minX + MONT.maxX) / 2, MONT.ceiling - 0.3, -70], 0.15, 10)
      add("wind", [18, 11, -20], 0.14, 25)
      add("wind", [-24, 6, 69], 0.13, 22)
      break
    case "trincee":
      add("stove", [-4.6, 0.7, 94], 0.16, 5)
      add("wind", [23, 6, 31], 0.18, 26)
      add("wind", [-23, 6, -36], 0.17, 26)
      break
    case "sagre":
      for (const x of [-109, 1, 105, 167]) add("insects", [x, 2, x < 0 ? 17 : -16], 0.068, 16)
      add("wind", [48, 6, 22], 0.083, 25)
      break
    case "venzone":
      add("wind", [33, 10, -61], 0.107, 19)
      add("insects", [-37, 1, 39], 0.062, 17)
      break
    case "osoppo":
      add("wind", [-31, 11, -49], 0.16, 25)
      add("wind", [29, 11, 45], 0.15, 24)
      break
  }
  return sources
}
