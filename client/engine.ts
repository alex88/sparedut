/** Loaded after the menu is interactive. The lobby and networking do not
 * depend on a WebGL context, a physics world or any downloaded models. */
import * as THREE from "three"
import { MAPS } from "../shared/maps/index.ts"
import type { MapId } from "../shared/map.ts"
import { createPhysicsWorld, initPhysics, type PhysicsWorld } from "../shared/physics.ts"
import { WEAPON_IDS } from "../shared/weapons.ts"
import { portrait } from "./portrait.ts"
import { createAvatar } from "./avatars.ts"
import { graphics } from "./graphics.ts"
import { createFx } from "./fx.ts"
import type { Stage } from "./game.ts"
import { t } from "./i18n.ts"
import { timeSlice, yieldToBrowser, type LoadingStep } from "./loading.ts"
import { createLook, type LookId } from "./looks.ts"
import { distantWeapon, loadDetailed } from "./models/detailed.ts"
import { compactOutfit } from "./models/distance.ts"
import { partsOf, prepareFabric } from "./models/people.ts"
import { effectsBudget, PerfMonitor, type NetStats } from "./perf.ts"
import type { Settings } from "./settings.ts"
import { prepareViewmodel } from "./viewmodel.ts"
import { onViewportChange } from "./viewport.ts"
import { footShadows } from "./world/contact.ts"
import { createWorld } from "./world.ts"
import { elevationsReady } from "./world/maps/glemone.ts"

export type Engine = Awaited<ReturnType<typeof createEngine>>

/** Upload the textures for hidden weapons and off-camera geometry too.
 * Compiling shaders alone leaves the image uploads for the first draw. */
async function upload(renderer: THREE.WebGLRenderer, scenes: THREE.Scene[], signal: AbortSignal) {
  const textures = new Set<THREE.Texture>()
  const materials = new Set<THREE.Material>()
  const include = (value: unknown) => {
    if (value instanceof THREE.Texture && !value.isRenderTargetTexture && value.image) textures.add(value)
  }
  for (const scene of scenes) scene.traverse((object) => {
    const m = (object as THREE.Mesh).material
    if (!m) return
    for (const material of Array.isArray(m) ? m : [m]) {
      if (materials.has(material)) continue
      materials.add(material)
      for (const value of Object.values(material)) include(value)
      // The sky, streets and weather also add samplers in onBeforeCompile.
      const compiled = renderer.properties.get(material) as { uniforms?: Record<string, THREE.IUniform> }
      if (compiled.uniforms) for (const uniform of Object.values(compiled.uniforms)) include(uniform.value)
    }
  })
  const pause = timeSlice()
  for (const texture of textures) {
    if (signal.aborted) return
    renderer.initTexture(texture)
    await pause()
  }
}

/** A draw only submits commands. Wait for the GPU without blocking the UI
 * or leaving its first upload queue for the player's first frame. */
async function submitted(renderer: THREE.WebGLRenderer, signal: AbortSignal) {
  const gl = renderer.getContext()
  if (!("fenceSync" in gl)) return
  const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)
  if (!fence) return
  gl.flush()
  try {
    while (!signal.aborted && gl.clientWaitSync(fence, 0, 0) === gl.TIMEOUT_EXPIRED)
      await new Promise((resolve) => setTimeout(resolve, 16))
  } finally {
    gl.deleteSync(fence)
  }
}

export async function createEngine(canvas: HTMLCanvasElement, settings: Settings, style: LookId, sounds: Promise<void>) {
  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(settings.fov, innerWidth / innerHeight, 0.12, 2500)
  camera.rotation.order = "YXZ"
  const viewmodel = await prepareViewmodel(camera)
  viewmodel.setVisible(false)

  // Constructing the graphics context can synchronize with the driver.
  // Leave the first menu interactions free while the weapon rigs are made.
  await yieldToBrowser()
  const startup = graphics(settings.quality, settings.graphics)
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: startup.antialias, powerPreference: "high-performance" })
  // Three's per-shader debug log reads synchronously drain the graphics
  // queue on first use, even after compileAsync. Keep them in development.
  renderer.debug.checkShaderErrors = import.meta.env.DEV
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.05
  renderer.info.autoReset = false
  const perf = new PerfMonitor(renderer)
  const budget = effectsBudget()
  await yieldToBrowser()
  const look = createLook(style, renderer, startup.textures)
  await yieldToBrowser()
  const fx = createFx(scene)
  await yieldToBrowser()
  const maxRatio = () => Math.min(devicePixelRatio, settings.quality === "alta" ? 2 : settings.quality === "media" ? 1.5 : 1)
  const minRatio = () => Math.min(maxRatio(), settings.quality === "bassa" ? 0.6 : 0.75)
  const viewport = () => [innerWidth, innerHeight, devicePixelRatio].join("/")
  let sized = ""
  const resize = () => {
    sized = viewport()
    renderer.setPixelRatio(settings.autoRes ? Math.min(perf.scale, maxRatio()) : maxRatio())
    renderer.setSize(innerWidth, innerHeight, false)
    camera.aspect = viewmodel.camera.aspect = innerWidth / innerHeight
    camera.updateProjectionMatrix()
    viewmodel.camera.updateProjectionMatrix()
  }
  onViewportChange(() => viewport() !== sized && resize())
  const physicsOf = new Map<MapId, PhysicsWorld>()
  let world: Stage["world"] | undefined
  let applied = ""
  const showInfo = () => perf.show(settings.showInfo)
  const applySettings = () => {
    showInfo()
    const quality = settings.quality
    const options = graphics(quality, settings.graphics)
    const key = JSON.stringify([quality, options, settings.autoRes])
    if (key === applied) return
    applied = key
    perf.scale = maxRatio()
    world?.setQuality(quality, options)
    look.setQuality(quality, { ...options, antialias: startup.antialias })
    fx.setQuality(quality)
    resize()
  }
  applySettings()

  // Three releases a shader when its last material is disposed. Keep a
  // single detached set per renderer so the warmed skin, morph, weapon
  // and shadow programs survive until real actors appear.
  let cast: THREE.Group | undefined
  async function prepareCast() {
    if (cast) return cast
    const group = new THREE.Group()
    group.add(footShadows())
    for (const team of ["benandanti", "malandanti"] as const) {
      await yieldToBrowser()
      const actor = createAvatar(team, "")
      actor.update(0, {
        x: 0, y: 0, z: 0, yaw: 0, pitch: 0, vx: 0, vz: 0, crouch: false, grounded: true,
        alive: true, weapon: "cramar", firing: false, shield: true, carrier: true, sgnape: false
      })
      group.add(actor.object)
      await yieldToBrowser()
      const full = partsOf(team)
      const simplified = compactOutfit(full)
      // Warm the distant buffers as well as both teams' animated faces.
      actor.object.traverse(o => {
        if (o instanceof THREE.Mesh && o.geometry === full.torso)
          for (const g of Object.values(simplified)) group.add(new THREE.Mesh(g, o.material))
      })
    }
    for (const id of WEAPON_IDS) {
      const model = distantWeapon(id)
      if (model) group.add(model.clone())
    }
    group.traverse(o => {
      o.castShadow = false
      o.frustumCulled = false
    })
    return cast = group
  }

  let cover: ReturnType<typeof portrait> | undefined
  let ready: Stage | undefined
  let equipment: Promise<void> | undefined
  const prepare = async (id: MapId, signal: AbortSignal, report: (step: LoadingStep) => void): Promise<Stage | null> => {
    ready = undefined
    cover?.reset()
    report("world")
    await yieldToBrowser()
    world?.dispose()
    world = undefined
    const map = MAPS[id]
    // Model downloads run alongside construction. Failed files can be
    // requested again without re-fetching the rest of the armoury.
    equipment ??= loadDetailed(style === "ver", (weapon, model) => viewmodel.remodel(weapon, model))
    void equipment.catch(() => { equipment = undefined })
    const shared = Promise.all([equipment, prepareFabric(), initPhysics(), sounds])
    void shared.catch(() => {}) // Observed below, after the map has been built.
    world = await createWorld(scene, renderer, map)
    world.setQuality(settings.quality, graphics(settings.quality, settings.graphics))
    if (signal.aborted) return null
    report("assets")
    await yieldToBrowser()
    // If the player selects another map, a stalled photograph from this
    // one must not hold up the new one. Shared assets keep loading.
    const assets = Promise.all([shared, elevationsReady(), look.prepare?.(scene, viewmodel)])
    const changed = new Promise<void>((done) => {
      if (signal.aborted) done()
      else signal.addEventListener("abort", () => done(), { once: true })
    })
    await Promise.race([assets, changed])
    if (signal.aborted) return null

    report("graphics")
    await yieldToBrowser()
    let physics = physicsOf.get(id)
    if (!physics) {
      physics = createPhysicsWorld(map)
      physicsOf.set(id, physics)
    }
    const warm = await prepareCast()
    if (signal.aborted) return null
    scene.add(warm)
    try {
      // Populate the projectile pools before their first live frame.
      fx.projectiles([["frico", 0, 0, 0], ["gjaline", 0, 0, 0], ["sgnape", 0, 0, 0], ["mine", 0, 0, 0]])
      fx.projectiles([])
      world.menuCamera(0, camera)
      camera.updateMatrixWorld()
      world.update(0, 0, { pickups: [], flags: null, hill: null, cart: null, storm: null, turrets: [], doors: [], panels: [], lyingPanels: [], gates: [], camera })
      fx.update(0, camera)
      viewmodel.resetWeapon(settings.primary)
      viewmodel.setVisible(true)
      viewmodel.illuminate(0, world.light, physics.raycast)
      // The last downloaded weapon and both outfits are now in the scenes.
      await look.prepare?.(scene, viewmodel)
      if (signal.aborted) return null
      await renderer.compileAsync(scene, camera)
      await renderer.compileAsync(viewmodel.scene, viewmodel.camera)
      if (signal.aborted) return null
      await upload(renderer, [scene, viewmodel.scene], signal)
      await submitted(renderer, signal)
      // compileAsync links the shaders, but Three still discovers uniforms
      // and attributes on first use. Do that in batches before any draws
      // so synchronous queries never wait for the preceding draw to finish.
      const pause = timeSlice()
      for (const program of renderer.info.programs ?? []) {
        if (signal.aborted) return null
        program.getUniforms()
        await pause()
      }
      if (signal.aborted) return null
      await yieldToBrowser()
      renderer.info.reset()
      // A small hidden draw runs the full pipeline without shading a
      // display-sized frame behind an opaque menu.
      renderer.setSize(160, 90, false)
      try {
        look.render(scene, camera, viewmodel)
        await submitted(renderer, signal)
      } finally {
        resize()
      }
    } finally {
      viewmodel.setVisible(false)
      warm.removeFromParent()
    }
    ready = { renderer, look, scene, camera, fx, viewmodel, world, physics, createAvatar }
    return ready
  }

  return {
    startup, prepare, applySettings, showInfo,
    portrait(now: number, team: import("../shared/map.ts").Team, visible: boolean) {
      if (!ready || !visible) {
        cover?.pause()
        return false
      }
      cover ??= portrait(renderer)
      cover.frame(ready, now, team, settings.primary)
      return true
    },
    beforeFrame(now: number) {
      if (settings.autoRes && !document.hidden && perf.adapt(now, minRatio(), maxRatio())) resize()
    },
    afterFrame(now: number, dt: number, cpuMs: number, net: NetStats | null) {
      const adaptive = !!net && settings.autoRes && !document.hidden
      perf.sample(dt * 1000, cpuMs, adaptive)
      fx.budget(budget(dt * 1000, adaptive))
      perf.panel(now, { quality: t().quality[settings.quality] + (settings.autoRes ? " · " + t().perf.dynRes : ""), net })
    }
  }
}
