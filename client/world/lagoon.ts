import * as THREE from "three"
import { cabinFittings } from "./cabins.ts"
import type { Building } from "../../shared/map.ts"
import { CASOT, FORESTERIE, LAND, OPENINGS } from "../../shared/maps/maran.ts"
import { elevation } from "./masonry.ts"
import { faceMatrix, quad, rng, tri, type V } from "./geo.ts"
import type { SceneryKit } from "./scenery.ts"

const oak = "#ad8961",
  cut = "#d8b784",
  bark = "#87644a",
  rope = "#e3c484"

/** The grain of the reeds runs downhill, even on the shallow casot roof.
 * Each course laps over the next with a dark return and uneven cut ends. */
function thatch(kit: SceneryKit, center: V, normal: V, width: number, depth: number, eave: number, peak: number) {
  const wall = elevation(kit, center, normal)
  const basis = faceMatrix(normal, center)
  const rand = rng(43)
  const rise = peak - eave
  const rows = Math.ceil(Math.hypot(width, rise) / 1.04)
  for (const s of [-1, 1]) {
    for (let i = 0; i < rows; i++) {
      const lo = i / rows,
        hi = (i + 1) / rows
      const x = s * width * (1 - lo),
        y = eave + lo * rise
      const l = -depth * s,
        r = depth * s
      // The leading edge overhangs the lower course.
      const a: V = [x + s * 0.094, y + 0.09, r],
        b: V = [x + s * 0.094, y + 0.09, l]
      const c: V = [s * width * (1 - hi), eave + hi * rise, l],
        d: V = [c[0], c[1], r]
      const straw = quad(a, b, c, d, depth * 0.62, 0.44).applyMatrix4(basis)
      kit.B.add("canne", straw, kit.C(i % 2 ? "#ffeac9" : "#f2dfb6"), true)
      wall.add("canne", quad(b, a, [x, y - 0.05, r], [x, y - 0.05, l]), "#ac8961")
      for (const z of [l, r]) {
        const end = tri([a[0], a[1], z], [x, y - 0.08, z], [c[0], c[1], z])
        wall.add("canne", kit.orient(end, [0, 0, Math.sign(z)]), "#d5bb93")
      }
    }
    for (let u = -depth + 0.05; u < depth; u += 0.085 + rand() * 0.07) {
      wall.rod(
        [s * (width - 0.16), eave + 0.19, u],
        [s * (width + 0.08 + rand() * 0.092), eave - rand() * 0.19, u],
        0.054,
        "canne",
        rand() > 0.5 ? cut : rope,
        4
      )
    }
    for (const z of [-depth + 0.25, 0, depth - 0.25]) {
      wall.rod([0, peak + 0.19, z], [s * width, eave + 0.17, z], 0.057, "legno", oak)
    }
    wall.rod([s * width, eave - 0.07, -depth], [s * width, eave - 0.07, depth], 0.102, "legno", oak)
  }
  wall.rod([0, peak, -depth - 0.13], [0, peak, depth + 0.13], 0.174, "legno", cut, 10)
  for (const z of [-depth + 0.25, 0, depth - 0.25]) {
    for (const t of [-0.077, 0, 0.077]) wall.ring(0, peak, z + t, 0.199, 0.037, "canne", rope)
  }
}

/** Fishing huts and the observation hide share the same bundled reed roof. */
export function cason(kit: SceneryKit, b: Building) {
  const { room: f, desk, bench, plan: { centre, normal, w, d, h: top, lintel, opening, use } } = cabinFittings(kit, b)
  thatch(kit, centre, normal, w + 0.32, d + 0.49, 0.36, top)
  // Inner lining with the grain running along the rafters. The outside
  // courses overlap, leaving small gaps when seen from below.
  for (const s of [-1, 1]) {
    const x = s * (w + 0.31)
    f.add("canne", kit.orient(quad([x, 0.31, -d], [x, 0.31, d], [0, top - 0.08, d], [0, top - 0.08, -d]), [-s, -1, 0]), "#d4b481")
    f.block("canne", "#c7a676", s * (w - 0.18), 0.45, 0, 0.36, 0.9, 2 * d)
    for (let j = -3; j <= 3; j++) {
      const z = j * 1.24
      f.rod([0, top - 0.14, z], [s * w, 0.52, z], 0.089, "legno", bark)
      if (s > 0) f.rod([-1.25, 2.86, z], [1.25, 2.86, z], 0.077, "legno", cut)
    }
    const edge = (w + 0.31) * (top - lintel) / (top - 0.35)
    // Split both gables around their open frames. Face both sides of the reed mat.
    for (const face of [-1, 1]) {
      const z = s * (face === 1 ? d : d - 0.31)
      const n: V = [0, 0, s * face]
      f.add("canne", kit.orient(tri([-edge, lintel, z], [edge, lintel, z], [0, top, z]), n), "#e8c99a")
      for (const r of [-1, 1]) {
        f.add("canne", kit.orient(quad([r * opening, 0, z], [r * (w + 0.31), 0, z], [r * edge, lintel, z], [r * opening, lintel, z]), n), "#e3c28f")
      }
    }
    f.block("legno", oak, 0, lintel + 0.065, s * (d - 0.15), 2.38, 0.13, 0.41)
    for (const r of [-1, 1]) f.block("legno", bark, r * 1.01, lintel / 2, s * (d - 0.16), 0.16, lintel, 0.39)
    for (const side of [-1, 1]) {
      const z = s * (d + 0.064)
      f.rod([side * (w + 0.31), 0.35, z], [0, top, z], 0.15, "legno", cut)
      f.rod([side * 1.03, 0, z], [side * 1.03, 3.04, z], 0.103, "legno", oak)
      f.rod([side * 1.03, 0.22, z], [side * 2.15, 1.79, z], 0.081, "legno", bark)
      f.rod([side * 0.87, 2.24, z], [side * 2.07, 1.31, z], 0.078, "legno", oak)
      for (let i = 0; i < 4; i++)
        f.add("canne", new THREE.TorusGeometry(0.117, 0.025, 4, 10).rotateX(Math.PI / 2).translate(side * 1.03, 2.08 + i * 0.054, z), rope)
    }
    f.rod([-1.85, 2.21, s * (d + 0.154)], [1.85, 2.21, s * (d + 0.154)], 0.105, "legno", cut)
    f.add("luce", new THREE.CircleGeometry(0.403, 20).rotateY(s > 0 ? 0 : Math.PI).translate(0, 3.02, s * (d + 0.025)), "#ed9f4d")
    f.ring(0, 3.02, s * (d + 0.071), 0.409, 0.073, "legno", oak)
    for (let j = 0; j < 3; j++) {
      const dx = 0.399 * Math.cos((j * Math.PI) / 3),
        dy = 0.399 * Math.sin((j * Math.PI) / 3)
      f.rod([-dx, 3.02 - dy, s * (d + 0.094)], [dx, 3.02 + dy, s * (d + 0.094)], 0.027, "legno", bark)
    }
  }
  fishingGear(use, desk, bench, f)
  f.lantern(1.05, 1.64, d + 0.22)
  f.rod([0, top - 0.48, -1.69], [0, top + 0.73, -1.69], 0.143, "ferro", "#635347")
  f.add("ferro", new THREE.CylinderGeometry(0.132, 0.299, 0.19, 8).translate(0, top + 0.76, -1.69), "#746856")
  // Hoop nets, with split willow ribs running between the hoops.
  for (const u of [-2.26, -1.59]) {
    for (let j = 0; j <= 4; j++) f.ring(u, 0.33, d + 0.12 + j * 0.21, 0.303, 0.026, "canne", rope)
    for (let j = 0; j < 14; j++) {
      const a = (Math.PI * j) / 7,
        x = u + 0.311 * Math.cos(a),
        y = 0.33 + 0.311 * Math.sin(a)
      f.rod([x, y, d + 0.12], [x, y, d + 0.96], 0.016, "legno", cut, 4)
    }
  }
}

export function hide(kit: SceneryKit) {
  const { minX, maxX, minZ, maxZ, top } = CASOT
  const z = (minZ + maxZ) / 2,
    w = (maxZ - minZ) / 2
  thatch(kit, [(minX + maxX) / 2, LAND, z], [-1, 0, 0], w + 0.62, (maxX - minX) / 2 + 0.81, top + 0.23, top + 2.18)
  for (const side of [-1, 1]) {
    const f = elevation(kit, [side < 0 ? minX : maxX, LAND, z], [side, 0, 0])
    f.add("canne", tri([-w - 0.62, top + 0.2, 0], [w + 0.62, top + 0.2, 0], [0, top + 2.18, 0]), "#f1d0ab")
    f.block("legno", oak, 0, top, 0.09, 2 * w + 0.8, 0.37, 0.31)
    f.block("legno", oak, 0, top + 0.96, 0.089, 0.18, 1.85, 0.21)
    for (const s of [-1, 1]) {
      f.rod([0, top + 0.22, 0.118], [s * 2.63, top + 1.11, 0.118], 0.084, "legno", bark)
      f.rod([s * (w + 0.62), top + 0.2, 0.118], [0, top + 2.18, 0.118], 0.14, "legno", cut)
      f.rod([s * w, 0, 0.026], [s * w, top + 0.32, 0.026], 0.157, "legno", oak)
      if (side > 0) continue
      f.rod([s * 0.94, 0, 0.076], [s * 0.94, 2.28, 0.076], 0.123, "legno", cut)
      f.lantern(s * 1.62, 2.04)
      f.rod([s * 1.28, 0.42, 0.046], [s * 4.85, 3.21, 0.046], 0.083, "legno", oak)
      f.rod([s * 4.85, 0.42, 0.064], [s * 1.28, 3.21, 0.064], 0.083, "legno", oak)
      for (const h of [0.3, 3.13]) f.block("legno", oak, s * 2.99, h, 0.066, 4, 0.16, 0.15)
    }
  }
}

/** Only dress exterior openings. Sills, shutter leaves and brackets are
 * outside the clear rectangle of every playable window and door. */
export function guesthouse(kit: SceneryKit) {
  const F = FORESTERIE
  const mx = (F.minX + F.maxX) / 2,
    mz = (F.minZ + F.maxZ) / 2
  for (const [p, n, width] of [
    [[mx, 0, F.maxZ], [0, 0, 1], F.maxX - F.minX],
    [[mx, 0, F.minZ], [0, 0, -1], F.maxX - F.minX],
    [[F.minX, 0, mz], [-1, 0, 0], F.maxZ - F.minZ],
    [[F.maxX, 0, mz], [1, 0, 0], F.maxZ - F.minZ]
  ] as const) {
    const wall = elevation(kit, p, n)
    wall.block("mattoni", "#bf9e80", 0, F.f1, 0.051, width + 0.13, 0.283, 0.166)
    wall.block("pietraChiara", "#d9cdb6", 0, F.f1 + 0.18, 0.121, width + 0.24, 0.088, 0.164)
    wall.block("mattoni", "#b1836a", 0, F.roof - 0.46, 0.041, width + 0.15, 0.39, 0.189)
    wall.block("coppi", "#af7359", 0, F.roof + F.parapet, 0.067, width + 0.25, 0.13, 0.299)
    for (let i = 1; i < width; i += 1.24) wall.block("pietraChiara", "#ebdac4", i - width * 0.5, F.roof - 0.34, 0.149, 0.21, 0.35, 0.226)
    for (const s of [-1, 1]) {
      const x = s * (width * 0.5 - 0.2)
      for (let j = 0; j < 20; j++) wall.block("pietra", "#cdb79d", x, j * 0.398 + 0.19, 0.087, j % 2 ? 0.54 : 0.435, 0.38, 0.204)
      if (!n[2]) continue
      const u = s * (width * 0.5 - 0.491)
      wall.rod([u, 0.26, 0.23], [u, F.roof, 0.23], 0.078, "ferro", "#877460", 9)
      wall.rod([u, 0.27, 0.23], [u, 0.12, 0.43], 0.081)
      for (let i = 0; i < 5; i++) wall.rod([u, 0.46 + i * 1.72, 0.23], [u, 0.53 + i * 1.72, 0.23], 0.095)
    }
  }
  for (const o of OPENINGS) {
    const [x0, y, z0] = o.min,
      [x1, y1, z1] = o.max
    const nx = o.alongX ? 0 : x0 === F.minX ? -1 : x1 === F.maxX ? 1 : 0
    const nz = !o.alongX ? 0 : z0 === F.minZ ? -1 : z1 === F.maxZ ? 1 : 0
    if (!nx && !nz) continue
    const f = elevation(kit, [nx ? (nx < 0 ? x0 : x1) : (x0 + x1) / 2, y, nz ? (nz < 0 ? z0 : z1) : (z0 + z1) / 2], [nx, 0, nz])
    const w = o.alongX ? x1 - x0 : z1 - z0,
      h = y1 - y
    if (o.door) {
      f.add("coppi", new THREE.BoxGeometry(w + 1.12, 0.176, 1.31).rotateX(0.28).translate(0, h + 0.5, 0.55), "#d58c64")
      for (const s of [-1, 1]) {
        const u = (w / 2 + 0.18) * s
        f.block("mattoni", "#cd9472", u, h / 2, 0.081, 0.224, h, 0.245)
        f.rod([u, h - 0.25, 0.131], [u, h + 0.315, 1.02], 0.068, "legno", oak)
        f.lantern(s * (w / 2 + 0.602), h - 0.195)
      }
      continue
    }
    f.block("pietraChiara", "#ecd7b5", 0, -0.074, 0.136, w + 0.46, 0.136, 0.3)
    f.block("pietraChiara", "#d4be9e", 0, h + 0.144, 0.071, w + 0.47, 0.17, 0.161)
    const panel = Math.min(w * 0.45, 0.68)
    for (const s of [-1, 1]) {
      const x = s * (w / 2 + 0.11 + panel / 2)
      f.block("legno", "#336659", x, h / 2, 0.082, panel, h, 0.112)
      const rows = Math.floor(h / 0.134)
      for (let j = 0; j < rows; j++) {
        f.add("legno", new THREE.BoxGeometry(panel - 0.102, 0.092, 0.057).rotateX(-0.32).translate(x, ((j + 0.5) * h) / rows, 0.146), "#81aa8c")
      }
      for (const a of [0.14, 0.86]) f.block("ferro", "#454232", x - s * 0.073, h * a, 0.19, panel * 0.79, 0.04, 0.034)
      f.block("pietra", "#b2a488", s * w * 0.393, -0.238, 0.08, 0.157, 0.216, 0.224)
    }
  }
}

type Bay = ReturnType<typeof elevation>

/** Each family works a different trade. Keep the catch, tools and coils
 * in the furniture batches so the room clears when the cover breaks. */
function fishingGear(use: NonNullable<Building["cabin"]>["use"], desk: Bay, bench: Bay, f: Bay) {
  const jade = "#326762", vermilion = "#bc4322", flax = "#efce95", tar = "#313a3c"
  const paint = use === "nets" || use === "decoys" ? jade : vermilion
  const coil = (piece: Bay, x: number, y: number, z: number) => {
    for (let i = 0; i < 4; i++) {
      piece.add("canne", new THREE.TorusGeometry(0.191 + 0.008 * i, 0.032, 5, 15).rotateX(Math.PI / 2)
        .translate(x, y + 0.035 + i * 0.054, z), i === 2 ? bark : rope)
    }
  }
  for (const z of [-2.07, -1.42, -0.78]) coil(bench, 1.77, 0.47, z)
  // Cork line, suspended from the roof purlins, clear of the aisle.
  const sag = (j: number): V => [-1.22, 2.67 - 0.63 * Math.sin(Math.PI * j / 14), (j - 7) * 0.35]
  for (let j = 0; j <= 14; j++) {
    if (j) f.rod(sag(j - 1), sag(j), 0.019, "canne", rope)
    f.add("legno", new THREE.SphereGeometry(0.085, 8, 6).scale(1, 1.6, 1).translate(...sag(j)), j % 3 ? flax : paint)
  }
  for (const s of [-1, 1]) {
    f.rod([-1.22, 2.67, s * 2.45], [-1.22, 2.93, s * 2.45], 0.019, "canne", rope)
    f.rod([2.35, 1.13, s * 2.8], [2.35, 1.13, s * 1.32], 0.054, "legno", cut)
  }
  if (use === "catch") {
    for (const z of [-0.558, 0.558]) {
      desk.block("legno", cut, -1.59, 0.88, z, 0.842, 0.08, 1)
      for (const s of [-1, 1]) {
        desk.block("legno", oak, -1.59, 0.969, z + s * 0.488, 0.842, 0.19, 0.058)
        desk.block("legno", oak, -1.59 + s * 0.39, 0.969, z, 0.061, 0.19, 0.933)
      }
      for (let j = -2; j <= 2; j++) {
        const a = z + j * 0.176
        desk.add("ferro", new THREE.SphereGeometry(0.101, 9, 6).scale(2.45, 0.8, 0.9).translate(-1.54, 1.005, a), j % 2 ? "#799496" : "#c2cdbe")
        desk.add("stoffa", new THREE.ConeGeometry(0.108, 0.158, 4).rotateZ(-Math.PI / 2).translate(-1.816, 1.004, a), "#476075")
        desk.add("ferro", new THREE.SphereGeometry(0.024, 6, 4).translate(-1.37, 1.058, a), tar)
      }
    }
  } else if (use === "buoys") {
    for (let j = -2; j <= 2; j++) {
      const z = j * 0.424, x = -1.62 + 0.13 * Math.sin(2 * j)
      desk.add("legno", new THREE.SphereGeometry(0.183, 9, 7).scale(1, 1.51, 1).translate(x, 1.11, z), j % 2 ? jade : paint)
      desk.rod([x, 1.042, z], [x, 1.168, z], 0.188, "stoffa", flax, 10)
      desk.ring(x, 1.433, z, 0.063, 0.026, "ferro", tar)
    }
  } else if (use === "decoys") {
    for (let i = -1; i <= 1; i++) {
      const z = i * 0.697
      desk.add("legno", new THREE.SphereGeometry(0.192, 10, 7).scale(1.59, 0.84, 0.94).translate(-1.64, 1, z), i ? bark : flax)
      desk.add("legno", new THREE.SphereGeometry(0.123, 10, 7).translate(-1.43, 1.2, z), i ? jade : tar)
      desk.block("legno", "#eba746", -1.297, 1.183, z, 0.191, 0.051, 0.087)
      for (const s of [-1, 1]) desk.add("ferro", new THREE.SphereGeometry(0.021, 5, 4).translate(-1.38, 1.232, z + 0.104 * s), flax)
    }
  } else if (use === "nets") {
    // Willow ribs bound to the four hoops of a fyke net.
    for (let j = -2; j <= 2; j++) desk.ring(-1.59, 1.161, j * 0.455, 0.309, 0.026, "canne", rope)
    for (let i = 0; i < 19; i++) {
      const node = (j: number): V => [-1.59 + 0.311 * Math.cos(i * 0.331 + j * 0.132), 1.16 + 0.311 * Math.sin(i * 0.331 + j * 0.132), j * 0.455]
      for (let j = -2; j < 2; j++) desk.rod(node(j), node(j + 1), 0.016, "legno", cut, 5)
    }
  } else {
    // A boatbuilder's half-model with exposed frames.
    const rib = (s: number, i: number): V => [-1.59 + s * 0.34 * (1 - (i / 6) ** 2), 1.127 + i * i * 0.0027, i * 0.178]
    desk.rod([-1.59, 0.893, -1.063], [-1.59, 0.893, 1.063], 0.046, "legno", oak)
    for (const s of [-1, 1]) for (let i = -6; i <= 6; i++) {
      desk.rod([-1.59, 0.893, i * 0.178], rib(s, i), 0.039, "legno", cut)
      if (i < 6) desk.rod(rib(s, i), rib(s, i + 1), 0.047, "legno", paint)
    }
  }
}
