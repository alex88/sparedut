/**
 * The unreachable backdrop: gradient sky with a low sun and, for Gemona, the Prealps to
 * the north and east (Chiampon, Glemina), the castle hill, the rest of the town and the
 * plain to the south. The other maps use `makeHeightfield` with their own relief.
 */
import * as THREE from "three"
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js"
import { firCrown } from "./foliage.ts"
import type { Bounds, MapId } from "../../shared/map.ts"
import { G_DUOMO, G_LOW, G_MID, GLEMONE } from "../../shared/maps/glemone.ts"
import { boxAt, Inst, rng } from "./geo.ts"

/** A map's sky: by day (late afternoon, with a low sun) or by night (with the moon). */
export type Sky = "di" | "gnot" | "alba" | "storm" | "alpine" | "dusk" | "festa"

export interface SkyPalette {
  readonly zenith: string
  readonly mid: string
  /** Horizon, scene background and fog colour. */
  readonly horizon: string
  /** The wide glow around the body, the tight one and the disc (in HDR). */
  readonly glow: V3
  readonly halo: V3
  readonly disc: V3
  /** Cosine of the disc radius: smaller = bigger disc. */
  readonly discCos: number
  /** Clouds: in shadow and against the light, and how much they cover. */
  readonly cloudDark: V3
  readonly cloudLit: V3
  readonly cloudAlpha: number
  readonly stars: number
  /** Sky and ground light, and the body that casts the shadows. */
  readonly hemi: { readonly sky: string; readonly ground: string; readonly intensity: number }
  readonly sun: { readonly color: string; readonly intensity: number }
}
type V3 = readonly [number, number, number]

const day: SkyPalette = {
    zenith: "#16466a",
    mid: "#5299ad",
    horizon: "#ffcf96",
    glow: [0.55, 0.341, 0.165],
    halo: [0.9, 0.72, 0.495],
    disc: [6, 5.52, 4.8],
    discCos: 0.9993,
    cloudDark: [0.37, 0.38, 0.48],
    cloudLit: [1.75, 1.21, 0.86],
    cloudAlpha: 0.75,
    stars: 0,
    hemi: { sky: "#abd6ee", ground: "#ac7e59", intensity: 1.25 },
    sun: { color: "#ffbd7d", intensity: 3.7 }
}
export const SKIES: Record<Sky, SkyPalette> = {
  di: day,
  alba: {
    ...day, zenith: "#245679", mid: "#6da9bc", horizon: "#ffd1b6",
    cloudDark: [0.48, 0.39, 0.43], cloudLit: [1.65, 0.96, 0.72],
    hemi: { sky: "#a9d8fa", ground: "#ab846b", intensity: 1.53 },
    sun: { color: "#ffae74", intensity: 3.9 }
  },
  storm: {
    ...day, zenith: "#192735", mid: "#627e8c", horizon: "#d1baa4",
    cloudDark: [0.12, 0.16, 0.19], cloudLit: [0.87, 0.72, 0.56], cloudAlpha: 0.98,
    hemi: { sky: "#b3cde3", ground: "#987659", intensity: 1.39 },
    sun: { color: "#ffe0ba", intensity: 2.45 }
  },
  alpine: {
    ...day, zenith: "#15325b", mid: "#578caa", horizon: "#c5e1f4",
    cloudDark: [0.45, 0.56, 0.69], cloudLit: [1.4, 1.51, 1.6],
    hemi: { sky: "#cce4ff", ground: "#9596ab", intensity: 1.38 },
    sun: { color: "#fff0d9", intensity: 3.15 }
  },
  dusk: {
    ...day, zenith: "#32345c", mid: "#917382", horizon: "#ffb673",
    glow: [1.2, 0.39, 0.16], halo: [2.4, 0.66, 0.13],
    cloudDark: [0.26, 0.19, 0.28], cloudLit: [1.6, 0.64, 0.33],
    hemi: { sky: "#b9c9f3", ground: "#9e7677", intensity: 1.26 },
    sun: { color: "#ffad66", intensity: 4.1 }
  },
  festa: {
    ...day, zenith: "#0f5082", mid: "#53afd0", horizon: "#ffe6b9",
    cloudDark: [0.78, 0.84, 0.91], cloudLit: [1.84, 1.6, 1.35], cloudAlpha: 0.65,
    sun: { color: "#ffdea8", intensity: 3.1 }
  },
  gnot: {
    zenith: "#050a18",
    mid: "#11344c",
    horizon: "#26445f",
    glow: [0.05, 0.07, 0.12],
    halo: [0.22, 0.26, 0.34],
    disc: [2.6, 2.6, 2.35],
    discCos: 0.9988,
    cloudDark: [0.06, 0.08, 0.13],
    cloudLit: [0.42, 0.46, 0.56],
    cloudAlpha: 0.32,
    stars: 1,
    hemi: { sky: "#688bb6", ground: "#1c1c26", intensity: 0.75 },
    sun: { color: "#a8bce8", intensity: 1.3 }
  }
}

export const cloudField = `
      uniform vec2 uFlow;
      uniform vec4 uClimate;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
      }
      float billows(vec2 q) {
        mat2 r = mat2(1.64, -1.32, 1.32, 1.64);
        float n = 0.0, a = 0.53;
        for (int i = 0; i < 5; i++) {
          n += a * noise(q);
          q = r * q + 2.7;
          a *= 0.5;
        }
        return n;
      }
`

/** Sky on a unit sphere drawn at the far plane (no need to make it big). */
export function makeSky(sunDir: THREE.Vector3, sky: Sky = "di") {
  const p = SKIES[sky]
  const v = (c: V3) => new THREE.Vector3(...c)
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uZenith: { value: new THREE.Color(p.zenith) },
      uMid: { value: new THREE.Color(p.mid) },
      uHorizon: { value: new THREE.Color(p.horizon) },
      uSun: { value: sunDir.clone().normalize() },
      uTime: { value: 0 },
      uClimate: { value: new THREE.Vector4() },
      uFlow: { value: new THREE.Vector2() },
      uGlow: { value: v(p.glow) },
      uHalo: { value: v(p.halo) },
      uDisc: { value: v(p.disc) },
      uDiscCos: { value: p.discCos },
      uCloudDark: { value: v(p.cloudDark) },
      uCloudLit: { value: v(p.cloudLit) },
      uCloudAlpha: { value: p.cloudAlpha },
      uClock: { value: 0 },
      uStars: { value: p.stars }
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = position;
        vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        // just inside the far plane: always behind everything, never clipped
        gl_Position = vec4(p.xy, p.w * 0.99999, p.w);
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uZenith, uMid, uHorizon, uSun, uGlow, uHalo, uDisc, uCloudDark, uCloudLit;
      uniform float uTime, uDiscCos, uCloudAlpha, uStars;
      varying vec3 vDir;
      ${cloudField}
      void main() {
        vec3 d = normalize(vDir);
        float h = d.y;
        vec3 col = mix(uHorizon, uMid, smoothstep(0.0, 0.21, h));
        col = mix(col, uZenith, smoothstep(0.13, 0.65, h));
        col = mix(col, uHorizon * 0.92, smoothstep(0.0, 0.2, -h));
        float s = max(dot(d, uSun), 0.0);
        // stars: a bunch of points on the sphere, twinkling
        if (uStars > 0.0 && h > 0.0) {
          vec2 g = floor(vec2(atan(d.z, d.x) * 260.0, asin(h) * 260.0));
          float r = hash(g);
          float tw = 0.6 + 0.4 * sin(uTime * (1.5 + r * 3.0) + r * 40.0);
          col += vec3(0.85, 0.9, 1.0) * step(0.9965, r) * tw * smoothstep(0.03, 0.3, h) * uStars * (0.5 + 2.0 * fract(r * 913.0));
        }
        col += uGlow * pow(s, 8.0);
        col += uHalo * pow(s, 64.0);
        // the disc, with some markings (the moon) or clean (the sun)
        float disc = smoothstep(uDiscCos, uDiscCos + 0.0004, s);
        col += uDisc * disc * (1.0 - uStars * 0.3 * noise(d.xy * 1400.0 + d.z * 700.0));
        // streaky clouds, denser towards the horizon
        if (h > 0.0) {
          vec2 drift = uFlow * uTime * .009;
          vec2 q = d.xz / (h + 0.105) * vec2(2.1, 3.5);
          float n = billows(q - drift) + (noise(q * 3.4 - drift * 1.52)-.5)*.11 + ${sky === "storm" ? "0.12" : "0.0"};
          float cover = smoothstep(0.51, 0.72, n + .32*uClimate.x) * smoothstep(0.0, 0.105, h);
          float rim = smoothstep(0.46, 0.56, n) * (1.0 - smoothstep(0.53, 0.67, n));
          float light = clamp(0.32 + 0.52 * s * s + 0.23 * rim - 1.2 * (n - 0.55), 0.0, 1.0);
          vec3 cloud = mix(uCloudDark, uCloudLit, light) + uGlow * rim * pow(s, 6.0);
          cloud = mix(cloud, uCloudDark*(.84+.37*n), .72*uClimate.x);
          col = mix(col, cloud, cover * mix(uCloudAlpha,.94,uClimate.x));
          col += vec3(.34,.44,.61)*uClimate.w*cover;
        }
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false
  })
  const m = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), mat)
  m.frustumCulled = false
  m.renderOrder = -1000
  m.name = "cielo"
  // follows the camera drawing it (including the environment map's cube cameras)
  m.onBeforeRender = (_r, _s, cam) => {
    m.position.setFromMatrixPosition(cam.matrixWorld)
    m.updateMatrixWorld()
  }
  return m
}

// --- relief -----------------------------------------------------------------------------

const BOUNDS = GLEMONE.bounds

export const hash2 = (x: number, y: number) => {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453
  return s - Math.floor(s)
}
function vnoise(x: number, y: number) {
  const ix = Math.floor(x), iy = Math.floor(y)
  const fx = x - ix, fy = y - iy
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy)
  const a = hash2(ix, iy), b = hash2(ix + 1, iy), c = hash2(ix, iy + 1), d = hash2(ix + 1, iy + 1)
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy
}
/** Fractal noise in roughly [0, 1]: relief and patches. */
export const fbm = (x: number, y: number) => vnoise(x, y) * 0.55 + vnoise(x * 2.1, y * 2.1) * 0.28 + vnoise(x * 4.3, y * 4.3) * 0.17
export const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}
const terrace = (z: number) => (z < -28 ? G_DUOMO : z < 10 ? G_MID : G_LOW)

/** Distance from the nearby town's rectangle (~110 m outside the BOUNDS). */
const outside = (x: number, z: number) => {
  const dx = Math.max(Math.abs(x) - 150, 0)
  const dz = Math.max(z < 0 ? -205 - z : z - 205, 0)
  return Math.hypot(dx, dz)
}

/** Castle hill. */
const CASTLE = { x: 0, z: -178, top: 31 }
const castleHill = (x: number, z: number) => {
  const d = Math.hypot((x - CASTLE.x) * 0.9, z - CASTLE.z)
  return Math.max(0, 1 - d / 80) ** 1.6 * (CASTLE.top - G_DUOMO)
}

function height(x: number, z: number): number {
  const near = terrace(z) - 0.4
  // The saddle behind the Duomo leaves the high skyline open. The wooded
  // spurs are closer on the east side and fall away into the plain southward.
  const north = smooth(-168, -337, z) * (0.54 + 0.39 * smooth(20, 180, Math.abs(x)))
  const east = smooth(142, 318, x) * smooth(234, -62, z)
  const west = smooth(-151, -309, x) * smooth(225, -99, z) * 0.66
  const ridge = Math.max(north, east, west)
  const fold = 1 - Math.abs(2 * fbm(x / 91, z / 127) - 1)
  const rock = 1 - Math.abs(2 * fbm(x / 31, z / 46) - 1)
  const peaks = 49 + 51 * fbm(x / 145 + 3, z / 156) + 35 * fold ** 3 + 15 * rock
  return near + ridge * peaks + castleHill(x, z)
}

/** A whorl of drooping, ridged boughs catches light along the spine and
 * breaks the silhouette even when the stand is seen against bright sky.
 * Keep the distant stands to three triangles per bough. */
export function firStand(trees: Inst, near = false) {
  const geo = new THREE.BufferGeometry()
  const positions: number[] = [], colors: number[] = []
  const rand = rng(22)
  const bark = new THREE.Color("#57412d")
  const vertex = (p: THREE.Vector3, c: THREE.Color, value = 1) => {
    positions.push(...p.toArray())
    colors.push(c.r * value, c.g * value, c.b * value)
  }
  for (let i = 0; i < 7; i++) {
    const base = (j: number) => new THREE.Vector3(Math.cos((j * 2 * Math.PI) / 7) * 0.17, 0, Math.sin((j * 2 * Math.PI) / 7) * 0.17)
    vertex(base(i), bark)
    vertex(new THREE.Vector3(0, 9.5, 0), bark)
    vertex(base(i + 1), bark)
  }
  const count = near ? 122 : 65
  for (let i = 0; i < count; i++) {
    const t = i / count,
      y = 2 + 7.3 * t,
      a = i * 2.39996 + rand() * 0.36
    const l = (2.2 - 1.88 * t) * (0.77 + rand() * 0.42)
    const col = new THREE.Color("#224034").lerp(new THREE.Color("#73925c"), 0.5 * t + rand() * 0.45)
    const point = (u: number, v: number, h: number) => new THREE.Vector3(l * u, h + y, l * v).applyAxisAngle(new THREE.Vector3(0, 1, 0), a)
    const stem = point(0, 0, 0.39),
      tip = point(1, 0, -0.43 * l + rand() * 0.4)
    for (const s of [-1, 1]) {
      const wing = point(0.57, 0.39 * s, -0.48 * l)
      vertex(stem, col, 0.55)
      vertex(wing, col, 0.79)
      vertex(tip, col, 1.14)
      if (near) {
        for (let j = 1; j <= 4; j++) {
          const u = j / 6
          vertex(stem.clone().lerp(tip, u), col, 0.7)
          vertex(wing.clone().lerp(j < 3 ? stem : tip, 0.24), col, 0.85)
          vertex(point(u + 0.34, s * (0.29 + rand() * 0.23), -l * (0.44 + rand() * 0.22)), col, 1.32)
        }
      }
    }
    vertex(stem, col, 0.45)
    vertex(tip, col)
    vertex(point(0.4, 0, -l * 0.62), col, 0.67)
  }
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3))
  geo.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3))
  geo.computeVertexNormals()
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })
  mat.name = "fir"
  mat.userData.wind = "crown"
  return trees.build(geo, mat, near)
}

/** Seed small stands beyond the playable area, in one draw call. */
export function treeline(hole: Bounds, height: (x: number, z: number) => number, seed: number, distance = 55) {
  const trees = new Inst()
  const m = new THREE.Matrix4()
  const r = rng(seed)
  for (let i = 0; i < 65; i++) {
    const x = (r() - 0.5) * (hole.maxX - hole.minX + distance * 2) + (hole.minX + hole.maxX) / 2
    const z = (r() - 0.5) * (hole.maxZ - hole.minZ + distance * 2) + (hole.minZ + hole.maxZ) / 2
    for (let j = 0; j < 10; j++) {
      const px = x + r() * 26 - 13,
        pz = z + r() * 26 - 13
      if (px > hole.minX - 5 && px < hole.maxX + 5 && pz > hole.minZ - 5 && pz < hole.maxZ + 5) continue
      const y = height(px, pz),
        s = 0.6 + r() * 1.34
      if (y > 115) continue
      m.makeRotationY(r() * 6.28)
        .scale(new THREE.Vector3(s, s * (0.88 + r() * 0.42), s))
        .setPosition(px, y - 1.6, pz)
      trees.push(m, new THREE.Color("#e4efe1").multiplyScalar(0.55 + r() * 0.61))
    }
  }
  return firStand(trees)
}

/** A denser, indexed foreground range in front of the photographic peaks. */
export function makeTerrain() {
  const geo = new THREE.PlaneGeometry(840, 696, 168, 139).rotateX(-Math.PI / 2).translate(0, 0, -72)
  const pos = geo.getAttribute("position")
  const colors = new THREE.BufferAttribute(new Float32Array(pos.count * 3), 3)
  const woods = new THREE.Color("#274634"), field = new THREE.Color("#829255"), cliff = new THREE.Color("#b1afa1")
  const tint = new THREE.Color()
  const r = rng(548)
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i)
    // Keep the entire mesh below the flat terraces and ramp undersides.
    const y = Math.abs(x) < 70 && Math.abs(z) < 120 ? -6 : height(x, z)
    pos.setY(i, y)
    const exposure = fbm(x / 44, z / 58)
    const stone = smooth(88, 140, y + 23 * (exposure - 0.5))
    tint.copy(woods).lerp(field, smooth(0.35, 0.93, exposure)).lerp(cliff, stone)
    tint.multiplyScalar(0.77 + 0.43 * r())
    colors.setXYZ(i, tint.r, tint.g, tint.b)
  }
  geo.setAttribute("color", colors)
  geo.computeVertexNormals()
  const slopes = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true }))
  slopes.name = "prealpi"
  slopes.userData.heightfield = true
  // Cooler than the town, darker than the distant limestone peaks in the sky.
  slopes.material.userData.haze = new THREE.Vector3(0.53, 0.57, 0.61)
  slopes.add(hillsideForest(geo, r, "glemone"))
  return slopes
}

function hillsideForest(geo: THREE.PlaneGeometry, r: () => number, id: MapId) {
  const pos = geo.getAttribute("position"), tint = new THREE.Color()
  const ceiling = id === "glemone" ? 88 : id === "predil" ? 132 : 174
  // Distant firs use three crossed sprays. Scatter in patches, interpolating the
  // grid's triangular faces so even the trees on steep spurs are rooted.
  const trees = new Inst()
  const matrix = new THREE.Matrix4()
  const pale = new THREE.Color("#9cb379"), dark = new THREE.Color("#51726b")
  const stride = geo.parameters.widthSegments + 1
  for (let i = 0; i < pos.count - stride; i++) {
    if ((i + 1) % stride === 0) continue
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i)
    if (y < 12 || y > ceiling || (id === "glemone" && castleHill(x, z) > 12) || fbm(x / 39, z / 53) + r() * 0.21 > 0.6) continue
    const dx = r(), dz = r() * (1 - dx)
    const base = y + dx * (pos.getY(i + 1) - y) + dz * (pos.getY(i + stride) - y)
    const scale = 0.44 + r() * 0.68
    matrix.makeRotationY(r() * 6.28).scale(new THREE.Vector3(scale, scale * (0.8 + r() * 0.48), scale))
    matrix.setPosition(x + dx * (pos.getX(i + 1) - x), base - 0.65, z + dz * (pos.getZ(i + stride) - z))
    trees.push(matrix, tint.copy(dark).lerp(pale, r() * 0.65))
  }
  const boughs = mergeGeometries([0, 1, 2].map(i =>
    new THREE.PlaneGeometry(6.7, 11, 1, 3).translate(0, 5.5, 0).rotateY(i * Math.PI / 3)
  ))
  const canopy = new THREE.MeshLambertMaterial({ map: firCrown(), side: THREE.DoubleSide, alphaTest: 0.39 })
  canopy.userData.wind = "crown"
  canopy.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace("#include <fog_fragment>", THREE.ShaderChunk.fog_fragment.replace("fogColor", "fogColor * 0.51"))
  }
  const forest = trees.build(boughs, canopy)
  // Cull whole hillside patches, keeping all trees inside a visible patch.
  forest.userData.range = Infinity
  forest.userData.hillside = true
  return forest
}

/** Sample more closely near the player. Include the four exact map edges
 * so the distant surface can meet the playable one without overlapping it. */
function reliefAxis(min: number, max: number) {
  const axis = []
  const n = Math.ceil((max - min) / 5)
  for (let i = 0; i <= n; i++) axis.push(min + (max - min) * i / n)
  for (let i = 1; i <= 94; i++) {
    const t = i / 94
    const f = t * (0.26 + 0.74 * t)
    axis.unshift(min + (-1300 - min) * f)
    axis.push(max + (1300 - max) * f)
  }
  return axis
}

export function makeHeightfield(height: (x: number, z: number) => number, hole: Bounds, id: MapId): THREE.Mesh {
  const xs = reliefAxis(hole.minX, hole.maxX), zs = reliefAxis(hole.minZ, hole.maxZ)
  const geo = new THREE.PlaneGeometry(1, 1, xs.length - 1, zs.length - 1)
  const pos = geo.getAttribute("position")
  const colors = new THREE.BufferAttribute(new Float32Array(pos.count * 3), 3)
  const indices: number[] = []
  for (let i = 0; i < pos.count; i++) {
    const col = i % xs.length, row = Math.floor(i / xs.length)
    const x = xs[col], z = zs[row], y = height(x, z)
    const spurs = (fbm(x / 54, z / 45) - 0.5) * 55 + (hash2(col, row) - 0.5) * 12
    pos.setXYZ(i, x, y + smooth(32, 219, y) * spurs, z)
    if (col + 1 === xs.length || row + 1 === zs.length) continue
    if (x >= hole.minX && x < hole.maxX && z >= hole.minZ && z < hole.maxZ) continue
    const next = i + xs.length
    indices.push(i, next, i + 1, i + 1, next, next + 1)
  }
  geo.setIndex(indices)
  geo.computeVertexNormals()
  const normal = geo.getAttribute("normal")
  const exposed = id === "trincee", cold = id === "predil"
  const floor = new THREE.Color(id === "maran" ? "#3d5340" : exposed ? "#887b5a" : "#949350")
  const forest = new THREE.Color(cold ? "#263e39" : "#274832")
  const rock = new THREE.Color(exposed ? "#a69f95" : "#948f85")
  const snow = new THREE.Color("#e5e9f1")
  const tint = new THREE.Color()
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i)
    const up = normal.getY(i)
    const patch = fbm(x / 62, z / 87)
    // Elevations here belong to the compressed scenery, relative to each map.
    const level = y + (patch - 0.5) * 76
    const cliff = Math.max(smooth(.83, .51, up), exposed ? smooth(-23, 58, level) : smooth(cold ? 97 : 156, cold ? 187 : 244, level))
    tint.copy(floor)
    if (!exposed) tint.lerp(forest, smooth(-4, 27, y + (patch - .5) * 28))
    tint.lerp(rock, cliff)
    tint.lerp(snow, smooth(cold ? 136 : 318, cold ? 243 : 426, level) * smooth(.48, .92, up))
    tint.multiplyScalar(.72 + .51 * patch)
    colors.setXYZ(i, tint.r, tint.g, tint.b)
  }
  geo.setAttribute("color", colors)
  const slopes = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true }))
  slopes.name = "prealpi"
  slopes.userData.heightfield = true
  slopes.material.userData.haze = new THREE.Vector3(.57, .64, .75)
  // Osoppo and the fair look across open country to far more distant peaks.
  if (id === "osoppo" || id === "sagre") slopes.material.userData.hazeDensity = .15
  slopes.receiveShadow = true
  slopes.matrixAutoUpdate = false
  if (cold || id === "venzone") slopes.add(hillsideForest(geo, rng(311), id))
  return slopes
}

/** The rest of Gemona: simple instanced houses beyond the BOUNDS and the castle. */
export function makeTown(tex: { facciata: THREE.Texture; coppi: THREE.Texture; pietra: THREE.Texture }): THREE.Object3D {
  const root = new THREE.Group()
  root.name = "paese"
  const r = rng(401)
  const walls = new Inst()
  const roofs = new Inst()
  const m = new THREE.Matrix4()
  const q = new THREE.Quaternion()
  const plaster = ["#e2c29b", "#d0b1a3", "#eee1d4", "#cfb891", "#be9869", "#efd8c6"].map((h) => new THREE.Color(h))
  const roofCol = ["#88766e", "#816f61", "#927b6a", "#756857"].map((h) => new THREE.Color(h))
  const inBounds = (x: number, z: number, pad: number) => x > BOUNDS.minX - pad && x < BOUNDS.maxX + pad && z > BOUNDS.minZ - pad && z < BOUNDS.maxZ + pad

  for (let x = -190; x <= 190; x += 12) for (let z = -260; z <= 260; z += 12) {
    const px = x + (r() - 0.5) * 4, pz = z + (r() - 0.5) * 4
    if (inBounds(px, pz, 6)) continue
    if (castleHill(px, pz) > 1.5) continue
    const ground = height(px, pz)
    const out = outside(px, pz)
    if (out > 40 || ground > 30) continue
    if (r() < .19) continue
    const w = 7 + r() * 4, d = 7 + r() * 4, h = 6 + Math.floor(r() * 3) * 3
    const rot = r() < 0.5 ? 0 : Math.PI / 2
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rot)
    walls.push(m.compose(new THREE.Vector3(px, ground + h / 2 - 0.5, pz), q, new THREE.Vector3(w, h + 1, d)), plaster[Math.floor(r() * plaster.length)])
    roofs.push(m.compose(new THREE.Vector3(px, ground + h, pz), q, new THREE.Vector3(w + 0.8, Math.min(w, d) * 0.35, d + 0.8)), roofCol[Math.floor(r() * roofCol.length)])
  }
  const wallGeo = new THREE.BoxGeometry(1, 1, 1)
  const uv=wallGeo.getAttribute("uv")
  for(let i=0;i<uv.count;i++) uv.setXY(i,.004+.492*uv.getX(i),.504+.492*uv.getY(i))
  const wallMat = new THREE.MeshLambertMaterial({ map: tex.facciata })
  root.add(walls.build(wallGeo, wallMat, true))
  // unit gable roof: 1×1 base at y=0, ridge at y=1
  const roofGeo = (() => {
    const s = new THREE.Shape()
    s.moveTo(-0.5, 0)
    s.lineTo(0.5, 0)
    s.lineTo(0, 1)
    s.closePath()
    const g = new THREE.ExtrudeGeometry(s, { depth: 1, bevelEnabled: false })
    g.translate(0, 0, -0.5)
    return g
  })()
  root.add(roofs.build(roofGeo, new THREE.MeshLambertMaterial({ map: tex.coppi }), true))
  root.add(makeTerrain())
  root.add(makeCastle(tex.pietra))
  return root
}

/** Gemona castle on the hill to the north: crenellated walls, keep and clock tower. */
function makeCastle(pietra: THREE.Texture): THREE.Mesh {
  const parts: THREE.BufferGeometry[] = []
  const y0 = G_DUOMO + castleHill(CASTLE.x, CASTLE.z + 6) - 1
  const cx = CASTLE.x, cz = CASTLE.z + 6
  const wall = (x0: number, z0: number, x1: number, z1: number, h: number) => {
    parts.push(boxAt([Math.min(x0, x1) - 0.8, y0 - 4, Math.min(z0, z1) - 0.8], [Math.max(x0, x1) + 0.8, y0 + h, Math.max(z0, z1) + 0.8]))
    // merlons
    const len = Math.hypot(x1 - x0, z1 - z0)
    for (let s = 0; s < len; s += 2.2) {
      const t = s / len
      const x = x0 + (x1 - x0) * t, z = z0 + (z1 - z0) * t
      parts.push(boxAt([x - 0.5, y0 + h, z - 0.5], [x + 0.5, y0 + h + 1.2, z + 0.5]))
    }
  }
  const W = 26, D = 18
  wall(cx - W, cz - D, cx + W, cz - D, 7)
  wall(cx + W, cz - D, cx + W, cz + D, 7)
  wall(cx + W, cz + D, cx - W, cz + D, 7)
  wall(cx - W, cz + D, cx - W, cz - D, 7)
  // keep
  parts.push(boxAt([cx - 4, y0 - 4, cz - 8], [cx + 4, y0 + 22, cz]))
  for (const [dx, dz] of [[-4, -8], [0, -8], [3, -8], [-4, -4], [3, -4], [-4, -1], [0, -1], [3, -1]]) parts.push(boxAt([cx + dx, y0 + 22, cz + dz], [cx + dx + 1, y0 + 23.4, cz + dz + 1]))
  // clock tower, with a little roof
  parts.push(boxAt([cx + 14, y0 - 4, cz + 8], [cx + 19, y0 + 16, cz + 13]))
  const roof = new THREE.ConeGeometry(4, 4, 4)
  roof.rotateY(Math.PI / 4)
  roof.translate(cx + 16.5, y0 + 18, cz + 10.5)
  parts.push(roof)
  // palace inside the walls
  parts.push(boxAt([cx - 20, y0 - 4, cz + 4], [cx - 6, y0 + 10, cz + 14]))
  const merged = mergeAll(parts)
  const m = new THREE.Mesh(merged, new THREE.MeshLambertMaterial({ map: pietra, color: "#d8d0c2" }))
  m.name = "cjiscjel"
  m.castShadow = true
  m.receiveShadow = true
  m.matrixAutoUpdate = false
  return m
}

function mergeAll(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const list = parts.map((g) => {
    const n = g.index ? g.toNonIndexed() : g
    for (const k of Object.keys(n.attributes)) if (k !== "position" && k !== "normal") n.deleteAttribute(k)
    n.clearGroups()
    return n
  })
  const pos: number[] = []
  const nor: number[] = []
  for (const g of list) {
    pos.push(...(g.getAttribute("position").array as Float32Array))
    nor.push(...(g.getAttribute("normal").array as Float32Array))
  }
  const out = new THREE.BufferGeometry()
  out.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3))
  out.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3))
  // world-space UVs, 4 m
  const uv: number[] = []
  for (let i = 0; i < pos.length / 3; i++) {
    const ax = Math.abs(nor[i * 3]), ay = Math.abs(nor[i * 3 + 1]), az = Math.abs(nor[i * 3 + 2])
    const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2]
    if (ay >= ax && ay >= az) uv.push(x / 4, z / 4)
    else if (ax >= az) uv.push(z / 4, y / 4)
    else uv.push(x / 4, y / 4)
  }
  out.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2))
  return out
}

/** Nearby ground outside the BOUNDS: the terraces continue flat under the houses. */
export function nearGround(): { min: [number, number, number]; max: [number, number, number] }[] {
  const out: { min: [number, number, number]; max: [number, number, number] }[] = []
  const bands: [number, number, number][] = [[-260, -28, G_DUOMO], [-28, 10, G_MID], [10, 260, G_LOW]]
  for (const [z0, z1, y] of bands) {
    out.push({ min: [-200, y - 6, z0], max: [BOUNDS.minX, y, z1] })
    out.push({ min: [BOUNDS.maxX, y - 6, z0], max: [200, y, z1] })
  }
  out.push({ min: [BOUNDS.minX, G_DUOMO - 6, -260], max: [BOUNDS.maxX, G_DUOMO, BOUNDS.minZ] })
  out.push({ min: [BOUNDS.minX, G_LOW - 6, BOUNDS.maxZ], max: [BOUNDS.maxX, G_LOW, 260] })
  return out
}
