import * as THREE from "three"
import type { P3, Quality } from "../contracts.ts"
import type { ProjectileKind } from "../../shared/weapons.ts"
import { finishes, type Strike } from "./surfaces.ts"
import { turbulence } from "./turbulence.ts"

const up = new THREE.Vector3(0, 1, 0)
const tau = Math.PI * 2
const { smoothstep } = THREE.MathUtils
const random = (lo: number, hi: number) => lo + Math.random() * (hi - lo)

// Tapered solids, lit along their axes. The incandescent core and the
// faint outer glow are shaded across the same moving cross section.
function streakMaterial(dust: boolean) {
  return new THREE.ShaderMaterial({
    uniforms: { field: { value: turbulence() } },
    transparent: true,
    depthWrite: false,
    toneMapped: dust,
    blending: dust ? THREE.NormalBlending : THREE.AdditiveBlending,
    vertexShader: `
      uniform highp sampler3D field;
      varying vec3 vSurface, vView, vTint, vFlow;
      varying float vAlong;
      void main(){
        vec4 p = instanceMatrix * vec4(position,1.);
        vSurface = normalMatrix * mat3(instanceMatrix) * vec3(normal.x,0.,normal.z);
        vTint = instanceColor;
        vAlong = uv.y;
        ${
          dust
            ? `
          float width = length(instanceMatrix[0].xyz);
          vec3 curl = texture(field,p.xyz*.29).bra - .5;
          p.xyz += width * (curl*1.48 + vec3(0.,1.4*uv.y*(1.-uv.y),0.));
        `
            : ""
        }
        vFlow = p.xyz;
        vec4 mv = modelViewMatrix*p;
        vView = -mv.xyz;
        gl_Position = projectionMatrix*mv;
      }`,
    fragmentShader: `
      uniform highp sampler3D field;
      varying vec3 vSurface, vView, vTint, vFlow;
      varying float vAlong;
      void main(){
        float facing = max(0.,dot(normalize(vSurface), normalize(vView)));
        ${
          dust
            ? `
          vec4 billow = texture(field, vFlow*.39);
          float detail = texture(field, vFlow*.93 + .25*billow.bra).g;
          float cloud = smoothstep(.46,.87, billow.r*.69 + detail*.49 + facing*.17);
          float fade = smoothstep(0.,.16,vAlong) * (1.-smoothstep(.76,1.,vAlong));
          vec3 ash = mix(vec3(.018,.012,.009),vec3(.243,.196,.16),billow.g + .22*(detail-.5));
          vec3 flash = mix(vec3(1.,.181,.026),vec3(.19,.42,.95),vTint.b);
          gl_FragColor = vec4(ash + flash*vTint.g*(1.-vAlong), cloud * fade * vTint.r * facing);
        `
            : `
          float core = pow(facing,14.);
          gl_FragColor = vec4(vTint*(.20 + 1.65*core + .27*vAlong), (.23+.77*core)*vAlong*facing);
        `
        }
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  })
}

function feather() {
  const pos: number[] = [],
    idx: number[] = []
  for (let j = 0; j <= 10; j++) {
    const t = j / 10
    const width = Math.sin(t * Math.PI) ** 0.68 * 0.21
    for (const s of [-1, 0, 1]) {
      pos.push(s * width + 0.13 * t * t, t - 0.5 - 0.13 * Math.abs(s) * Math.sin(t * Math.PI), 0.27 * t * t + Math.abs(s) * 0.071)
    }
    const a = 3 * j
    if (j) idx.push(a - 3, a - 2, a, a - 2, a + 1, a, a - 2, a - 1, a + 1, a - 1, a + 2, a + 1)
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3))
  geo.setIndex(idx)
  geo.computeVertexNormals()
  return geo
}

function pool(scene: THREE.Scene, name: string, count: number, geometry: THREE.BufferGeometry, material: THREE.Material, order: number) {
  const mesh = new THREE.InstancedMesh(geometry, material, count)
  mesh.name = "blast:" + name
  mesh.count = 0
  mesh.frustumCulled = false
  mesh.renderOrder = order
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  mesh.setColorAt(0, new THREE.Color())
  mesh.instanceColor!.setUsage(THREE.DynamicDrawUsage)
  scene.add(mesh)
  const items = Array.from({ length: count }, () => ({
    origin: new THREE.Vector3(),
    p: new THREE.Vector3(),
    v: new THREE.Vector3(),
    normal: up.clone(),
    tint: new THREE.Color(),
    t: 10,
    life: 0,
    floor: 0,
    radius: 0,
    spin: 0,
    blue: false,
    delay: 0,
    floating: false,
    turn: 0,
    stretch: 1,
    hot: false
  }))
  let cursor = 0
  function spawn(at: P3, normal: THREE.Vector3, floor: number | null, angle: number, speed: number, vertical: number, life: number, radius: number) {
    const item = items[cursor++ % count]
    item.origin.set(...at)
    item.p.copy(item.origin)
    item.v.set(Math.cos(angle) * speed, vertical, Math.sin(angle) * speed)
    item.normal.copy(normal)
    item.floor = floor === null ? -Infinity : (floor - at[1]) * normal.y
    item.life = life
    item.radius = radius
    item.spin = random(0, tau)
    item.stretch = 1
    item.hot = item.blue = item.floating = false
    item.turn = item.delay = item.t = 0
    return item
  }
  return { mesh, items, spawn }
}
type Particle = ReturnType<typeof pool>["items"][number]

function advance(particle: Particle, dt: number, drag: number, gravity: number, bounce: number) {
  const { p, v, origin, normal, radius, floor } = particle
  const k = Math.exp(-drag * dt)
  const step = (1 - k) / drag
  p.addScaledVector(v, step)
  p.y -= (gravity * (dt - step)) / drag
  v.multiplyScalar(k)
  v.y -= gravity * step
  const clearance = p.dot(normal) - origin.dot(normal) - floor - radius * 0.34
  if (clearance < 0 && v.dot(normal) < 0) {
    p.addScaledVector(normal, -clearance)
    v.addScaledVector(normal, -v.dot(normal) * (1 + bounce)).multiplyScalar(0.69)
  }
}

export function fragments(scene: THREE.Scene) {
  const shade = new THREE.MeshStandardMaterial({ roughness: 0.8, flatShading: true })
  const chips = pool(scene, "chips", 420, new THREE.DodecahedronGeometry(1), shade, 0)
  const feathers = pool(scene, "feathers", 136, feather(), new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.9 }), 0)
  const sparks = pool(scene, "cinders", 900, new THREE.CylinderGeometry(1, 0.13, 1, 7, 1, true).translate(0, -0.5, 0), streakMaterial(false), 4)
  const jets = pool(scene, "ejecta", 72, new THREE.CylinderGeometry(0.45, 1, 1, 10, 12, true).translate(0, -0.5, 0), streakMaterial(true), 1)
  const pools = [jets, chips, feathers, sparks]
  const q = new THREE.Quaternion(),
    matrix = new THREE.Matrix4(),
    euler = new THREE.Euler()
  const scale = new THREE.Vector3(),
    dir = new THREE.Vector3(),
    colour = new THREE.Color()
  function start(at: P3, radius: number, kind: ProjectileKind | "impact", floor: number | null, normal: THREE.Vector3, quality: Quality) {
    const detail = quality === "bassa" ? 0.42 : quality === "media" ? 0.73 : 1
    if (kind === "gjaline") {
      for (let i = 0; i < 68 * detail; i++) {
        const f = feathers.spawn(at, normal, floor, random(0, tau), random(2, 7), random(1, 6), random(2.5, 4.4), random(0.14, 0.29))
        f.tint.setHex(Math.random() < 0.18 ? 0xb68355 : 0xf3ebd7)
      }
      return
    }
    const small = kind === "impact",
      cool = kind === "sgnape",
      buried = kind === "mine"
    const count = Math.ceil((small ? 2 : buried ? 17 : 12) * detail)
    const offset = random(0, tau)
    for (let i = 0; i < count; i++) {
      const a = offset + ((i + Math.random() * 0.54) * tau) / count
      const speed = radius * random(4.5, 8.5)
      const lift = floor === null ? random(-0.65, 0.9) : random(0.07, 1.04)
      const jet = jets.spawn(at, normal, floor, a, speed, lift * speed, small ? 0.31 : random(0.55, 1.22), radius * random(0.108, 0.29))
      jet.blue = cool
      for (let j = 0; j < (small ? 4 : 17); j++) {
        const v = speed * random(0.43, 1.5)
        const s = sparks.spawn(
          at,
          normal,
          floor,
          a + random(-0.21, 0.21),
          v,
          v * (lift + random(-0.22, 0.25)),
          small ? random(0.068, 0.27) : random(0.24, 1.32),
          random(0.01, 0.031) * (small ? 0.56 : 1)
        )
        s.delay = random(0, 0.044)
        s.blue = cool && Math.random() < 0.59
      }
    }
    // Delayed, buoyant cinders lift off the hot ground as the flash clears.
    if (!small && !buried && floor !== null && at[1] - floor < 2.5) {
      for (let i = 0; i < 95 * detail; i++) {
        const a = random(0, tau),
          d = radius * random(0.04, 0.34)
        const s = sparks.spawn(at, normal, floor, a, random(0.12, 1), random(0.6, 2.1), random(0.44, 1.96), random(0.008, 0.025))
        s.p.set(at[0] + Math.cos(a) * d, floor + 0.12, at[2] + Math.sin(a) * d)
        s.p.y -= ((Math.cos(a) * normal.x + Math.sin(a) * normal.z) * d) / Math.max(0.3, normal.y)
        s.floating = true
        s.blue = cool && i % 4 !== 0
        s.delay = random(0.19, 4.32)
      }
    }
    for (let i = 0; i < (small ? 4 : buried ? 91 : 58) * detail; i++) {
      const v = radius * random(1.3, 5.9)
      const k = chips.spawn(
        at,
        normal,
        floor,
        random(0, tau),
        v,
        v * random(floor === null ? -0.5 : 0.26, 1.18),
        small ? random(0.21, 0.6) : random(1.2, 3.8),
        random(0.025, 0.109) * (small ? 0.27 : 1)
      )
      k.tint.setHex(cool && i % 3 === 0 ? 0xa2c2c2 : i % 2 ? 0x4c3b2b : 0x8e7c68)
      k.tint.multiplyScalar(random(0.24, 1.24))
    }
  }

  // Bias the spray out of the hit face. Glancing strikes carry more motion
  // along the surface. The floor plane belongs to the street below the hit.
  function strike(hit: Strike, floor: number | null, slope: THREE.Vector3, quality: Quality) {
    const { surface, normal, direction, scale, point } = hit
    const at = point.toArray()
    const detail = (quality === "bassa" ? 0.42 : quality === "media" ? 0.72 : 1) * scale
    const steel = surface === "metal", glass = surface === "glass", grain = surface === "wood" || surface === "fibre"
    const palette = finishes[surface]
    const reflection = direction.clone().reflect(normal)
    const toss = (p: Particle, speed: number, carry: number) => {
      p.v.randomDirection()
      p.v.addScaledVector(normal, random(0.18, 0.83) - p.v.dot(normal)).addScaledVector(reflection, carry)
      p.v.normalize().multiplyScalar(speed)
      p.p.addScaledVector(normal, 0.012)
    }
    const count = steel ? 4 : glass ? 16 : grain ? 15 : 12
    for (let i = 0; i < count * detail; i++) {
      const size = (grain ? random(0.003, 0.009) : random(0.0045, 0.017)) * scale
      const f = chips.spawn(at, slope, floor, 0, 0, 0, random(0.62, 1.65), size)
      toss(f, random(1.3, 5.2), 0.39)
      f.stretch = grain ? random(3, 7) : glass ? random(1.2, 2.1) : 1
      f.tint.set(i % 3 ? palette.rim : palette.shade).multiplyScalar(random(0.51, glass ? 2 : 1.1))
    }
    if (!steel) return
    for (let i = 0; i < 29 * detail; i++) {
      const f = sparks.spawn(at, slope, floor, 0, 0, 0, random(0.09, 0.37), random(0.004, 0.012))
      toss(f, random(3.5, 15), 0.76)
      f.delay = random(0, 0.024)
      f.hot = true
    }
  }

  function update(dt: number) {
    for (const group of pools) {
      const { mesh, items } = group
      let n = 0
      for (const f of items) {
        if (f.t >= f.delay + f.life) continue
        const elapsed = Math.max(0, f.t - f.delay)
        f.t += dt
        const t = f.t - f.delay
        if (t <= 0 || t >= f.life) continue
        const time = t - elapsed
        const k = t / f.life,
          size = f.radius * (1 - smoothstep(k, 0.72, 1))
        if (group === jets) {
          advance(f, time, 4.45, 7, 0.01)
          dir.subVectors(f.p, f.origin)
          const length = dir.length()
          q.setFromUnitVectors(up, dir.normalize())
          const width = size * (0.19 + k)
          scale.set(width, length, width)
          colour.setRGB(0.91 * (1 - k), 0.92 * (1 - smoothstep(t, 0.07, 0.45)), Number(f.blue))
        } else if (group === sparks) {
          if (f.floating) {
            advance(f, time, 1.9, -2.36, 0)
            f.p.x += (0.47 + 0.63 * Math.sin(t * 7.9 + f.spin)) * time
            f.p.z += (0.5 * Math.cos(t * 6.4 + f.spin) - 0.19) * time
          } else advance(f, time, 3.95, 15, 0.55)
          const speed = f.v.length()
          const heat = (1 - k) * (0.83 + 0.17 * Math.sin(f.spin + t * 37))
          const r = size * (0.66 + heat)
          q.setFromUnitVectors(up, dir.copy(f.v).normalize())
          scale.set(r, 0.024 + speed * (0.016 + 0.008 * Math.sin(f.spin)), r)
          if (f.hot) colour.setRGB(6.7, 3.9 * heat, 1.93 * heat * heat)
          else if (f.blue) colour.setRGB(0.07 * heat * heat, 0.61 * heat, 2)
          else colour.setRGB(2.4, 0.28 * heat * heat, 0.011 * heat)
          colour.multiplyScalar(heat)
        } else if (group === feathers) {
          advance(f, time, 2.1, 2.6, 0.03)
          const sw = Math.sin(f.spin + t * 7.2)
          f.p.x += 0.44 * sw * time
          q.setFromEuler(euler.set(sw * 1.4, f.spin + t * 1.6, Math.cos(f.spin + t * 3.1)))
          scale.setScalar(size)
          colour.copy(f.tint)
        } else {
          advance(f, time, 1.68, 19, 0.48)
          f.turn += time * Math.min(1, f.v.length()) * (4 + f.spin * 2)
          const spin = f.spin + f.turn
          q.setFromEuler(euler.set(spin, spin * 0.31, spin * 1.7))
          scale.set(size, size * 0.48, size * 1.31 * f.stretch)
          colour.copy(f.tint)
        }
        mesh.setMatrixAt(n, matrix.compose(f.p, q, scale))
        mesh.setColorAt(n++, colour)
      }
      mesh.visible = n > 0
      mesh.count = n
      if (n) {
        mesh.instanceMatrix.needsUpdate = true
        mesh.instanceColor!.needsUpdate = true
      }
    }
  }
  return { start, update, strike }
}
