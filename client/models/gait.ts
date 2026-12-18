/** Locomotion in the avatar's facing frame. +X is right, -Z is forward.
 * A foot has a planted interval, a roll onto the toe, then a bent-knee
 * recovery. Solve from those ankle targets back to the two hip sockets. */
import * as THREE from "three"
import type { AvatarPose } from "../contracts.ts"
import type { Stance } from "./stance.ts"
import { damp } from "./kit.ts"

export const THIGH = 0.44
export const SHANK = 0.34
export const SOLE = 0.456 - SHANK
const TAU = Math.PI * 2
const { smoothstep, clamp, lerp } = THREE.MathUtils
const down = new THREE.Vector3(0, -1, 0)
const sky = new THREE.Vector3(0, 1, 0)
const hinge = new THREE.Vector3(1, 0, 0)
interface Leg {
  thighP: THREE.Object3D
  knee: THREE.Object3D
  ankle: THREE.Object3D
}

export function locomotion(hips: THREE.Object3D, pelvis: THREE.Object3D, legs: Leg[], firstPerson = false) {
  const feet = legs.map(() => ({
    target: new THREE.Vector3(), pitch: 0, yaw: 0, ground: 0, tilt: new THREE.Quaternion(),
    support: sky.clone(), planted: false, anchor: new THREE.Vector3()
  }))
  const reach = new THREE.Vector3(), right = new THREE.Vector3(), up = new THREE.Vector3(), back = new THREE.Vector3()
  const basis = new THREE.Matrix4()
  const origin = new THREE.Vector3(), normal = new THREE.Vector3(), edge = new THREE.Vector3()
  let phase = 0, weight = 0, run = 0, crouch = 0, forward = 1, side = 0
  let airborne = false, flight = 0, lead = 0, vertical = 0, elapsed = 1, impact = 0
  const pose = { crouch: 0, lean: 0, twist: 0, roll: 0, swing: 0, drive: 0 }

  function solve({ thighP, knee, ankle }: Leg, i: number) {
    const { target, pitch, yaw } = feet[i]
    reach.subVectors(target, hips.position).sub(thighP.position)
    const length = clamp(reach.length(), Math.abs(THIGH - SHANK) + 0.001, THIGH + SHANK - 0.001)
    reach.normalize()
    // The local X axis is the knee hinge. Project a forward, slightly
    // outward pole onto the bend plane to avoid knees flipping on strafes.
    back.set(Math.sin(yaw), 0, Math.cos(yaw))
    right.crossVectors(back, reach).normalize()
    up.copy(reach).negate()
    back.crossVectors(right, up)
    const cosHip = (THIGH ** 2 + length ** 2 - SHANK ** 2) / (2 * THIGH * length)
    const cosKnee = (length ** 2 - THIGH ** 2 - SHANK ** 2) / (2 * THIGH * SHANK)
    thighP.quaternion.setFromRotationMatrix(basis.makeBasis(right, up, back))
    thighP.rotateX(Math.acos(clamp(cosHip, -1, 1)))
    knee.rotation.x = -Math.acos(clamp(cosKnee, -1, 1))
    // Cancel both parents before applying the orientation of the sole.
    ankle.quaternion.multiplyQuaternions(thighP.quaternion, knee.quaternion).invert()
    ankle.quaternion.multiply(feet[i].tilt)
    ankle.rotateY(yaw)
    ankle.rotateX(pitch)
  }

  return function step(dt: number, p: AvatarPose, yaw: number, reset: boolean, stance?: Stance) {
    const injury = stance?.wound ?? 0, injuredSide = stance?.leg ?? 1
    const retreat = stance?.back ?? 0
    const turning = stance?.turn ?? 0
    const speed = Math.hypot(p.vx, p.vz)
    const sy = Math.sin(yaw), cy = Math.cos(yaw)
    const blend = reset ? 1 : 1 - Math.exp(-14 * dt)
    if (speed > 0.08) {
      forward = lerp(forward, (-p.vx * sy - p.vz * cy) / speed, blend)
      side = lerp(side, (p.vx * cy - p.vz * sy) / speed, blend)
    }
    crouch = lerp(crouch, Number(p.crouch), blend)
    run = lerp(run, smoothstep(speed, 4.1, 9.1) * (1 - crouch), blend)
    weight = lerp(weight, smoothstep(speed, 0.06, 1.24), blend)
    if (reset) {
      phase = elapsed = impact = vertical = 0
      flight = Number(!p.grounded)
      airborne = false
      for (const foot of feet) {
        foot.ground = 0
        foot.support.copy(sky)
        foot.planted = false
      }
    }

    if (!p.grounded && !airborne) {
      lead = phase < 0.5 ? 1 : 0
      impact = 0
    }
    if (p.grounded && airborne) {
      impact = clamp(-vertical / 8, 0.25, 1.25)
      elapsed = 0
      phase = lead === 0 ? 0.94 : 0.44
    }
    airborne = !p.grounded
    vertical = p.vy ?? 0
    elapsed += dt
    const age = elapsed / 0.076
    const compress = impact * age * Math.exp(1 - age)
    flight = damp(flight, Number(airborne), airborne ? 16 : 29, dt)
    const ascent = smoothstep(vertical, 0, 7.6)
    const tuck = smoothstep(vertical, -6.5, 0.5) * (1 - 0.41 * ascent)
    const falling = 1 - smoothstep(vertical, -6, -1)
    // Keep cadence readable at arcade speeds. Shorten ground contact as
    // speed increases so the planted boot travels back at ground speed.
    const hz = Math.min(2.07, 0.9 + speed * 0.101 + 0.19 * crouch, speed / 1.21)
    const stride = Math.max(1.21, speed / Math.max(hz, 0.01))
    const range = (0.338 + 0.041 * run - 0.098 * crouch) * (1 - 0.43 * Math.abs(side))
    const contact = Math.min(0.59, 2 * range / stride)
    // Spend less of the cycle on the affected leg. In a standing pivot
    // alternate the supporting foot instead of sliding both boots at once.
    const unload = injury * injuredSide * Math.cos(TAU * phase)
    if (p.grounded) phase = (phase + dt * (hz * (1 - .22 * unload + .07 * retreat) + 1.65 * Math.abs(turning))) % 1
    const moving = weight * (1 - flight)
    const beat = Math.sin(TAU * phase) * moving
    const support = Math.cos(TAU * phase) * moving
    const brake = stance?.brake ?? 0
    const peek = stance?.peek ?? 0
    const transfer = side * moving * (.023 + .025 * Math.cos(TAU * phase * 2))
    const sway = transfer + .035 * peek + .051 * brake - support * (0.036 - 0.021 * run) - injury * injuredSide * .037
    const twist = beat * forward * (0.092 + run * 0.067)
    const roll = -support * 0.042
    pelvis.rotation.set(0, twist + .14 * turning + .078 * side * moving, roll + .073 * unload, "YXZ")
    const bob = Math.cos(2 * TAU * phase) * (0.022 - 0.052 * run)
    let height = 0.909 - 0.345 * crouch + moving * (bob - 0.044 - 0.034 * run) - flight * 0.038 - compress * 0.145
    height -= .062 * Math.abs(brake) + .022 * Math.abs(peek)
    height -= .084 * Math.max(0, -unload) + .032 * Math.abs(turning)
    // The local eye sits over the toes. Keep the belt behind them when
    // standing, blending into the ordinary crouched hip position.
    const sit = 0.103 * crouch + 0.067 * compress + .058 * retreat + (firstPerson ? .14 * (1 - crouch) : 0)

    for (let i = 0; i < legs.length; i++) {
      const socket = legs[i].thighP.position
      const foot = feet[i], s = i ? 1 : -1
      socket.set(s * 0.094, -0.02, 0).applyQuaternion(pelvis.quaternion)
      const t = (phase + 0.5 * i + contact / 2) % 1
      const liftOff = t > contact
      const swing = clamp((t - contact) / (1 - contact), 0, 1)
      const plantedPhase = Math.min(1, t / contact)
      const half = stride * contact / 2
      const carry = Math.sin(Math.PI * swing)
      // Late extension lets the shin fold behind the thigh on the way up.
      const sweep = liftOff
        ? half * (2 * smoothstep(swing, 0.14, 0.91) - 1) - (0.042 + run * 0.035) * Math.sin(swing * TAU)
        : half - t * stride
      const push = 0.39 + 0.2 * run
      let pitch = liftOff
        ? -push + (push + 0.19) * smoothstep(swing, 0.25, 0.86) - carry * (1 - swing) * (0.37 + 0.45 * run)
        : 0.19 * (1 - smoothstep(plantedPhase, 0, 0.31)) - push * smoothstep(plantedPhase, 0.53, 1)
      pitch *= weight * forward * (1 - 0.74 * crouch)
      let lift = carry * carry * (0.094 + 0.159 * run - 0.045 * crouch) * (1.39 - 0.78 * swing) * weight
      let z = (firstPerson ? -.055 - s * .044 : -s * .08) * (1 - weight) - sweep * forward * weight + s * 0.11 * side * weight
      const pivotStep = Math.max(0, -s * Math.cos(TAU * phase)) * Math.abs(turning)
      if (stance) {
        const shuffle = Math.abs(stance.side)
        lift *= (1 - .37 * shuffle) * (1 - .26 * retreat)
        lift *= s === injuredSide ? 1 - .56 * injury : 1 + .21 * injury
        lift += .103 * pivotStep
        z += .094 * s * turning * (1 - 2 * pivotStep) - .073 * shuffle * carry * s
        pitch *= 1 - .62 * shuffle - .4 * injury
      }
      const leading = i === lead
      z = lerp(z, leading ? -0.205 - 0.069 * ascent : 0.194 + 0.119 * tuck, flight)
      lift = lerp(lift, (leading ? 0.315 : 0.196) * tuck + 0.039 * (1 - falling), flight)
      pitch = lerp(pitch, leading ? 0.09 - tuck * 0.34 : -0.09 - tuck * 0.7, flight)
      let x = s * ((firstPerson ? .158 : .132) + 0.071 * crouch + 0.064 * Math.abs(side)) + side * sweep * moving * 0.73
      // The leading foot reaches out, the following foot gathers in.
      // Keep a gap between the boots through a rapid strafe reversal.
      const width = Math.abs(side) * moving
      x += s * (.051 * Math.abs(brake) + .032 * Math.abs(peek))
      x += .071 * side * moving * carry * (s * side > 0 ? 1 : .45)
      x = s * Math.max(.085 * width, s * x)
      foot.yaw = -s * (0.094 + crouch * 0.28) - side * moving * 0.26
      foot.yaw += turning * (.55 * pivotStep - .17) + .085 * s * retreat
      // Hold the foot in world space through turns and changes in speed.
      // Release a stale contact on a network correction or a long stride.
      origin.set(p.x + x * cy + z * sy, p.y + 0.28, p.z + z * cy - x * sy)
      const plant = p.grounded && !liftOff && weight > 0.6
      if (plant && foot.planted && Math.hypot(origin.x - foot.anchor.x, origin.z - foot.anchor.z) < 0.105) {
        const lock = 1 - smoothstep(plantedPhase, 0.65, 1)
        origin.x = lerp(origin.x, foot.anchor.x, lock)
        origin.z = lerp(origin.z, foot.anchor.z, lock)
        x = (origin.x - p.x) * cy - (origin.z - p.z) * sy
        z = (origin.x - p.x) * sy + (origin.z - p.z) * cy
      } else foot.anchor.copy(origin)
      foot.planted = plant

      let ground = 0
      normal.copy(sky)
      const hit = p.grounded && p.surface?.(origin, down, 0.56)
      if (hit && hit.normal.y > 0.65 && hit.dist > 0) {
        ground = 0.28 - hit.dist
        const n = hit.normal
        normal.set(n.x * cy - n.z * sy, n.y, n.x * sy + n.z * cy).normalize()
        normal.lerp(sky, smoothstep(lift, 0.025, 0.16)).normalize()
      }
      foot.support.lerp(normal, reset || !p.surface ? 1 : 1 - Math.exp(-34 * dt)).normalize()
      foot.tilt.setFromUnitVectors(sky, foot.support)
      // Look ahead in the swing so a toe lifts before it hits a riser.
      // Keep the planted ankle on its current support until toe-off.
      if (p.surface && p.grounded && speed > .1 && liftOff && moving > .25 && swing < .9) {
        const ahead = Math.min(.38, speed * .09) / speed
        edge.set(origin.x + p.vx * ahead, p.y + .49, origin.z + p.vz * ahead)
        const step = p.surface(edge, down, .52)
        if (step && step.normal.y > .7 && step.dist > 0) {
          const rise = clamp(.49 - step.dist - ground, 0, .34)
          lift += rise * smoothstep(swing, .02, .38) * (1 - smoothstep(swing, .65, .9))
        }
      }
      foot.pitch = pitch
      // Roll about the point of contact in the plane of the ramp.
      const sole = (SOLE * Math.cos(pitch) + (pitch > 0 ? 0.063 : -0.19) * Math.sin(pitch)) / foot.support.y
      if (hit && p.surface && lift < 0.12) {
        // At the lip of a step the heel and toe can be on different slabs.
        // Never pull an unsupported boot down to the bottom of a drop.
        for (const end of [-0.19, 0.063]) {
          edge.set(0, -SOLE, end).applyAxisAngle(hinge, pitch)
          edge.applyAxisAngle(sky, foot.yaw).applyQuaternion(foot.tilt)
          const offset = edge.y
          edge.set(origin.x + edge.x * cy + edge.z * sy, origin.y, origin.z + edge.z * cy - edge.x * sy)
          const ledge = p.surface(edge, down, 0.56)
          if (ledge && ledge.normal.y > 0.65 && ledge.dist > 0 && Math.abs(ledge.dist - hit.dist) < 0.23)
            ground = Math.max(ground, 0.28 - ledge.dist - offset - sole)
        }
      }
      foot.ground = reset || ground > foot.ground ? ground : damp(foot.ground, ground, 32, dt)
      foot.target.set(x, foot.ground + lift + sole, z)
      // Lower the pelvis if a planted foot would have to stretch a bone.
      const lateral = x - socket.x - sway, depth = z - socket.z - sit
      const limit = Math.sqrt(Math.max(0, (THIGH + SHANK - 0.003) ** 2 - lateral ** 2 - depth ** 2))
      height = Math.min(height, foot.target.y - socket.y + limit)
    }
    hips.position.set(sway, height, sit)
    legs.forEach(solve)
    pose.crouch = crouch
    pose.lean = 0.052 + crouch * 0.35 + moving * (0.087 + run * 0.16) * forward + compress * 0.23 + flight * tuck * 0.108
    pose.twist = -twist * 0.87
    pose.roll = -roll * 0.7 - .09 * unload
    pose.swing = beat * forward
    pose.drive = run * weight + flight * 0.57
    return pose
  }
}
