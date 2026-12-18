import * as THREE from "three"
import type { P3, Quality } from "../contracts.ts"
import type { ProjectileKind } from "../../shared/weapons.ts"
import { turbulence } from "./turbulence.ts"
import type { Strike } from "./surfaces.ts"
import { fragments } from "./fragments.ts"
import { volume } from "./volume.ts"

type Normal = Readonly<{ x: number; y: number; z: number }>
const up = new THREE.Vector3(0, 1, 0)
const { smoothstep } = THREE.MathUtils

// The burn follows the surface normal. Distorted radial coordinates and
// an eroded rim leave deposits and cooling flecks between the cobbles.
function scorch(geometry: THREE.PlaneGeometry) {
  const uniforms = {
    field: { value: turbulence() },
    seed: { value: 0 },
    age: { value: 0 },
    blue: { value: 0 }
  }
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: `
      varying vec2 vLocal;
      void main(){
        vLocal = uv * 2. - 1.;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
      }`,
    fragmentShader: `
      varying vec2 vLocal;
      uniform highp sampler3D field;
      uniform float seed, age, blue;
      void main(){
        float r = length(vLocal);
        vec3 p = vec3(vLocal,seed);
        vec4 grit = texture(field,p*3.);
        vec4 soot = texture(field,vec3(vLocal/(.5+r),seed)*.88 + grit.bra*.05);
        float mass = 1.-1.39*r + (soot.r-.5)*.81 + (grit.r-.5)*.49;
        float coverage = smoothstep(.01,.47,mass)*(1.-smoothstep(.77,1.,r));
        if (coverage < .012) discard;
        vec3 charcoal = vec3(.012,.008,.006) * (.44+grit.r);
        float ember = smoothstep(.58,.8,grit.r + .18*(grit.g-.5)) * (1.-smoothstep(1.,6.,age));
        gl_FragColor = vec4(charcoal + mix(vec3(2.,.19,.009),vec3(.08,.38,1.),blue) * ember,
          coverage * .78 * (1.-smoothstep(15.,23.,age)));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2
  })
  const mesh = new THREE.Mesh(geometry, material)
  mesh.visible = false
  mesh.name = "blast:residue"
  mesh.renderOrder = 1
  return { mesh, uniforms }
}

const levels = {
  bassa: { cap: 3, steps: 12, floor: 9 },
  media: { cap: 5, steps: 22, floor: 15 },
  alta: { cap: 7, steps: 34, floor: 23 }
}

/** Fixed pools. The floor, suspended cloud and deposit age independently,
 * so closely spaced events can reuse the most expensive layer first. */
export function createBlasts(scene: THREE.Scene) {
  const box = new THREE.BoxGeometry(2, 2, 2)
  const patch = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2)
  const marks = Array.from({ length: 12 }, () => {
    const mark = scorch(patch)
    scene.add(mark.mesh)
    return mark
  })
  const slots = Array.from({ length: levels.alta.cap }, () => {
    const fire = volume(box, "plume"),
      down = volume(box, "down"),
      base = volume(box, "ground")
    // Keep both programs in the scene for the pre-match shader warmup.
    scene.add(fire.mesh, down.mesh, base.mesh)
    return { fire, down, air: fire, base, origin: new THREE.Vector3(), normal: up.clone(), floor: null as number | null, age: 99, radius: 0, life: 0 }
  })
  const pieces = fragments(scene)
  let current: Quality = "media"
  let level = levels.media,
    cursor = 0,
    markCursor = 0
  const offset = new THREE.Vector3()
  let cost = 1
  function quality(q: Quality) {
    current = q
    level = levels[q]
    for (let i = level.cap; i < slots.length; i++) {
      const slot = slots[i]
      slot.age = 99
      slot.air.mesh.visible = slot.base.mesh.visible = false
    }
  }
  function start(at: P3, kind: ProjectileKind, radius: number, ground: number | null, normal: Normal = up) {
    const slot = slots[cursor++ % level.cap]
    slot.air.mesh.visible = false
    slot.air = kind === "gjaline" ? slot.down : slot.fire
    const { air, base, origin } = slot
    const seed = Math.random() * 37
    slot.age = 0
    slot.radius = radius
    slot.life = kind === "gjaline" ? 1.53 : kind === "sgnape" ? 2.52 : 3.65
    slot.normal.copy(normal).normalize()
    pieces.start(at, radius, kind, ground, slot.normal, current)
    slot.floor = ground !== null && at[1] - ground < 2.5 ? ground : null
    origin.set(...at)
    for (const layer of [base, air]) {
      const u = layer.uniforms
      u.age.value = 0
      u.seed.value = seed
      u.blue.value = Number(kind === "sgnape")
      u.ash.value = Number(kind === "mine")
    }
    air.mesh.visible = true
    air.mesh.position.copy(origin)
    air.mesh.rotation.y = seed
    base.mesh.visible = slot.floor !== null && kind !== "gjaline"
    if (base.mesh.visible && slot.floor !== null) {
      base.mesh.quaternion.setFromUnitVectors(up, slot.normal)
      base.mesh.rotateY(seed)
      const mark = marks[markCursor++ % marks.length]
      mark.mesh.position.set(at[0], slot.floor, at[2]).addScaledVector(slot.normal, 0.021)
      mark.mesh.quaternion.copy(base.mesh.quaternion)
      mark.mesh.scale.setScalar(radius * 0.84)
      mark.mesh.visible = true
      mark.uniforms.age.value = 0
      mark.uniforms.seed.value = seed
      mark.uniforms.blue.value = base.uniforms.blue.value
    }
  }

  function update(dt: number, camera: THREE.Camera) {
    pieces.update(dt)
    for (const mark of marks) {
      if (mark.mesh.visible && (mark.uniforms.age.value += dt) >= 23) mark.mesh.visible = false
    }
    for (const slot of slots) {
      const { air, base, origin, life, normal, radius, floor } = slot
      if (!air.mesh.visible && !base.mesh.visible) continue
      const t = (slot.age += dt)
      air.mesh.visible = t < life
      const distance = camera.position.distanceTo(origin)
      const lod = cost * (0.74 + 0.26 * smoothstep(distance, radius * 0.7, radius * 2.1) - 0.5 * smoothstep(distance, 18, 60))
      if (air.mesh.visible) {
        const u = air.uniforms
        u.age.value = t
        if (air === slot.fire) u.steps.value = Math.max(8, Math.round(level.steps * lod))
        u.fade.value = 1 - smoothstep(t / life, 0.21, 1)
        const spread = 1 - Math.exp(-t * 10)
        const r = radius * (0.146 + 0.643 * spread + 0.102 * Math.min(2.6, t))
        const lift = floor === null ? 0 : r * 0.36
        air.mesh.position.copy(origin).addScaledVector(normal, lift)
        air.mesh.position.y += t * (1.42 + 0.37 * u.ash.value)
        air.mesh.position.x += 0.47 * t
        air.mesh.position.z -= 0.19 * t
        const height = r * (0.89 + 0.12 * spread + 0.21 * u.ash.value)
        air.mesh.scale.set(r, height, r)
        if (floor === null) u.floorPlane.value.set(0, 0, 0, 1)
        else {
          const plane = u.floorPlane.value
          offset.set(origin.x, floor, origin.z).sub(air.mesh.position)
          const gap = -offset.dot(normal)
          offset.copy(normal).applyAxisAngle(up, -air.mesh.rotation.y)
          plane.set(offset.x * r, offset.y * height, offset.z * r, gap)
        }
      }
      if (!base.mesh.visible || floor === null) continue
      if (t >= 6.65) {
        base.mesh.visible = false
        continue
      }
      const u = base.uniforms
      u.age.value = t
      u.steps.value = Math.max(7, Math.round(level.floor * lod * (1 + 0.26 * smoothstep(t, 0.23, 0.69))))
      u.fade.value = 1 - smoothstep(t, 5.2, 6.65)
      const r = radius * (0.4 + 0.96 * (1 - Math.exp(-t * 5.2)))
      u.rise.value = 1 + 1.12 * smoothstep(t, 0.58, 1.71)
      const h = radius * (0.095 + 0.151 * (1 - Math.exp(-t * 7))) * u.rise.value
      base.mesh.position.set(origin.x, floor, origin.z).addScaledVector(normal, h)
      u.extent.value = 1 - 0.53 * smoothstep(t, 0.72, 1.38)
      base.mesh.scale.set(r * u.extent.value, h, r * u.extent.value)
    }
  }
  function impact(at: P3) {
    pieces.start(at, 0.78, "impact", null, up, current)
  }
  function strike(hit: Strike, floor: number | null, slope: THREE.Vector3) {
    pieces.strike(hit, floor, slope, current)
  }
  function clear() {
    for (const slot of slots) {
      slot.air.mesh.visible = slot.base.mesh.visible = false
      slot.age = 99
    }
    for (const mark of marks) mark.mesh.visible = false
    pieces.update(30)
    cursor = markCursor = 0
  }
  return { start, update, quality, impact, strike, clear, budget(scale: number) { cost = scale } }
}
