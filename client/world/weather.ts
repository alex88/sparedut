/** Map weather is a function of simulated time. Joining a match partway
 * through a shower restores the same cloud, snowpack and runoff. */
import * as THREE from "three"
import { wedgeHeight, type MapDef, type MapId } from "../../shared/map.ts"
import { WATER } from "../../shared/maps/maran.ts"
import { MONT } from "../../shared/maps/predil.ts"
import type { Quality } from "../contracts.ts"
import { rng } from "./geo.ts"
import { WIND } from "./wind.ts"

const seasons = {
  glemone: { period: 204, intensity: 0.74, storm: true },
  venzone: { period: 246, intensity: 0.51, storm: false },
  maran: { period: 271, intensity: 0.39, storm: false },
  trincee: { period: 156, intensity: 1, storm: true },
  osoppo: { period: 233, intensity: 0.56, storm: false },
  predil: { period: 285, intensity: 1, storm: false },
  sagre: { period: 315, intensity: 0.16, storm: false }
}

export function weatherAt(id: MapId, seconds: number) {
  const { period, intensity, storm } = seasons[id]
  const at = ((seconds % period) + period) % period
  const phase = at / period,
    snow = id === "predil"
  const ramp = (a: number, b: number) => THREE.MathUtils.smoothstep(phase, a, b)
  const cloud = (ramp(0.045, 0.31) - ramp(0.52, 0.81)) * (0.27 + 0.73 * intensity)
  const fall = intensity * (ramp(0.18, 0.34) - ramp(0.48, 0.62)) * (0.91 + 0.09 * Math.sin(at * 0.61))
  const wet = snow ? 0 : intensity * (ramp(0.21, 0.51) - ramp(0.65, 0.99))
  const pack = snow ? ramp(0.2, 0.62) - ramp(0.73, 1) : 0
  const strike = (t: number) => {
    const age = at - period * t
    return age < 0 ? 0 : Math.min(1, age * 18) * Math.exp(-age * 5)
  }
  return { cloud, wet, pack, rain: snow ? 0 : fall, flakes: snow ? 0.14 + 0.86 * fall : 0, flash: storm ? Math.max(strike(0.36), strike(0.49)) : 0 }
}

/** Highest exposed surface per 50 cm cell. Roofs intercept precipitation
 * above passages and rooms, even with the camera looking out of a door. */
export function catchment(map: MapDef) {
  const { minX, minZ, maxX, maxZ } = map.bounds
  const w = Math.ceil((maxX - minX) * 2),
    h = Math.ceil((maxZ - minZ) * 2)
  const data = new Float32Array(w * h).fill(map.id === "maran" ? WATER : -32)
  function cover(x0: number, z0: number, x1: number, z1: number, top: number) {
    const start = Math.max(0, Math.floor((x0 - minX) * 2)),
      end = Math.min(w, Math.ceil((x1 - minX) * 2))
    for (let z = Math.max(0, Math.floor((z0 - minZ) * 2)); z < Math.min(h, Math.ceil((z1 - minZ) * 2)); z++)
      for (let i = z * w + start; i < z * w + end; i++) data[i] = Math.max(data[i], top)
  }
  for (const { min, max, mat } of map.blocks) if (mat !== "invisibile") cover(min[0], min[2], max[0], max[2], max[1])
  for (const r of map.wedges) {
    if (r.axis) {
      for (let x = r.x0; x < r.x1; x += 0.5)
        cover(x, r.z0, Math.min(x + 0.5, r.x1), r.z1, wedgeHeight(r, x + 0.25, r.z0))
    } else for (let z = r.z0; z < r.z1; z += 0.5)
      cover(r.x0, z, r.x1, Math.min(z + 0.5, r.z1), wedgeHeight(r, r.x0, z + 0.25))
  }
  if (map.id === "predil") cover(MONT.minX, MONT.minZ, MONT.maxX, MONT.maxZ, MONT.ceiling)
  return { data, w, h, rect: new THREE.Vector4(minX, minZ, 2 / w, 2 / h) }
}

const fields = new WeakMap<THREE.Group, ReturnType<typeof makeField>>()
function makeField(root: THREE.Group, map: MapDef) {
  const { data, w, h, rect } = catchment(map)
  const mask = new THREE.DataTexture(data, w, h, THREE.RedFormat, THREE.FloatType)
  mask.needsUpdate = true
  const uniforms = { uClimate: { value: new THREE.Vector4() }, uFall: { value: 0 }, uRoof: { value: mask }, uCatchment: { value: rect } }
  fields.set(root, uniforms)
  return uniforms
}
export function localWeather(root: THREE.Group, map: MapDef) {
  return fields.get(root) ?? makeField(root, map)
}

const drops = /* glsl */ `
 uniform float seconds,uFall;
 uniform vec2 wind;
 uniform vec4 uCatchment;
 uniform sampler2D uRoof;
 attribute vec4 seed;
 varying vec2 v;
 varying float fade;
 void main(){
   float time=seconds*(.84+.32*seed.w);
   vec3 drift=vec3(wind.x,-14.5,wind.y)*time;
   #ifdef FLAKES
     drift.y=-time*1.55;
     drift.xz=drift.xz*.38+vec2(sin(time+seed.x*48.),cos(time*.72+seed.z*51.))*.48;
   #endif
   vec3 size=vec3(36.,21.,36.);
   vec3 d=mod(seed.xyz*size+drift-cameraPosition,size)-size*.5;
   vec3 p=cameraPosition+d;
   vec2 st=(p.xz-uCatchment.xy)*uCatchment.zw;
   float ground=texture2D(uRoof,st).r;
   fade=smoothstep(.6,2.,length(d))*(1.-smoothstep(10.,17.7,length(d)))*smoothstep(0.,.26,p.y-ground);
   fade*=smoothstep(seed.w-.08,seed.w+.08,uFall);
   vec4 eye=viewMatrix*vec4(p,1.);
   #ifdef FLAKES
     eye.xy+=position.xy*(.035+.062*seed.x);
   #else
     eye.xy+=vec2(position.x*.032,0.)+position.y*(mat3(viewMatrix)*vec3(wind.x,-14.5,wind.y)).xy*.026;
   #endif
   v=uv;
   gl_Position=projectionMatrix*eye;
 }`
const paint = /* glsl */ `
 varying float fade;
 varying vec2 v;
 void main(){
   #ifdef FLAKES
     float a=1.-smoothstep(.15,.5,length(v-.5));
     gl_FragColor=vec4(.88,.95,1.,.89*a*fade);
   #else
     float a=(1.-abs(v.x*2.-1.))*(1.-abs(v.y*2.-1.));
     gl_FragColor=vec4(.57,.7,.84,.51*a*fade);
   #endif
   #include <tonemapping_fragment>
   #include <colorspace_fragment>
 }`

function lightning(map: MapDef) {
  const rand = rng(171),
    points: THREE.Vector3[] = []
  function arc(p: THREE.Vector3, count: number, dx: number) {
    for (let i = 0; i < count; i++) {
      const q = p.clone().add(new THREE.Vector3(dx + rand() * 5 - 2.5, -2.8, rand() * 3 - 1.5))
      points.push(p, q)
      if (!dx && i % 7 === 4) arc(q, 5, (rand() > 0.5 ? 1 : -1) * 2.1)
      p = q
    }
  }
  arc(new THREE.Vector3(22, 82, map.bounds.minZ - 30), 26, 0)
  const bolt = new THREE.LineSegments(
    new THREE.BufferGeometry().setFromPoints(points),
    new THREE.LineBasicMaterial({ color: new THREE.Color(3, 3.8, 5), transparent: true, depthWrite: false })
  )
  bolt.visible = false
  return bolt
}

export function weather(root: THREE.Group, map: MapDef, sun: THREE.DirectionalLight, hemi: THREE.HemisphereLight, fog: THREE.FogExp2) {
  const uniforms = localWeather(root, map)
  const snow = map.id === "predil"
  const rand = rng(789)
  const plane = new THREE.PlaneGeometry()
  const g = new THREE.InstancedBufferGeometry()
  g.index = plane.index
  g.setAttribute("position", plane.attributes.position)
  g.setAttribute("uv", plane.attributes.uv)
  const max = snow ? 2700 : 6800
  g.setAttribute("seed", new THREE.InstancedBufferAttribute(Float32Array.from({ length: max * 4 }, rand), 4))
  const seconds = { value: 0 }
  const material = new THREE.ShaderMaterial({
    uniforms: { ...uniforms, seconds, wind: { value: new THREE.Vector2(...WIND[map.id]) } },
    defines: snow ? { FLAKES: 1 } : {},
    side: THREE.DoubleSide,
    transparent: true,
    depthWrite: false,
    forceSinglePass: true,
    vertexShader: drops,
    fragmentShader: paint
  })
  const particles = new THREE.Mesh(g, material)
  particles.frustumCulled = false
  particles.visible = false
  root.add(particles)
  const bolt = seasons[map.id].storm ? lightning(map) : null
  if (bolt) root.add(bolt)
  const daylight = sun.intensity,
    sky = hemi.intensity
  let lastHaze = 1
  return {
    uniforms,
    setQuality(q: Quality) {
      g.instanceCount = Math.floor(max * (q === "alta" ? 1 : q === "media" ? 0.61 : 0.24))
    },
    update(t: number, reduced: boolean) {
      seconds.value = t
      const c = weatherAt(map.id, t)
      const flash = reduced ? 0 : c.flash
      uniforms.uClimate.value.set(c.cloud, c.wet, c.pack, flash)
      uniforms.uFall.value = snow ? c.flakes : c.rain
      particles.visible = !reduced && uniforms.uFall.value > 0.005
      sun.intensity = daylight * (1 - 0.59 * c.cloud + 0.54 * flash)
      hemi.intensity = sky * (1 - 0.115 * c.cloud + 0.66 * flash)
      const haze = 1 + c.cloud * 0.52 + uniforms.uFall.value * 0.79
      fog.density *= haze / lastHaze
      lastHaze = haze
      if (bolt) {
        bolt.visible = flash > 0.035
        bolt.material.opacity = flash
      }
      return c
    },
    dispose() {
      uniforms.uRoof.value.dispose()
      fields.delete(root)
    }
  }
}
