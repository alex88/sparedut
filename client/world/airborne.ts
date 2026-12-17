import * as THREE from "three"
import { turbulence } from "../effects/turbulence.ts"
import type { MapDef } from "../../shared/map.ts"
import { rng, type V } from "./geo.ts"

/** One draw for all the lit chimney hoods. Each parcel starts at its own
 * flue, expands as it entrains cooler air and bends into the crosswind. */
export function chimneySmoke(flues: readonly V[], flow: THREE.Vector2, time: { value: number }) {
  const geo = new THREE.PlaneGeometry()
  const material = new THREE.ShaderMaterial({
    uniforms: { flow: { value: flow }, time, field: { value: turbulence() } },
    transparent: true,
    depthWrite: false,
    vertexShader: `
      uniform float time;
      uniform vec2 flow;
      varying vec3 cell;
      varying float density;
      void main() {
        vec3 p = instanceMatrix[3].xyz;
        float seed = dot(p.xz,vec2(.51,.87));
        float age = fract(time*(.115+.014*sin(seed)) + float(gl_InstanceID)/16. + seed);
        float curl = time*.95 - age*6.2 + seed;
        vec2 crosswind = vec2(flow.y,-flow.x);
        p.y += age*(7.4 + sin(seed));
        p.xz += flow*age*age*4.4 + crosswind*(.11*sin(curl)+.08*cos(2.2*curl))*age;
        float radius = .43 + age*2.35;
        vec4 eye = viewMatrix*vec4(p,1.);
        eye.xy += position.xy*radius*2.;
        gl_Position = projectionMatrix*eye;
        cell = vec3(position.xy*2.,curl*.17);
        density = smoothstep(.0,.08,age)*(1.-smoothstep(.1,1.,age))*.22;
      }`,
    fragmentShader: `
      uniform highp sampler3D field;
      varying vec3 cell;
      varying float density;
      void main() {
        float cloud = texture(field, cell*.28).r;
        float mass = 1. - smoothstep(.0, .86, dot(cell.xy,cell.xy) + (.49-cloud)*1.5);
        gl_FragColor = vec4(mix(vec3(.24,.23,.22),vec3(.69,.72,.74),cloud),density*mass*cloud);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  })
  const smoke = new THREE.InstancedMesh(geo, material, flues.length * 16)
  const m = new THREE.Matrix4()
  flues.forEach((v, i) => {
    m.makeTranslation(...v)
    for (let k = 0; k < 16; k++) smoke.setMatrixAt(16 * i + k, m)
  })
  smoke.name = "chimney-smoke"
  smoke.frustumCulled = false
  return smoke
}

// A pointed beak, keeled breast, fan tail and two swept, jointed wings.
// Local +Z points along the tangent of the flight path.
function bird() {
  const p: number[] = []
  const tri = (a: V, b: V, c: V) => p.push(...a, ...b, ...c)
  const head: V = [0, 0.061, 0.32],
    breast: V = [0, -0.074, 0.12],
    back: V = [0, 0.063, 0.078],
    tail: V = [0, 0, -0.24]
  for (const s of [-1, 1]) {
    const shoulder: V = [s * 0.079, 0, 0.074]
    tri(head, breast, shoulder)
    tri(head, shoulder, back)
    tri(tail, breast, shoulder)
    tri(tail, shoulder, back)
    tri([0, 0, -0.12], [s * 0.14, 0.028, -0.37], [0, 0, -0.335])
    const wrist: V = [s * 0.39, 0.068, 0.13],
      elbow: V = [s * 0.32, 0.025, -0.104]
    tri(shoulder, wrist, elbow)
    tri(shoulder, elbow, [0, 0, -0.16])
    for (let i = 0; i < 5; i++) {
      const t = i / 5
      const inner: V = [s * (0.39 - 0.07 * t), 0.068 - 0.043 * t, 0.13 - 0.234 * t]
      const tip: V = [s * (0.75 - 0.28 * t * t), 0.03, -0.076 - 0.16 * t]
      tri(inner, tip, elbow)
      tri(inner, tip, [tip[0] - 0.035 * s, 0.02, tip[2] - 0.044])
    }
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute("position", new THREE.Float32BufferAttribute(p, 3))
  geo.computeVertexNormals()
  return geo
}

export function flock(map: MapDef, time: { value: number }) {
  const gulls = map.id === "maran"
  const { minX, maxX, minZ, maxZ } = map.bounds
  const height = { glemone: 39, osoppo: 45, sagre: 29, maran: 18, predil: 42, venzone: 41, trincee: 38 }[map.id]
  const mat = new THREE.MeshLambertMaterial({ color: gulls ? "#dadbcc" : "#403d37", side: THREE.DoubleSide })
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.flight = time
    sh.vertexShader =
      "uniform float flight;\n" +
      sh.vertexShader.replace(
        "#include <begin_vertex>",
        `
      #include <begin_vertex>
      float seed = float(gl_InstanceID)*4.41;
      float beat = flight*(17.0+sin(seed)*1.36) + seed;
      float stroke = smoothstep(.04,.65,sin(flight*1.52+seed));
      float span = abs(position.x);
      float arm = max(0.,span-.11);
      float hand = max(0.,span-.39);
      transformed.y += arm*(.13 + stroke*sin(beat)*.56) + hand*stroke*.41*sin(beat-1.6);
      transformed.x *= 1. - stroke*.17*abs(sin(beat))*smoothstep(.16,.71,span);
    `
      )
  }
  const birds = new THREE.InstancedMesh(bird(), mat, gulls ? 4 : 7)
  birds.frustumCulled = false
  birds.name = "flock"
  const r = rng(762)
  const paths = Array.from({ length: birds.count }, (_, i) => ({
    lag: i * 0.085 + r() * 0.04,
    radius: 34 + r() * 11,
    rise: r() * 6,
    scale: (gulls ? 1 : 0.73) * (0.81 + 0.24 * r())
  }))
  const pose = new THREE.Object3D()
  return {
    birds,
    update(t: number) {
      paths.forEach(({ lag, radius, rise, scale }, i) => {
        const a = t * 0.204 - lag
        const x = (minX + maxX) / 2 + Math.sin(a) * radius
        const z = (minZ + maxZ) / 2 + Math.cos(a) * radius * 0.76
        const y = height + rise + Math.sin(2 * a) * 2 + 0.54 * Math.sin(t * 0.92 + i)
        pose.position.set(x, y, z)
        pose.rotation.set(-0.09 * Math.cos(2 * a), Math.atan2(Math.cos(a), -0.76 * Math.sin(a)), 0.29 + 0.13 * Math.cos(2 * a + i * 0.35), "YXZ")
        pose.scale.setScalar(scale)
        pose.updateMatrix()
        birds.setMatrixAt(i, pose.matrix)
      })
      birds.instanceMatrix.needsUpdate = true
    }
  }
}
