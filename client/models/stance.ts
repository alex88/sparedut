/** Facing is split into travel, shoulder and sight lines. The feet trail a
 * quick turn, but the muzzle can follow aim while the stance catches up. */
import * as THREE from "three"
import type { AvatarPose } from "../contracts.ts"
import type { WeaponId } from "../../shared/weapons.ts"
import { clamp, damp, ramp } from "./kit.ts"

// Shoulder angle, forward brace, elbow flare, muzzle drop on the move,
// and the height of the hands relative to the standard two-handed grip.
const grips: Record<WeaponId, readonly [number, number, number, number, number]> = {
  mandi: [-0.065, 0.025, 0.27, 0.39, 0.027],
  cramar: [-0.235, 0.07, 0.45, 0.385, 0.074],
  cjampanili: [-0.314, 0.059, 0.61, 0.31, 0.088],
  doplete: [-0.292, 0.056, 0.65, 0.34, 0.078],
  mescul: [-0.385, 0.11, 0.73, 0.11, -0.045],
  miedi: [-0.172, 0.037, 0.39, 0.24, 0.046],
  mulin: [-0.138, 0.144, 0.72, 0.26, 0.044],
  motosee: [-0.21, 0.17, 0.81, 0.19, 0.012],
  lanciafrico: [-0.258, 0.126, 0.78, 0.26, 0.094],
  gjalinis: [-0.134, 0.045, 0.58, 0.23, 0.05],
  panel: [-0.062, 0.154, 0.86, 0.066, 0.028],
  mitraie: [0, 0.185, 0.88, 0, -0.015]
}
const angle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))
const ease = (a: number, b: number, k: number, dt: number) => a + angle(b - a) * (1 - Math.exp(-k * dt))

export function stance() {
  let feet = 0,
    aim = 0,
    side = 0,
    fwd = 0,
    turn = 0
  let hurt = 0,
    impact = 0,
    leg = 1,
    guard = 0,
    raise = 0
  let pivot = 0,
    follow = 0
  const grip = [...grips.cramar]
  const result = {
    yaw: 0,
    sight: 0,
    turn: 0,
    bank: 0,
    bend: 0,
    elbow: 0,
    drop: 0,
    height: 0,
    shoulder: 0,
    back: 0,
    side: 0,
    guard: 0,
    wound: 0,
    leg: 1,
    jolt: 0,
    ready: 1
  }
  return {
    hit(damage: number, side: number, head: boolean) {
      if (damage <= 0) return
      hurt = clamp(hurt + damage / 65, 0.17, 1)
      impact = clamp(damage / 38 + (head ? 0.27 : 0), 0.28, 1)
      if (Math.abs(side) > 0.05) leg = Math.sign(side)
    },
    step(dt: number, p: AvatarPose, id: WeaponId, reset: boolean, flash: boolean) {
      const mounted = id === "mitraie"
      const speed = Math.hypot(p.vx, p.vz)
      const blend = ramp(speed, 0.28, 2.4)
      const right = (p.vx * Math.cos(p.yaw) - p.vz * Math.sin(p.yaw)) / Math.max(0.5, speed)
      const forward = (-p.vx * Math.sin(p.yaw) - p.vz * Math.cos(p.yaw)) / Math.max(0.5, speed)
      const carry = p.carrier ? 0.047 : 0
      const target = grips[id]
      if (reset) {
        feet = aim = p.yaw
        hurt = impact = guard = turn = pivot = follow = 0
        raise = Number(speed < 5 || p.firing)
        side = right * blend
        fwd = forward * blend
        leg = 1
      }
      const turnSpeed = dt > 0 ? clamp(angle(p.yaw - aim) / dt, -7, 7) : 0
      aim = ease(aim, p.yaw, flash ? 100 : 38, dt)
      turn = damp(turn, turnSpeed, 10, dt)
      side = damp(side, blend * right, 12, dt)
      fwd = damp(fwd, blend * forward, 12, dt)
      // Keep facing forward when backing up and open the hips across the
      // direction of travel. At rest, let the shoulders take small aim changes.
      const delta = angle(aim - feet)
      if (Math.abs(delta) > 0.52) follow = 1
      if (Math.abs(delta) < 0.033) follow = 0
      const goal = aim - 0.51 * side * (0.8 + 0.2 * fwd)
      const before = feet
      if (mounted) feet = aim
      else if (follow || blend > 0.015 || Math.abs(side) > 0.015 || !p.grounded) feet = ease(feet, goal, 9 + 4 * blend, dt)
      feet = aim - clamp(angle(aim - feet), -0.79, 0.79)
      pivot = damp(pivot, dt > 0 && p.grounded && !mounted ? clamp(angle(feet - before) / (dt * 4), -1, 1) * (1 - blend) : 0, 14, dt)
      for (let i = 0; i < grip.length; i++) grip[i] = reset ? target[i] : damp(grip[i], target[i], 16, dt)
      hurt = damp(hurt, 0, 1.04, dt)
      impact = damp(impact, 0, 9.5, dt)
      guard = damp(guard, hurt, 14, dt)
      raise = damp(raise, flash || p.firing || mounted ? 1 : 1 - ramp(speed, 3.8, 6.6), flash ? 45 : 9, dt)
      const [blade, brace, flare, drop, height] = grip
      const injury = mounted ? 0 : guard
      const load = mounted ? 1 : raise
      result.yaw = feet
      result.sight = angle(aim - feet)
      result.turn = pivot
      result.side = side
      result.back = Math.max(0, -fwd)
      result.guard = injury
      result.wound = mounted ? 0 : injury * blend * Number(p.grounded)
      result.leg = leg
      result.jolt = impact
      result.bank = (mounted ? 0 : -side * 0.196 - turn * 0.012) + leg * (injury * 0.094 + impact * 0.104)
      result.bend = carry + brace * (0.55 + 0.45 * load) + injury * 0.185 + impact * 0.092
      result.shoulder = result.sight * 0.77 + blade * (0.62 + 0.38 * load) + turn * 0.012 + leg * impact * 0.09
      result.elbow = flare + 0.08 * load
      result.drop = drop * (1 - load) + injury * 0.084
      result.height = height * load - 0.026 * injury
      result.ready = load
      return result
    }
  }
}

export type Stance = ReturnType<ReturnType<typeof stance>["step"]>

// The arms are solved in spine space. Remove all three rotations of the
// torso (including lean) before applying the weapon's actual sight line.
export function faceAim(aim: THREE.Object3D, spine: THREE.Object3D, yaw: number, pitch: number, roll: number) {
  aim.rotation.set(pitch, yaw, roll, "YXZ")
  aim.quaternion.premultiply(inverse.copy(spine.quaternion).invert())
}
const inverse = new THREE.Quaternion()
