/**
 * Preview of avatars, viewmodel and effects. On the left the world in third person,
 * on the right first person with the weapon cycling. Keys: 1-6 weapon, F fire,
 * R reload, I inspect, G bomb, M mine, E explosion, P pause the automatic cycle. With ?w=gjalinis
 * it stays on one weapon.
 */
import * as THREE from "three"
import { createAvatar } from "../avatars.ts"
import type { AvatarPose } from "../contracts.ts"
import { firstPerson } from "../firstperson.ts"
import { createFx } from "../fx.ts"
import { createLook, lookFromUrl } from "../looks.ts"
import { prepareFabric } from "../models/people.ts"
import { loadDetailed } from "../models/detailed.ts"
import { createViewmodel } from "../viewmodel.ts"
import { MOVE } from "../../shared/movement.ts"
import type { PickupKind } from "../../shared/map.ts"
import { WEAPONS, WEAPON_IDS, type WeaponId } from "../../shared/weapons.ts"

const renderer = new THREE.WebGLRenderer({ antialias: true })
renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
renderer.shadowMap.enabled = true
renderer.toneMapping = THREE.ACESFilmicToneMapping
renderer.autoClear = false
document.body.appendChild(renderer.domElement)
const info = document.getElementById("info")!
// With a look other than the current one the view is not split: first person only.
const style = createLook(lookFromUrl(), renderer)

// a bit of plaçute at sunset
const scene = new THREE.Scene()
scene.background = new THREE.Color(0xe8b98a)
scene.fog = new THREE.Fog(0xe8b98a, 25, 70)
scene.add(new THREE.HemisphereLight(0xffe2b8, 0x5a4a3a, 1.2))
const sun = new THREE.DirectionalLight(0xffc27a, 2.6)
sun.position.set(-10, 12, 6)
sun.castShadow = true
sun.shadow.mapSize.set(2048, 2048)
Object.assign(sun.shadow.camera, { left: -14, right: 14, top: 14, bottom: -14 })
scene.add(sun)
const ground = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), new THREE.MeshStandardMaterial({ color: 0xb8a58a, roughness: 1 }))
ground.rotation.x = -Math.PI / 2
ground.receiveShadow = true
scene.add(ground)
const wall = new THREE.Mesh(new THREE.BoxGeometry(14, 4, 0.6), new THREE.MeshStandardMaterial({ color: 0xd8cbb0, roughness: 0.9 }))
wall.position.set(0, 2, -9)
wall.receiveShadow = wall.castShadow = true
scene.add(wall)

const tpCam = new THREE.PerspectiveCamera(50, 1, 0.1, 200)
const fpCam = new THREE.PerspectiveCamera(80, 1, 0.05, 200)
fpCam.position.set(0, 1.62, 6)
scene.add(fpCam)

const fx = createFx(scene)
const vm = createViewmodel(fpCam)
void prepareFabric().catch(console.warn)
void loadDetailed(style.id === "ver", (id, model) => vm.remodel(id, model)).catch(console.warn)

// ?aw=doplete: every actor holds that weapon; ?cam=x,y,z,lx,ly,lz: a fixed camera on them, without the first-person weapon
const params = new URLSearchParams(location.search)
const actorWeapon = WEAPON_IDS.find((id) => id === params.get("aw")) ?? null
const fixedCam = params.get("cam")?.split(",").map(Number) ?? null

// avatars: per team, one per behaviour
type Act = "walk" | "run" | "crouch" | "death" | "jump" | "idle"
interface Actor {
  avatar: ReturnType<typeof createAvatar>
  act: Act
  ox: number
  oz: number
  weapon: WeaponId
  shield: boolean
  carrier: boolean
  sgnape: boolean
}
const acts: Act[] = ["walk", "run", "crouch", "death", "jump", "idle"]
const actors: Actor[] = []
for (const [ti, team] of (["benandanti", "malandanti"] as const).entries())
  acts.forEach((act, i) => {
    const avatar = createAvatar(team, team === "benandanti" ? `Toni ${act}` : `Strie ${act}`)
    avatar.setLabelVisible(true)
    scene.add(avatar.object)
    actors.push({
      avatar,
      act,
      ox: (i - 2.5) * 2.2,
      oz: ti ? -4 : 0,
      weapon: actorWeapon ?? WEAPON_IDS[(i + ti * 3) % WEAPON_IDS.length],
      shield: act === "idle" && ti === 0,
      carrier: act === "walk" || (act === "idle" && ti === 1),
      sgnape: act === "idle" || act === "run"
    })
  })

function poseOf(a: Actor, t: number): AvatarPose {
  const base = { pitch: Math.sin(t * 0.7) * 0.5, crouch: false, grounded: true, alive: true, weapon: a.weapon, firing: false, shield: a.shield, carrier: a.carrier, sgnape: a.sgnape }
  const circle = (r: number, w: number) => {
    const ang = t * w
    // tangent of the circle: direction of travel, hence yaw
    const vx = -Math.sin(ang) * r * w
    const vz = Math.cos(ang) * r * w
    return { x: a.ox + Math.cos(ang) * r, z: a.oz + Math.sin(ang) * r, vx, vz, yaw: Math.atan2(-vx, -vz) }
  }
  switch (a.act) {
    case "walk":
      return { ...base, y: 0, ...circle(0.7, 3 / 0.7) }
    case "run":
      return { ...base, y: 0, ...circle(0.8, 6.5 / 0.8) }
    case "crouch":
      return { ...base, y: 0, crouch: true, ...circle(0.6, 2.2 / 0.6) }
    case "jump": {
      const time = t % 1.25
      const y = Math.max(0, time * (MOVE.jump - MOVE.gravity * time / 2))
      return { ...base, x: a.ox, z: a.oz, y, vx: 0, vy: y ? MOVE.jump - MOVE.gravity * time : 0, vz: -2, yaw: 0, grounded: y === 0 }
    }
    case "death":
      return { ...base, x: a.ox, z: a.oz, y: 0, vx: 0, vz: 0, yaw: t * 0.3, alive: t % 5 < 1.5 }
    default:
      return { ...base, x: a.ox, z: a.oz, y: 0, vx: 0, vz: 0, yaw: Math.sin(t * 0.5) * 1.2, firing: true }
  }
}

// automatic cycle of the first-person weapon
const fixed = WEAPON_IDS.indexOf(new URLSearchParams(location.search).get("w") as WeaponId)
let auto = fixed < 0
/** `timeScale` slows or stops the preview's time, to catch an animation at a given moment. */
const force = { aim: null as boolean | null, walk: null as boolean | null, timeScale: 1 }
// ?still: the weapon at rest on the hip (?still=aim: aimed), to look at the model
const still = new URLSearchParams(location.search).get("still")
if (still !== null) {
  force.walk = false
  force.aim = still === "aim"
}
let wIndex = Math.max(0, fixed)
let wTimer = 0
let fireAcc = 0
let lastLook = 0
/** The shown weapon's magazine, so the hen cannon shows what is in it as in the game. */
const ammo = { mag: 0, reserve: 0, lastShot: -9, reload: null as { at: number; mag: number; reserve: number } | null }
const fill = () => {
  const w = WEAPONS[WEAPON_IDS[wIndex]]
  Object.assign(ammo, { mag: w.magazine, reserve: w.reserve, lastShot: -9, reload: null })
}
fill()
function reload() {
  const w = WEAPONS[WEAPON_IDS[wIndex]]
  if (w.reloadTicks <= 0 || ammo.reload || ammo.mag >= w.magazine || ammo.reserve <= 0) return
  ammo.reload = { at: t, mag: ammo.mag, reserve: ammo.reserve }
}
vm.setWeapon(WEAPON_IDS[wIndex])
const muzzle = new THREE.Vector3()
const target = new THREE.Vector3()

function shoot() {
  const id = WEAPON_IDS[wIndex]
  if (WEAPONS[id].magazine > 0) {
    if (ammo.mag <= 0 || ammo.reload) return
    ammo.mag--
  }
  ammo.lastShot = t
  vm.fire()
  const mode = WEAPONS[id].mode
  if (mode === "melee" || mode === "held") return
  vm.muzzleWorld(muzzle)
  const m: [number, number, number] = [muzzle.x, muzzle.y, muzzle.z]
  if (mode !== "beam") fx.muzzle(m)
  if (mode === "projectile") return
  for (let i = 0; i < WEAPONS[id].pellets; i++) {
    target.set((Math.random() - 0.5) * 3, 1 + Math.random() * 2.2, -8.7)
    const end: [number, number, number] = [target.x, target.y, target.z]
    fx.tracer(m, end, id)
    fx.impact(end)
  }
}

document.addEventListener("keydown", e => {
  const n = Number(e.key)
  if (n >= 1 && n <= 6) {
    wIndex = n - 1
    vm.setWeapon(WEAPON_IDS[wIndex])
    fill()
  }
  if (e.key === "f") shoot()
  if (e.key === "r") reload()
  if (!e.repeat && e.key === "i") vm.inspect()
  if (!e.repeat && e.key === "g") vm.deploy("sgnape")
  if (!e.repeat && e.key === "m") vm.deploy("mine")
  if (e.key === "e") fx.explosion([0, 0.3, -3], Math.random() < 0.5 ? "frico" : "sgnape", 0)
  if (e.key === "p") auto = !auto
})

// projectiles in flight and some background effects
const proj: ["frico" | "sgnape", number, number, number][] = []
const kinds: PickupKind[] = ["frico", "gubane", "sgnape", "munizions", "lanciafrico"]
let fxTimer = 0
let fxStep = 0

function resize() {
  renderer.setSize(innerWidth, innerHeight)
}
window.addEventListener("resize", resize)
resize()

const clock = new THREE.Clock()
let t = 0
// frames per second over half a second, for `scripts/render-fps.ts`
let frames = 0
let fpsT = performance.now()
let fps = 0
function frame() {
  const dt = Math.min(clock.getDelta(), 0.05) * force.timeScale
  t += dt
  frames++
  const now = performance.now()
  if (now - fpsT > 500) {
    fps = (frames * 1000) / (now - fpsT)
    frames = 0
    fpsT = now
  }
  renderer.info.reset()

  for (const a of actors) {
    const p = poseOf(a, t)
    a.avatar.update(dt, p)
    if (a.act === "idle" && Math.random() < dt * 3) a.avatar.flash()
  }

  // weapon cycle: raise, fire, reload, bomb, switch
  if (auto) {
    wTimer += dt
    const id = WEAPON_IDS[wIndex]
    const w = WEAPONS[id]
    if (wTimer > 0.6 && wTimer < 2.2) {
      fireAcc += dt
      if (fireAcc > Math.max(w.cooldownTicks / 60, 0.12)) {
        fireAcc = 0
        shoot()
      }
    }
    if (wTimer > 2.3 && wTimer - dt <= 2.3) reload()
    if (wTimer > 2.3 + w.reloadTicks / 60 + 0.2 && wTimer - dt <= 2.3 + w.reloadTicks / 60 + 0.2) vm.deploy("sgnape")
    if (wTimer > 3.4 + w.reloadTicks / 60) {
      wTimer = 0
      wIndex = (wIndex + 1) % WEAPON_IDS.length
      vm.setWeapon(WEAPON_IDS[wIndex])
      fill()
    }
  }
  const look = Math.sin(t * 0.9) * 0.15
  fpCam.rotation.set(Math.sin(t * 0.6) * 0.05, look, 0, "YXZ")
  const lookDx = -(look - lastLook)
  lastLook = look
  const walking = force.walk ?? Math.sin(t * 0.25) > 0
  const w = WEAPONS[WEAPON_IDS[wIndex]]
  const progress = ammo.reload ? Math.min(1, (t - ammo.reload.at) / (w.reloadTicks / 60)) : 0
  if (ammo.reload && progress >= 1) {
    const take = Math.min(w.magazine - ammo.reload.mag, ammo.reload.reserve)
    Object.assign(ammo, { mag: ammo.reload.mag + take, reserve: ammo.reload.reserve - take, reload: null })
  }
  const view = firstPerson({
    chosen: WEAPON_IDS[wIndex],
    mount: null,
    alive: true,
    aim: 0,
    baseFov: 75,
    aspect: innerWidth / innerHeight,
    look: { yaw: 0, pitch: 0 },
    mag: ammo.mag,
    reserve: ammo.reserve,
    sinceShot: t - ammo.lastShot,
    reload: ammo.reload && { progress, mag: ammo.reload.mag, reserve: ammo.reload.reserve }
  })
  vm.update(dt, {
    speed: walking ? 5 : 0,
    grounded: true,
    aiming: force.aim ?? Math.sin(t * 0.37) > 0.7,
    sprinting: walking && Math.sin(t * 0.21) > 0.85,
    crouch: false,
    lookDx,
    lookDy: 0,
    spin: Math.max(0, Math.sin(t * 0.5)),
    sgnape: Math.sin(t * 0.13) > 0.8,
    henAtMouth: view.henAtMouth,
    reloadHens: view.reloadHens,
    mag: ammo.mag,
    reloadRounds: Math.min(w.magazine - ammo.mag, ammo.reserve),
    reload: ammo.reload && progress
  })

  // background effects in the third-person view
  fxTimer += dt
  if (fxTimer > 1.1) {
    fxTimer = 0
    fxStep++
    const x = ((fxStep * 3.7) % 10) - 5
    if (fxStep % 3 === 0) fx.explosion([x, 0.3, 4], fxStep % 2 ? "frico" : "sgnape", 0)
    if (fxStep % 3 === 1) fx.padBurst([x, 0.05, 4])
    if (fxStep % 3 === 2) fx.pickupBurst([x, 0.5, 4], kinds[fxStep % kinds.length])
    fx.hitPuff([-x, 1.5, -2], fxStep % 2 === 0)
  }
  proj.length = 0
  for (let i = 0; i < 3; i++) {
    const ph = (t * 0.5 + i / 3) % 1
    proj.push([i % 2 ? "sgnape" : "frico", -6 + ph * 12, 0.5 + Math.sin(ph * Math.PI) * 3, 2 + i])
  }
  fx.projectiles(proj)

  const ang = t * 0.08
  tpCam.position.set(Math.sin(ang) * 14, 5, 6 + Math.cos(ang) * 8)
  tpCam.lookAt(0, 1, -1)
  fx.update(dt, tpCam)

  const W = innerWidth
  const H = innerHeight
  if (style.id !== "cumo") {
    // closer to the actors than the split view: the look is judged on them
    fpCam.position.z = 3.4
    fpCam.fov = 62
    if (fixedCam?.length === 6) {
      fpCam.position.set(fixedCam[0], fixedCam[1], fixedCam[2])
      fpCam.lookAt(fixedCam[3], fixedCam[4], fixedCam[5])
      fpCam.fov = 40
    }
    fpCam.aspect = vm.camera.aspect = W / H
    fpCam.updateProjectionMatrix()
    vm.camera.updateProjectionMatrix()
    fpCam.updateMatrixWorld()
    style.render(scene, fpCam, fixedCam ? null : vm)
    info.textContent = `fps ${fps.toFixed(0)}  weapon: ${WEAPON_IDS[wIndex]}`
    requestAnimationFrame(frame)
    return
  }
  // left: third person; right: first person + weapon
  const split = Math.floor(W * 0.4)
  renderer.setScissorTest(true)
  renderer.setViewport(0, 0, split, H)
  renderer.setScissor(0, 0, split, H)
  tpCam.aspect = split / H
  tpCam.updateProjectionMatrix()
  renderer.clear()
  renderer.render(scene, tpCam)
  renderer.setViewport(split, 0, W - split, H)
  renderer.setScissor(split, 0, W - split, H)
  fpCam.aspect = (W - split) / H
  fpCam.updateProjectionMatrix()
  fpCam.updateMatrixWorld()
  renderer.clear()
  renderer.render(scene, fpCam)
  renderer.clearDepth()
  renderer.render(vm.scene, vm.camera)
  renderer.setScissorTest(false)

  info.textContent = `fps ${fps.toFixed(0)}  weapon: ${WEAPON_IDS[wIndex]}   [1-6 weapon, F fire, R reload, I inspect, G bomb, M mine, E explosion, P ${auto ? "pause" : "resume"} cycle]\ndraw calls: ${renderer.info.render.calls}`
  requestAnimationFrame(frame)
}
renderer.info.autoReset = false
requestAnimationFrame(frame)
Object.assign(window, { __preview: { vm, fx, actors, force, setAuto: (v: boolean) => (auto = v), pick: (i: number) => (vm.setWeapon(WEAPON_IDS[(wIndex = i)]), fill()), shoot, reload, ammo, time: () => t } })
