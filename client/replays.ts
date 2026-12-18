/** Instant replay uses the same public poses as interpolation. Never ask the
 * host to rewind the match or send an extra spectator stream. */
import * as THREE from "three"
import { FLAG_BIT, type SnapOther } from "../shared/protocol.ts"
import type { GameEvent } from "../shared/sim/events.ts"
import type { Team, TurretSpot } from "../shared/map.ts"
import { DT, EYE_CROUCH, EYE_STAND, MOVE, TICK_RATE } from "../shared/movement.ts"
import { WEAPONS } from "../shared/weapons.ts"
import { firstPerson } from "./firstperson.ts"
import type { PhysicsWorld } from "../shared/physics.ts"
import type { Avatar, AvatarPose, Viewmodel } from "./contracts.ts"
import { footShadows, placeShadows } from "./world/contact.ts"

type Trace = PhysicsWorld["raycast"]

// Keep the hit just before the normal respawn and the follow-through
// inside spawn protection, including the time spent on the death notice.
const NOTICE_SECONDS = 1
export const KILLCAM_SECONDS = 3
export const KILLCAM_LEAD = 114
const FOLLOW_TICKS = KILLCAM_SECONDS * TICK_RATE - KILLCAM_LEAD

/** Measure the notice from its first visible frame. The host clock also
 * bounds how late a clip can start after a stall or an open menu. */
export function killcamCue(noticeAge: number, ticksSinceDeath: number) {
  if (ticksSinceDeath >= NOTICE_SECONDS * TICK_RATE + 24) return "discard"
  return noticeAge < NOTICE_SECONDS ? "wait" : "play"
}

type Action = Extract<GameEvent, { t: "launch" | "melee" | "shot" }>

export interface Frame {
  readonly tick: number
  readonly players: Map<string, SnapOther>
  readonly shots: readonly Action[]
}
interface Sample {
  tick: number
  attacker: SnapOther
  victim: SnapOther
  shot: Action | undefined
}
export interface Clip {
  samples: Sample[]
  teams: readonly [Team, Team]
  names: readonly [string, string]
  rank: number
  end: number
}

export function clipOf(
  history: readonly Frame[],
  event: Extract<GameEvent, { t: "kill" }>,
  teams: ReadonlyMap<string, Team>,
  names: ReadonlyMap<string, string>,
  lead = 90
): Clip | null {
  if (!event.k || event.k === event.v || history.length < 2) return null
  const a = teams.get(event.k),
    v = teams.get(event.v)
  if (!a || !v) return null
  const end = history[history.length - 1].tick,
    samples: Sample[] = []
  for (let i = history.length - 1; i >= 0; i--) {
    const f = history[i],
      attacker = f.players.get(event.k),
      victim = f.players.get(event.v)
    if (!attacker || !victim || end - f.tick > lead) break
    // Never run back through a respawn, a teleport or a connection stall.
    if (samples.length) {
      const next = samples[0]
      if (!(victim.f & FLAG_BIT.alive) || !(attacker.f & FLAG_BIT.alive) || next.tick - f.tick > 15 || next.tick <= f.tick) break
      if (distance(attacker, next.attacker) > 6 || distance(victim, next.victim) > 6) break
    }
    samples.unshift({ tick: f.tick, attacker, victim, shot: f.shots.find((e) => e.s === event.k) })
  }
  if (!samples.length || end - samples[0].tick < 21) return null
  const last = samples[samples.length - 1]
  const rank = (event.h ? 2 : 0) + Math.min(3, event.n * 0.4) + Math.min(2, distance(last.attacker, last.victim) / 24)
  return { samples, names: [names.get(event.k) ?? "?", names.get(event.v) ?? "?"], teams: [a, v], rank, end }
}

/** Append only the shooter's recorded follow-through, never the victim's
 * next life. Stop permanently at a discontinuity or the shooter's death. */
export function followThrough(clip: Clip, frame: Frame) {
  if (frame.tick <= clip.end || frame.tick > clip.end + FOLLOW_TICKS) return
  const last = clip.samples[clip.samples.length - 1]
  const attacker = frame.players.get(last.attacker.id)
  if (frame.tick <= last.tick || frame.tick - last.tick > 15 || !(last.attacker.f & FLAG_BIT.alive)) return
  if (!attacker || !(attacker.f & FLAG_BIT.alive) || distance(attacker, last.attacker) > 6) return
  clip.samples.push({ tick: frame.tick, attacker, victim: last.victim, shot: frame.shots.find((e) => e.s === attacker.id) })
}

function distance(a: SnapOther, b: SnapOther) {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)
}

/** One highlight per incident. A multi-kill shouldn't fill the whole reel. */
export function shortlist(clips: readonly Clip[], next: Clip) {
  const same = clips.find((c) => Math.abs(c.end - next.end) < 90)
  if (same && same.rank > next.rank) return clips
  return [...clips.filter((c) => c !== same), next].sort((a, b) => b.rank - a.rank || b.end - a.end).slice(0, 3)
}

function mix(a: SnapOther, b: SnapOther, t: number): SnapOther {
  if (t >= 1) return b
  const delta = b.yaw - a.yaw
  const lerp = THREE.MathUtils.lerp
  return {
    ...a,
    x: lerp(a.x, b.x, t),
    y: lerp(a.y, b.y, t),
    z: lerp(a.z, b.z, t),
    yaw: a.yaw + Math.atan2(Math.sin(delta), Math.cos(delta)) * t,
    pitch: lerp(a.pitch, b.pitch, t)
  }
}

export function sampleClip(clip: Clip, tick: number, lastTick: number): Sample {
  const frames = clip.samples
  let i = 0
  while (i < frames.length - 2 && frames[i + 1].tick < tick) i++
  const a = frames[i],
    b = frames[i + 1]
  const t = THREE.MathUtils.clamp((tick - a.tick) / (b.tick - a.tick), 0, 1)
  return {
    tick,
    attacker: mix(a.attacker, b.attacker, t),
    victim: mix(a.victim, b.victim, t),
    shot: frames.find((f) => f.shot && f.tick > lastTick && f.tick <= tick)?.shot
  }
}

export function poseOf(q: SnapOther, surface: Trace): AvatarPose {
  return {
    x: q.x,
    y: q.y,
    z: q.z,
    yaw: q.yaw,
    pitch: q.pitch,
    vx: q.vx,
    vy: q.vy,
    vz: q.vz,
    surface,
    crouch: !!(q.f & FLAG_BIT.crouch),
    grounded: !!(q.f & FLAG_BIT.grounded),
    alive: !!(q.f & FLAG_BIT.alive),
    weapon: q.w,
    firing: !!(q.f & FLAG_BIT.firing),
    aiming: !!(q.f & FLAG_BIT.aiming),
    shield: !!(q.f & FLAG_BIT.shield),
    carrier: !!(q.f & FLAG_BIT.carrier),
    sgnape: !!(q.f & FLAG_BIT.sgnape)
  }
}

// Clip the complete camera boom, including its vertical component. This
// matters both under low ceilings and when the ragdoll is close to a wall.
export function boom(out: THREE.Vector3, pivot: THREE.Vector3, offset: THREE.Vector3, trace: Trace) {
  const d = offset.length()
  if (!d) return out.copy(pivot)
  const dir = offset.clone().normalize()
  const hit = trace(pivot, dir, d + 0.18)
  return out.copy(pivot).addScaledVector(dir, hit ? Math.max(0, hit.dist - 0.18) : d)
}

export function deathCamera(
  camera: THREE.PerspectiveCamera,
  body: { x: number; y: number; z: number },
  center: THREE.Vector3 | null,
  yaw: number,
  age: number,
  trace: Trace,
  reduced: boolean
) {
  const pivot = new THREE.Vector3(body.x, body.y + 1.24, body.z)
  const ease = reduced ? 1 : THREE.MathUtils.smoothstep(age, 0, 1.18)
  const angle = yaw + (reduced ? 0 : ease * 0.48)
  const offset = new THREE.Vector3(
    Math.cos(angle) * 1.84 + Math.sin(angle) * 0.92,
    0.56 + ease * 1.76,
    -Math.sin(angle) * 1.84 + Math.cos(angle) * 0.92
  )
  const goal = boom(new THREE.Vector3(), pivot, offset, trace)
  const t = reduced ? 1 : THREE.MathUtils.smoothstep(age, 0, 0.39)
  camera.position.copy(pivot).lerp(goal, t)
  camera.up.set(0, 1, 0)
  const focus = new THREE.Vector3(body.x, body.y + 0.52, body.z)
  if (center && !reduced) focus.lerp(center, 0.86)
  camera.lookAt(focus)
}

/** Two separate rigs keep replay deaths, muzzle flashes and animation
 * clocks out of the live actors. Only the map and these rigs are drawn. */
export class Playback {
  readonly group = new THREE.Group()
  private cast: { avatar: Avatar; shadow: ReturnType<typeof footShadows> }[] = []
  private current: Clip | null = null
  private previous = -Infinity
  private aim = 0
  private eye = EYE_STAND
  private lastShot = -Infinity
  private lastPose: SnapOther | null = null
  constructor(private create: (team: Team, name: string) => Avatar) {}
  reset() {
    for (const a of this.cast) {
      a.avatar.dispose()
      a.shadow.material.dispose()
    }
    this.cast = []
    this.group.clear()
    this.group.removeFromParent()
    this.current = null
    this.previous = this.lastShot = -Infinity
    this.lastPose = null
  }

  private prepare(clip: Clip, pov: boolean) {
    if (this.current === clip && this.cast.length === (pov ? 1 : 2)) return
    this.reset()
    this.current = clip
    // In first person the gun and hands replace the entire shooter rig.
    for (const team of pov ? [clip.teams[1]] : clip.teams) {
      const avatar = this.create(team, "")
      avatar.setLabelVisible(false)
      const shadow = footShadows()
      this.cast.push({ avatar, shadow })
      this.group.add(avatar.object, shadow)
    }
  }

  private actor(i: number, p: SnapOther, dt: number, trace: Trace) {
    const actor = this.cast[i]
    const pose = poseOf(p, trace)
    actor.avatar.update(dt, pose)
    actor.shadow.visible = pose.alive
    if (pose.alive) placeShadows(actor.shadow, actor.avatar, trace, false)
  }

  killcam(
    clip: Clip,
    elapsed: number,
    camera: THREE.PerspectiveCamera,
    trace: Trace,
    hands: Viewmodel,
    baseFov: number,
    turrets: readonly TurretSpot[]
  ) {
    this.prepare(clip, true)
    // A short life plays in slow motion. Do not fetch poses from a prior life.
    const start = clip.samples[0].tick
    const time = elapsed * TICK_RATE
    const tick = time < KILLCAM_LEAD ? THREE.MathUtils.lerp(start, clip.end, time / KILLCAM_LEAD) : clip.end + (time - KILLCAM_LEAD)
    const { attacker: a, victim, shot } = sampleClip(clip, tick, this.previous)
    const dt = this.previous === -Infinity ? DT : THREE.MathUtils.clamp((tick - this.previous) * DT, 0, 0.08)
    this.previous = tick
    this.actor(0, victim, dt, trace)

    const prev = this.lastPose
    this.lastPose = a
    const pose = poseOf(a, trace)
    const aiming = !!(a.f & FLAG_BIT.aiming)
    const eye = pose.crouch ? EYE_CROUCH : EYE_STAND
    this.eye = prev ? THREE.MathUtils.lerp(this.eye, eye, Math.min(1, dt * 14)) : eye
    this.aim = prev ? THREE.MathUtils.lerp(this.aim, Number(aiming), Math.min(1, dt * 12)) : Number(aiming)
    if (prev?.w !== a.w) {
      hands.resetWeapon(a.w)
      this.lastShot = -Infinity
    }
    if (shot) {
      if (shot.t === "launch" && (shot.k === "mine" || shot.k === "sgnape")) hands.deploy(shot.k)
      else {
        this.lastShot = tick
        hands.fire()
      }
    }
    const turret = a.w === "mitraie" ? turrets.findIndex(({ at }) => Math.hypot(at[0] - a.x, at[1] - a.y, at[2] - a.z) < 1.5) : -1
    const view = firstPerson({
      chosen: a.w,
      mount: turret < 0 ? null : { turret, spot: turrets[turret] },
      look: a,
      alive: true,
      aim: this.aim,
      baseFov,
      aspect: camera.aspect,
      mag: WEAPONS[a.w].magazine,
      reserve: 0,
      reload: null,
      sinceShot: (tick - this.lastShot) * DT
    })
    camera.position.set(a.x, a.y + this.eye, a.z)
    camera.rotation.set(a.pitch, a.yaw, 0, "YXZ")
    camera.fov = view.fov
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
    const speed = Math.hypot(a.vx, a.vz)
    const yaw = prev ? prev.yaw - a.yaw : 0
    hands.setVisible(view.drawWeapon)
    // Even a slow renderer must show the first flash frame of a crossed shot.
    hands.update(shot ? Math.min(dt, DT) : dt, {
      trace: view.drawWeapon ? trace : undefined,
      speed,
      grounded: pose.grounded,
      crouch: pose.crouch,
      aiming,
      sprinting: !aiming && !pose.firing && speed > MOVE.walk + 0.6,
      lookDx: Math.atan2(Math.sin(yaw), Math.cos(yaw)),
      lookDy: prev ? prev.pitch - a.pitch : 0,
      sgnape: pose.sgnape,
      spin: pose.firing ? 1 : 0,
      henAtMouth: view.henAtMouth,
      reloadHens: 0,
      reload: null
    })
    return { shot, view }
  }

  draw(clip: Clip, progress: number, camera: THREE.PerspectiveCamera, trace: Trace) {
    this.prepare(clip, false)
    // Resolve the shot before the clip ends so the impact and fall are seen.
    const start = clip.samples[0].tick
    const tick = THREE.MathUtils.lerp(start, clip.end, Math.min(progress / 0.78, 1)) + Math.max(0, progress - 0.78) * 102
    const sample = sampleClip(clip, tick, this.previous)
    const dt = this.previous === -Infinity ? 1 / 60 : THREE.MathUtils.clamp((tick - this.previous) / 60, 0, 0.08)
    this.previous = tick
    const a = sample.attacker,
      v = sample.victim
    this.actor(0, a, dt, trace)
    this.actor(1, v, dt, trace)
    if (sample.shot) this.cast[0].avatar.flash()
    const pivot = new THREE.Vector3(a.x, a.y + (a.f & FLAG_BIT.crouch ? 1 : 1.55), a.z)
    const target = new THREE.Vector3(v.x, v.y + (v.f & FLAG_BIT.crouch ? 0.79 : 1.17), v.z)
    const fallen = this.cast[1].avatar.fallenAt
    if (fallen) target.lerp(fallen, THREE.MathUtils.smoothstep(progress, 0.78, 1))
    const direction = target.clone().sub(pivot).normalize()
    const side = new THREE.Vector3(-direction.z, 0, direction.x).normalize()
    // Cut to the receiving end before impact. An indirect hit or a long
    // shot can be invisible from the attacker's shoulder.
    if (progress >= 0.62) {
      const dolly = THREE.MathUtils.smoothstep(progress, 0.62, 1)
      const focus = new THREE.Vector3(v.x, v.y + 1.12, v.z)
      const reverse = side.multiplyScalar(2.24 - dolly * 0.56).addScaledVector(direction, -1.78)
      reverse.y = 0.49 + dolly * 0.59
      boom(camera.position, focus, reverse, trace)
      if (camera.position.distanceToSquared(focus) < 0.8) {
        const other = boom(new THREE.Vector3(), focus, new THREE.Vector3(-reverse.x, reverse.y, -reverse.z), trace)
        if (other.distanceToSquared(focus) > camera.position.distanceToSquared(focus)) camera.position.copy(other)
      }
      this.cast[0].avatar.object.visible = camera.position.distanceToSquared(pivot) > 0.36
      camera.up.set(0, 1, 0)
      camera.lookAt(target)
      camera.fov = 54 + 5 * dolly
      camera.updateProjectionMatrix()
      return
    }
    const ease = THREE.MathUtils.smoothstep(progress, 0, 0.92)
    const offset = direction
      .clone()
      .multiplyScalar(-2.44 + 1.46 * ease)
      .addScaledVector(side, 1.06 - 0.42 * ease)
    offset.y = 0.77 - 0.5 * ease
    boom(camera.position, pivot, offset, trace)
    // Prefer the other shoulder to a wall in a narrow lane.
    if (camera.position.distanceToSquared(pivot) < 0.49) {
      offset.addScaledVector(side, -2 * (1.06 - 0.42 * ease))
      const alternate = boom(new THREE.Vector3(), pivot, offset, trace)
      if (alternate.distanceToSquared(pivot) > camera.position.distanceToSquared(pivot)) camera.position.copy(alternate)
    }
    this.cast[0].avatar.object.visible = camera.position.distanceToSquared(pivot) > 0.36
    camera.up.set(0, 1, 0)
    camera.lookAt(target)
    camera.fov = 65 - ease * Math.min(29, 10 + distance(a, v) * 0.62)
    camera.updateProjectionMatrix()
  }
}
