/**
 * The other players: peasant benandanti and sorcerer malandanti.
 * All players on a side share the same fitted meshes. Each avatar fades independently.
 */
import * as THREE from "three"
import type { Avatar, AvatarPose } from "./contracts.ts"
import type { Team } from "../shared/map.ts"
import { TEAM_INFO } from "../shared/folklore.ts"
import { WEAPONS, type WeaponId } from "../shared/weapons.ts"
import { Baker, bakedMaterial, canvasTexture, clamp, damp, flashTex, ramp, rng } from "./models/kit.ts"
import { blink, followThrough } from "./models/tailoring.ts"
import { actors, compactOutfit, distant } from "./models/distance.ts"
import { partsOf, travellerFabric } from "./models/people.ts"
import { locomotion, SHANK, SOLE, THIGH } from "./models/gait.ts"
import { faceAim, stance as createStance } from "./models/stance.ts"
import { collapse } from "./models/ragdoll.ts"
import { drawWeapon, recoil } from "./models/handling.ts"
import { throwing } from "./models/throw.ts"
import { hangingBell } from "./models/bell.ts"
import { distantWeapon } from "./models/detailed.ts"
import { bakedWeapon } from "./models/weapons.ts"

const HIP = 0.92
const SHOULDER_Y = 0.46
const AIM_Y = 0.4

const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d)
const cyl = (rt: number, rb: number, h: number, s = 12) => new THREE.CylinderGeometry(rt, rb, h, s)
const ball = (r: number, w = 9, h = 6) => new THREE.SphereGeometry(r, w, h)
const oval = (x: number, y: number, z: number) => ball(1).scale(x, y, z)

// --- pieces shared across all teams -----------------------------------------------------
let shared: {
  cheeks: THREE.BufferGeometry
  frico: THREE.BufferGeometry
  aura: THREE.BufferGeometry
  auraMat: THREE.MeshBasicMaterial
  flashTex: THREE.Texture
} | null = null

function sharedParts() {
  if (shared) return shared
  const cheeks = new Baker().add(oval(0.012, 0.008, 0.005), 0xd8505a, 0, 0.115, -0.12).build()
  // the stolen frico wheel, strapped to the back with two straps
  const fb = new Baker().add(cyl(0.32, 0.32, 0.08, 14), 0xf0b850, 0, 0, 0, Math.PI / 2).add(new THREE.TorusGeometry(0.31, 0.03, 5, 14), 0xc98a2e, 0, 0, 0)
  const r = rng(42)
  for (let i = 0; i < 14; i++) {
    const a = r() * Math.PI * 2
    const d = r() * 0.26
    fb.add(cyl(0.02 + r() * 0.03, 0.02, 0.01, 6), 0xa86a20, Math.cos(a) * d, Math.sin(a) * d, 0.042, Math.PI / 2)
  }
  fb.add(box(0.05, 0.05, 0.7), 0x5a3a20, 0.16, 0, -0.25, 0.9).add(box(0.05, 0.05, 0.7), 0x5a3a20, -0.16, 0, -0.25, 0.9)
  const tex = canvasTexture("aura", 64, 128, (g, w, h) => {
    const grd = g.createLinearGradient(0, 0, 0, h)
    grd.addColorStop(0, "rgba(255,240,180,0)")
    grd.addColorStop(0.5, "rgba(255,230,150,0.5)")
    grd.addColorStop(1, "rgba(255,240,180,0)")
    g.fillStyle = grd
    g.fillRect(0, 0, w, h)
    g.fillStyle = "rgba(255,255,230,0.6)"
    for (let i = 0; i < 18; i++) g.fillRect(((i * 37) % w) | 0, ((i * 53) % h) | 0, 2, 18)
  })
  shared = {
    cheeks,
    frico: fb.build(),
    aura: new THREE.SphereGeometry(1, 14, 10),
    auraMat: new THREE.MeshBasicMaterial({
      map: tex,
      color: 0xffd98a,
      transparent: true,
      opacity: 0.55,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide
    }),
    flashTex: flashTex()
  }
  return shared
}

/** How each weapon is held in third person ("aim" space, in front of the chest). */
const GRIP: Record<WeaponId, { p: [number, number, number]; r: [number, number, number] }> = {
  mescul: { p: [0.16, -0.12, -0.28], r: [0.9, 0.15, 0.2] },
  mandi: { p: [0.14, -0.02, -0.42], r: [0, 0, 0] },
  cramar: { p: [0.13, -0.1, -0.3], r: [0, 0, 0] },
  doplete: { p: [0.13, -0.1, -0.3], r: [0, 0, 0] },
  cjampanili: { p: [0.13, -0.1, -0.28], r: [0, 0, 0] },
  mulin: { p: [0.15, -0.16, -0.26], r: [0, 0, 0] },
  miedi: { p: [0.14, -0.12, -0.28], r: [0, 0, 0] },
  gjalinis: { p: [0.15, -0.13, -0.2], r: [0, 0, 0] },
  lanciafrico: { p: [0.16, -0.13, -0.24], r: [0, 0, 0] },
  // the panel across the chest, held by its right edge: a shield in front of the body
  panel: { p: [0.3, -0.12, -0.32], r: [0, 0, 0] },
  mitraie: { p: [0.14, -0.1, -0.3], r: [0, 0, 0] },
  motosee: { p: [0.15, -0.16, -0.24], r: [0, 0, 0] }
}

const NOTHING = new THREE.BufferGeometry()

function nameLabel(name: string, color: string) {
  const c = document.createElement("canvas")
  c.width = 256
  c.height = 64
  const g = c.getContext("2d")!
  g.font = "bold 34px Barlow, sans-serif"
  g.textAlign = "center"
  g.textBaseline = "middle"
  g.lineWidth = 7
  g.strokeStyle = "rgba(10,8,6,0.85)"
  g.strokeText(name, 128, 34, 248)
  g.fillStyle = color
  g.fillText(name, 128, 34, 248)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

const tmpV = new THREE.Vector3()
const tmpW = new THREE.Vector3()
const Z_NEG = new THREE.Vector3(0, 0, -1)

export function createAvatar(team: Team, name: string, firstPerson = false): Avatar {
  const sp = sharedParts()
  const mat = bakedMaterial().clone()
  mat.flatShading = false
  const fabric = new THREE.MeshStandardMaterial({ map: travellerFabric(), vertexColors: true, roughness: 0.88, side: THREE.DoubleSide })
  let p = partsOf(team)

  const object = new THREE.Group()
  const body = new THREE.Group() // pivot at the feet: falling and staggering
  object.add(body)
  const mesh = (geo: THREE.BufferGeometry, parent: THREE.Object3D, m: THREE.Material = fabric) => {
    const x = new THREE.Mesh(geo, m)
    x.castShadow = x.receiveShadow = true
    parent.add(x)
    return x
  }
  const pivot = (parent: THREE.Object3D, x = 0, y = 0, z = 0) => {
    const g = new THREE.Group()
    g.position.set(x, y, z)
    parent.add(g)
    return g
  }

  const hips = pivot(body, 0, HIP, 0)
  const pelvis = mesh(p.pelvis, hips)
  const legs = [-1, 1].map((s) => {
    const thighP = pivot(hips, s * 0.094, -0.02, 0)
    const thigh = mesh(p.thigh, thighP)
    const knee = pivot(thighP, 0, -THIGH, 0)
    const shin = mesh(p.shin, knee)
    const ankle = pivot(knee, 0, -SHANK, 0)
    const boot = mesh(p.boot, ankle)
    return { thighP, knee, ankle, thigh, shin, boot }
  })
  const gait = locomotion(hips, pelvis, legs, firstPerson)
  const spine = pivot(hips, 0, 0.06, 0)
  const toss = throwing(spine)
  const torso = mesh(p.torso, spine)
  const gear = mesh(p.gear, spine)
  gear.position.y = .455
  const pouches = p.pockets.map((g, i) => {
    const m = mesh(g, spine)
    m.position.set(i ? .134 : -.134, .067, -.094)
    return m
  })
  const seed = rng(object.id * 1237)() * 3.2
  const fabricMotion = followThrough(gear, pouches, seed)
  const neck = pivot(spine, 0, 0.56, 0)
  const head = mesh(p.head, neck)
  const cheeks = mesh(sp.cheeks, neck, mat)
  cheeks.visible = false
  const frico = mesh(sp.frico, spine, mat)
  frico.position.set(0, 0.3, 0.34)
  frico.visible = false
  const aim = pivot(spine, 0, AIM_Y, 0)
  const weapon = new THREE.Mesh(bakedWeapon("mandi").geometry, mat)
  weapon.castShadow = true
  aim.add(weapon)
  const muzzleFlash = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: sp.flashTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, color: 0xffd090 })
  )
  muzzleFlash.visible = false
  weapon.add(muzzleFlash)
  const arms = [1, -1].map((s) => {
    const a = mesh(p.arm, spine)
    a.position.set(s * 0.195, SHOULDER_Y - 0.016, 0)
    const h = mesh(p.hand, spine)
    return { a, h, s, lower: mesh(p.forearm, spine) }
  })
  // The world pass must cast a complete silhouette without a second
  // weapon, face or pair of arms between the eye and the ground. Depth
  // passes for ambient occlusion also skip non-depth-writing materials.
  const silhouette = firstPerson ? new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }) : null
  if (silhouette) {
    for (const part of [head, gear, weapon, ...arms.flatMap(({ a, lower, h }) => [a, lower, h])])
      (part as THREE.Mesh).material = silhouette
    object.name = "first-person-body"
    legs.forEach(({ boot }, i) => { boot.name = i ? "right-boot" : "left-boot" })
  }
  const aura = new THREE.Mesh(sp.aura, sp.auraMat)
  aura.visible = false
  body.add(aura)

  const labelMat = new THREE.SpriteMaterial({ map: nameLabel(name, TEAM_INFO[team].color), depthWrite: false, transparent: true })
  const label = new THREE.Sprite(labelMat)
  label.scale.set(1.3, 0.325, 1)
  label.visible = false
  label.renderOrder = 5
  object.add(label)

  let curWeapon: WeaponId | null = null
  /** The detailed model in hand, and the baked geometry that stands in for it while fading. */
  let detail: THREE.Object3D | null = null
  let swingBell: ReturnType<typeof hangingBell> | undefined
  let detailOf: THREE.Object3D | null = null
  let plain: THREE.BufferGeometry = weapon.geometry
  let leftGrip: THREE.Vector3 | null = null
  let labelOn = false
  let t = Math.random() * 10
  const kick = recoil()
  const draw = drawWeapon(0)
  let loading: WeaponId | null = null
  let progress = 0
  let reloadProgress: ((p: number, pose: AvatarPose) => void) | undefined
  const toPart = new THREE.Vector3()
  const supportGrip = new THREE.Vector3(-.064, -.043, -.029)
  let flashT = 9
  let deadT = -1
  let fall: ReturnType<typeof collapse> | null = null
  let lastLive: AvatarPose | null = null
  let fading = false
  let pitch = 0
  const motion = createStance()
  let elbow = .54

  function setWeapon(id: WeaponId) {
    if (curWeapon !== id) {
      kick.clear()
      flashT = 9
      if (loading !== id) loading = null
    }
    curWeapon = id
    const b = bakedWeapon(id)
    plain = b.geometry
    detail?.removeFromParent()
    detailOf = firstPerson ? null : distantWeapon(id)
    detail = detailOf?.clone() ?? null
    const bell = detail?.getObjectByName("bell")
    swingBell = bell && hangingBell(bell)
    if (detail) {
      detail.traverse((o) => {
        o.castShadow = weapon.castShadow
      })
      detail.visible = !fading
      weapon.add(detail)
    }
    weapon.geometry = detail && !fading ? NOTHING : plain
    // at the turret the weapon is the turret's own, drawn by the world
    weapon.visible = id !== "mitraie"
    muzzleFlash.position.copy(detail?.getObjectByName("muzzle")?.position ?? b.muzzle)
    muzzleFlash.scale.setScalar(id === "lanciafrico" ? 0.6 : id === "doplete" ? 0.5 : 0.35)
    leftGrip = b.left
    const g = GRIP[id]
    weapon.position.set(...g.p)
    weapon.rotation.set(...g.r)
  }

  function setFade(o: number) {
    const tr = o < 0.999
    if (tr !== fading) {
      fading = tr
      fabric.transparent = tr
      fabric.depthWrite = !tr
      fabric.needsUpdate = true
      mat.transparent = tr
      mat.depthWrite = !tr
      mat.needsUpdate = true
      // a detailed weapon shares its materials with everyone: the baked one does the fading
      if (detail) {
        detail.visible = !tr
        weapon.geometry = tr ? plain : NOTHING
      }
    }
    fabric.opacity = o
    mat.opacity = o
  }

  // Solve the elbow in shoulder space, using the down/outward pole to keep the bend stable.
  const pole = new THREE.Vector3()
  function reach({ a, h, lower, s }: (typeof arms)[number], to: THREE.Vector3) {
    tmpW.subVectors(to, a.position)
    const length = Math.max(0.001, tmpW.length())
    tmpW.divideScalar(length)
    pole.set(s * elbow, -1, 0.27)
    pole.addScaledVector(tmpW, -pole.dot(tmpW)).normalize()
    const along = Math.min(length, (length * length + 0.31 ** 2 - 0.285 ** 2) / (2 * length))
    const offset = Math.sqrt(Math.max(0, 0.31 ** 2 - along ** 2))
    lower.position.copy(a.position).addScaledVector(tmpW, along).addScaledVector(pole, offset)
    const point = (mesh: THREE.Mesh, target: THREE.Vector3, rest: number) => {
      tmpW.subVectors(target, mesh.position)
      mesh.scale.z = Math.max(0.01, tmpW.length() / rest)
      mesh.quaternion.setFromUnitVectors(Z_NEG, tmpW.normalize())
    }
    point(a, lower.position, 0.31)
    point(lower, to, 0.285)
    h.position.copy(to)
    h.quaternion.copy(lower.quaternion)
    h.scale.x = s
  }

  let far = false
  function dress() {
    const outfit = far ? compactOutfit(p) : p
    pelvis.geometry = outfit.pelvis
    torso.geometry = outfit.torso
    head.geometry = outfit.head
    gear.visible = !far
    for (const pocket of pouches) pocket.visible = !far
    for (const l of legs) {
      l.thigh.geometry = outfit.thigh
      l.shin.geometry = outfit.shin
      l.boot.geometry = outfit.boot
    }
    for (const a of arms) {
      a.a.geometry = outfit.arm
      a.lower.geometry = outfit.forearm
      a.h.geometry = outfit.hand
    }
  }
  actors.set(object, (camera, quality) => {
    const next = distant(object.position.distanceTo(camera.position), camera.getEffectiveFOV(), quality, far)
    if (far === next) return
    far = next
    dress()
  })

  return {
    object,
    get fallenAt() {
      return fall?.center ?? null
    },
    update: function update(dt, pose: AvatarPose) {
      // A shadow-only face, weapon and arms have no pass to draw on
      // presets using contact shadows. Restore them on live quality changes.
      if (silhouette) silhouette.visible = head.castShadow
      dt = Math.min(dt, 0.1)
      if (!pose.alive) {
        if (!fall) {
          // A local player normally has no third-person model. Pose them once
          // to initialise their joints, also covering late arrivals in a match.
          if (!lastLive) update(0.1, { ...pose, alive: true })
          const motion = lastLive ?? pose
          head.morphTargetInfluences![0] = 1
          toss.reset()
          deadT = 0
          aim.visible = label.visible = muzzleFlash.visible = aura.visible = frico.visible = cheeks.visible = false
          for (const leg of legs) leg.ankle.quaternion.identity()
          fall = collapse({ object, body, hips, spine, neck, legs, arms }, motion, pose.surface)
        }
        deadT += dt
        if (deadT >= 3) {
          object.visible = false
          return
        }
        fall.update(dt)
        setFade(1 - clamp((deadT - 2.15) / 0.85, 0, 1))
        return
      }
      if (fall) {
        fall.reset()
        fall = null
        lastLive = null
        object.visible = aim.visible = true
        flashT = 9
        kick.clear()
        loading = null
        draw.reset()
        setFade(1)
      }
      const reset = !lastLive || Math.hypot(pose.x - lastLive.x, pose.y - lastLive.y, pose.z - lastLive.z) > 4
      if (reset) pitch = pose.pitch
      lastLive = pose
      t += dt
      if (reset || curWeapon === "mitraie" || pose.weapon === "mitraie") {
        draw.reset()
        if (pose.weapon !== curWeapon) setWeapon(pose.weapon)
      }
      draw.select(pose.weapon)
      const lower = draw.step(dt, curWeapon ?? undefined, setWeapon)
      if (!firstPerson && curWeapon && detailOf !== distantWeapon(curWeapon)) setWeapon(curWeapon)
      if (loading && loading === curWeapon) {
        progress += dt * 60 / WEAPONS[loading].reloadTicks
        reloadProgress?.(progress, pose)
        if (progress >= 1) loading = null
      }
      const p = loading === curWeapon && loading ? progress : 0
      const handling = ramp(p, 0, .185) - ramp(p, .81, 1)
      object.position.set(pose.x, pose.y, pose.z)

      const held = curWeapon ?? pose.weapon
      const throwing = toss.step(dt)
      const stance = motion.step(dt, pose, held, reset, flashT < .13)
      const yaw = firstPerson ? pose.yaw : stance.yaw
      object.rotation.y = yaw
      elbow = stance.elbow
      pitch = damp(pitch, clamp(pose.pitch, -1.3, 1.3), 18, dt)

      const { crouch, lean, twist, roll, swing, drive } = gait(dt, pose, yaw, reset, stance)
      spine.rotation.set(-lean - stance.bend - toss.bend + pitch * .2, stance.shoulder + twist, roll + stance.bank, "YXZ")
      if (firstPerson) {
        // The camera is at the eyes, in front of the sternum. Lean the
        // collar back out of the near plane while keeping the belt in view.
        spine.rotation.set(.28 + .03 * crouch, twist * .45, roll * .6, "YXZ")
        spine.position.z = .04
      }
      const breath = Math.sin(t * 1.58 + seed * 2)
      torso.scale.set(1 + .006 * breath, 1 + .003 * breath, 1 + .014 * breath)
      fabricMotion(dt, pose, yaw, swing, drive, t, reset)
      head.morphTargetInfluences![0] = blink(t, seed)
      faceAim(neck, spine, stance.sight, pitch * .71 + spine.rotation.x * .21 + .01 * breath - .11 * stance.jolt, spine.rotation.z * .24)

      // weapon and arms follow the pitch; recoil on the flash
      kick.step(dt)
      flashT += dt
      faceAim(aim, spine, stance.sight + .31 * handling - .28 * lower,
        pitch - stance.drop - .41 * throwing + kick.pitch - lower * .82 + handling * .16,
        spine.rotation.z * .15 + kick.roll - .45 * handling + .36 * lower)
      // Tuck a long stock into the shoulder to keep the support elbow
      // bent, including when aiming across the body during a strafe.
      const stock = leftGrip ? clamp(-leftGrip.z - .18, 0, .11) : 0
      aim.position.set(-.018 * stance.ready, AIM_Y + stance.height, kick.back + .054 * handling + .035 * drive + stock * .69)
      muzzleFlash.visible = flashT < 0.06
      if (muzzleFlash.visible) muzzleFlash.material.rotation = t * 41

      aim.updateMatrix()
      tmpV.copy(weapon.position).applyMatrix4(aim.matrix)
      if (loading === "mulin") {
        toPart.set(.162, .01, -.037).add(weapon.position).applyMatrix4(aim.matrix)
        toPart.y -= .23 * (ramp(p, .21, .415) - ramp(p, .52, .754))
        tmpV.lerp(toPart, handling)
      }
      reach(arms[0], tmpV)
      if (leftGrip) {
        tmpV.copy(leftGrip).applyEuler(weapon.rotation).add(weapon.position).applyMatrix4(aim.matrix)
      } else if (held === "mandi" && stance.ready > .01) {
        // Support hand cups the firing hand when the sidearm comes up.
        tmpV.set(-.27, .08, -swing * .23)
        toPart.copy(weapon.position).add(supportGrip).applyMatrix4(aim.matrix)
        tmpV.lerp(toPart, stance.ready)
      } else {
        tmpV.set(-0.27, crouch * 0.05 + drive * 0.144 + Math.abs(swing) * 0.054, -swing * (0.238 + 0.152 * drive) - 0.086 * drive + 0.02)
      }
      // Distant models share one baked mesh. Reach its loading point
      // with the same elbow solver as the normal two-handed grip.
      if (loading && loading !== "mulin" && handling > 0) {
        switch (loading) {
          case "miedi": toPart.set(0, .19 + .041 * Math.sin(p * 34), .06); break
          case "gjalinis": toPart.set(-.054, .18, -.12); break
          case "lanciafrico": toPart.set(-.072, .13, -.43); break
          case "cjampanili": toPart.set(-.05, .081, -.02); break
          case "mandi": toPart.set(0, -.09, .024); break
          case "doplete": toPart.set(-.03, .053, -.08); break
          default: toPart.set(-.035, -.065, -.13)
        }
        const fetch = ramp(p, .2, .37) - ramp(p, .409, .635)
        toPart.add(weapon.position).applyMatrix4(aim.matrix)
        if (loading !== "miedi") {
          toPart.y -= .237 * fetch
          toPart.x -= .131 * fetch
        }
        tmpV.lerp(toPart, handling)
      }
      toss.pose(tmpV)
      reach(arms[1], tmpV)

      // sgnape: staggers and blushes
      cheeks.visible = !firstPerson && pose.sgnape
      body.rotation.z = pose.sgnape ? Math.sin(t * 2.3) * 0.07 : damp(body.rotation.z, 0, 6, dt)
      body.rotation.x = pose.sgnape ? Math.sin(t * 1.7) * 0.04 : damp(body.rotation.x, 0, 6, dt)
      swingBell?.(dt)

      frico.visible = !firstPerson && pose.carrier
      aura.visible = !firstPerson && pose.shield
      if (aura.visible) {
        const k = 1 + Math.sin(t * 6) * 0.03
        const h = 1.8 - crouch * 0.7
        aura.position.y = h / 2
        aura.scale.set(0.55 * k, h * 0.56 * k, 0.55 * k)
        aura.rotation.y = t * 0.7
        sp.auraMat.map!.offset.y = (performance.now() / 1000) * 0.35
        sp.auraMat.opacity = 0.4 + Math.sin(performance.now() / 160) * 0.12
      }

      label.visible = labelOn
      label.position.y = 2.29 - crouch * 0.6
    },
    soles(left, right) {
      legs[0].ankle.localToWorld(left.set(0, -SOLE, -0.062))
      legs[1].ankle.localToWorld(right.set(0, -SOLE, -0.062))
    },
    muzzleWorld(target) {
      if (!curWeapon || !weapon.visible || fall || !object.visible) return null
      return muzzleFlash.getWorldPosition(target)
    },
    deploy(kind) {
      if (!fall) toss.start(kind)
    },
    get release() { return toss.release },
    shock(at, radius) { fall?.shock(at, radius) },
    reload(id, onProgress) {
      if (fall || WEAPONS[id].reloadTicks <= 0) return
      loading = id
      reloadProgress = onProgress
      progress = 0
    },
    hit(damage, side, head) {
      if (!fall && lastLive) motion.hit(damage, side, head)
    },
    flash() {
      if (!curWeapon || fall || !weapon.visible) return
      const mode = WEAPONS[curWeapon].mode
      if (mode === "melee" || mode === "beam" || mode === "held") return
      loading = null
      kick.fire(curWeapon)
      flashT = 0
      muzzleFlash.visible = true
    },
    setTeam(next) {
      if (next === team) return
      team = next
      p = partsOf(team)
      head.geometry = p.head
      head.updateMorphTargets()
      gear.geometry = p.gear
      gear.morphTargetInfluences = undefined
      gear.updateMorphTargets()
      pouches.forEach((pouch, i) => { pouch.geometry = p.pockets[i] })
      dress()
      labelMat.map?.dispose()
      labelMat.map = nameLabel(name, TEAM_INFO[team].color)
    },
    setLabelVisible(v) {
      labelOn = v
    },
    dispose() {
      object.removeFromParent()
      silhouette?.dispose()
      toss.dispose()
      fabric.dispose()
      mat.dispose()
      labelMat.map?.dispose()
      labelMat.dispose()
      muzzleFlash.material.dispose()
    }
  }
}
