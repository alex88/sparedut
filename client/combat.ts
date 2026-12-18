import * as THREE from "three"
import type { Stage } from "./game.ts"
import type { P3 } from "./contracts.ts"
import { gpuTimer, frameReport } from "./frame-study.ts"

export const duration = 12

// A fixed route through Glemone's lower piazza. The camera, firing cadence,
// roles and blast positions are independent of frame rate and matchmaking.
const blasts = [
  [1.35, -4, 52, "frico"],
  [2.62, 5, 50, "gjaline"],
  [4.64, 1, 55, "sgnape"],
  [6.8, -6, 51, "frico"],
  [7.93, -3, 58, "gjaline"],
  [9.05, 4, 53, "sgnape"],
  [10.64, 6, 56, "frico"]
] as const
const weapons = ["cramar", "doplete", "cjampanili", "mulin", "cramar", "cramar"] as const

export function combat(stage: Stage) {
  const { scene, physics, renderer, look, world, viewmodel, fx } = stage
  const camera = new THREE.PerspectiveCamera(76, stage.camera.aspect, 0.12, 2500)
  const group = new THREE.Group()
  const actors = weapons.map((_, i) => {
    const actor = stage.createAvatar(i % 2 ? "malandanti" : "benandanti", "")
    actor.setLabelVisible(false)
    actor.object.traverse(o => { o.castShadow = renderer.shadowMap.enabled && renderer.shadowMap.autoUpdate })
    group.add(actor.object)
    return actor
  })
  const muzzle = new THREE.Vector3()
  const timer = gpuTimer(renderer.getContext() as WebGL2RenderingContext)
  const intervals: number[] = []
  let calls = 0,
    triangles = 0,
    draws = 0
  let warm = true,
    last = -1,
    start = -1,
    previous = -0.01
  scene.add(group)
  fx.clear()
  viewmodel.resetWeapon("cramar")
  viewmodel.setVisible(true)
  world.resetDamage()
  function draw(t: number, dt: number) {
    const x = 4.4 * Math.sin(t * 0.68),
      z = 60.4 - 5.8 * Math.sin(t * 0.266)
    camera.aspect = stage.camera.aspect
    camera.updateProjectionMatrix()
    camera.position.set(x, 1.58 + 0.028 * Math.sin(t * 11), z)
    const target: P3 = [3.9 * Math.sin(t * 1.35), 1.28, 44.5]
    camera.lookAt(...target)
    camera.updateMatrixWorld()
    world.update(dt, t, {
      trace: physics.raycast,
      timeOfDay: "noon",
      dayProgress: 0,
      weatherTime: t,
      camera,
      pickups: [],
      flags: null,
      hill: null,
      cart: null,
      storm: null,
      turrets: [],
      doors: [],
      panels: [],
      lyingPanels: [],
      gates: []
    })
    for (const [i, actor] of actors.entries()) {
      const phase = t * (1.16 + i * 0.06) + i * 2.7
      const px = (i % 2 ? -1 : 1) * (1.4 + 1.6 * i) + Math.sin(phase) * 3.25,
        pz = 40 + i * 1.91
      const period = i === 1 ? 0.93 : i === 2 ? 1.27 : 0.153
      const fire = Math.floor((t + i * 0.18) / period) > Math.floor((previous + i * 0.18) / period)
      actor.update(dt, {
        x: px,
        y: 0,
        z: pz,
        vx: 3.25 * (1.16 + i * 0.06) * Math.cos(phase),
        vz: 0,
        yaw: Math.atan2(px - x, pz - z),
        pitch: 0.01,
        crouch: i === 2,
        grounded: true,
        alive: true,
        aiming: true,
        weapon: weapons[i],
        firing: fire,
        shield: false,
        carrier: false,
        sgnape: false,
        surface: physics.raycast
      })
      if (fire) {
        actor.flash()
        if (actor.muzzleWorld(muzzle)) {
          const origin = muzzle.toArray()
          fx.tracer(origin, [x + 0.55 * Math.sin(phase), 1.31, z + 0.4], weapons[i])
          fx.muzzle(origin)
        }
      }
    }
    for (const [at, bx, bz, kind] of blasts) if (at > previous && at <= t) fx.explosion([bx, 0.13, bz], kind, 0)
    const firing = t % 2.1 < 1.38 && Math.floor(t * 10) > Math.floor(previous * 10)
    if (firing) viewmodel.fire()
    viewmodel.illuminate(dt, world.light, physics.raycast)
    viewmodel.update(dt, {
      speed: 3.4,
      grounded: true,
      aiming: t > 7.6 && t < 9.5,
      sprinting: false,
      crouch: false,
      lookDx: 0,
      lookDy: 0,
      sgnape: false,
      spin: 0,
      henAtMouth: false,
      reloadHens: 0,
      reload: null
    })
    if (firing) {
      viewmodel.muzzleWorld(muzzle)
      fx.tracer(muzzle.toArray(), target, "cramar")
      fx.muzzle(muzzle.toArray())
      fx.hitPuff(target, false)
    }
    fx.update(dt, camera)
    renderer.info.reset()
    look.render(scene, camera, viewmodel)
    previous = t
  }
  return {
    tick(now: number) {
      if (start < 0) start = now
      // Warm both smoke paths and shaders. Skip the first measured interval
      // until a measured frame has actually been submitted.
      if (warm) {
        if (now - start < 1500) {
          draw(2.8, 0.016)
          return 0
        }
        fx.clear()
        viewmodel.resetWeapon("cramar")
        previous = -0.01
        warm = false
        start = now
      }
      const t = (now - start) / 1000
      if (last >= 0 && now > last) intervals.push(now - last)
      if (t >= duration) {
        const stats = frameReport(intervals)!
        return {
          ...stats,
          gpu: timer.finish(),
          calls: calls / draws,
          triangles: triangles / draws,
          width: renderer.domElement.width,
          height: renderer.domElement.height
        }
      }
      const dt = last < 0 ? 1 / 60 : Math.min(0.1, (now - last) / 1000)
      last = now
      timer.begin()
      try {
        draw(t, dt)
      } finally {
        timer.end()
      }
      draws++
      calls += renderer.info.render.calls
      triangles += renderer.info.render.triangles
      return t / duration
    },
    dispose() {
      timer.finish()
      fx.clear()
      group.removeFromParent()
      for (const actor of actors) actor.dispose()
      viewmodel.resetWeapon("cramar")
      viewmodel.setVisible(false)
      world.resetDamage()
    }
  }
}
