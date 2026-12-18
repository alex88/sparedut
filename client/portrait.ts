import * as THREE from "three"
import type { Team } from "../shared/map.ts"
import type { PrimaryId } from "../shared/weapons.ts"
import { createAvatar } from "./avatars.ts"
import type { Stage } from "./game.ts"
import { rng } from "./world/geo.ts"

/** One photograph of the prepared level behind a live, separately lit
 * character. Avoid running the full world and post stack on idle menus. */
export function portrait(renderer: THREE.WebGLRenderer) {
  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(39, 1, 0.04, 10)
  const cast = { benandanti: createAvatar("benandanti", ""), malandanti: createAvatar("malandanti", "") }
  for (const actor of Object.values(cast)) {
    actor.setLabelVisible(false)
    scene.add(actor.object)
  }
  scene.add(new THREE.HemisphereLight(0xffefd7, 0x697482, 1.56))
  function light(color: number, power: number, x: number, y: number, z: number) {
    const lamp = new THREE.DirectionalLight(color, power)
    lamp.position.set(x, y, z)
    scene.add(lamp)
  }
  light(0xffe6c6, 2.38, -4, 4, 4)
  light(0xffb154, 4.35, 2, 2, -3)
  light(0x9accff, 1.36, 3, 1, 1)
  const rand = rng(7742)
  const dust = new THREE.BufferGeometry()
  const positions = Float32Array.from({ length: 240 }, (_, i) =>
    i % 3 === 0 ? rand() * 5 - 2.5 : i % 3 === 1 ? rand() * 2.9 : rand() * 1.7 - 0.85
  )
  dust.setAttribute("position", new THREE.BufferAttribute(positions, 3))
  const flecks = new THREE.Points(
    dust,
    new THREE.PointsMaterial({
      color: 0xffdf9a,
      blending: THREE.AdditiveBlending,
      opacity: 0.54,
      size: 0.008,
      transparent: true,
      depthWrite: false
    })
  )
  scene.add(flecks)
  const background = new THREE.WebGLRenderTarget(672, 378, { depthBuffer: true })
  scene.background = background.texture
  const reduced = matchMedia("(prefers-reduced-motion: reduce)")
  let time = 0,
    last = -Infinity,
    key = "",
    captured = false
  function capture(stage: Stage) {
    const target = renderer.getRenderTarget()
    const lens = new THREE.PerspectiveCamera(58, 16 / 9, 0.12, 2500)
    stage.world.menuCamera(1, lens)
    if (stage.physics.map.id === "glemone") {
      lens.position.set(0, 14, -30)
      lens.lookAt(6, 15, -62)
    }
    lens.updateMatrixWorld()
    // Only the town belongs in the photograph, even when returning from a match.
    const hidden = stage.scene.children.filter((c) => c !== stage.world.root && c.visible && !(c instanceof THREE.Light))
    try {
      for (const c of hidden) c.visible = false
      renderer.setRenderTarget(background)
      renderer.clear()
      renderer.render(stage.scene, lens)
      captured = true
    } finally {
      renderer.setRenderTarget(target)
      for (const c of hidden) c.visible = true
    }
  }
  return {
    reset() {
      captured = false
      key = ""
    },
    pause() {
      key = ""
    },
    frame(stage: Stage, now: number, team: Team, weapon: PrimaryId) {
      const w = innerWidth,
        h = innerHeight,
        phone = w <= 770 || w / h <= 0.8
      const state = [w, h, team, weapon, reduced.matches, renderer.getPixelRatio()].join("/")
      if (key === state && (reduced.matches || now - last < 1000 / (phone ? 20 : 30) - 1)) return
      const dt = reduced.matches ? 0 : Math.min(0.075, (now - last) * 0.001)
      time += dt
      last = now
      key = state
      renderer.info.reset()
      if (!captured) capture(stage)
      const zoom = 0.89
      const crop = Math.min(1, ((w / h) * 9) / 16) * zoom
      background.texture.repeat.set(crop, Math.min(1, (16 * h) / (9 * w)) * zoom)
      background.texture.offset.set((1 - crop) / 2 + 0.035 * Math.sin(time * 0.15), (1 - background.texture.repeat.y) * 0.5)
      const actor = cast[team]
      for (const side of Object.values(cast)) side.object.visible = side === actor
      const pose = {
        x: 0,
        y: 0,
        z: 0,
        yaw: 2.44 + 0.105 * Math.sin(time * 0.43),
        pitch: -0.19 + 0.041 * Math.cos(time * 0.77),
        vx: 0,
        vz: 0,
        crouch: false,
        grounded: true,
        alive: true,
        weapon,
        firing: false,
        shield: false,
        carrier: false,
        sgnape: false
      }
      actor.update(dt, pose)
      if (reduced.matches) for (let i = 0; i < 8; i++) actor.update(0.06, pose)
      const distance = phone ? 4.6 : 2.06 + 0.068 * Math.cos(time * 0.36)
      camera.position.set(0.13 * Math.sin(time * 0.23), 1.37, distance)
      camera.lookAt(0, 1.26, 0)
      camera.setViewOffset(w, h, phone ? 0 : -w * 0.213, phone ? h * 0.206 : 0, w, h)
      flecks.position.y = Math.sin(time * 0.51) * 0.07
      flecks.rotation.y = time * 0.058
      const tone = renderer.toneMapping
      const exposure = renderer.toneMappingExposure
      try {
        renderer.toneMapping = THREE.ACESFilmicToneMapping
        renderer.toneMappingExposure = 1.09
        renderer.clear()
        renderer.render(scene, camera)
      } finally {
        renderer.toneMapping = tone
        renderer.toneMappingExposure = exposure
      }
    }
  }
}
