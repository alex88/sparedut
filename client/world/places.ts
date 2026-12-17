/** Small architectural and working details keyed to the actual sites. See docs/locations.md.
 * Keep these in the existing static material batches. No independent lights or colliders. */
import * as THREE from "three"
import { DUOMO } from "../../shared/maps/glemone.ts"
import { COMUNE } from "../../shared/maps/venzone.ts"
import { CASONS, LAND } from "../../shared/maps/maran.ts"
import { FORT, O_TOP } from "../../shared/maps/osoppo.ts"
import { MONT } from "../../shared/maps/predil.ts"
import { T_TOP } from "../../shared/maps/trincee.ts"
import { elevation } from "./masonry.ts"
import { rng, type V } from "./geo.ts"
import type { SceneryKit } from "./scenery.ts"

type Kit = Pick<SceneryKit, "B" | "C" | "map">
const lime = "#dfd0b4",
  oxidized = "#467364",
  timber = "#805337",
  rust = "#974933"

// Retain the carved faces in the scan. Project the gallery's colonnade,
// archivolts, mouldings and corbels in front of the nine niches.
function epiphany(kit: Kit) {
  const f = elevation(kit, [0, 0, DUOMO.maxZ], [0, 0, 1])
  // The door cut-outs compress the centre of the elevation. Map the
  // image-space piers through the same horizontal registration as the stone.
  const projected = (u: number) =>
    u < 543 ? -2.5 + (4 * (u - 543)) / 288 : u < 700 ? ((u - 624) * 2.5) / (u < 624 ? 81 : 76) : 2.5 + (4 * (u - 700)) / 288
  const piers = Array.from({ length: 10 }, (_, i) => projected(374 + i * 55.85))
  for (const [h, w, d, y] of [
    [0.135, 10.32, 0.72, 16.58],
    [0.095, 10.15, 0.66, 16.7],
    [0.1, 10.17, 0.69, 19.5],
    [0.11, 10.33, 0.75, 19.61]
  ])
    f.block("pietraChiara", lime, 0, y, d / 2, w, h, d)
  for (const [i, x] of piers.entries()) {
    if (i) {
      const width = x - piers[i - 1]
      f.arch(x - width / 2, 18.64, 0.728, width * 0.5 - 0.062, 0.105, 0.055, 6)
    }
    f.column(x, 16.74, 0.592, 1.9, 0.082)
    f.block("pietraChiara", lime, x, 18.61, 0.546, 0.239, 0.11, 0.41)
    for (const s of [-1, 1]) f.ring(x + s * 0.072, 18.51, 0.676, 0.043, 0.018)
    f.block("pietra", "#b7a688", x, 16.42, 0.37, 0.228, 0.26, 0.56)
    f.add("pietraChiara", new THREE.BoxGeometry(0.185, 0.39, 0.2).rotateX(0.72).translate(x, 16.32, 0.41), lime)
  }
}

function fair(kit: Kit) {
  const front = elevation(kit, [COMUNE.maxX, 0, 65], [1, 0, 0])
  // Ochre ribbed gourds nest in slatted boxes against the loggia's end piers.
  for (const s of [-1, 1]) {
    const x = s * 6.49
    for (const z of [0.08, 0.66]) {
      for (let j = 0; j < 3; j++) front.block("legno", j === 1 ? "#ac7445" : timber, x, 0.09 + j * 0.122, z, 0.91, 0.09, 0.04)
      for (const d of [-1, 1]) front.block("legno", timber, x + d * 0.414, 0.204, z, 0.061, 0.4, 0.06)
    }
    for (const d of [-1, 1]) for (let j = 0; j < 3; j++) front.block("legno", "#926243", x + d * 0.43, 0.09 + j * 0.122, 0.37, 0.045, 0.086, 0.57)
    for (const [dx, y, z, r] of [
      [-0.19, 0.28, 0.32, 0.208],
      [0.225, 0.25, 0.386, 0.18],
      [0.057, 0.51, 0.363, 0.164]
    ]) {
      for (let j = 0; j < 9; j++) {
        const a = (j * 2 * Math.PI) / 9
        front.add(
          "stoffa",
          new THREE.SphereGeometry(r * 0.55, 7, 5)
            .scale(0.8, 1.43, 1)
            .rotateY(a)
            .translate(x + dx + 0.59 * r * Math.sin(a), y, z + 0.59 * r * Math.cos(a)),
          j % 3 ? "#d9670e" : "#ed8922"
        )
      }
      front.rod([x + dx, y + 0.59 * r, z], [x + dx + 0.034, y + 1.13 * r, z], 0.027, "legno", "#616838")
    }
  }
  // The town's three silver arches, battlements and river, as a pierced
  // hanging decoration on either side of the main loggia.
  for (const x of [-4.25, 4.25]) {
    front.block("stoffa", "#9b2632", x, 6.45, 0.125, 1.47, 1.72, 0.086)
    front.rod([x - 0.92, 7.36, 0.18], [x + 0.92, 7.36, 0.18], 0.047, "ferro", "#bf8646")
    for (const s of [-1, 1]) {
      front.block("stoffa", "#efc564", x + s * 0.697, 6.46, 0.185, 0.049, 1.78, 0.035)
      front.rod([x + s * 0.57, 7.36, 0], [x + s * 0.57, 7.36, 0.25], 0.044)
    }
    front.block("stoffa", "#215d8e", x, 6.024, 0.185, 1.31, 0.45, 0.03)
    for (let i = -1; i <= 1; i++) {
      front.add("marmo", new THREE.TorusGeometry(0.181, 0.044, 5, 12, Math.PI).translate(x + i * 0.414, 6.226, 0.225), lime)
      for (const s of [-1, 1]) front.block("marmo", lime, x + i * 0.414 + s * 0.18, 6.16, 0.218, 0.048, 0.161, 0.051)
    }
    front.block("marmo", lime, x, 6.467, 0.218, 1.296, 0.108, 0.056)
    for (let i = -4; i <= 4; i++) front.block("marmo", lime, x + i * 0.142, 6.56, 0.218, 0.097, 0.117, 0.057)
    front.block("marmo", "#f7ca55", x, 6.829, 0.213, 0.066, 0.451, 0.052)
    front.block("marmo", "#f7ca55", x, 6.903, 0.213, 0.321, 0.068, 0.052)
  }
}

function nets(kit: Kit) {
  for (const [i, c] of CASONS.entries()) {
    const along = c.maxX - c.minX > c.maxZ - c.minZ
    const n: V = along ? [1, 0, 0] : [0, 0, 1]
    const f = elevation(kit, along ? [c.maxX, LAND, (c.minZ + c.maxZ) / 2] : [(c.minX + c.maxX) / 2, LAND, c.maxZ], n)
    // Two diagonal runs of cord. Each strand shares the same sag at its
    // intersections so the net stays knotted as it gathers near the foot.
    const at = (u: number, v: number): V => [
      u * (0.59 - 0.14 * v),
      2.16 - v * 1.54 - 0.37 * (1 - u * u),
      0.3 + 0.095 * Math.sin(5 * u + v) + 0.17 * v
    ]
    for (const s of [-1, 1]) {
      const x = 1.69 * s
      f.rod([x, 2.22, 0.16], [x, 0.015, 0.45], 0.048, "legno", timber)
      const pos = (u: number, v: number): V => {
        const [w, y, z] = at(u, v)
        return [x + w, y, z]
      }
      f.rod(pos(-1, 0), pos(1, 0), 0.032, "legno", "#b58757")
      for (let j = 0; j <= 8; j++) {
        const u = j / 4 - 1
        const [a, b, d] = pos(u, 0)
        f.add("legno", new THREE.SphereGeometry(0.055, 6, 4).scale(0.76, 1.6, 0.76).translate(a, b, d), j % 3 ? "#e9c598" : "#bf4f20")
        if (j > 0) f.rod(pos(u - 0.25, 0), pos(u, 0), 0.019, "canne", "#ac885c", 5)
        for (let k = 0; k < 8; k++)
          for (const r of [-1, 1])
            if (Math.abs(u + r * 0.25) <= 1 && (j + k) % 2 === 0)
              f.rod(pos(u, k / 8), pos(u + r * 0.25, (k + 1) / 8), 0.011, "canne", i % 2 ? "#445449" : "#604931", 4)
      }
      for (let j = 0; j < 4; j++)
        f.add(
          "canne",
          new THREE.TorusGeometry(0.29 + 0.018 * Math.sin(j), 0.029, 4, 16).rotateX(Math.PI / 2).translate(x, 0.043 + 0.053 * j, 0.49),
          "#be9053"
        )
    }
  }
}

function causeway(kit: Kit) {
  const random = rng(322)
  const f = elevation(kit, [FORT.church.maxX, O_TOP, 0], [1, 0, 0])
  // Broken limestone paving and wheel tracks leading out of San Pietro.
  for (let row = 0; row < 20; row++) {
    let left = -2.24
    while (left < 2.1) {
      const w = Math.min(2.24 - left, 0.54 + random() * 0.91),
        z = row * 0.674 + 0.31
      if (random() > row * 0.018) {
        const tint = ["#a59781", "#c6b89a", "#918b78", "#b6aa95"][Math.floor(random() * 4)]
        f.add(
          "pietra",
          new THREE.BoxGeometry(w - 0.047, 0.116, 0.628).rotateY((random() - 0.5) * 0.045).translate(left + w * 0.5, -0.026 + random() * 0.022, z),
          tint
        )
      }
      left += w
    }
    for (const s of [-1, 1]) {
      if (random() > 0.25) f.block("pietra", "#827965", s * 2.35, 0.025, row * 0.674 + 0.31, 0.237, 0.16, 0.648)
      if (row < 12) f.block("pietra", "#746856", s * 0.724, 0.059, row * 0.674 + 0.31, 0.088, 0.012, 0.648)
    }
  }
  // Weathered voussoirs and tie keys anchor the surviving archivolt.
  for (const s of [-1, 1]) {
    f.rod([s * 0.61, 6.93, 0.29], [-s * 0.342, 7.34, 0.31], 0.058, "ferro", oxidized)
    f.ring(s * 0.61, 6.93, 0.32, 0.121, 0.046, "ferro", oxidized)
    f.block("ferro", oxidized, -s * 0.29, 7.28, 0.327, 0.072, 0.237, 0.089)
  }
}

function ridge(kit: Kit) {
  const random = rng(1916)
  for (const s of [-1, 1]) {
    const f = elevation(kit, [s * 54, T_TOP, s * 32], [-s, 0, 0])
    // A treeless limestone shoulder beyond each parapet, with dug-in
    // timber shelters and a cable run following the slope.
    for (let i = -10; i <= 10; i++) {
      const h = 4 + 6 * Math.cos(i * 0.38) ** 2 + random() * 3
      for (const side of [-1, 1])
        f.add(
          "roccia",
          new THREE.DodecahedronGeometry(1, 0)
            .rotateY(random() * 4)
            .scale(5, h, 3.8)
            .rotateZ(0.27 * s)
            .translate(i * 4.46, -1, side * 1.65 - 4),
          i % 2 ? "#9a9488" : "#b3aca0"
        )
    }
    for (const x of [-14, 3, 18]) {
      f.block("ruderi", "#827864", x, -0.35, 2.63, 6.55, 3.45, 3.27)
      for (let i = 0; i < 9; i++) f.block("legno", i % 2 ? timber : "#73553b", x, 1.44 + i * 0.204, 4.17, 6.12, 0.192, 0.25)
      for (const d of [-1, 1]) {
        f.block("legno", "#503e2c", x + d * 2.79, 2.22, 4.31, 0.135, 1.94, 0.11)
        f.block("vetro", "#211e1a", x + d * 1.61, 2.42, 4.312, 0.96, 0.53, 0.066)
        f.block("legno", "#806540", x + d * 1.61, 2.43, 4.36, 0.052, 0.56, 0.067)
      }
      f.add("legno", new THREE.BoxGeometry(6.68, 0.22, 4.27).rotateX(0.184).translate(x, 3.56, 2.72), "#564736")
      f.block("legno", "#37291e", x, 2.196, 4.335, 1.23, 1.85, 0.096)
      f.rod([x + 2.42, 3.17, 2.94], [x + 2.42, 4.76, 2.94], 0.116)
    }
    const line = (i: number, j: number): V => [-24 + i * 12 + j, 6.2 - Math.sin((j / 12) * Math.PI) * 0.74, 5]
    for (let i = 0; i <= 4; i++) {
      f.rod([-24 + i * 12, -1, 5], line(i, 0), 0.093, "legno", timber)
      if (i < 4) for (let j = 0; j < 12; j++) f.rod(line(i, j), line(i, j + 1), 0.023)
    }
  }
}

function drainage(kit: Kit) {
  for (const south of [true, false]) {
    const front = elevation(kit, south ? [-27, MONT.floor, MONT.maxZ] : [MONT.maxX, MONT.floor, -82], south ? [0, 0, 1] : [1, 0, 0])
    // Mineral-stained drain header with bolted flanges, caged access
    // ladder and a hand wheel. Follow the rock beside the rail gauge.
    const s = south ? 1 : -1
    const x = 3.28 * s
    front.rod([x, 0.11, 0.73], [x, 6.4, 0.73], 0.216, "ferro", rust, 14)
    front.rod([x, 6.4, 0.73], [-x, 6.4, 0.73], 0.216, "ferro", rust, 14)
    for (const q of [-1, 1]) {
      front.rod([q * x, 6.4, -0.17], [q * x, 6.4, 0.73], 0.216, "ferro", rust, 14)
      front.add("ferro", new THREE.SphereGeometry(0.23, 10, 7).translate(q * x, 6.4, 0.73), rust)
    }
    for (const y of [0.44, 1.19, 1.85, 3.33, 4.99, 6.12]) {
      front.rod([x, y - 0.071, 0.73], [x, y + 0.071, 0.73], 0.302, "ferro", "#644a3c", 16)
      front.block("ferro", "#574939", x, y, 0.28, 0.24, 0.14, 1.13)
      for (let j = 0; j < 8; j++) {
        const a = j * Math.PI * 0.25,
          u = x + Math.sin(a) * 0.265,
          v = 0.73 + Math.cos(a) * 0.265
        front.rod([u, y - 0.11, v], [u, y + 0.11, v], 0.029, "ferro", "#bd9665", 6)
      }
    }
    front.rod([x, 1.54, 0.74], [x, 1.54, 1.25], 0.096, "ferro", oxidized)
    front.ring(x, 1.54, 1.24, 0.269, 0.031, "ferro", "#c14023")
    for (let j = 0; j < 5; j++) front.rod([x, 1.54, 1.25], [x + Math.sin(j * 1.257) * 0.26, 1.54 + Math.cos(j * 1.257) * 0.26, 1.25], 0.015)
    for (const d of [-0.35, 0.35]) front.rod([-x + d, 0.01, 1.02], [-x + d, 8.75, 1.02], 0.046, "ferro", "#b08d54")
    for (let j = 0; j < 26; j++) front.rod([-x - 0.35, 0.244 + 0.324 * j, 1.02], [-x + 0.35, 0.244 + 0.324 * j, 1.02], 0.032)
    for (let i = 0; i < 7; i++) {
      const y = 3.06 + 0.796 * i
      front.add("ferro", new THREE.TorusGeometry(0.501, 0.033, 4, 14, Math.PI).rotateX(Math.PI / 2).translate(-x, y, 1.02), "#ae8150")
      front.block("ferro", "#6f5641", -x, y, 0.41, 1.01, 0.082, 1.23)
    }
  }
}

export function stove(f: ReturnType<typeof elevation>) {
  for (const x of [-1.4, 1.4]) {
    f.block("ferro", "#355351", x, 1.057, 0.37, 1.218, 0.148, 0.577)
    for (const s of [-1, 1]) {
      const u = x + s * 0.281
      f.add("ferro", new THREE.CylinderGeometry(0.244, 0.183, 0.092, 20).translate(u, 1.187, 0.376), "#242224")
      f.add("marmo", new THREE.CylinderGeometry(0.218, 0.194, 0.024, 23).translate(u, 1.228, 0.376), "#f6b632")
      for (let j = 0; j < 14; j++) {
        const a = 2.4 * j,
          r = 0.048 + 0.011 * j
        f.add(
          "legno",
          new THREE.CircleGeometry(0.015 + 0.005 * (j % 3), 6).rotateX(-Math.PI / 2).translate(u + Math.cos(a) * r, 1.241, 0.376 + r * Math.sin(a)),
          "#a25117"
        )
      }
      f.rod([u + s * 0.14, 1.203, 0.35], [u + s * 0.461, 1.36, 0.324], 0.032)
      f.rod([u + s * 0.364, 1.318, 0.332], [u + s * 0.644, 1.444, 0.316], 0.045, "legno", timber)
      f.rod([u, 1.057, 0.641], [u, 1.057, 0.708], 0.061, "ferro", "#b62b1c", 11)
    }
  }
}

export function landmarks(kit: Kit) {
  switch (kit.map.id) {
    case "glemone":
      return epiphany(kit)
    case "venzone":
      return fair(kit)
    case "osoppo":
      return causeway(kit)
    case "predil":
      return drainage(kit)
    case "maran":
      return nets(kit)
    case "trincee":
      return ridge(kit)
    case "sagre":
      return // The cooker fits inside a stall. See maps/sagre.ts.
  }
}
