import * as THREE from "three"
import { roomPlan } from "../../shared/interior.ts"
import type { MapDef } from "../../shared/map.ts"
import type { P3, WorldFrame } from "../contracts.ts"
import type { Strike } from "../effects/surfaces.ts"
import { Baker } from "../models/kit.ts"
import { WIND } from "./wind.ts"

type Trace = NonNullable<WorldFrame["trace"]>
type Scatter = (p: THREE.Vector3, normal: THREE.Vector3, count: number, tint: string) => void
const terracotta = "#a54c30"
const gold = "#f3b84e",
  iron = "#322e28"
function crock() {
  const profile = [
    [0, -0.157],
    [0.089, -0.157],
    [0.12, -0.115],
    [0.15, -0.005],
    [0.128, 0.074],
    [0.099, 0.104],
    [0.105, 0.13],
    [0.12, 0.135],
    [0.12, 0.154],
    [0.09, 0.154],
    [0.084, 0.111],
    [0.13, 0],
    [0.077, -0.13],
    [0, -0.13]
  ]
  const jug = new Baker().add(
    new THREE.LatheGeometry(
      profile.map(([r, y]) => new THREE.Vector2(r, y)),
      16
    ),
    terracotta
  )
  for (const y of [0.026, 0.044])
    jug.add(new THREE.TorusGeometry(0.144 - (y - 0.026) * 0.27, 0.005, 5, 16), "#eed8aa", 0, y, 0, Math.PI / 2)
  return jug.build()
}

function shopSign() {
  const sign = new Baker()
  for (const x of [-0.32, 0.32]) {
    for (let i = 0; i < 5; i++)
      sign.add(new THREE.TorusGeometry(0.031, 0.006, 5, 8), iron, x, -0.036 - i * 0.051, 0, 0, ((i % 2) * Math.PI) / 2)
  }
  sign.add(new THREE.BoxGeometry(1.02, 0.58, 0.066), "#714029", 0, -0.53)
  sign.add(new THREE.BoxGeometry(0.94, 0.5, 0.078), gold, 0, -0.53)
  sign.add(new THREE.BoxGeometry(0.91, 0.47, 0.084), "#1d4b4c", 0, -0.53)
  for (const side of [-1, 1]) {
    sign.add(new THREE.CylinderGeometry(0.082, 0.082, 0.021, 16), gold, 0, -0.53, side * 0.046, Math.PI / 2)
    for (let i = 0; i < 12; i++) {
      const a = (i * Math.PI) / 6
      sign.add(
        new THREE.BoxGeometry(0.024, 0.068, 0.015),
        gold,
        0.153 * Math.sin(a),
        -0.53 + 0.153 * Math.cos(a),
        side * 0.046,
        0,
        0,
        -a
      )
    }
    for (const x of [-0.32, 0.32]) sign.add(new THREE.BoxGeometry(0.079, 0.079, 0.011), gold, x, -0.53, 0.046 * side, 0, 0, 0.785)
  }
  return sign.build()
}

/** Light props react to the same shot segment as the decals. They never
 * stop a bullet, change navigation, or give one client extra cover. */
export function streetLife(root: THREE.Group, map: MapDef, ground: (x: number, z: number) => number, scatter: Scatter) {
  const material = new THREE.MeshLambertMaterial({ vertexColors: true })
  const delta = new THREE.Vector3(),
    normal = new THREE.Vector3(),
    scratch = new THREE.Vector3()
  const matrix = new THREE.Matrix4()
  const pots: { start: THREE.Vector3; p: THREE.Vector3; v: THREE.Vector3; spin: number; broken: boolean }[] = []
  // Use walkable positions, offset towards the verge and clear of doorways.
  for (const [i, [x, y, z]] of map.navPoints.entries()) {
    if (pots.length >= 18) break
    const x1 = x + Math.sin(2.4 * i) * 1.45,
      z1 = z + Math.cos(2.4 * i) * 1.45,
      h = ground(x1, z1)
    if (Math.abs(h - y) > 0.18 || pots.some((o) => (o.p.x - x1) ** 2 + (o.p.z - z1) ** 2 < 81)) continue
    if (
      map.blocks.some(
        (b) =>
          b.look !== "terreno" &&
          h + 0.35 > b.min[1] &&
          h < b.max[1] &&
          x1 > b.min[0] - 0.24 &&
          x1 < b.max[0] + 0.24 &&
          z1 > b.min[2] - 0.24 &&
          z1 < b.max[2] + 0.24
      )
    )
      continue
    const p = new THREE.Vector3(x1, h + 0.157, z1)
    pots.push({ start: p.clone(), p, v: new THREE.Vector3(), spin: 0, broken: false })
  }
  const jars = new THREE.InstancedMesh(crock(), material, pots.length)
  jars.name = "street-pottery"
  jars.frustumCulled = false
  const signs = map.buildings
    .filter((b) => b.room && map.id !== "osoppo")
    .map((b) => ({
      across: b.room?.side === "north" || b.room?.side === "south",
      pivot: new THREE.Vector3(...roomPlan(b).at(-0.78, 3.17, 2.95)),
      angle: 0,
      speed: 0
    }))
  const brackets = new Baker()
  const boards = new THREE.InstancedMesh(shopSign(), material, signs.length)
  boards.name = "shop-signs"
  boards.frustumCulled = false
  for (const { pivot: p, across } of signs) {
    const yaw = across ? Math.PI / 2 : 0
    brackets.add(new THREE.BoxGeometry(1.62, 0.052, 0.059), iron, p.x, p.y, p.z, 0, yaw)
    brackets.add(new THREE.BoxGeometry(1.59, 0.015, 0.066), gold, p.x, p.y + 0.02, p.z, 0, yaw)
  }
  if (signs.length) root.add(new THREE.Mesh(brackets.build(), material))
  root.add(jars, boards)
  const turn = new THREE.Matrix4().makeRotationY(Math.PI / 2)
  const line = new THREE.Line3()
  const inverse = new THREE.Matrix4(),
    ray = new THREE.Ray()
  const box = new THREE.Box3(new THREE.Vector3(-0.51, -0.82, -0.045), new THREE.Vector3(0.51, -0.24, 0.045))
  function breakPot(o: (typeof pots)[number]) {
    o.broken = true
    scatter(o.p, normal.set(0, 0.62, 0), 12, terracotta)
  }
  function shot(from: P3, to: P3): Strike | null {
    line.start.fromArray(from)
    line.end.fromArray(to)
    const direction = line.delta(delta).normalize()
    if (!direction.lengthSq()) return null
    let near = line.distance() + 0.04,
      hit: Strike | null = null
    for (const pot of pots) {
      if (pot.broken || line.closestPointToPoint(pot.p, true, scratch).distanceToSquared(pot.p) > 0.0225) continue
      const dist = scratch.distanceTo(line.start)
      if (dist < near) {
        near = dist
        hit = {
          point: scratch.clone(),
          direction: direction.clone(),
          normal: direction.clone().negate(),
          surface: "brick",
          scale: 0.74
        }
      }
      breakPot(pot)
    }
    for (const [i, sign] of signs.entries()) {
      boards.getMatrixAt(i, inverse)
      ray.set(line.start, direction).applyMatrix4(inverse.invert())
      if (!ray.intersectBox(box, scratch)) continue
      const distance = scratch.distanceTo(ray.origin)
      if (distance > line.distance() + 0.04) continue
      sign.speed -= 4 * ray.direction.z
      if (distance < near) {
        near = distance
        hit = {
          point: line.start.clone().addScaledVector(direction, distance),
          direction: direction.clone(),
          normal: new THREE.Vector3(0, 0, -Math.sign(direction.z)),
          surface: "wood",
          scale: 0.7
        }
      }
    }
    return hit
  }
  function blast(at: P3, radius: number, trace: Trace) {
    const centre = scratch.fromArray(at)
    function strength(p: THREE.Vector3) {
      const dist = delta.subVectors(p, centre).length()
      if (dist >= radius) return 0
      const wall = dist > 0.01 && trace(centre, delta.normalize(), dist)
      return wall && wall.dist < dist - 0.1 ? 0 : 1 - dist / radius
    }
    for (const s of signs) s.speed += strength(normal.copy(s.pivot).setY(s.pivot.y - 0.53)) * 9 * (at[2] > s.pivot.z ? 1 : -1)
    for (const pot of pots) {
      if (pot.broken) continue
      const f = strength(pot.p)
      if (f > 0.57) breakPot(pot)
      else if (f > 0) {
        pot.v.addScaledVector(delta, 8 * f)
        pot.v.y = 5 * f
      }
    }
  }
  function update(dt: number, t: number, walkers: WorldFrame["walkers"] = [], trace?: Trace) {
    const steps = Math.max(1, Math.ceil(Math.min(dt, 0.1) * 90)),
      h = Math.min(0.1, dt) / steps
    for (const [i, s] of signs.entries()) {
      for (let j = 0; j < steps; j++) {
        const wind = WIND[map.id][1] * Math.sin(t * 1.72 + i) * 0.94
        s.speed += (wind - 16 * Math.sin(s.angle) - 1.9 * s.speed) * h
        s.angle = THREE.MathUtils.clamp(s.angle + h * s.speed, -1.16, 1.16)
      }
      matrix.makeRotationX(s.angle)
      if (s.across) matrix.premultiply(turn)
      boards.setMatrixAt(i, matrix.setPosition(s.pivot))
    }
    boards.instanceMatrix.needsUpdate = true
    jars.count = 0
    for (const pot of pots) {
      if (pot.broken) continue
      const { p, v } = pot
      for (const w of walkers) {
        if (!dt || Math.abs(p.y - w.y) > 0.6) continue
        const d = delta.set(p.x - w.x, 0, p.z - w.z).length()
        if (d >= 0.54) continue
        if (!d) delta.x = 1
        v.addScaledVector(delta.normalize(), Math.max(0, 2.6 - v.dot(delta)))
        v.y = Math.max(v.y, 0.84)
      }
      for (let j = 0; j < steps && h && v.lengthSq() > 0.0001; j++) {
        v.y -= 9.81 * h
        const len = v.length() * h
        const wall = trace?.(p, delta.copy(v).normalize(), len + 0.156)
        if (wall && wall.normal.y < 0.55) {
          normal.copy(wall.normal)
          v.addScaledVector(normal, -1.4 * Math.min(0, v.dot(normal)))
        }
        p.addScaledVector(v, h)
        const floor = ground(p.x, p.z) + 0.157
        if (p.y <= floor) {
          if (v.y < -3.3) {
            breakPot(pot)
            break
          }
          p.y = floor
          v.y = v.y < -0.9 ? -v.y * 0.3 : 0
          v.multiplyScalar(Math.exp(-4.4 * h))
        }
        pot.spin += h * (v.x + v.z) * 2
      }
      if (!pot.broken) jars.setMatrixAt(jars.count++, matrix.makeRotationY(pot.spin).setPosition(p))
    }
    jars.instanceMatrix.needsUpdate = true
  }
  function reset() {
    for (const o of pots) {
      o.broken = false
      o.p.copy(o.start)
      o.v.setScalar(0)
      o.spin = 0
    }
    for (const s of signs) s.angle = s.speed = 0
    update(0, 0)
  }
  reset()
  return { shot, blast, update, reset }
}
