import type { Team, V3 } from "../shared/map.ts"
import type { PhysicsWorld } from "../shared/physics.ts"
import { allied } from "../shared/sim/rules.ts"
import type { PlayerView, WorldView } from "../shared/sim/view.ts"
import { nearestNode, type NavGraph } from "./nav.ts"

export type Contact = { at: V3; until: number }
type Report = Contact & { observer: string; origin: V3; flanks: Map<string, Move> }
export type Move = "cover" | "left" | "right"

/** Shared only by the bots in one room. No live enemy references or
 * cross-team knowledge. A spotter holds the angle and others go wide. */
export class Squad {
  private calls = new Map<Team, Report>()
  private noise: { origin: V3; team: Team; until: number; shooter: string }[] = []

  clear() {
    this.calls.clear()
    this.noise.length = 0
  }

  spot(me: PlayerView, enemy: PlayerView, tick: number) {
    const old = this.calls.get(me.team)
    if (old && old.until > tick && old.observer !== me.session) return
    const { x, y, z } = enemy.body
    const flanks = old && old.until > tick ? old.flanks : new Map<string, Move>()
    this.calls.set(me.team, { observer: me.session, at: [x, y, z], origin: [me.body.x, me.body.y, me.body.z], until: tick + 100, flanks })
  }

  flank(call: Report, me: PlayerView): Move {
    const assigned = call.flanks.get(me.session)
    if (assigned) return assigned
    const side = call.flanks.size % 2 ? "right" : "left"
    call.flanks.set(me.session, side)
    return side
  }

  call(world: WorldView, me: PlayerView) {
    const call = this.calls.get(me.team)
    if (!call || call.until <= world.tick || call.observer === me.session || !allied(world.rules, me.team, me.team)) return
    if (Math.hypot(me.body.x - call.origin[0], me.body.z - call.origin[2]) < 32) return call
  }

  gunshot(shooter: PlayerView, origin: V3, tick: number) {
    // One position per shooter. Hearing gives an area, never a firing target.
    let existing = this.noise.findIndex(n => n.shooter === shooter.session)
    if (existing < 0) existing = this.noise.findIndex(n => n.until <= tick)
    this.noise[existing < 0 ? this.noise.length : existing] = { shooter: shooter.session, team: shooter.team, origin, until: tick + 132 }
  }

  heard(world: WorldView, me: PlayerView): Contact | undefined {
    let closest = 40
    let report: Contact | undefined
    for (const n of this.noise) {
      if (n.until <= world.tick || n.shooter === me.session || allied(world.rules, me.team, n.team)) continue
      const [x,y,z] = n.origin
      const d = Math.hypot(me.body.x-x, me.body.y-y, me.body.z-z)
      if (d >= closest) continue
      closest = d
      report = { at: [Math.round(x/4)*4,y,Math.round(z/4)*4], until: n.until }
    }
    return report
  }
}

/** Search only walkable neighbours, with a bounded number of sight checks.
 * A cover position hides a crouching body. A flank needs a new firing angle. */
export function manoeuvre(graph: NavGraph, visible: PhysicsWorld["lineOfSight"], body: PlayerView["body"], threat: V3, move: Move): V3 | null {
  const start = nearestNode(graph, body)
  const [x,y,z] = threat
  const dx = x-body.x, dz = z-body.z, distance = Math.hypot(dx,dz) || 1
  const candidates = new Set(graph.edges[start])
  for (const i of graph.edges[start]) {
    if (candidates.size >= 24) break
    for (const j of graph.edges[i]) candidates.add(j)
  }
  let best: V3 | null = null, score = -Infinity, probes = 0
  for (const i of candidates) {
    const p = graph.points[i]
    const ox = p[0]-body.x, oz = p[2]-body.z
    const travel = Math.hypot(ox,oz)
    if (travel < 2 || travel > 19 || Math.abs(p[1]-body.y) > 3.8) continue
    const forward = (ox*dx+oz*dz)/distance
    const side = (oz*dx-ox*dz)/distance * (move === "left" ? -1 : 1)
    if (move === "cover" ? forward > 2.5 : side < 3 || forward < -3) continue
    const rank = move === "cover" ? -travel - .42*forward : side + .7*forward - .32*travel
    if (rank <= score) continue
    if (++probes > 12) break
    const exposed = visible({ x, y: y+1.4, z }, { x:p[0], y:p[1]+(move === "cover" ? .85 : 1.4), z:p[2] })
    if (exposed === (move === "cover")) continue
    best = p
    score = rank
  }
  return best
}
