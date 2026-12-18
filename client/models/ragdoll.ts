/** A short-lived, client-only articulated fall. Particle positions are in world
 * space so the animation can cross a step, slide down a slope or meet a wall. */
import * as THREE from "three"
import type { PhysicsWorld } from "../../shared/physics.ts"
import { pressure } from "../effects/pressure.ts"
import type { AvatarPose, P3 } from "../contracts.ts"

type Node = THREE.Object3D
interface Rig {
  object: Node
  body: Node
  hips: Node
  spine: Node
  neck: Node
  legs: { thighP: Node; knee: Node }[]
  arms: { a: Node; lower: Node; h: Node; s: number }[]
}
type Joint = {
  p: THREE.Vector3
  prev: THREE.Vector3
  /** Velocity scaled by the fixed time step. */
  motion: THREE.Vector3
  radius: number
  mobility: number
  floor: number
  normal: THREE.Vector3
}
type Link = { a: Joint; b: Joint; min: number; max: number }

const STEP = 1 / 60
const down = new THREE.Vector3(0, -1, 0)
const up = new THREE.Vector3(0, 1, 0)
const forward = new THREE.Vector3(0, 0, -1)
const delta = new THREE.Vector3()
const base = new THREE.Vector3()
const right = new THREE.Vector3()
const axis = new THREE.Vector3()
const back = new THREE.Vector3()
const basis = new THREE.Matrix4()
const inverse = new THREE.Quaternion()
type Surface = PhysicsWorld["raycast"]

/** Fixed steps and position constraints keep the bones together even on a slow frame. */
export function collapse(rig: Rig, start: AvatarPose, surface?: Surface) {
  const { object, body, hips, spine, neck, arms, legs } = rig
  object.updateMatrixWorld(true)
  const origin = object.position.clone()
  const joints: Joint[] = []
  const links: Link[] = []
  const drift = new THREE.Vector3(start.vx, 0, start.vz).clampLength(0, 5).multiplyScalar(0.61)
  // Seed the fall off balance. The shoulders keep more momentum than the feet.
  const roll = Math.sin(origin.x * 17 + origin.z * 11 + start.yaw)
  const lateral = new THREE.Vector3(1, 0, 0).applyQuaternion(object.quaternion)
  const impulse = new THREE.Vector3(roll * 1.17, 0, 1.48).applyQuaternion(object.quaternion)
  function joint(node: Node, radius: number, mobility = 1, y = 0, z = 0): Joint {
    const p = new THREE.Vector3(0, y, z).applyMatrix4(node.matrixWorld)
    const velocity = drift.clone().addScaledVector(impulse, Math.max(0, p.y - origin.y - 0.5))
    velocity.y = start.grounded ? 0 : THREE.MathUtils.clamp(start.vy ?? 0, -12, 6)
    const j = { p, motion: velocity.multiplyScalar(STEP), prev: p.clone(), radius, mobility, floor: -Infinity, normal: up.clone() }
    joints.push(j)
    return j
  }
  function link(a: Joint, b: Joint, min = a.p.distanceTo(b.p), max = min) {
    links.push({ a, b, min, max })
  }

  const collar = joint(neck, 0.124, 0.54)
  const head = joint(neck, 0.142, 1, 0.144)
  const seat = joint(hips, 0.158, 0.37)
  const lumbar = joint(spine, 0.135, 0.42, 0.24, 0.078)
  const limbs = legs.map(({ thighP, knee }, i) => {
    const { a, lower, h } = arms[1 - i]
    const hip = joint(thighP, 0.104, 0.47)
    const shoulder = joint(a, 0.106, 0.6)
    const elbow = joint(lower, 0.077)
    const hand = joint(h, 0.069, 1.32)
    const bend = joint(knee, 0.102)
    const ankle = joint(knee, 0.083, 1.1, -0.38, -0.035)
    // Arms release the carried pose independently.
    const spread = (i ? 1 : -1) * STEP * 0.82
    elbow.motion.addScaledVector(lateral, spread * 1.18)
    hand.motion.addScaledVector(lateral, spread * (1.84 + 0.44 * roll))
    bend.motion.addScaledVector(lateral, spread * 0.37)
    hand.motion.y -= STEP * (i ? 0.8 : 0.33)
    link(shoulder, elbow, 0.31)
    link(elbow, hand, 0.285)
    link(shoulder, hand, 0.18, 0.585)
    link(hip, bend, 0.44)
    link(bend, ankle, 0.382)
    link(hip, ankle, 0.55, 0.818)
    // Limits on how far a hand, elbow or knee can fold through the trunk.
    link(lumbar, hand, 0.315, 0.98)
    link(lumbar, elbow, 0.288, 0.75)
    link(head, hand, 0.202, 1.1)
    link(lumbar, bend, 0.365, 0.88)
    link(shoulder, head, 0.218, 0.406)
    return { hip, shoulder, elbow, hand, bend, ankle }
  })
  const [left, rightSide] = limbs
  link(left.bend, rightSide.bend, 0.2, 0.52)
  link(left.ankle, rightSide.ankle, 0.144, 1.03)
  link(left.hand, rightSide.hand, 0.115, 1.49)
  link(collar, head, 0.144)
  link(seat, head, 0.689, 0.774)
  // Cross-brace the torso using the current pose, including any crouch or lean.
  const core = [seat, lumbar, collar, left.hip, rightSide.hip, left.shoulder, rightSide.shoulder]
  core.forEach((a, i) => {
    for (let j = 0; j < i; j++) link(a, core[j])
  })

  // Keep the elbows and knees on their own side of the torso. A knee bends
  // forwards relative to the hip-to-foot line, never backwards through the leg.
  function limitBends() {
    right.subVectors(rightSide.shoulder.p, left.shoulder.p).normalize()
    axis.subVectors(collar.p, seat.p).normalize()
    back.crossVectors(right, axis).normalize()
    function separate(a: Joint, b: Joint, span: number) {
      const cross = span - delta.subVectors(b.p, a.p).dot(right)
      if (cross > 0) {
        a.p.addScaledVector(right, -0.3 * cross)
        b.p.addScaledVector(right, 0.3 * cross)
      }
    }
    separate(left.bend, rightSide.bend, 0.15)
    separate(left.ankle, rightSide.ankle, 0.12)
    separate(left.elbow, rightSide.elbow, 0.39)
    separate(left.hand, rightSide.hand, 0.12)
    for (const { hip, bend, ankle } of limbs) {
      base.lerpVectors(hip.p, ankle.p, 0.535)
      delta.subVectors(bend.p, base)
      const flex = delta.dot(back)
      if (flex > 0) bend.p.addScaledVector(back, -0.65 * flex)
      bend.p.addScaledVector(right, -0.35 * delta.dot(right))
      const outside = delta.subVectors(ankle.p, hip.p).dot(right)
      if (Math.abs(outside) > 0.33) ankle.p.addScaledVector(right, -0.35 * (outside - Math.sign(outside) * 0.33))
    }
  }

  let remainder = 0
  let quiet = 0
  let landed = false
  function step() {
    for (const j of joints) {
      const { p, prev, radius, motion } = j
      prev.copy(p)
      motion.multiplyScalar(0.989)
      motion.y -= 9.81 * STEP * STEP
      if (surface) {
        const travel = Math.hypot(motion.x, motion.z)
        if (travel > 0.001) {
          delta.set(motion.x, 0, motion.z).divideScalar(travel)
          const wall = surface(prev, delta, travel + radius)
          if (wall && Math.abs(wall.normal.y) < 0.6) {
            motion.addScaledVector(delta, Math.max(0, wall.dist - radius) - travel)
          }
        }
        base.set(p.x + motion.x, p.y + Math.max(0, motion.y) + radius, p.z + motion.z)
        const hit = surface(base, down, 2 * radius + Math.abs(motion.y) + 0.12)
        // If a joint was pressed into a wall the ray starts inside it. Keep
        // the last valid support until the joint clears the solid again.
        if (hit && hit.dist > 0 && hit.normal.y > 0.15) {
          j.floor = base.y - hit.dist + radius
          j.normal.copy(hit.normal)
        } else if (!hit || hit.dist > 0) j.floor = -Infinity
      } else j.floor = origin.y + radius
      p.add(motion)
    }
    for (let pass = 0; pass < 8; pass++) {
      for (const { a, b, min, max } of links) {
        delta.subVectors(b.p, a.p)
        const d = delta.length()
        if (d < 1e-7 || (d >= min && d <= max)) continue
        delta.multiplyScalar((d - (d < min ? min : max)) / (d * (a.mobility + b.mobility)))
        a.p.addScaledVector(delta, a.mobility)
        b.p.addScaledVector(delta, -b.mobility)
      }
      // Stop driving the knees and elbows toward a pose after impact.
      // Bone lengths and passive joint limits still hold on uneven ground.
      if (!landed && pass < 7) limitBends()
      for (const j of joints) j.p.y = Math.max(j.floor, j.p.y)
    }
    // Keep positional corrections out of the next frame's momentum. Solve
    // normal velocities along the bones separately from their positions.
    for (let pass = 0; pass < 4; pass++) {
      for (const { a, b, min, max } of links) {
        delta.subVectors(b.p, a.p)
        const d = delta.length()
        if (d < 1e-7) continue
        delta.divideScalar(d)
        const relative = delta.dot(b.motion) - delta.dot(a.motion)
        if (min !== max && (relative < 0 ? d > min : d < max)) continue
        const share = relative / (a.mobility + b.mobility)
        a.motion.addScaledVector(delta, share * a.mobility)
        b.motion.addScaledVector(delta, -share * b.mobility)
      }
      for (const { p, motion, floor, normal } of joints) {
        if (p.y <= floor + 0.0005) motion.addScaledVector(normal, -Math.min(0, motion.dot(normal)))
      }
    }
    const supported = core.some((j) => j.p.y <= j.floor + 0.008)
    landed ||= supported
    let speed = 0
    for (const { p, prev, floor, motion } of joints) {
      speed = Math.max(speed, p.distanceToSquared(prev))
      if (p.y <= floor + 0.0005) motion.multiplyScalar(0.51)
      else if (supported) motion.multiplyScalar(0.84)
    }
    quiet = speed < 0.000002 ? quiet + 1 : 0
  }

  // Put the existing skinned pieces on the simulated joints. No duplicate meshes.
  object.quaternion.identity()
  body.quaternion.identity()
  spine.quaternion.identity()
  function apply() {
    hips.position.subVectors(seat.p, origin)
    axis.subVectors(collar.p, seat.p).normalize()
    right.subVectors(rightSide.shoulder.p, left.shoulder.p)
    back.crossVectors(right, axis).normalize()
    right.crossVectors(axis, back).normalize()
    hips.quaternion.setFromRotationMatrix(basis.makeBasis(right, axis, back))
    inverse.copy(hips.quaternion).invert()
    const direction = (from: Joint, to: Joint) => delta.subVectors(to.p, from.p).applyQuaternion(inverse).normalize()
    neck.quaternion.setFromUnitVectors(up, direction(collar, head))
    limbs.forEach(({ hip, bend, ankle, shoulder, elbow, hand }, i) => {
      const { thighP, knee } = legs[i]
      thighP.quaternion.setFromUnitVectors(down, direction(hip, bend))
      direction(bend, ankle).applyQuaternion(knee.quaternion.copy(thighP.quaternion).invert())
      knee.quaternion.setFromUnitVectors(down, delta)
      const { a, lower, h } = arms[1 - i]
      a.scale.z = lower.scale.z = 1
      const upperArm = direction(shoulder, elbow)
      a.quaternion.setFromUnitVectors(forward, upperArm)
      lower.position.copy(a.position).addScaledVector(upperArm, 0.31)
      const forearm = direction(elbow, hand)
      lower.quaternion.setFromUnitVectors(forward, forearm)
      h.position.copy(lower.position).addScaledVector(forearm, 0.285)
      h.quaternion.copy(lower.quaternion)
    })
  }
  return {
    center: seat.p,
    shock(at: P3, radius: number) {
      const centre = new THREE.Vector3(...at)
      const push = pressure(centre, lumbar.p, radius, surface)
      if (push < .025) return
      // A fresh hit can slide a settled body but cannot relaunch it.
      // Discard any elapsed sleeping time before restarting the solver.
      if (quiet >= 10) remainder = 0
      quiet = 0
      for (const j of joints) {
        delta.subVectors(j.p, centre)
        delta.y = Math.max(.18, delta.y)
        delta.setLength(push * (landed ? 2.4 : 5.7) * (.8 + .26 * j.mobility))
        delta.y = landed ? 0 : Math.min(1.95, delta.y)
        j.motion.addScaledVector(delta, STEP).clampLength(0, STEP * 7)
      }
    },
    update(dt: number) {
      if (quiet >= 10) return
      remainder += Math.min(0.1, dt)
      while (remainder >= STEP && quiet < 10) {
        step()
        remainder -= STEP
      }
      apply()
    },
    reset() {
      hips.position.set(0, 0.92, 0)
      for (const node of [hips, spine, neck, ...legs.flatMap(({ thighP, knee }) => [thighP, knee])]) node.quaternion.identity()
    }
  }
}
