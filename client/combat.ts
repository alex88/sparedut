import * as THREE from "three"
import type { Stage } from "./game.ts"
import { apertures } from "./world/shafts.ts"
import { gpuTimer, frameReport } from "./frame-study.ts"

export const duration = 12

// Every map has a furnished room or a cabin. Work in metres relative
// to the same ground-floor entrance, with the sun facing the opening.
const blasts = [
  [1.35, -.48, -1.6, "frico"],
  [2.62, .6, .36, "gjaline"],
  [4.64, .5, 1.83, "sgnape"],
  [6.8, -1.1, -2.55, "frico"],
  [7.93, -.34, -.72, "gjaline"],
  [9.05, .72, -1.64, "sgnape"],
  [10.64, .41, 1.1, "frico"]
] as const
const positions = [[-.68, 1.15], [.72, 1.86], [-.65, -1.2], [.7, -1.48], [-1.4, -3.16], [1.3, -3.6]]
const weapons = ["cramar", "doplete", "cjampanili", "mulin", "cramar", "cramar"] as const

export function combat(stage: Stage) {
  const { scene, physics, renderer, look, world, viewmodel, fx } = stage
  const { origin, inward } = apertures(physics.map)[0]
  const across = new THREE.Vector3(inward.z, 0, -inward.x)
  const point = (side: number, height: number, depth: number) => {
    const p = origin.clone().addScaledVector(inward, depth).addScaledVector(across, side)
    p.y += height
    return p
  }
  // In narrow streets (notably Venzone) the opposite wall is closer
  // than the outer firing line. Leave room for a standing player.
  const opposite = physics.raycast(point(0, 1.4, 0), inward.clone().negate(), 4.1)
  const limit = opposite ? .5 - opposite.dist : -3.6
  // The viewmodel uses the stage camera for muzzle and lighting transforms.
  const camera = stage.camera
  const saved = camera.clone()
  camera.fov = 76
  camera.updateProjectionMatrix()
  const group = new THREE.Group()
  function soldier(i: number, local = false) {
    const actor = stage.createAvatar(i % 2 ? "malandanti" : "benandanti", "", local)
    actor.setLabelVisible(false)
    actor.object.traverse(o => { o.castShadow = renderer.shadowMap.enabled && renderer.shadowMap.autoUpdate })
    group.add(actor.object)
    return actor
  }
  const actors = weapons.map((_, i) => soldier(i))
  const body = soldier(0, true)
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
    const phase = t * 2 * Math.PI / duration
    const depth = 2.85 + 2.3 * Math.cos(phase)
    const side = .25 * Math.sin(2 * phase)
    camera.position.copy(point(side, 1.58 + .024 * Math.sin(t * 11), depth))
    const { x, z } = camera.position
    const target = point(.72 * Math.sin(t * 1.35), 1.24, -2.7).toArray()
    camera.lookAt(...target)
    camera.updateMatrixWorld()
    world.update(dt, t, {
      trace: physics.raycast,
      timeOfDay: inward.x < 0 ? "sunrise" : inward.x > 0 ? "sunset" : "noon",
      dayProgress: .32,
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
      const [lane, distance] = positions[i]
      const stride = i < 2 ? .14 : i < 4 ? .35 : 1.05
      const { x: px, z: pz } = point(lane + stride * Math.sin(phase), 0, Math.max(limit, distance))
      const speed = stride * (1.16 + i * .06) * Math.cos(phase)
      const alive = i !== 2 || t < blasts[4][0]
      const throwing = i === 0 && t >= 3.4 && t < 4.2
      const placing = i === 1 && t >= 1.15 && t < 2.15
      if (throwing && previous < 3.4) actor.deploy("sgnape")
      if (placing && previous < 1.15) actor.deploy("mine")
      const period = i === 1 ? 0.93 : i === 2 ? 1.27 : 0.153
      const fire = alive && !throwing && !placing && Math.floor((t + i * 0.18) / period) > Math.floor((previous + i * 0.18) / period)
      actor.update(dt, {
        x: px,
        y: origin.y,
        z: pz,
        vx: speed * across.x,
        vz: speed * across.z,
        yaw: Math.atan2(px - x, pz - z),
        pitch: 0.01,
        crouch: i === 2,
        grounded: true,
        alive,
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
          const from = muzzle.toArray()
          fx.tracer(from, [x + 0.55 * Math.sin(phase), origin.y + 1.31, z + 0.4], weapons[i])
          fx.muzzle(from)
        }
      }
    }
    for (const [at, bx, bz, kind] of blasts) if (at > previous && at <= t) {
      const centre = point(bx, .13, bz).toArray()
      const radius = kind === "gjaline" ? 4 : 6
      world.blast(centre, radius, physics.raycast)
      fx.explosion(centre, kind, origin.y)
      if (t >= blasts[4][0]) actors[2].shock(centre, radius)
    }
    if (!warm && previous < 0) viewmodel.inspect()
    const firing = t >= 2 && t % 2.1 < 1.38 && Math.floor(t * 10) > Math.floor(previous * 10)
    const along = -2.3 * (2 * Math.PI / duration) * Math.sin(phase)
    const lateral = .5 * (2 * Math.PI / duration) * Math.cos(2 * phase)
    const aiming = t > 7.6 && t < 9.5
    body.update(dt, {
      x, y: origin.y, z, vx: along * inward.x + lateral * across.x, vz: along * inward.z + lateral * across.z,
      yaw: Math.atan2(x - target[0], z - target[2]), pitch: 0, surface: physics.raycast,
      crouch: false, grounded: true, alive: true, aiming, weapon: "cramar", firing,
      shield: false, carrier: false, sgnape: false
    })
    if (firing) viewmodel.fire()
    viewmodel.illuminate(dt, world.light, physics.raycast)
    viewmodel.update(dt, {
      speed: Math.hypot(along, lateral),
      mag: 24,
      grounded: true,
      aiming,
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
    fx.update(dt, camera, world.light)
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
        world.resetDamage()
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
          map: physics.map.id,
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
      camera.copy(saved)
      group.removeFromParent()
      body.dispose()
      for (const actor of actors) actor.dispose()
      viewmodel.resetWeapon("cramar")
      viewmodel.setVisible(false)
      world.resetDamage()
    }
  }
}
