/** Planting, weathered stone chips and windblown litter for the regional terrain. */
import * as THREE from "three"
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js"
import { FORESTERIE, CASOT, CASONS } from "../../shared/maps/maran.ts"
import { MONT, LAVERIE } from "../../shared/maps/predil.ts"
import { DUOMO as CATHEDRAL } from "../../shared/maps/venzone.ts"
import { detail } from "./visibility.ts"
import { fbm } from "./backdrop.ts"
import { tussock } from "./foliage.ts"
import type { GroundTile } from "./ground.ts"
import { byTrail } from "./ground-weather.ts"
import { DUOMO, LINDENS } from "../../shared/maps/glemone.ts"
import { Inst, rng, type V } from "./geo.ts"
import type { SceneryKit } from "./scenery.ts"

// A folded leaf or blade with a dark base, an arching spine and a sunlit tip.
// The same small geometries are reused at every planting.
function rosette(kind: "grass" | "flower" | "litter", purple = false) {
  const random = rng(104)
  const xyz: number[] = [],
    colors: number[] = []
  const face = (a: V, b: V, c: V, color: THREE.Color, lo = 1, mid = 1, hi = 1) => {
    xyz.push(...a, ...b, ...c)
    for (const t of [lo, mid, hi]) colors.push(color.r * t, color.g * t, color.b * t)
  }
  const fallen = kind === "litter"
  const n = fallen ? 1 : kind === "grass" ? 16 : 8
  for (let i = 0; i < n; i++) {
    const a = 2.4 * i + random() * 0.4,
      u = Math.sin(a),
      v = Math.cos(a)
    const length = fallen ? 0.137 : 0.055 + random() * 0.136
    const width = fallen ? 0.05 : kind === "grass" ? 0.005 + random() * 0.008 : 0.025 + random() * 0.018
    const h = fallen ? 0.023 : kind === "grass" ? 0.1 + random() * 0.22 : 0.08 + random() * 0.085
    const pos = (t: number, s: number, y: number): V => [length * t * u + width * s * v, h * y, length * t * v - width * s * u]
    const base = pos(0, 0, fallen ? 0 : -0.14)
    const rib = pos(0.37, 0, 0.78)
    const tip = pos(1, 0, fallen ? 0.12 : 0.35 + random() * 0.84)
    const color = fallen ? new THREE.Color("#fff6e2") : new THREE.Color("#365226").lerp(new THREE.Color("#a8b54c"), random() * 0.9)
    for (const s of [-1, 1]) {
      const flank = pos(0.4, s, 0.54)
      face(base, flank, rib, color, 0.19, 0.64, 0.98)
      face(rib, flank, tip, color, 0.98, 0.64, 1.36)
    }
  }
  if (kind === "flower") {
    for (let i = 0; i < 4; i++) {
      const x = random() * 0.26 - 0.13,
        z = random() * 0.24 - 0.12,
        h = 0.2 + random() * 0.18
      const centre: V = [x, h, z]
      const petal = new THREE.Color(purple ? (i === 1 ? "#ceb0f1" : "#b762bc") : i === 1 ? "#ffbb36" : "#fff7cb")
      face([0, 0, 0], [0.012, 0, 0.008], centre, new THREE.Color("#6c873f"))
      for (let j = 0; j < 7; j++) {
        const point = (a: number): V => [x + Math.sin(a) * 0.033, h + 0.012 + Math.cos(a) * 0.016, z + Math.cos(a) * 0.033]
        face(centre, point(j * 0.898), point(j * 0.898 + 0.81), petal, 0.54, 1.25, 1.22)
      }
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute("position", new THREE.Float32BufferAttribute(xyz, 3))
  g.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3))
  g.computeVertexNormals()
  return g
}

export function wayside({ root, map, groundAt }: SceneryKit, tiles: GroundTile[]) {
  const lagoon = map.id === "maran",
    alpine = map.id === "trincee",
    mine = map.id === "predil"
  const interiors = lagoon
    ? [FORESTERIE, CASOT, ...CASONS]
    : mine
      ? [MONT, ...LAVERIE]
      : map.id === "glemone"
        ? [DUOMO]
        : map.id === "venzone"
          ? [CATHEDRAL]
          : []
  const furnished = map.buildings.filter(b => b.room || b.cabin)
  const indoors = (x: number, z: number) =>
    furnished.some(b => x > b.min[0] && x < b.max[0] && z > b.min[2] && z < b.max[2]) ||
    interiors.some((b) => x > b.minX && x < b.maxX && z > b.minZ && z < b.maxZ)
  const r = rng(1732)
  const grass = new Inst(),
    flowers = new Inst(),
    leaves = new Inst(),
    chips = new Inst()
  const transform = new THREE.Matrix4(),
    scale = new THREE.Vector3()
  function scatter(group: Inst, x: number, y: number, z: number, size: number, tint: THREE.Color, flatten = 1) {
    transform
      .makeRotationY(r() * Math.PI * 2)
      .scale(scale.set(size, size * flatten, size))
      .setPosition(x, y, z)
    group.push(transform, tint)
  }
  const warm = new THREE.Color("#e6bc76"),
    green = new THREE.Color("#d1ecae")
  const tuft = (x: number, y: number, z: number, size: number, bloom: boolean) => {
    const tint = warm
      .clone()
      .lerp(green, r())
      .multiplyScalar(0.69 + r() * 0.55)
    scatter(bloom ? flowers : grass, x, y, z, size, tint)
  }
  const autumn = ["#d9aa36", "#a55b20", "#b78930", "#928340", "#bb6a26"].map((c) => new THREE.Color(c))
  const litter = (x: number, y: number, z: number) => {
    scatter(leaves, x, y + 0.012, z, 0.58 + r() * 0.69, autumn[Math.floor(r() * autumn.length)])
  }
  const grit = (x: number, y: number, z: number) => {
    const tone = new THREE.Color("#625342").lerp(new THREE.Color("#b1a08b"), r())
    scatter(chips, x, y + 0.006, z, 0.013 + r() ** 2 * 0.049, tone, 0.27 + r() * 0.38)
  }
  for (const [x, y, z] of map.id === "glemone" ? LINDENS : []) {
    for (let i = 0; i < 40; i++) {
      const a = i * 2.4
      const d = 0.27 + r() * 0.33
      tuft(x + d * Math.cos(a), y + 0.51, z + d * Math.sin(a), 0.73 + r() * 0.71, i % 3 === 0)
    }
    for (let i = 0; i < 84; i++) {
      const a = r() * Math.PI * 2
      const d = 0.81 + r() ** 2 * 3.48
      const u = Math.cos(a),
        v = Math.sin(a)
      const dx = x + d * u,
        dz = z + d * v
      if (groundAt(dx, dz) !== y) continue
      if (i < 14) {
        const edge = 0.8 / Math.max(Math.abs(u), Math.abs(v))
        tuft(x + edge * u, y, z + edge * v, 0.45 + r() * 0.53, i % 5 === 1)
      }
      if (d < 1.6 && r() < 0.49) grit(dx, y, dz)
      else litter(dx, y, dz)
    }
  }

  // Seed the open side of masonry at its foot. Exclude interiors and steep drops.
  const walls = map.blocks.filter((b) => b.look === "muro" || b.look === "pilastro" || b.look === "cassa" || b.look === "fontana")
  const clear = (x: number, y: number, z: number) => {
    if (x < map.bounds.minX || x > map.bounds.maxX || z < map.bounds.minZ || z > map.bounds.maxZ) return false
    if (indoors(x, z)) return false
    if (groundAt(x, z) !== y) return false
    return !walls.some(({ min, max }) => min[1] <= y && max[1] > y && x > min[0] && x < max[0] && z > min[2] && z < max[2])
  }
  for (const { min, max } of walls) {
    const y = min[1]
    const w = max[0] - min[0],
      d = max[2] - min[2]
    for (let i = 0; i < (w + d) * 1.25; i++) {
      const along = r() < w / (w + d)
      const sign = r() < 0.5 ? -1 : 1
      const x = along ? min[0] + r() * w : (sign < 0 ? min[0] : max[0]) + sign * 0.085
      const z = along ? (sign < 0 ? min[2] : max[2]) + sign * 0.085 : min[2] + r() * d
      if (!clear(x, y, z)) continue
      if (mine || alpine) {
        const rubble = new THREE.Color("#554c44").lerp(new THREE.Color("#aaa696"), r())
        for (let j = 0; j < 12; j++) {
          const dx = x + (along ? r() - 0.5 : sign * r() * 0.57),
            dz = z + (along ? sign * r() * 0.57 : r() - 0.5)
          if (groundAt(dx, dz) === y) scatter(chips, dx, y, dz, 0.026 + 0.15 * r() ** 3, rubble, 0.35 + r() * 0.49)
        }
        if (mine && r() < 0.32) scatter(chips, x, y, z, 0.31 + r() * 0.46, new THREE.Color("#d0d5da"), 0.12 + r() * 0.14)
        continue
      }
      const size = 0.32 + r() * 0.63
      for (let j = 0; j < 3; j++) {
        const dx = x + (r() - 0.5) * (along ? 0.48 : 0.12),
          dz = z + (r() - 0.5) * (along ? 0.12 : 0.48)
        tuft(dx, y, dz, size * (0.58 + r() * 0.61), r() < 0.16)
      }
      for (let j = 0; j < 6; j++) {
        const dx = x + (along ? r() - 0.5 : sign * r() * 0.45)
        const dz = z + (along ? sign * r() * 0.45 : r() - 0.5)
        if (groundAt(dx, dz) !== y) continue
        if (j === 0) litter(dx, y, dz)
        else grit(dx, y, dz)
      }
    }
  }
  // Follow the true trapezoidal shoreline. Leave footpaths, floors and
  // the guns' sightlines clear. Short wind-scoured turf on the high ridge.
  const beds = new Inst()
  const straw = new THREE.Color(alpine ? "#ba9b69" : lagoon ? "#dbc37e" : "#c7be70")
  const olive = new THREE.Color(alpine ? "#857747" : lagoon ? "#779248" : "#65803c")
  for (const { stone, x, z, y, width, endWidth = width, shift = 0, length } of tiles) {
    if (stone !== "prato") continue
    const density = lagoon ? 1.12 : alpine ? 0.48 : 1.55
    const count = Math.floor(r() + density * length * (width + endWidth) * 0.5)
    for (let i = 0; i < count; i++) {
      const v = r(),
        dx = x + shift * v + r() * (width + (endWidth - width) * v),
        dz = z + length * v
      const patch = fbm(dx / 4, dz / 5)
      if (patch + r() * 0.33 < 0.55 || byTrail(map.id, dx, dz) || indoors(dx, dz)) continue
      if (!lagoon && !clear(dx, y, dz)) continue
      const span = 0.36 + r() * 1.08
      const h = (0.14 + 0.45 * patch) * (0.31 + 0.97 * r()) * (alpine ? 0.58 : lagoon ? 1.12 : 0.9)
      const tint = olive
        .clone()
        .lerp(straw, Math.min(1, patch ** 2 + 0.32 * r()))
        .multiplyScalar(0.7 + r() * 0.51)
      transform
        .makeRotationY(6.28 * r())
        .scale(scale.set(span, h, span))
        .setPosition(dx, y - 0.024, dz)
      beds.push(transform, tint)
      if (!alpine && r() < 0.059) tuft(dx, y, dz, 0.71 + r() * 0.72, true)
      if (r() < 0.1) grit(dx, y, dz)
    }
  }
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })
  const plants = grass.build(rosette("grass"), mat, true)
  const blooms = flowers.build(rosette("flower", lagoon || map.id === "osoppo"), mat, true)
  const fallen = leaves.build(rosette("litter"), mat.clone())
  mat.userData.wind = "grass"
  const gravel = chips.build(new THREE.IcosahedronGeometry(1), new THREE.MeshLambertMaterial({}))
  const fine = new THREE.Group()
  fine.add(detail(plants, 26), detail(gravel, 19, new THREE.OctahedronGeometry(1)))
  if (beds.mats.length) {
    const blades = mergeGeometries([0, Math.PI / 2].map((angle) => new THREE.PlaneGeometry(1, 1, 1, 2).translate(0, 0.5, 0).rotateY(angle)))
    const turf = new THREE.MeshLambertMaterial({ map: tussock(), alphaTest: 0.32, side: THREE.DoubleSide })
    turf.userData.wind = "grass"
    fine.add(detail(beds.build(blades, turf), 62))
  }
  root.add(fine, detail(blooms, 36), detail(fallen, 24))
  return fine
}
