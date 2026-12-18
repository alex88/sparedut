/**
 * The scenery of the Fuart di Osôf: the rocky hill with walled escarpments, the bell tower
 * of San Pieri, the bastions with tunnels and sentry boxes, the powder magazine, pines on the
 * slope and, beyond, the Tagliamento plain with the Prealps to the north.
 *
 * Everything you can touch lives in the data (`shared/maps/osoppo.ts`): here only thin
 * decorations and what lies beyond the edges.
 */
import * as THREE from "three"
import { FORT, O_BASTION, O_LOW, O_RAMPART, O_TOP } from "../../../shared/maps/osoppo.ts"
import { fbm, firStand, makeHeightfield, smooth, treeline } from "../backdrop.ts"
import { sprays } from "../foliage.ts"
import { archPanel, archRing, boxAt, Inst, quad, rng, type V } from "../geo.ts"
import { workyard } from "../workyards.ts"
import { elevation } from "../masonry.ts"
import { ruins } from "../weathered.ts"
import type { K, Scenery, SceneryKit } from "../scenery.ts"

const E = FORT.edge

/** Plan distance from the playable rectangle. */
function outside(b: SceneryKit["map"]["bounds"], x: number, z: number) {
  return Math.hypot(Math.max(b.minX - x, x - b.maxX, 0), Math.max(b.minZ - z, z - b.maxZ, 0))
}

/**
 * The relief around the fort: at the edge it matches the terrace height (plateau or yards),
 * then the hill drops steeply to the plain (~44 m lower); to the north the Prealps,
 * to the east the hills towards Gemona.
 */
function heightOf(b: SceneryKit["map"]["bounds"]) {
  return (x: number, z: number) => {
    const o = outside(b, x, z)
    const top = O_TOP * smooth(E + 4, E - 4, Math.abs(z))
    const plain = -44 + fbm(x / 300, z / 300) * 5
    const k = Math.min(1, o / 55) ** 0.7
    let h = top + (plain - top) * k
    h += fbm(x / 35 + 5, z / 35) * 6 * smooth(1, 12, o) * (1 - smooth(35, 60, o))
    const north = smooth(-480, -1000, z) * (184 + 314 * fbm(x / 260 + 3, z / 260))
    const east = smooth(450, 900, x) * (95 + 190 * fbm(x / 200, z / 200 + 2))
    return h + north + east
  }
}

/** Distances from the edge of the near escarpment's rows (dense near the wall). */
const RINGS = [0, 0.8, 3, 6, 10, 15, 21, 28, 36, 45, 55, 66, 78, 90]
const NEAR = RINGS[RINGS.length - 1]

export const scenery: Scenery = {
  build(kit) {
    for (const b of kit.map.buildings) workyard(kit, b.min, b.max, "barracks", b)
    const { B, C, map, orient, cylBetween, sphere, roof, door, win } = kit
    const bounds = map.bounds
    const height = heightOf(bounds)
    const R = rng(4242)

    // --- the near hill: walled escarpment at the edge, rock on the slopes, grass and pines ---
    {
      const inner = (a0: number, a1: number) => {
        const out: number[] = []
        for (let a = a0; a < a1 - 0.01; a += 5) out.push(a)
        out.push(a1)
        return out
      }
      const xs = [...RINGS.slice(1).reverse().map((o) => bounds.minX - o), ...inner(bounds.minX, bounds.maxX), ...RINGS.slice(1).map((o) => bounds.maxX + o)]
      const zs = [...RINGS.slice(1).reverse().map((o) => bounds.minZ - o), ...inner(bounds.minZ, bounds.maxZ), ...RINGS.slice(1).map((o) => bounds.maxZ + o)]
      const grass = ["#7d8f52", "#8e9a4a", "#6f8a3e", "#86924f"].map(C)
      for (let i = 0; i < xs.length - 1; i++) for (let j = 0; j < zs.length - 1; j++) {
        const x0 = xs[i], x1 = xs[i + 1], z0 = zs[j], z1 = zs[j + 1]
        const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2
        if (cx > bounds.minX && cx < bounds.maxX && cz > bounds.minZ && cz < bounds.maxZ) continue
        const h00 = height(x0, z0), h10 = height(x1, z0), h01 = height(x0, z1), h11 = height(x1, z1)
        const g = orient(quad([x0, h01, z1], [x1, h11, z1], [x1, h10, z0], [x0, h00, z0]), [0, 1, 0])
        const span = Math.min(x1 - x0, z1 - z0)
        const slope = (Math.max(h00, h10, h01, h11) - Math.min(h00, h10, h01, h11)) / span
        const o = outside(bounds, cx, cz)
        let key: K = "erba"
        let col = grass[Math.floor(R() * grass.length)].clone().offsetHSL(0, 0, (R() - 0.5) * 0.05)
        if (o < 0.8) {
          // the fort's escarpment, in ashlar
          key = "pietra"
          col = C("#cfc6b6")
        } else if (slope > 0.9) {
          key = "roccia"
          col = C("#c8c2b6").offsetHSL(0, 0, (R() - 0.5) * 0.08)
        }
        B.add(key, g, col)
      }
      // Pine stands on the slope.
      const pines = new Inst()
      for (let n = 0; n < 220; n++) {
        const side = R()
        const t = R()
        const o = 6 + R() * 80
        const w = bounds.maxX - bounds.minX + 2 * o
        const d = bounds.maxZ - bounds.minZ + 2 * o
        let x: number, z: number
        if (side < 0.3) [x, z] = [bounds.minX - o, bounds.minZ - o + t * d]
        else if (side < 0.6) [x, z] = [bounds.maxX + o, bounds.minZ - o + t * d]
        else if (side < 0.8) [x, z] = [bounds.minX - o + t * w, bounds.minZ - o]
        else [x, z] = [bounds.minX - o + t * w, bounds.maxZ + o]
        const y = height(x, z) - 0.3
        const s = 0.8 + R() * 0.6
        pines.push(
          new THREE.Matrix4()
            .makeRotationY(R() * 6.28)
            .scale(new THREE.Vector3(s, s, s))
            .setPosition(x, y, z),
          C("#ebeedd").multiplyScalar(0.7 + R() * 0.52)
        )
      }
      kit.root.add(firStand(pines))
    }

    // --- rock walls between the ramps of the military road ---------------------------------
    {
      const gaps: [number, number][] = []
      let a = bounds.minX
      for (const [r0, r1] of FORT.ramps) {
        gaps.push([a, r0])
        a = r1
      }
      gaps.push([a, bounds.maxX])
      for (const s of [-1, 1]) for (const [x0, x1] of gaps) {
        const z = s * (E + 0.03)
        B.add("roccia", orient(quad([x0, O_LOW, z], [x1, O_LOW, z], [x1, O_TOP, z], [x0, O_TOP, z]), [0, 0, s]), C("#bdb6aa"))
        // small boulders at the foot (too low for cover)
        for (let k = 0; k < (x1 - x0) / 3; k++) {
          const g = new THREE.DodecahedronGeometry(0.25 + R() * 0.25).scale(1, 0.6, 1)
          B.add("roccia", g.translate(x0 + R() * (x1 - x0), O_LOW + 0.1, s * (E + 0.4 + R() * 1.2)), C("#a8a294"))
        }
      }
    }

    // --- cross bastions: cordon, tunnel frames, plaques, sentry boxes -------------------------
    const sentryBox = (p: V) => {
      const [x, y, z] = p
      B.add("pietra", new THREE.CylinderGeometry(0.75, 0.35, 0.8, 10).translate(x, y - 0.4, z), C("#d6cdbd"))
      B.add("pietraChiara", new THREE.CylinderGeometry(0.8, 0.8, 2.2, 10).translate(x, y + 1.1, z))
      B.add("coppi", new THREE.ConeGeometry(1.05, 1.1, 10).translate(x, y + 2.75, z), C("#b88a72"))
      // loopholes
      for (const a of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) B.add("pietra", boxAt([-0.08, 0, -0.04], [0.08, 0.6, 0.04]).translate(0, y + 1.2, 0.79).rotateY(a).translate(x, 0, z), C("#2a2622"))
    }
    for (const s of [-1, 1]) {
      const zo = s * FORT.rampart.z1
      const zi = s * FORT.rampart.z0
      for (const [x0, x1] of [[bounds.minX, FORT.gate[0]], [FORT.gate[1], bounds.maxX]] as const) {
        B.add("pietraChiara", cylBetween([x0, O_TOP + 3.7, zo + s * 0.12], [x1, O_TOP + 3.7, zo + s * 0.12], 0.2, 0.2, 8), C("#efe7d8"))
        B.add("pietraChiara", cylBetween([x0, O_TOP + 3.7, zi - s * 0.12], [x1, O_TOP + 3.7, zi - s * 0.12], 0.2, 0.2, 8), C("#efe7d8"))
      }
      // tunnels: light-stone jambs and lintel on both faces
      for (const [t0, t1] of FORT.tunnels) for (const zf of [zo, zi]) {
        const out = zf === zo ? s : -s
        const arch = elevation(kit, [(t0 + t1) / 2, O_TOP, zf], [0, 0, out])
        for (const side of [-1, 1]) {
          for (let i = 0; i < 8; i++)
            arch.block("pietraChiara", i % 2 ? "#b6a48b" : "#d4c3a9", side * 3.314, 0.19 + i * 0.375, 0.15, i % 2 ? 0.61 : 0.75, 0.356, 0.303)
          arch.lantern(side * 3.95, 2.28, 0.157)
        }
        arch.block("pietraChiara", "#b6a595", 0, 3.13, 0.14, 7.63, 0.18, 0.436)
        arch.ring(0, 4.14, 0.28, 0.414, 0.068)
        for (let j = 0; j < 12; j++) {
          const a = (j * Math.PI) / 6
          arch.rod([0, 4.14, 0.274], [0.353 * Math.cos(a), 4.14 + 0.353 * Math.sin(a), 0.274], 0.045, "ferro", "#b7964d")
        }
        for (let i = -6; i <= 6; i++) arch.block("pietraChiara", i % 2 ? "#c3b699" : "#998876", i * 0.56, 3.3, 0.151, 0.55, 0.215, 0.263)
        const f0 = zf, f1 = zf + out * 0.12
        const lo = Math.min(f0, f1), hi = Math.max(f0, f1)
        B.add("pietraChiara", boxAt([t0 - 0.5, O_TOP, lo], [t0, O_TOP + 3, hi]), C("#e8dfcf"))
        B.add("pietraChiara", boxAt([t1, O_TOP, lo], [t1 + 0.5, O_TOP + 3, hi]), C("#e8dfcf"))
        B.add("pietraChiara", boxAt([t0 - 0.5, O_TOP + 3, lo], [t1 + 0.5, O_TOP + 3.45, hi]), C("#efe7d8"))
        // the plaque with the lion above the tunnel
        B.add("marmo", boxAt([(t0 + t1) / 2 - 1, O_TOP + 3.6, lo], [(t0 + t1) / 2 + 1, O_TOP + 4.6, hi]), C("#f2ece0"))
      }
      // gate pillars, flush with the wall
      for (const x of [FORT.gate[0], FORT.gate[1]]) {
        const d = x < 0 ? -1 : 1
        for (const zf of [zo, zi]) {
          const out = zf === zo ? s : -s
          B.add("pietraChiara", boxAt([Math.min(x, x + d * 0.7), O_TOP, Math.min(zf, zf + out * 0.15)], [Math.max(x, x + d * 0.7), O_RAMPART + 0.4, Math.max(zf, zf + out * 0.15)]), C("#e8dfcf"))
        }
        B.add("pietraChiara", sphere([x + d * 0.35, O_RAMPART + 0.75, s * (FORT.rampart.z0 + FORT.rampart.z1) / 2], 0.35, 1, 10), C("#efe7d8"))
      }
      // sentry boxes at the corners, jutting past the edge
      for (const x of [bounds.minX - 1.1, bounds.maxX + 1.1]) sentryBox([x, O_RAMPART, s * (FORT.rampart.z1 - 0.8)])
    }
    for (const z of [FORT.bastion.minZ + 0.9, FORT.bastion.maxZ - 0.9]) sentryBox([bounds.maxX + 1.1, O_BASTION, z])
    for (const z of [bounds.minZ + 1.5, bounds.maxZ - 1.5]) for (const x of [bounds.minX - 1.1, bounds.maxX + 1.1]) sentryBox([x, O_LOW + 1.2, z])

    // --- San Pieri bell tower: belfry, cornices, spire ----------------------------------------
    {
      const { minX, maxX, minZ, maxZ, top } = FORT.tower
      const cx = (minX + maxX) / 2, cz = (minZ + maxZ) / 2
      for (const [normal, anchor] of [
        [
          [1, 0, 0],
          [maxX, O_TOP, cz]
        ],
        [
          [-1, 0, 0],
          [minX, O_TOP, cz]
        ],
        [
          [0, 0, 1],
          [cx, O_TOP, maxZ]
        ],
        [
          [0, 0, -1],
          [cx, O_TOP, minZ]
        ]
      ] as const) {
        const face = elevation(kit, anchor, normal)
        for (const side of [-1, 1]) {
          for (let i = 0; i < 32; i++)
            face.block("pietraChiara", i % 2 ? "#cebea5" : "#ab9c89", side * 2.235, 0.288 + i * 0.574, 0.037, i % 2 ? 0.51 : 0.628, 0.551, 0.172)
          face.column(side * 1.98, 19, 0.064, 4.62, 0.163)
        }
        for (const y of [4, 11]) {
          face.block("vetro", "#776b59", 0, y, 0.027, 0.194, 1.13, 0.077)
          face.block("pietraChiara", "#cfbeab", 0, y - 0.61, 0.063, 0.576, 0.114, 0.19)
        }
        for (let i = -6; i <= 6; i++) face.block("pietraChiara", "#b5a589", i * 0.384, 18.48, 0.083, 0.167, 0.24, 0.21)
      }
      for (const y of [O_TOP + 8, top - 5.2, top]) B.add("pietraChiara", boxAt([minX - 0.15, y - 0.3, minZ - 0.15], [maxX + 0.15, y, maxZ + 0.15]), C("#ece4d4"))
      // belfry mullioned windows: dark arched openings, on every face
      const faces: [V, number, number, number][] = [
        [[0, 0, 1], maxZ + 0.02, minX, maxX],
        [[0, 0, -1], minZ - 0.02, minX, maxX],
        [[1, 0, 0], maxX + 0.02, minZ, maxZ],
        [[-1, 0, 0], minX - 0.02, minZ, maxZ]
      ]
      for (const [n, plane, a0, a1] of faces) {
        const alongX = n[2] !== 0
        for (const u of [a0 + (a1 - a0) * 0.3, a0 + (a1 - a0) * 0.7]) {
          const P = (du: number, y: number): V => (alongX ? [u + du, y, plane] : [plane, y, u + du])
          const y0 = top - 4.6, y1 = top - 2.2
          B.add("pietra", orient(quad(P(-0.5, y0), P(0.5, y0), P(0.5, y1), P(-0.5, y1)), n), C("#1e1a16"))
          const arc = new THREE.CircleGeometry(0.5, 10, 0, Math.PI)
          if (alongX) arc.translate(u, y1, plane)
          else arc.rotateY(Math.PI / 2).translate(plane, y1, u)
          B.add("pietra", orient(arc, n), C("#1e1a16"))
        }
      }
      // pyramid spire and cross
      B.add("coppi", new THREE.ConeGeometry(Math.SQRT1_2 * (maxX - minX) + 0.3, 4.2, 4).rotateY(Math.PI / 4).translate(cx, top + 2.1, cz), C("#a87866"))
      B.add("ferro", cylBetween([cx, top + 4.1, cz], [cx, top + 5.6, cz], 0.05), C("#2a2622"))
      B.add("ferro", cylBetween([cx - 0.45, top + 5.1, cz], [cx + 0.45, top + 5.1, cz], 0.04), C("#2a2622"))
      // the bell, just visible inside the belfry
      const bell = new THREE.LatheGeometry([[0, 0], [0.55, 0], [0.5, 0.15], [0.35, 0.6], [0.25, 0.85], [0, 0.9]].map(([x, y]) => new THREE.Vector2(x, y)), 12)
      B.add("ferro", bell.translate(cx, top - 4.2, cz), C("#9a7a3a"))
    }

    // --- San Pieri ruins: portal jambs, small rubble, tufts of grass on the walls -------------
    {
      const { minX, maxX, minZ, maxZ } = FORT.church
      const entrance = elevation(kit, [maxX, O_TOP, 0], [1, 0, 0])
      // A broken arch springs from the surviving jambs over the open nave.
      entrance.add("pietra", archRing(3, 3.62, 0.64).translate(0, 3.77, -0.27), "#b9ac92")
      entrance.arch(0, 3.77, 0.23, 3, 0.586, 0, 13)
      for (const s of [-1, 1]) {
        entrance.column(3.35 * s, 0, 0.094, 3.81, 0.238)
        entrance.block("pietraChiara", "#aa9876", 3.41 * s, 3.63, 0.061, 1.03, 0.236, 0.695)
        for (const u of [6.16, 9.41]) {
          entrance.block("ruderi", "#c8b090", s * u, 1.97, 0.037, 1.44, 3.88, 0.089)
          entrance.add("pietra", archPanel(0.46, 1.72).translate(s * u, 2.84, 0.113), "#63574a")
          entrance.arch(s * u, 2.84, 0.21, 0.458, 0.205)
          for (const a of [-0.54, 0.54]) entrance.column(s * u + a, 1, 0.142, 1.86, 0.11)
          entrance.block("pietraChiara", "#cebea9", s * u, 0.99, 0.156, 1.4, 0.15, 0.317)
        }
        const side = elevation(kit, [-26, O_TOP, s * 12], [0, 0, s])
        for (const k of [-1, 1]) {
          side.column(k * 2.23, 0, 0.074, 3.31, 0.204)
          for (let j = 0; j < 7; j++) side.block("pietraChiara", "#c6b598", k * 2.42, 0.214 + j * 0.441, 0.064, 0.78, 0.426, 0.268)
        }
      }
      for (const z of [-3.35, 3]) B.add("pietraChiara", boxAt([maxX, O_TOP, z], [maxX + 0.12, O_TOP + 4.2, z + 0.35]), C("#e8dfcf"))
      for (let k = 0; k < 60; k++) {
        const inside = R() < 0.6
        const x = inside ? minX + 1.2 + R() * (maxX - minX - 2.4) : minX + R() * (maxX - minX)
        const z = inside ? minZ + 1.2 + R() * (maxZ - minZ - 2.4) : (R() < 0.5 ? minZ - 0.6 - R() * 1.5 : maxZ + 0.6 + R() * 1.5)
        const g = new THREE.DodecahedronGeometry(0.12 + R() * 0.2).scale(1, 0.55, 1)
        B.add("pietra", g.translate(x, O_TOP + 0.06, z), C("#cfc6b6"))
      }
      // grass and bushes atop the collapsed walls (thin: no cover)
      const tops = map.blocks.filter((b) => b.mat === "pietra" && b.look === "muro" && b.min[0] >= minX && b.max[0] <= maxX && b.min[2] >= minZ && b.max[2] <= maxZ)
      const vines = new Inst()
      for (const b of tops) {
        ruins(B, b, R)
        const len = Math.max(b.max[0] - b.min[0], b.max[2] - b.min[2])
        for (let k = 0; k < len / 2; k++) {
          const x = b.min[0] + R() * (b.max[0] - b.min[0])
          const z = b.min[2] + R() * (b.max[2] - b.min[2])
          for (let j = 0; j < 9; j++) {
            const size = 0.32 + R() * 0.79
            const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(j * 0.93, k * 0.72, R() * 3))
            vines.push(
              m.scale(new THREE.Vector3(size, size, 1)).setPosition(x + Math.cos(j) * 0.42, b.max[1] + 0.31 - R() * 0.5, z + Math.sin(j) * 0.4),
              C("#d5da9a")
            )
          }
        }
      }
      kit.root.add(vines.build(new THREE.PlaneGeometry(1, 1), new THREE.MeshLambertMaterial({ map: sprays(), alphaTest: 0.4, side: THREE.DoubleSide })))
    }

    // --- powder magazines: gabled vault, iron door, loopholes ---------------------------------
    {
      const { minX, maxX, minZ, maxZ, top } = FORT.powder
      for (const s of [1, -1]) {
        const [x0, x1] = s > 0 ? [minX, maxX] : [-maxX, -minX]
        const [z0, z1] = s > 0 ? [minZ, maxZ] : [-maxZ, -minZ]
        const gable = elevation(kit, [(x0 + x1) / 2, 0, s > 0 ? z1 : z0], [0, 0, s])
        gable.gate(0, 0, 0.094, 2.54, 2.887)
        gable.arch(0, 2.89, 0.197, 1.29, 0.34)
        gable.add("vetro", archPanel(1.27, 0).translate(0, 2.89, 0.051), "#b9a082")
        for (const side of [-1, 1]) {
          gable.column(side * 1.44, 0, 0.124, 2.89, 0.181)
          gable.lantern(side * 2.11, 2.74, 0.22)
          for (let j = 0; j < 3; j++) {
            const mid = side * (3.28 + j * 1.24)
            gable.block("vetro", "#7f7368", mid, 2.65, 0.042, 0.38, 1.16, 0.11)
            for (const a of [-0.72, 0.72]) gable.block("pietraChiara", "#ccbb9f", mid, 2.65 + a, 0.072, 0.77, 0.247, 0.25)
          }
          for (let i = 0; i < 9; i++)
            gable.block("pietraChiara", i % 2 ? "#dfcdb1" : "#b9aa99", side * 6.586, i * 0.544 + 0.269, 0.081, i % 2 ? 0.846 : 0.622, 0.534, 0.186)
        }
        roof(x0, z0, x1, z1, top, C("#cfc6b6"), 1.6, "pietra")
        const nx = s > 0 ? -1 : 1
        const fx = s > 0 ? minX : -minX
        door([nx, 0, 0], [fx, O_LOW, s * ((minZ + maxZ) / 2)], 1.4, 2.4, C("#4a4a48"))
        for (const dz of [-4, 4]) win([nx, 0, 0], [fx, O_LOW + 3.2, s * ((minZ + maxZ) / 2) + dz], 0.25, 0.9, null, false)
      }
    }

    // --- the Friûl flag on the east bastion ---------------------------------------------------
    {
      const x = FORT.bastion.maxX - 1.2, z = 0
      B.add("ferro", cylBetween([x, O_BASTION, z], [x, O_BASTION + 9, z], 0.07, 0.05), C("#3a3632"))
      B.add("stoffa", quad([x, O_BASTION + 7, z], [x, O_BASTION + 7, z - 3], [x, O_BASTION + 8.8, z - 3], [x, O_BASTION + 8.8, z]), C("#2a5ab8"))
      B.add("stoffa", quad([x - 0.01, O_BASTION + 7.6, z - 0.9], [x - 0.01, O_BASTION + 7.6, z - 2.1], [x - 0.01, O_BASTION + 8.3, z - 2.1], [x - 0.01, O_BASTION + 8.3, z - 0.9]), C("#f0c830"))
    }
  },

  backdrop({ map }) {
    const height = heightOf(map.bounds)
    // Near the fort the fine escarpment from `build` draws the relief: here it sinks below it.
    const far = (x: number, z: number) => height(x, z) - 6 * (1 - smooth(NEAR - 20, NEAR, outside(map.bounds, x, z)))
    return [makeHeightfield(far, map.bounds, map.id), treeline(map.bounds,height,470,140)]
  },

  light: { sky: "alba", sun: [0.65, 0.33, -0.8], fog: 0.00165 },
  menu: {
    path: [[0, 34, -118], [72, 30, -62], [80, 38, 24], [24, 28, 116], [-62, 32, 72], [-78, 30, -28]],
    look: [[0, 8, -40], [0, 8, -20], [12, 9, 0], [0, 8, 32], [-22, 12, 4], [-24, 16, -12]]
  }
}
