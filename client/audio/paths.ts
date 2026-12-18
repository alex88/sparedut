import { roomPlan } from "../../shared/interior.ts"
import type { MapDef } from "../../shared/map.ts"
import type { PhysicsWorld } from "../../shared/physics.ts"
import type { P3 } from "../contracts.ts"

export type Trace = PhysicsWorld["raycast"]
const distance = (a: P3, b: P3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])

/** Openings under lintels in the collision data, including the three portals
 * of the Duomo. Breakable doors and panels are checked live by the rays. */
export function openings(map: MapDef): P3[] {
  const points: P3[] = []
  for (const { min, max } of [...map.doors.filter(d => !d.furniture), ...map.panels ?? []])
    points.push([(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2])
  for (const building of map.buildings) {
    if (!building.room) continue
    const plan = roomPlan(building)
    points.push(plan.at(.24, 1.4, 0), plan.at(.24, plan.stair.y1 - building.min[1] + 1.4, 0))
  }
  for (const { min, max, look } of map.blocks) {
    if (look !== "muro") continue
    const width = max[0] - min[0], depth = max[2] - min[2]
    const axis = width > depth ? 0 : 2
    const thin = axis === 0 ? 2 : 0
    if (Math.min(width, depth) > 2 || Math.max(width, depth) > 9) continue
    const jamb = map.blocks.find(b => b.max[axis] === min[axis] && b.min[thin] === min[thin] &&
      b.max[thin] === max[thin] && b.max[1] >= min[1] && b.min[1] + 1.8 <= min[1] && min[1] - b.min[1] < 8)
    if (jamb) points.push([(min[0] + max[0]) / 2, jamb.min[1] + 1.4, (min[2] + max[2]) / 2])
  }
  return points
}

function clear(a: P3, b: P3, trace: Trace, d = distance(a, b)) {
  if (d < .16) return true
  const [x, y, z] = a
  return !trace({ x, y, z }, { x: (b[0] - x) / d, y: (b[1] - y) / d, z: (b[2] - z) / d }, d - .08)
}

/** A single bend through an opening. Reposition the apparent source on
 * the same bearing but keep path length for attenuation and travel time. */
export function soundPath(ear: P3, at: P3, portals: readonly P3[], trace?: Trace) {
  const direct = distance(ear, at)
  if (!trace || clear(ear, at, trace, direct)) return { at, distance: direct, gain: 1, cutoff: Infinity }
  let best = direct + 16
  let via: P3 | undefined
  let probes = 0
  for (const p of portals) {
    const near = distance(ear, p), far = distance(p, at)
    if (near + far >= best || Math.min(near, far) > 25 || near < .15) continue
    if (++probes > 5) break
    if (!clear(ear, p, trace, near) || !clear(at, p, trace, far)) continue
    best = near + far
    via = [ear[0] + (p[0] - ear[0]) * best / near, ear[1] + (p[1] - ear[1]) * best / near, ear[2] + (p[2] - ear[2]) * best / near]
  }
  return via ? { at: via, distance: best, gain: .74, cutoff: 5600 } : { at, distance: direct, gain: .33, cutoff: 920 }
}

/** Only one near miss per trigger pull. The segment ends at the actual
 * impact, so a bullet stopped before the listener never flies past. */
export function flyby(ear: P3, from: P3, ends: readonly P3[], trace?: Trace) {
  let closest = 3.2
  let pass: { at: P3; delay: number; gain: number } | undefined
  for (const end of ends) {
    const x = end[0] - from[0], y = end[1] - from[1], z = end[2] - from[2]
    const length = Math.hypot(x, y, z)
    if (length < 4) continue
    const t = ((ear[0] - from[0]) * x + (ear[1] - from[1]) * y + (ear[2] - from[2]) * z) / (length * length)
    if (t * length < 3 || (1 - t) * length < .35) continue
    const at: P3 = [from[0] + t * x, from[1] + t * y, from[2] + t * z]
    const d = distance(ear, at)
    if (d >= closest || (trace && !clear(ear, at, trace, d))) continue
    closest = d
    pass = { at, delay: t * length / 790 + d / 343, gain: .58 * (1 - d / 3.2) }
  }
  return pass
}

export function blastShock(distance: number, transmission: number) {
  return Math.max(0, 1 - distance / 14) * transmission
}
