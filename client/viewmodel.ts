/**
 * The first-person weapon: its own scene and camera (fixed FOV), drawn over the world.
 * All weapons are built once; animations are functions of time
 * summed onto a single "rig": breathing, step, inertia, recoil, reload, switch.
 */
import * as THREE from "three"
import type { GameAudio, Viewmodel, ViewmodelFrame } from "./contracts.ts"
import { WEAPONS, WEAPON_IDS, type WeaponId } from "../shared/weapons.ts"
import { stepDistance } from "./firstperson.ts"
import { hangingBell } from "./models/bell.ts"
import { bump, clamp, damp, flashTex, ramp } from "./models/kit.ts"
import { arm } from "./models/hands.ts"
import { clearance, drawWeapon, recoil, WEIGHT } from "./models/handling.ts"
import { ejector } from "./models/ammunition.ts"
import { mechanism } from "./models/mechanism.ts"
import { loading } from "./models/reload.ts"
import { handLighting } from "./models/lighting.ts"
import { deployment } from "./models/deployment.ts"
import { timeSlice } from "./loading.ts"
import { bakedWeapon, buildWeapon, CHAIN_PERIOD, remodel, type WeaponModel } from "./models/weapons.ts"

interface Hold {
  readonly hip: readonly [number, number, number]
  readonly rot: readonly [number, number, number]
  /** Aim pose (null = centred on the line of sight). */
  readonly aim: readonly [number, number, number] | null
  readonly flash: number
}

const HOLD: Record<WeaponId, Hold> = {
  mescul: { hip: [0.2, -0.2, -0.38], rot: [0.55, 0.3, 0.45], aim: [0.1, -0.17, -0.42], flash: 0 },
  mandi: { hip: [0.13, -0.13, -0.36], rot: [0.02, 0.04, 0], aim: null, flash: 0.12 },
  cramar: { hip: [0.14, -0.15, -0.36], rot: [0.02, 0.05, 0], aim: null, flash: 0.16 },
  doplete: { hip: [0.14, -0.14, -0.34], rot: [0.02, 0.05, 0], aim: null, flash: 0.26 },
  cjampanili: { hip: [0.14, -0.14, -0.34], rot: [0.02, 0.04, 0], aim: null, flash: 0.22 },
  mulin: { hip: [0.19, -0.235, -0.49], rot: [0.03, 0.13, 0], aim: [0.075, -0.226, -0.44], flash: 0.14 },
  miedi: { hip: [0.15, -0.194, -0.46], rot: [0.03, 0.09, 0], aim: [0.1, -0.179, -0.415], flash: 0 },
  gjalinis: { hip: [0.149, -0.196, -0.48], rot: [0.03, 0.1, 0], aim: [0.09, -0.19, -0.44], flash: 0.22 },
  lanciafrico: { hip: [0.17, -0.21, -0.4], rot: [0.03, 0.06, 0], aim: null, flash: 0.3 },
  // the casot's panel: low and to the right, its top edge under the crosshair, turned a little inwards
  panel: { hip: [0.34, -0.555, -0.69], rot: [0.12, -0.3, 0.04], aim: null, flash: 0 },
  // at the turret: the gun sits in front, centred, held with both hands
  mitraie: { hip: [0.09, -0.25, -0.34], rot: [0, 0, 0], aim: null, flash: 0.18 },
  // held low with both hands, the bar forward; no aiming
  motosee: { hip: [0.29, -0.348, -0.56], rot: [0.28, 0.335, 0.19], aim: null, flash: 0 }
}

const SWING = 0.42
/** The panel's strike: drawn back to the right, swept across in an arc, then back. */
const BASH = 0.5
/** How far the sight stays below the line of sight when aiming (m). */
const AIM_DROP = 0.035
const BOLT_CYCLE = 0.65

interface Slot {
  readonly id: WeaponId
  readonly model: WeaponModel
  readonly hold: Hold
  readonly leftBase: THREE.Vector3
  /** Rest transforms of the moving parts. */
  readonly rest: { o: THREE.Object3D; p: THREE.Vector3; r: THREE.Euler; v: boolean }[]
}

function makeSlot(id: WeaponId): Slot {
  const model = buildWeapon(id)
  const hold = HOLD[id]
  const leftBase = model.left ? model.left.clone() : new THREE.Vector3(-.32, -.38, .08)
  const rest: Slot["rest"] = []
  const parts = model.parts
  for (const o of [parts.mag, parts.slide, parts.barrels, parts.bolt, parts.bell, parts.frico, parts.pouch, parts.spinner, parts.lid, ...(parts.shells ?? [])])
    if (o) rest.push({ o, p: o.position.clone(), r: o.rotation.clone(), v: o.visible })
  model.root.visible = false
  return { id, model, hold, leftBase, rest }
}

/** Bake each remote weapon from its fresh rig before fitting the detailed model.
 * No bot has to rebuild a gun in the first few frames of a match. */
export async function prepareViewmodel(camera: THREE.PerspectiveCamera) {
  const slots = {} as Record<WeaponId, Slot>
  const pause = timeSlice()
  for (const id of WEAPON_IDS) {
    slots[id] = makeSlot(id)
    await pause()
    bakedWeapon(id, slots[id].model)
    await pause()
  }
  return createViewmodel(camera, slots)
}

export function createViewmodel(worldCamera: THREE.PerspectiveCamera, prepared?: Record<WeaponId, Slot>): Viewmodel {
  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(60, worldCamera.aspect, 0.01, 10)

  const illuminate = handLighting(scene, worldCamera)
  const muzzleLight = new THREE.PointLight(0xffb060, 0, 3, 2)
  scene.add(muzzleLight)

  const rig = new THREE.Group()
  scene.add(rig)
  const left = arm(-1), right = arm(1)
  const kick = recoil()
  const wall = clearance(worldCamera)
  const draw = drawWeapon()
  const cases = new THREE.Group()
  scene.add(cases)
  const actionParts = mechanism()
  const shells = ejector(rig, cases)
  const slots = prepared ?? {} as Record<WeaponId, Slot>
  for (const id of WEAPON_IDS) {
    slots[id] ??= makeSlot(id)
    rig.add(slots[id].model.root)
  }

  const flashMat = new THREE.SpriteMaterial({ map: flashTex(), blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, transparent: true })
  const flash = new THREE.Sprite(flashMat)
  flash.visible = false
  flash.renderOrder = 10

  // Preserve the screen position and apparent size when crossing from
  // the fixed hand FOV into the world (including when aiming).
  function toWorld(point: THREE.Vector3) {
    const k = Math.tan(THREE.MathUtils.degToRad(worldCamera.fov) / 2) / worldCamera.zoom / Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2)
    point.x *= k
    point.y *= k
    point.applyMatrix4(worldCamera.matrixWorld)
    return k
  }
  const item = deployment(left, worldCamera, toWorld)
  const inverseRig = new THREE.Quaternion()
  let cur: Slot | null = null
  let swingBell: ReturnType<typeof hangingBell> | undefined
  let previous: ViewmodelFrame | undefined
  let fireT = 9
  let spinA = 0
  let swingT = -1
  let bashT = -1
  let boltT = -1
  let loaded = true
  let t = 0
  let bob = 0
  let restBreath = 0
  let aimB = 0
  let sprintB = 0
  let crouchB = 0
  let airB = 0
  let speedB = 0
  let swayX = 0
  let swayY = 0
  let land = 0
  let wasGrounded = true
  let pend = 0
  let pendV = 0
  let prevX = 0
  let prevV = 0

  const A = { px: 0, py: 0, pz: 0, rx: 0, ry: 0, rz: 0 }
  const reloadMotion = loading(rig, left, right, A)

  let inspection: { progress: number; audio?: Pick<GameAudio, "play"> } | null = null

  function show(id: WeaponId) {
    inspection = null
    if (cur) cur.model.root.visible = false
    cur = slots[id]
    const bell = cur.model.parts.bell
    swingBell = bell && hangingBell(bell, worldCamera)
    cur.model.root.visible = true
    cur.model.root.add(right.root, left.root)
    kick.clear()
    wall.reset()
    swayX = swayY = 0
    fireT = 9
    previous = undefined
    pend = pendV = prevV = 0
    prevX = rig.position.x
    actionParts.mount(id, cur.model)
    cur.model.muzzle.add(flash)
    flash.scale.setScalar(cur.hold.flash)
    swingT = -1
    bashT = -1
    boltT = -1
  }

  /** Resets the moving parts to rest before animating them. */
  function rest(s: Slot) {
    for (const r of s.rest) {
      r.o.position.copy(r.p)
      r.o.rotation.copy(r.r)
      r.o.visible = r.v
    }
  }

  function update(dt: number, f: ViewmodelFrame) {
    dt = Math.min(dt, 0.1)
    t += dt
    if (camera.aspect !== worldCamera.aspect) {
      camera.aspect = worldCamera.aspect
      camera.updateProjectionMatrix()
    }

    const sw = draw.step(dt, cur?.id, show) ** 2
    if (!cur) return
    const s = cur
    const h = s.hold
    // Keep an interrupted reload in its last pose until below the screen.
    if (draw.lowering && previous) f = previous
    else previous = f
    rest(s)
    left.root.position.copy(s.leftBase)
    right.root.position.setScalar(0)
    left.root.quaternion.identity()
    reloadMotion.reset(f)
    A.px = A.py = A.pz = A.rx = A.ry = A.rz = 0

    const reload = f.reload !== null && f.reload < 1 ? f.reload : null
    const reloading = reload !== null
    if (reloading) boltT = -1
    const weight = WEIGHT[s.id]
    aimB = damp(aimB, f.aiming && !reloading && sw === 0 ? 1 : 0, 16 / weight, dt)
    sprintB = damp(sprintB, f.sprinting && !f.aiming && !reloading && swingT < 0 ? 1 : 0, 8, dt)
    crouchB = damp(crouchB, f.crouch ? 1 : 0, 10, dt)
    airB = damp(airB, f.grounded ? 0 : 1, 8, dt)
    if (f.grounded && !wasGrounded) land = 1
    wasGrounded = f.grounded
    land = damp(land, 0, 7, dt)
    speedB = damp(speedB, f.grounded ? clamp(f.speed / 6, 0, 1.4) : 0, 10, dt)
    // One side-to-side cycle per pair of footfalls, with a smooth dip on each.
    if (f.grounded) bob += dt * f.speed * Math.PI / stepDistance(f.crouch)

    // Steps
    const still = 1 - aimB * 0.85
    const bAmp = speedB * (1 + sprintB * 0.45) * still
    A.px += Math.sin(bob) * 0.012 * bAmp
    A.py += -(1 + Math.cos(2 * bob)) * 0.007 * bAmp
    A.rz += Math.sin(bob) * 0.02 * bAmp

    // look inertia (lookDx/lookDy like the mouse: + right, + down): the weapon lags behind
    // Look deltas are radians per frame. Use angular speed so that
    // sensitivity to turning is the same at different refresh rates.
    const lag = .02 * weight / Math.max(dt, .001)
    swayX = damp(swayX, clamp(-f.lookDx * lag, -.055, .055), 10 / weight, dt)
    swayY = damp(swayY, clamp(f.lookDy * lag, -.055, .055), 10 / weight, dt)
    const sk = 1 - aimB * 0.6
    A.px += swayX * sk
    A.py += swayY * sk
    A.ry -= swayX * 1.4 * sk
    A.rx += swayY * 1.2 * sk

    // jump, landing, sprint, crouch
    A.py += airB * 0.012 - land * 0.035
    A.rx += airB * 0.06 - land * 0.08
    A.px -= sprintB * 0.04
    A.py -= sprintB * 0.04
    A.pz += sprintB * 0.03
    A.rx -= sprintB * 0.32
    A.ry += sprintB * 0.65
    A.rz += sprintB * 0.25
    A.py -= crouchB * 0.012
    A.rz += crouchB * 0.06

    // sgnape: everything sways, gently
    if (f.sgnape) {
      A.px += Math.sin(t * 1.3) * 0.016
      A.py += Math.sin(t * 1.9) * 0.009
      A.rz += Math.sin(t * 1.1) * 0.09
      A.ry += Math.sin(t * 0.8) * 0.05
    }

    // Anchor the cheek and shoulder before the barrel rises. Only the
    // overlay moves here. Camera kick and the shot direction stay with game.ts.
    kick.step(dt)
    shells.step(dt)
    const lastShot = fireT
    fireT += dt
    A.pz += kick.back
    A.py += kick.back * .24
    A.rx += kick.pitch
    A.ry -= kick.roll * .65
    A.rz += kick.roll
    if (!reloading && f.mag !== undefined && s.id === "lanciafrico") loaded = f.mag > 0
    if (!reloading && s.id === "lanciafrico") s.model.parts.frico!.visible = loaded
    if (s.id === "gjalinis") s.model.parts.frico!.visible = f.henAtMouth
    if (!reloading && (s.id === "mandi" || s.id === "cramar" || s.id === "mulin")) {
      if (lastShot < .014 && fireT >= .014) shells.eject(s.id)
      const back = ramp(fireT, 0, .019)
      if (s.id === "mandi") s.model.parts.slide!.position.z += .034 * back * (f.mag === 0 ? 1 : 1 - ramp(fireT, .032, .086))
      if (s.id === "cramar") s.model.parts.bolt!.position.z += .046 * back * (1 - ramp(fireT, .023, .079))
    }

    // the Mulin's barrels turn with the spin; the miedi pumps while spraying
    if (s.id === "mulin") {
      spinA += f.spin * dt * 38
      s.model.parts.spinner!.rotation.z = spinA
      A.px += f.spin * Math.sin(t * 70) * 0.0015
    }
    // the Motosee shakes as it revs and cuts
    if (s.id === "motosee") {
      A.px += (0.15 + f.spin) * Math.sin(t * 90) * 0.002
      A.py += (0.15 + f.spin) * Math.sin(t * 77) * 0.0015
      // the chain runs as the engine takes up speed: a whole cutter's length makes the loop seamless
      spinA += f.spin * dt * 30
      s.model.parts.chain!.position.z = -(spinA % CHAIN_PERIOD)
    }
    if (s.id === "miedi" && !reloading) s.model.parts.pouch!.position.y += .012 * bump(fireT, 0, .12)

    // mescul slash: wind up to the right, sweep to the left
    if (swingT >= 0) {
      swingT += dt
      const p = swingT / SWING
      const k = p < 0.2 ? -0.5 * ramp(p, 0, 0.2) : p < 0.5 ? -0.5 + 1.8 * ramp(p, 0.2, 0.5) : 1.3 * (1 - ramp(p, 0.5, 1))
      A.ry += k * 0.9
      A.rz -= k * 0.5
      A.rx -= k * 0.2
      A.px -= k * 0.12
      A.pz -= bump(p, 0.2, 0.65) * 0.12
      if (p >= 1) swingT = -1
    }
    // panel strike: drawn back to the right, then swept across to the left, edge first, in a rising arc
    if (bashT >= 0) {
      bashT += dt
      const p = bashT / BASH
      const k = p < 0.22 ? -0.4 * ramp(p, 0, 0.22) : p < 0.55 ? -0.4 + 1.4 * ramp(p, 0.22, 0.55) : 1 - ramp(p, 0.55, 1)
      const arc = bump(p, 0.2, 0.7)
      A.px -= k * 0.42
      A.ry += k * 0.75
      A.rz -= k * 0.4
      A.py += arc * 0.16
      A.pz -= arc * 0.14
      A.rx -= arc * 0.15
      if (p >= 1) bashT = -1
    }

    // Open the trigger finger when lowering or sprinting. The fore-end
    // of a long gun rests across the palm, transverse to a vertical grip.
    const action = bump(fireT, 0, .117)
    const relax = Math.max(sw, sprintB, Number(reloading))
    actionParts.step(dt, t, action * (1 - relax), reloading, f.mag)
    const melee = s.id === "mescul" || s.id === "panel"
    right.pose(-.19, 0, 0, 1, .95 - .13 * relax, melee ? .93 : .58 + .28 * action - .37 * relax, .92)
    const cradle = s.id === "doplete" || s.id === "cjampanili" || s.id === "mescul" || s.id === "miedi"
    left.pose(cradle ? -1.26 : s.id === "motosee" ? 1.36 : -.17, 0, cradle ? .28 : 0, 1, .94 - .11 * sw, .87, .83)
    if (boltT >= 0 && !reloading) {
      const was = boltT
      boltT += dt
      const q = (boltT - .146) / BOLT_CYCLE
      if (q > 0) reloadMotion.cycle(s.model.parts.bolt!, q)
      if (was < .146 + .437 * BOLT_CYCLE && q >= .437) shells.eject(s.id)
      if (q >= 1) boltT = -1
    }
    let supporting = reload === null ? s.model.left !== null : reloadMotion.pose(s.id, s.model, reload, f)
    if (f.reload === 1 && s.id === "lanciafrico") loaded = true
    if (reloading || f.aiming || f.sprinting || sw || item.active || !rig.visible) inspection = null
    if (inspection) {
      const before = inspection.progress
      const p = inspection.progress = Math.min(1, before + dt / 1.86)
      supporting = reloadMotion.inspect(s.id, s.model, p, f.mag ?? 0)
      const { mag, slide, bolt, barrels, lid } = s.model.parts
      const cue = (at: number, sound: "reload_pull" | "reload_release" | "reload_insert" | "reload_close") => {
        if (before < at && p >= at) inspection?.audio?.play(sound, { volume: .51, rate: 1.08 })
      }
      if (mag) {
        cue(.182, "reload_release")
        cue(.554, "reload_insert")
      }
      if ((slide && f.mag) || s.id === "cramar") {
        cue(.68, "reload_pull")
        cue(.812, "reload_close")
      } else if (barrels || bolt || lid) {
        cue(.245, "reload_pull")
        cue(.736, "reload_close")
      }
      if (p >= 1) inspection = null
    }
    item.step(dt, A)

    // pendulum of the cramâr's pouch (the medic's `pouch` is a pump rod: it does not swing)
    if (s.id === "cramar" && s.model.parts.pouch) {
      const x = rig.position.x
      const v = (x - prevX) / Math.max(dt, 1e-3)
      const acc = (v - prevV) / Math.max(dt, 1e-3)
      prevX = x
      prevV = v
      pendV += (-60 * pend - 4 * pendV + clamp(acc, -30, 30) * 0.6 - A.rz * 30) * dt
      pend = clamp(pend + pendV * dt, -0.9, 0.9)
      s.model.parts.pouch.rotation.z = pend
      s.model.parts.pouch.rotation.x = Math.sin(t * 2.1) * 0.05 + swayY * 3
    }

    // Sweep past the lower right edge. The easing reaches zero velocity
    // at the swap, even when the selection reverses partway through.
    const arc = Math.sin(sw * Math.PI)
    A.px += .155 * sw - .037 * arc
    A.pz += .081 * sw
    A.ry -= .45 * sw
    A.rz += .53 * sw + .093 * arc

    // When looking at our feet, carry the gun a little further aside.
    const down = ramp(-worldCamera.rotation.x, .68, 1.42) * (1 - aimB) * (1 - sw)
    A.px += .074 * down
    A.py -= .059 * down
    A.rz -= .11 * down

    // final composition: hip ↔ aim, plus all the additions
    const [hx, hy, hz] = h.hip
    // When aiming the weapon rises to the centre but stays a hair below the line of sight: the top of the
    // sight ~3.5 cm below the eye, so the target in the centre stays uncovered.
    const aim = h.aim ?? [0, -s.model.sightH - AIM_DROP, hz - 0.04]
    // Keep melee swings and the mounted gun free. The physical reach is
    // measured in the extended pose, so tucking cannot clear its own probe.
    const reach = melee || s.id === "mitraie" || s.id === "motosee" ? 0 : -hz - s.model.muzzle.position.z
    const contact = wall.step(dt, f.trace, reach, hx * (1 - aimB), hy + (aim[1] - hy) * aimB, weight)
    const free = (1 - sw) * (1 - .75 * sprintB) * (reloading ? .32 : 1)
    const tuck = contact.tucked * free
    A.px -= .049 * contact.sideways * free
    A.ry += .29 * contact.sideways * free
    A.pz += .116 * tuck
    A.py -= .023 * tuck
    A.rx -= .49 * tuck
    A.rz += .22 * tuck
    rig.position.set(
      hx + (aim[0] - hx) * aimB + A.px,
      hy + (aim[1] - hy) * aimB + A.py - sw * .39,
      hz + (aim[2] - hz) * aimB + A.pz
    )
    const ka = 1 - aimB
    rig.rotation.set(h.rot[0] * ka + A.rx - sw * .79, h.rot[1] * ka + A.ry, h.rot[2] * ka + A.rz)

    inverseRig.copy(rig.quaternion).invert()
    item.pose(rig, inverseRig, supporting)
    if (left.root.visible) left.finish(inverseRig, rig.position)
    right.finish(inverseRig, rig.position)

    // Let the shoulders settle into a breath after stopping. The hands
    // and sleeves rise together, independently of the camera and aim ray.
    const busy = inspection || reloading || sw > 0 || item.active || swingT >= 0 || bashT >= 0 || fireT < .28
    const resting = f.grounded && !busy && !f.sprinting ? 1 - ramp(f.speed, .06, 1.35) : 0
    restBreath = damp(restBreath, resting, resting > restBreath ? 3.2 : 10, dt)
    const breath = restBreath * (1 - .91 * aimB) * (1 - .48 * crouchB)
    // A quicker inhale, a longer release, then a short rest. The wrists
    // lag the chest a little and trace a shallow arc as the stock rises.
    const cycle = (t / 4.1 + .021 * Math.sin(.79 * t)) % 1
    const chest = 2 * (ramp(cycle, 0, .39) - ramp(cycle, .39, .94)) - 1
    const arcBreath = Math.sin(cycle * 2 * Math.PI)
    rig.position.x += .0032 * breath * arcBreath
    rig.position.y += .0085 * breath * chest
    rig.position.z -= .004 * breath * chest
    rig.rotation.x += .012 * breath * (chest - .24 * arcBreath)
    rig.rotation.y += .003 * breath * (arcBreath + .45 * chest)
    rig.rotation.z -= .008 * breath * (chest + .35 * arcBreath)
    swingBell?.(dt)

    // flash
    flash.visible = fireT < 0.05 && h.flash > 0
    if (flash.visible) flashMat.rotation = (t * 37) % 6.28
    muzzleLight.intensity = Math.max(0, 1 - fireT / 0.07) * 4 * (h.flash > 0 ? 1 : 0)
    if (muzzleLight.intensity > 0) {
      scene.updateMatrixWorld()
      s.model.muzzle.getWorldPosition(muzzleLight.position)
    }
  }

  return {
    scene,
    camera,
    illuminate,
    remodel(id, detailed) {
      // The file may arrive in the middle of a reload: the parts go on their pivots at rest.
      const s = slots[id]
      // the reload's hens are copies of the hen at the mouth: made again from the new one
      if (id === "gjalinis") reloadMotion.clearHens()
      const now = s.rest.map(({ o }) => ({ p: o.position.clone(), r: o.rotation.clone() }))
      for (const { o, p, r } of s.rest) {
        o.position.copy(p)
        o.rotation.copy(r)
      }
      remodel(s.model, detailed)
      s.rest.forEach(({ o }, i) => {
        o.position.copy(now[i].p)
        o.rotation.copy(now[i].r)
      })
    },
    setWeapon(id) {
      if (!cur) show(id)
      else draw.select(id)
    },
    resetWeapon(id) {
      actionParts.reset()
      draw.reset()
      show(id)
      for (const casing of cases.children) casing.visible = false
      item.reset()
      loaded = wasGrounded = true
      aimB = sprintB = crouchB = airB = speedB = 0
      restBreath = swayX = swayY = land = bob = spinA = 0
      flash.visible = false
      muzzleLight.intensity = 0
    },
    inspect(audio) {
      if (cur && WEAPONS[cur.id].reloadTicks && !inspection && rig.visible && boltT < 0 && fireT > .15)
        inspection = { progress: 0, audio }
    },
    fire(audio) {
      inspection = null
      if (!cur) return
      if (cur.id === "mescul") {
        swingT = 0
        return
      }
      if (cur.id === "panel") {
        bashT = 0
        return
      }
      actionParts.shot(audio)
      kick.fire(cur.id, aimB)
      fireT = 0
      if (cur.id === "cjampanili") boltT = 0
      if (cur.id === "lanciafrico") loaded = false
    },
    deploy: item.start,
    get release() { return rig.visible ? item.release : null },
    update,
    setVisible(v) {
      rig.visible = cases.visible = v
    },
    muzzleWorld(target) {
      if (!cur) return target.setFromMatrixPosition(worldCamera.matrixWorld)
      scene.updateMatrixWorld()
      cur.model.muzzle.getWorldPosition(target)
      toWorld(target)
      return target
    }
  }
}
