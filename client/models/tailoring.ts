import * as THREE from "three"
import type { AvatarPose } from "../contracts.ts"

const { smoothstep, clamp } = THREE.MathUtils

/** Shared shape keys. Take the normal differences on the indexed cloth
 * before expanding the corners, so each crease shades continuously. */
export function shape(geo: THREE.BufferGeometry, name: string, deform: (v: THREE.Vector3) => void) {
  const pos = geo.attributes.position, norm = geo.attributes.normal
  const p = pos.clone(), v = new THREE.Vector3()
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(pos, i)
    deform(v)
    p.setXYZ(i, v.x, v.y, v.z)
  }
  const trial = new THREE.BufferGeometry()
  trial.setIndex(geo.index)
  trial.setAttribute("position", p)
  trial.computeVertexNormals()
  const n = trial.attributes.normal
  for (let i = 0; i < p.array.length; i++) {
    p.array[i] -= pos.array[i]
    n.array[i] -= norm.array[i]
  }
  p.name = n.name = name
  geo.morphTargetsRelative = true
  ;(geo.morphAttributes.position ??= []).push(p)
  ;(geo.morphAttributes.normal ??= []).push(n)
  trial.dispose()
}

/** One critically damped spring per axis. The straps stay on the shoulder
 * while the pack, bedroll or cloak lag a turn and lift on landing. */
function spring(rate: number) {
  let x = 0, speed = 0
  return (target: number, dt: number, reset: boolean) => {
    if (reset) {
      x = target
      speed = 0
    }
    const error = x - target, impulse = speed + rate * error
    const decay = Math.exp(-rate * dt)
    speed = (speed - rate * impulse * dt) * decay
    x = target + (error + impulse * dt) * decay
    return x
  }
}

export function followThrough(gear: THREE.Mesh, pockets: THREE.Mesh[], seed: number) {
  const twist = spring(13), lift = spring(22), trail = spring(9)
  let lastYaw = 0, lastSpeed = 0, lastVertical = 0
  return (dt: number, pose: AvatarPose, yaw: number, swing: number, drive: number, time: number, reset: boolean) => {
    if (dt === 0 && !reset) return
    const speed = Math.hypot(pose.vx, pose.vz)
    const delta = Math.max(dt, 1 / 120)
    const turn = reset ? 0 : clamp(Math.atan2(Math.sin(yaw - lastYaw), Math.cos(yaw - lastYaw)) / delta, -6, 6)
    const landing = reset ? 0 : clamp(((pose.vy ?? 0) - lastVertical) / delta, -35, 75)
    const accel = reset ? 0 : clamp((speed - lastSpeed) / delta, -22, 22)
    const roll = twist(-turn * 0.044 + swing * 0.13, dt, reset)
    const bounce = lift(-landing * 0.0015 + drive * (swing * swing - 0.5) * 0.046, dt, reset)
    const drag = trail(clamp(speed * 0.091 + accel * 0.008, 0, 1), dt, reset)
    lastYaw = yaw
    lastSpeed = speed
    lastVertical = pose.vy ?? 0
    const cape = gear.morphTargetInfluences
    gear.rotation.set(cape ? 0 : -0.07 * drag, roll * 0.37, roll * 0.36)
    gear.position.y = 0.455 + bounce * (cape ? 0.24 : 1)
    if (cape) {
      cape[0] = 0.09 + 0.8 * drag + 0.055 * Math.sin(2.4 * time + seed)
      cape[1] = clamp(roll * 3.2 + 0.12 * Math.sin(3.1 * time + seed) + 0.18 * swing, -1, 1)
    }
    for (const [i, pouch] of pockets.entries()) {
      const side = i ? 1 : -1
      pouch.rotation.set(0.13 * drag + 0.19 * swing * side - bounce * 2.8, 0, roll + side * bounce)
    }
  }
}

export function blink(time: number, seed: number) {
  const t = (time + seed) % (3.4 + (seed % 1) * 1.8)
  return smoothstep(t, 0.04, 0.096) * (1 - smoothstep(t, 0.128, 0.237))
}
