import * as THREE from "three"
import { CASONS, CASON_TOP, CASOT, FORESTERIE, LAND, OPENINGS } from "../../shared/maps/maran.ts"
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
export function cason(kit: SceneryKit, c: (typeof CASONS)[number]) {
  const alongX = c.maxX - c.minX > c.maxZ - c.minZ
  const normal: V = alongX ? [1, 0, 0] : [0, 0, 1]
  const center: V = [(c.minX + c.maxX) / 2, LAND, (c.minZ + c.maxZ) / 2]
  const w = (alongX ? c.maxZ - c.minZ : c.maxX - c.minX) / 2
  const d = (alongX ? c.maxX - c.minX : c.maxZ - c.minZ) / 2
  const top = CASON_TOP + 0.7
  thatch(kit, center, normal, w + 0.32, d + 0.49, 0.36, top)
  const f = elevation(kit, center, normal)
  f.block("canne", "#c7a676", 0, 0.44, 0, w * 2, 0.88, 2 * d)
  for (const s of [-1, 1]) {
    f.add("canne", tri([-s * (w + 0.31), 0.35, s * d], [s * (w + 0.31), 0.35, s * d], [0, top, s * d]), "#f6d2a4")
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
  f.gate(0, 0, d + 0.1, 1.66, 2.07, "#c28d5b")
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
