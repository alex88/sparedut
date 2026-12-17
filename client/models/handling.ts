import type { WeaponId } from "../../shared/weapons.ts"
import { clamp, ramp } from "./kit.ts"

// Travel in metres, muzzle rise in radians and return speed. Both views
// take their impulse from the same shot. Aim and hit detection are separate.
const KICK: Record<WeaponId, [number, number, number]> = {
  mandi: [.032, .195, 33],
  cramar: [.019, .058, 46],
  doplete: [.068, .244, 22],
  cjampanili: [.052, .179, 24],
  mulin: [.008, .016, 51],
  miedi: [.002, .005, 43],
  gjalinis: [.063, .154, 23],
  lanciafrico: [.073, .208, 21],
  mitraie: [.009, .014, 48],
  motosee: [.004, .011, 42],
  mescul: [0, 0, 32],
  panel: [0, 0, 32]
}

/** Closed-form underdamped spring. A burst adds velocity to the current
 * motion. Even a frame spanning the peak lands at the right displacement. */
function spring() {
  let velocity = 0
  let x = 0
  return {
    clear() { x = velocity = 0 },
    kick(distance: number, rate: number) {
      velocity += distance * rate * 2.1
    },
    step(dt: number, rate: number) {
      if (!velocity && !x) return 0
      const decay = .72 * rate
      const d = Math.exp(-dt * decay)
      const c = Math.cos(dt * rate)
      const s = Math.sin(dt * rate) / rate
      const value = d * (x * c + (velocity + decay * x) * s)
      velocity = d * (velocity * c - (velocity * decay + (rate * rate + decay * decay) * x) * s)
      x = value
      if (Math.abs(x) + Math.abs(velocity) < .00001) x = velocity = 0
      return x
    }
  }
}

export function recoil() {
  const stock = spring(), muzzle = spring(), twist = spring()
  let speed = 30, serial = 0
  return {
    back: 0, pitch: 0, roll: 0,
    fire(id: WeaponId, braced = 0) {
      const [travel, rise, rate] = KICK[id]
      speed = rate
      stock.kick(travel * (1 - .34 * braced), rate * 1.53)
      muzzle.kick(rise * (1 - .49 * braced), rate)
      twist.kick(rise * (.08 + .18 * Math.sin(++serial * 2.4)) * (1 - .55 * braced), rate * .78)
    },
    step(dt: number) {
      this.back = stock.step(dt, speed * 1.53)
      this.pitch = muzzle.step(dt, speed)
      this.roll = twist.step(dt, speed * .78)
    },
    clear() {
      stock.clear()
      muzzle.clear()
      twist.clear()
      this.back = this.pitch = this.roll = serial = 0
    }
  }
}

// The normal weapon switch takes 18 simulation ticks. Keep the un-eased
// depth so that reversing direction midway never changes the pose abruptly.
const LOWER = .12, RAISE = .18
export function drawWeapon(depth = 1) {
  let target: WeaponId | null = null
  return {
    reset() { depth = 0; target = null },
    select(id: WeaponId) {
      target = id
    },
    step(dt: number, current: WeaponId | undefined, show: (id: WeaponId) => void) {
      if (target && target !== current) {
        const toBottom = (1 - depth) * LOWER
        if (dt < toBottom) depth += dt / LOWER
        else {
          depth = 1
          dt -= toBottom
          show(target)
          target = null
        }
      } else target = null
      if (!target) depth = clamp(depth - dt / RAISE, 0, 1)
      return ramp(depth, 0, 1)
    },
    get lowering() { return target !== null }
  }
}

export type RigOffset = { px: number; py: number; pz: number; rx: number; ry: number; rz: number }
