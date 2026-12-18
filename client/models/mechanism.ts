import * as THREE from "three"
import { WEAPON_IDS, type WeaponId } from "../../shared/weapons.ts"
import type { GameAudio } from "../contracts.ts"
import { cartridge } from "./ammunition.ts"
import { ramp, std } from "./kit.ts"
import type { WeaponModel } from "./weapons.ts"

const charges = { mandi: 0.126, cramar: 0.095, cjampanili: 0.29, doplete: 0.34, mulin: 0.065, mitraie: 0.073 }
const triggers: Partial<Record<WeaponId, [number, number]>> = {
  mandi: [0.032, -0.031],
  cramar: [0.015, -0.034],
  doplete: [0.03, -0.018],
  cjampanili: [0.036, -0.026],
  mulin: [0.031, -0.026],
  miedi: [0.031, -0.026],
  gjalinis: [0.012, -0.044],
  lanciafrico: [0.031, -0.026]
}

// One set of small parts follows the active first-person rig. Neither live
// ammunition nor the thermal effects belong in the static third-person bake.
export function mechanism() {
  const brass = std("trigger-brass", { color: 0xb38952, roughness: 0.36, metalness: 0.75 })
  const trigger = new THREE.Mesh(
    new THREE.TubeGeometry(
      new THREE.CatmullRomCurve3([new THREE.Vector3(), new THREE.Vector3(0, -0.01, -0.003), new THREE.Vector3(0, -0.02, 0.002)]),
      7,
      0.0032,
      7
    ),
    brass
  )
  trigger.name = "trigger"
  const thumb = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.03, 0.012), brass)
  thumb.position.set(-0.09, 0.029, 0.074)
  const feed = new THREE.Group()
  feed.name = "ammunition"
  const long = cartridge(true, true)
  const short = cartridge(false, true)
  const belt = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.006, 0.006, 0.043, 10).rotateX(-Math.PI / 2), brass, 8)
  belt.frustumCulled = false
  const matrix = new THREE.Matrix4()
  feed.add(long, short, belt)
  const hot = new THREE.Mesh(
    new THREE.CylinderGeometry(1, 0.87, 1, 16, 1, true).rotateX(Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0xff4b14, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false })
  )
  hot.name = "hot-barrel"
  // A single, tapered ribbon. Its soft edges fade to zero at the sides and tip.
  const strip = new THREE.PlaneGeometry(1, 1, 6, 20)
  const pos = strip.getAttribute("position"),
    uv = strip.getAttribute("uv")
  const rgba = new THREE.BufferAttribute(new Float32Array(pos.count * 4), 4)
  for (let i = 0; i < pos.count; i++) {
    const u = uv.getX(i),
      v = uv.getY(i)
    rgba.setXYZW(i, 0.73, 0.77, 0.8, Math.sin(Math.PI * u) ** 3 * (1 - v) ** 1.4 * ramp(v, 0, 0.13))
  }
  strip.setAttribute("color", rgba)
  const wisp = new THREE.Mesh(
    strip,
    new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide })
  )
  wisp.material.forceSinglePass = true
  wisp.frustumCulled = false
  wisp.name = "residual-smoke"
  const heat = new Map<WeaponId, number>()
  let audio: Pick<GameAudio, "play"> | undefined
  let id: WeaponId
  let elapsed = 99
  for (const part of [hot, wisp, trigger, thumb, feed]) part.userData.mechanism = true
  return {
    mount(next: WeaponId, model: WeaponModel) {
      id = next
      elapsed = 99
      audio = undefined
      model.root.add(trigger, thumb, feed)
      model.muzzle.add(hot, wisp)
      const pivot = triggers[id]
      if (pivot) trigger.position.set(0, ...pivot)
      trigger.visible = !!pivot
      thumb.visible = id === "mitraie"
      const r = id === "mulin" ? 0.066 : id === "mitraie" ? 0.036 : id === "doplete" ? 0.021 : 0.012
      hot.scale.set(r, 0.95 * r, 0.062)
      hot.position.z = 0.032
      hot.visible = wisp.visible = feed.visible = false
    },
    reset() {
      heat.clear()
    },
    shot(sounds?: Pick<GameAudio, "play">) {
      audio = sounds
      elapsed = 0
      if (id in charges) heat.set(id, Math.min(1, (heat.get(id) ?? 0) + charges[id as keyof typeof charges]))
    },
    step(dt: number, t: number, pull: number, loading: boolean, mag?: number) {
      const was = elapsed
      elapsed += dt
      trigger.rotation.x = 0.16 - pull * 0.61
      thumb.rotation.x = -0.26 * pull
      thumb.position.z = 0.074 - 0.008 * pull
      if (loading) audio = undefined
      function click(
        at: number,
        sound: "reload_eject" | "reload_close" | "reload_pull" | "reload_round",
        rate: number,
        volume: number
      ) {
        if (was < at && elapsed >= at) audio?.play(sound, { rate, volume })
      }
      const rifle = id === "cjampanili",
        automatic = id === "cramar" || id === "mandi"
      const linked = id === "mulin" || id === "mitraie"
      if (audio) {
        if (rifle) {
          click(0.204, "reload_pull", 0.95, 0.58)
          click(0.43, "reload_eject", 1.17, 0.54)
          click(0.73, "reload_close", 1.07, 0.62)
        } else if (automatic) {
          click(0.024, "reload_eject", 1.37, 0.19)
          if (mag !== 0 || id !== "mandi") click(0.068, "reload_close", id === "mandi" ? 1.5 : 1.28, 0.25)
        } else if (linked) click(0.028, "reload_round", 1.13, 0.25)
        else if (id === "doplete") click(0.09, "reload_close", 1.28, 0.22)
      }
      const progress = rifle ? ramp(elapsed, 0.425, 0.69) : ramp(elapsed, 0.018, 0.076)
      long.visible = rifle && progress > 0 && progress < 1
      short.visible = automatic && progress > 0 && progress < 1
      belt.visible = linked
      feed.visible = !loading && mag !== 0 && (long.visible || short.visible || linked)
      if (feed.visible && linked) {
        const mill = id === "mulin"
        belt.count = Math.min(8, Math.max(0, mag ?? 8))
        for (let i = 0; i < belt.count; i++) {
          const u = (i + 1 - progress) / 8
          matrix.makeTranslation(
            (mill ? 0.068 : -0.035) + u * 0.071,
            (mill ? 0.095 : 0.112) + 0.027 * Math.sin(u * Math.PI) - u * 0.018,
            mill ? -0.055 : -0.21
          )
          belt.setMatrixAt(i, matrix)
        }
        belt.instanceMatrix.needsUpdate = true
      } else if (feed.visible) {
        const round = rifle ? long : short
        round.position.set(
          (rifle ? 0.021 : 0.016) * (1 - progress),
          (id === "mandi" ? 0.075 : 0.065) + 0.009 * Math.sin(progress * Math.PI),
          (rifle ? 0.037 : id === "mandi" ? -0.018 : -0.056) - progress * (rifle ? 0.091 : 0.041)
        )
      }
      // Cool holstered weapons too. No gameplay or network state changes.
      for (const key of WEAPON_IDS) {
        const h = heat.get(key)
        if (h) heat.set(key, Math.max(0, h - dt * (0.1 + 0.125 * h)))
      }
      const h = heat.get(id) ?? 0
      hot.visible = h > 0.42
      hot.material.opacity = 0.52 * ramp(h, 0.42, 1)
      const density = ramp(elapsed, 0.065, 0.19) * Math.max((1 - ramp(elapsed, 0.23, 0.78)) * 0.28, h * 0.53)
      wisp.visible = density > 0.015 && id in charges && !loading
      if (!wisp.visible) return
      wisp.material.opacity = density
      for (let i = 0; i < pos.count; i++) {
        const v = uv.getY(i),
          u = uv.getX(i) - 0.5
        const wave = Math.sin(v * 10 - t * 6) + 0.42 * Math.cos(v * 17 - t * 8)
        pos.setXYZ(i, (0.016 + v * 0.061) * u + wave * v * 0.021, v * (0.066 + 0.147 * h), -0.008 - 0.076 * v)
      }
      pos.needsUpdate = true
    }
  }
}
