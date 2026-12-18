/** The two travellers. Dimensions are local to the animated bones, in metres.
 * The face, coat and hood have their own patterns. Cloth, hide and metal share
 * the lower selvage of the same UV sheet, so each bone is just one draw. */
import * as THREE from "three"
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js"
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js"
import type { Team } from "../../shared/map.ts"
import { SHANK } from "./gait.ts"
import { shape } from "./tailoring.ts"
import { subdivide } from "./cloth.ts"
import { canvasTexture, rng } from "./kit.ts"

type Geo = THREE.BufferGeometry
type Pattern = [y: number, width: number, depth: number, centre?: number]
type Sculpt = (point: THREE.Vector3, angle: number, v: number) => void
const { sin, cos, abs, PI } = Math
const tau = PI * 2
const { clamp } = THREE.MathUtils

let fabricReady: Promise<void> | undefined
export function prepareFabric() {
  const tex = travellerFabric()
  return fabricReady ??= new Promise<void>((resolve, reject) => {
    const img = new Image()
    img.onload = () => {
      tex.image.getContext("2d")!.drawImage(img, 0, 0, 1600, 1600)
      tex.needsUpdate = true
      resolve()
    }
    img.onerror = () => {
      fabricReady = undefined
      reject(new Error("Could not load viandants.webp"))
    }
    img.src = "/viandants.webp"
  })
}

export function travellerFabric() {
  const tex = canvasTexture("viandants", 1600, 2048, (ctx, w, h) => {
    ctx.fillStyle = "#917461"
    ctx.fillRect(0, 0, w, h)
    const random = rng(901)
    const patch = ctx.createImageData(w, 448)
    for (let y = 0; y < 448; y++)
      for (let x = 0; x < w; x++) {
        const i = 4 * (x + y * w)
        const twill = sin((x + y) * 1.8) * 24 + cos(y * 3) * 9
        const value = 205 + twill + 78 * (random() - 0.5) + sin(y * 0.43 + sin(x * 0.5)) * 9 + 12 * cos(x * 0.43 + 4 * sin(y * 0.042)) + 11 * sin(x * 0.047 + y * 0.018)
        patch.data[i] = patch.data[i + 1] = patch.data[i + 2] = value
        patch.data[i + 3] = 255
      }
    ctx.putImageData(patch, 0, 1600)
    // A narrow patch of combed strands outside the woven UV islands.
    ctx.fillStyle = "#b5b0a7"
    ctx.fillRect(0, 1612, 72, 405)
    for (let i = 0; i < 170; i++) {
      const x = random() * 76 - 2
      ctx.beginPath()
      ctx.moveTo(x, 1612)
      ctx.bezierCurveTo(x + 13, 1730, x - 14, 1820, x + 7, 2017)
      ctx.strokeStyle = i % 3 ? "rgba(45,34,29,.46)" : "rgba(252,239,213,.62)"
      ctx.stroke()
    }
    // Keep the bottom corner neutral for untextured attachments.
    ctx.fillStyle = "#fff"
    ctx.fillRect(0, h - 50, 50, 50)
  })
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping
  return tex
}

/** Loft a sequence of elliptical cross-sections. Rings may double back to turn a hem. */
function cut(rows: Pattern[], n = 24, sculpt?: Sculpt) {
  const pos: number[] = [],
    idx: number[] = [],
    uv: number[] = []
  const v = new THREE.Vector3()
  for (let j = 0; j < rows.length; j++) {
    const [y, rx, rz, z = 0] = rows[j]
    const t = j / (rows.length - 1)
    for (let i = 0; i <= n; i++) {
      const a = (i / n - 0.5) * tau
      v.set(rx * sin(a), y, z - rz * cos(a))
      sculpt?.(v, a, t)
      pos.push(v.x, v.y, v.z)
      uv.push(i / n, t)
      const k = j * (n + 1) + i
      if (j && i) idx.push(k - n - 2, k - 1, k, k - n - 2, k, k - n - 1)
    }
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3))
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2))
  geo.setIndex(idx)
  geo.computeVertexNormals()
  // The two copies of the back seam have different UVs but one surface normal.
  const normals = geo.attributes.normal
  for (let i = 0; i < normals.count; i += n + 1) {
    v.set(normals.getX(i) + normals.getX(i + n), normals.getY(i) + normals.getY(i + n), normals.getZ(i) + normals.getZ(i + n)).normalize()
    normals.setXYZ(i, v.x, v.y, v.z)
    normals.setXYZ(i + n, v.x, v.y, v.z)
  }
  return geo
}

// Selectively subdivide soft panels. Rigid trim, faces and cutouts keep their own topology.
function drape(rows: Pattern[], n: number, sculpt: Sculpt) {
  return cut(subdivide(rows, 0, 0.015), Math.max(36, n), sculpt)
}

function folds(amount: number): Sculpt {
  return (v, a, t) => {
    const s = sin(t * PI)
    const wave = amount * s * (0.48 * sin(9 * a + 1.6 * sin(t * 7)) + 0.26 * cos(a * 13 - 4 * t) + 0.63 * sin(26 * t + 3 * sin(a * 2)))
    // A broad fold under tension, then a short, tighter crease on the compressed side.
    const tuck = 42 * t + 5.3 * sin(a - t * 1.7)
    const pleat = amount * s * (0.32 * sin(tuck) + 0.17 * cos(2 * tuck)) * (0.6 + 0.4 * cos(3 * a))
    v.x += (wave + pleat) * sin(a)
    v.z -= (wave + pleat) * cos(a)
    v.y += amount * sin(4 * a + t * 7) * s
  }
}

/** Project the fitted front panel onto the pattern. Side and back panels use woven fabric. */
type Panel = (x: number, y: number, z: number) => [number, number] | undefined
class Tailor {
  private pieces: Geo[] = []
  constructor(private ben: boolean) {}
  sew(g: Geo, tint: number, panel?: Panel, face = false) {
    const p = g.getAttribute("position"),
      uv = g.getAttribute("uv")
    const colors = new Float32Array(p.count * 3)
    const dye = new THREE.Color(tint)
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i),
        y = p.getY(i),
        z = p.getZ(i)
      const front = panel?.(x, y, z)
      if (front) {
        const u = (this.ben ? 0 : 0.5) + clamp(front[0], 0.012, 0.988) * 0.5
        const v = 1 - (((face ? 0 : 1) + clamp(front[1], 0.008, 0.992)) * 800) / 2048
        uv.setXY(i, u, v)
        colors.set([1, 1, 1], i * 3)
      } else {
        const value = 0.9 + 0.06 * sin(9 * y - x * 14) + 0.068 * cos(57 * y + z * 106 + x * 36)
        uv.setXY(i, 0.05 + 0.9 * uv.getX(i), 0.01 + 0.19 * uv.getY(i))
        colors.set([dye.r * value, dye.g * value, dye.b * value], 3 * i)
      }
    }
    g.setAttribute("color", new THREE.BufferAttribute(colors, 3))
    this.pieces.push(g)
    return this
  }
  finish() {
    const geo = mergeGeometries(this.pieces.map((g) => (g.index ? g.toNonIndexed() : g)))!
    this.pieces.length = 0
    return geo
  }
}

const leather = 0x613c29,
  suede = 0x754c32,
  hair = 0x30231d,
  brass = 0xc39e62,
  sole = 0x26221e
const soft = (w: number, h: number, d: number, r = 0.008) => new RoundedBoxGeometry(w, h, d, 2, r)
const round = (w: number, h: number, d: number) => new THREE.SphereGeometry(1, 12, 8).scale(w, h, d)
const seam = (pts: number[][], r: number, n = 10) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(([x, y, z]) => new THREE.Vector3(x, y, z))), n, r, 5)
const spot = (x: number, y: number, w: number, h: number) => Math.exp(-((x / w) ** 2 + (y / h) ** 2))

function portrait(ben: boolean) {
  const head = new Tailor(ben)
  // Jaw, cheekbone, temple and crown. Additional horizontal sections carry the features.
  const contour: Pattern[] = [
    [0.023, 0.012, 0.018, -0.063],
    [0.027, 0.032, 0.034, -0.054],
    [0.035, 0.044, 0.055, -0.038],
    [0.049, 0.054, 0.062, -0.031],
    [0.063, 0.061, 0.073, -0.018],
    [0.079, 0.064, 0.08, -0.012],
    [0.098, 0.067, 0.087, -0.005],
    [0.122, 0.074, 0.095, 0.001],
    [0.152, 0.075, 0.096, 0.007],
    [0.184, 0.077, 0.096, 0.008],
    [0.213, 0.072, 0.089, 0.009],
    [0.234, 0.059, 0.074, 0.016],
    [0.249, 0.037, 0.051, 0.014],
    [0.257, 0.003, 0.004, 0.014]
  ]
  const sections: Pattern[] = []
  for (let i = 1; i < contour.length; i++) {
    const prev = contour[i - 1],
      row = contour[i]
    const count = Math.ceil((row[0] - prev[0]) / (row[0] === 0.152 || row[0] === 0.184 ? 0.00155 : 0.0038))
    for (let j = 0; j < count; j++) sections.push(row.map((v, k) => THREE.MathUtils.lerp(prev[k]!, v!, j / count)) as Pattern)
  }
  sections.push(contour[contour.length - 1])
  const face = cut(sections, 88, (v, a) => {
    const x = abs(v.x),
      y = v.y
    v.y += Math.max(0, 0.075 - y) * (1 - cos(a)) * 0.18
    if (!ben) v.x *= 0.943
    if (cos(a) < 0) return
    const bump = (u: number, h: number, w: number, d: number) => spot(x - u, y - h, w, d)
    // Keep a flatter facial plane across the eyes. Carve the sockets and lips.
    v.z -= Math.pow(sin(a), 2) * cos(a) * 0.045
    v.z += 0.009 * bump(0.032, 0.153, 0.022, 0.013) - 0.005 * bump(0.035, 0.17, 0.028, 0.009) - 0.005 * bump(0.043, 0.13, 0.024, 0.015)
    v.z -= (ben ? 0.013 : 0.011) * bump(0, 0.138, 0.013, 0.034) + 0.014 * bump(0, 0.115, 0.012, 0.012) + 0.009 * bump(0.013, 0.109, 0.009, 0.008)
    v.z += 0.004 * bump(0.01, 0.105, 0.005, 0.003) + 0.0025 * bump(0.021, 0.099, 0.005, 0.011)
    // Convex cornea and lower lid within the recessed orbit.
    v.z -= 0.005 * bump(0.031, 0.154, 0.013, 0.006) + 0.002 * bump(0.032, 0.144, 0.017, 0.003)
    v.z -= 0.0025 * bump(0.006, 0.09, 0.004, 0.009)
    v.z -= 0.005 * bump(0, 0.079, 0.023, 0.005) + 0.005 * bump(0, 0.086, 0.029, 0.0035) + 0.004 * bump(0, 0.046, 0.023, 0.015)
  })
  // Fold the textured upper and lower lids over the eye. Both meet along
  // a slightly arched lash line, keeping the brows and cheekbones still.
  shape(face, "blink", (v) => {
    if (v.z > -0.06) return
    const u = (abs(v.x) - (ben ? 0.031 : 0.0286)) / 0.016
    const k = 1 - THREE.MathUtils.smoothstep(abs(u), 0.7, 1.24)
    const y = v.y - 0.154
    const rim = 0.0057 - 0.002 * u * u
    const pull = k * (1 - THREE.MathUtils.smoothstep(abs(y), rim, 0.015))
    v.y -= pull * (clamp(y, -0.0057, 0.0057) * 0.98 + 0.0014 + 0.0009 * (1 - u * u))
    v.z -= pull * 0.0007
  })
  const flat = face.toNonIndexed()
  const lids = flat.morphAttributes
  flat.morphAttributes = {}
  flat.morphTargetsRelative = false
  const fp = flat.getAttribute("position"),
    fu = flat.getAttribute("uv")
  for (let i = 0; i < fp.count; i += 3) {
    const visible = (fp.getZ(i) + fp.getZ(i + 1) + fp.getZ(i + 2)) / 3 < -0.002
    for (let j = i; j < i + 3; j++) fu.setY(j, visible ? 1 : 0)
  }
  let vertex = 0
  head.sew(
    flat,
    hair,
    (x, y) => (fu.getY(vertex++) ? [(ben ? 0.521 : 0.507) - x / (ben ? 0.202 : 0.192), (ben ? 0.966 : 0.909) - (y - 0.026) * (ben ? 4.85 : 4.23)] : undefined),
    true
  )
  // Darken the hairline, underside of the jaw and contact under the brim.
  const dye = flat.attributes.color
  for (let i = 0; i < fp.count; i++) {
    const y = fp.getY(i), z = fp.getZ(i)
    if (dye.getX(i) < 0.9) continue
    const edge = THREE.MathUtils.smoothstep(z, -0.074, -0.02)
    const shade = 0.98 - 0.73 * edge - 0.25 * THREE.MathUtils.smoothstep(y, 0.166, 0.203)
    dye.setXYZ(i, shade, shade * 0.97, shade * 0.96)
  }
  head.sew(
    cut([
      [-0.068, 0.056, 0.064, 0.012],
      [0.035, 0.044, 0.047, 0.012],
      [0.098, 0.04, 0.043, 0.018]
    ]),
    0xb87958
  )
  for (const s of [-1, 1]) {
    head.sew(round(0.009, 0.026, 0.014).rotateX(-0.23).translate(s * 0.074, 0.123, -0.004), 0xac6c53)
    head.sew(round(0.003, 0.015, 0.008).translate(s * 0.082, 0.124, -0.005), 0x995c46)
    head.sew(seam([[s*.076,.099,-.009],[s*.084,.138,-.014],[s*.081,.147,.002],[s*.078,.13,.012],[s*.076,.105,.003]], .0033, 18), 0xbc795d)
    head.sew(seam([[s*.084,.113,-.008],[s*.085,.126,.001],[s*.083,.138,-.004]], .0024), 0xd19272)
    if (ben) for (let i = 0; i < 9; i++) {
      const z = -0.042 + i * 0.004
      const x = s * (0.074 - (z + 0.011) ** 2 * 4.7)
      head.sew(seam([[x,.197,z],[x,.163,z-.005],[x-.003*s,.138+.005*sin(i),z+.002],
        [x-s*.009,.092+.008*cos(i),z-.007]],.0022), i % 3 ? hair : 0x422f23)
    }
  }
  if (ben) {
    // A swept hairline that narrows into the neck. The ends turn in
    // under the occiput and around the ears, away from the face.
    const hairline: Pattern[] = [
      [.071,.048,.045,.01],[.083,.062,.063,.01],[.1,.07,.078,.012],
      [.127,.077,.091,.009],[.158,.078,.097,.007],[.183,.08,.096,.007],[.211,.076,.094,.007]
    ]
    const locks = cut(subdivide(hairline, 0, .009), 120, (v, a, t) => {
      const curl = .0022 * sin(31*a + 3*sin(7*t+2*a)) + .0013 * cos(a*53 - 9*t)
      v.x += curl * sin(a)
      v.z -= curl * cos(a)
      v.y += (.028 * sin(a) ** 2 + .004*sin(19*a)) * (1-t)**3
    })
    locks.setIndex(Array.from(locks.index!.array).filter((_, i) => abs(Math.floor(i/6)%120 - 59.5) > 27))
    const uv = locks.attributes.uv
    head.sew(locks, hair)
    for (let i=0; i<uv.count; i++) {
      const u = uv.getX(i), v = uv.getY(i)
      uv.setXY(i, .003 + .037 * ((u * 10) % 1), .015 + .17 * v)
    }
    // Moulded Alpine felt, pinched crown with wired, waved brim and stitched leather band.
    head.sew(
      cut(
        [
          [0.197, 0.076, 0.094],
          [0.19, 0.128, 0.145],
          [0.196, 0.13, 0.148],
          [0.202, 0.09, 0.11],
          [0.211, 0.088, 0.109],
          [0.252, 0.08, 0.096],
          [0.283, 0.074, 0.087],
          [0.291, 0.061, 0.071],
          [0.278, 0.036, 0.053],
          [0.267, 0.001, 0.002]
        ],
        40,
        (v, a, t) => {
          v.y += 0.019 * sin(a) ** 2 * (1 - t) - 0.009 * cos(a)
          v.z += 0.011 * Math.cos(a * 4) * t
          v.x -= 0.014 * t
        }
      ),
      0x444434
    )
    head.sew(
      cut(
        [
          [0.203, 0.093, 0.113],
          [0.211, 0.094, 0.113],
          [0.234, 0.092, 0.109],
          [0.237, 0.087, 0.104]
        ],
        36,
        (v, a) => {
          v.y += 0.015 * sin(a) ** 2 - 0.009 * cos(a)
          v.x -= 0.006
        }
      ),
      leather
    )
    head.sew(round(0.012, 0.013, 0.004).rotateY(-1.28).translate(0.083, 0.227, -0.031), brass)
    for (let i = 0; i < 3; i++)
      head.sew(
        round(0.008, 0.066 - i * 0.009, 0.002)
          .rotateX(0.54 + i * 0.13)
          .rotateZ(-0.32)
          .translate(0.095, 0.278, 0.011 + i * 0.017),
        [0x886e4a, 0xd7b782, 0x453531][i]
      )
  } else {
    // The cowl is open around the face. The two edges meet beneath the chin.
    const hood: Pattern[] = subdivide<Pattern>([
      [-0.05, 0.154, 0.148, 0.014],
      [0.009, 0.12, 0.143, 0.01],
      [0.074, 0.095, 0.121, 0.014],
      [0.134, 0.099, 0.128, 0.012],
      [0.201, 0.103, 0.123, 0.009],
      [0.248, 0.094, 0.109, 0.01],
      [0.268, 0.079, 0.099, 0.019],
      [0.282, 0.048, 0.077, 0.034],
      [0.298, 0.004, 0.008, 0.066]
    ], 0, 0.014)
    const shape: Sculpt = (v, a, t) => {
      const gap = 0.84 * Math.pow(Math.sin(Math.PI * t), 1.25)
      const bearing = a < 0 ? (a + PI/24) * (24/23) : a
      const u = bearing * (1 - gap / PI) + (a < 0 ? -gap : gap)
      const fold = 0.007 * sin(a * 8 + t * 4) * (1 - t)
      const row = hood[Math.round(t * (hood.length - 1))]
      v.x = (row[1] + fold) * sin(u)
      v.z = (row[3] ?? 0) - (row[2] + fold) * cos(u) - 0.06 * sin(t * PI) ** 2 * Math.max(0, cos(a)) ** 4
      v.y += 0.014 * Math.cos(a * 4) * t * (1 - t)
    }
    const cap = cut(hood, 48, shape)
    // Close only the back seam. The cut already has a seam opposite angle zero.
    const indices: number[] = []
    for (let y = 0; y < hood.length - 1; y++)
      for (let x = 0; x < 48; x++) {
        if (x === 23) continue
        const k = y * 49 + x
        indices.push(k, k + 49, k + 50, k, k + 50, k + 1)
      }
    cap.setIndex(indices)
    cap.computeVertexNormals()
    const pos = cap.getAttribute("position")
    for (const s of [23, 24]) {
      head.sew(
        seam(
          hood.map((_, y) => [pos.getX(y * 49 + s), pos.getY(y * 49 + s), pos.getZ(y * 49 + s)]),
          0.006,
          24
        ),
        0x98432e
      )
    }
    head.sew(cap, 0x832d2d)
    for (const side of [-1, 1])
      for (let i = 0; i < 5; i++) {
        const x = side * (0.064 + 0.002 * i)
        head.sew(
          seam(
            [
              [x, 0.213, -0.058],
              [x, 0.147, -0.046],
              [x * 0.93, 0.069, -0.051],
              [x * 1.14, 0.005 - i * 0.008, -0.064],
              [x * 1.4, -0.062, -0.105]
            ],
            0.007
          ),
          i % 2 ? hair : 0x493326
        )
      }
  }
  const result = head.finish().scale(1.055, 1.05, 1.055).translate(0, -0.013, -0.009)
  // Pad rigid parts of the head with zero deltas. Only the face moves.
  result.morphTargetsRelative = true
  for (const key of ["position", "normal"] as const) {
    const values = new Float32Array(result.attributes[key].array.length)
    values.set(lids[key]![0].array)
    result.morphAttributes[key] = [new THREE.BufferAttribute(values, 3)]
  }
  return result
}

function outfit(ben: boolean) {
  const cloth = ben ? 0x36513d : 0x692a2d,
    dark = ben ? 0x4b4940 : 0x352f32
  const p = new Tailor(ben)
  p.sew(
    drape(
      [
        [-0.131, 0.096, 0.08],
        [-0.07, 0.177, 0.105],
        [0.02, 0.178, 0.119],
        [0.089, 0.154, 0.098]
      ],
      26,
      folds(0.009)
    ),
    dark
  )
  const pelvis = p.finish()
  p.sew(
    drape(
      [
        [-0.49, 0.022, 0.036],
        [-0.456, 0.061, 0.069, -0.008],
        [-0.405, 0.066, 0.081],
        [-0.36, 0.063, 0.074],
        [-0.332, 0.079, 0.084],
        [-0.301, 0.075, 0.083],
        [-0.24, 0.081, 0.099],
        [-0.18, 0.082, 0.111],
        [-0.123, 0.089, 0.11],
        [-0.061, 0.094, 0.104],
        [0.009, 0.095, 0.102],
        [0.066, 0.068, 0.071]
      ],
      22,
      folds(0.011)
    ),
    dark
  )
  p.sew(
    drape(
      [
        [-0.443, 0.065, 0.069, -0.012],
        [-0.429, 0.072, 0.078, -0.012],
        [-0.405, 0.069, 0.083, -0.01],
        [-0.375, 0.066, 0.083, -0.009]
      ],
      20,
      folds(0.005)
    ),
    ben ? 0x514839 : 0x473739
  )
  const thigh = p.finish()
  // Gaiters, turned cuffs, heels, welted soles, laces crossing the tongue.
  p.sew(
    drape(
      [
        [-0.22, 0.043, 0.039],
        [-0.157, 0.048, 0.052, 0.012],
        [-0.112, 0.055, 0.062, 0.015],
        [-0.094, 0.072, 0.077, 0.018],
        [-0.055, 0.066, 0.075],
        [0.012, 0.064, 0.068],
        [0.036, 0.049, 0.06]
      ],
      20,
      folds(0.007)
    ),
    dark
  )
  p.sew(
    drape(
      [
        [-0.369, 0.043, 0.044],
        [-0.344, 0.055, 0.057],
        [-0.305, 0.055, 0.06],
        [-0.27, 0.058, 0.062],
        [-0.254, 0.064, 0.069],
        [-0.22, 0.058, 0.066],
        [-0.17, 0.063, 0.077, 0.01],
        [-0.103, 0.074, 0.084, 0.013]
      ],
      24,
      folds(0.005)
    ),
    leather
  )
  for (const y of [-0.114, -0.143, -0.262]) {
    const r = y < -0.2 ? 0.063 : 0.075
    p.sew(
      cut([
        [y - 0.008, r, r + 0.007, 0.008],
        [y + 0.008, r, r + 0.007, 0.008]
      ]),
      suede
    )
  }
  for (const s of [-1, 1]) {
    p.sew(seam([[s * 0.048, -0.11, -0.055], [s * 0.045, -0.225, -0.041], [s * 0.045, -0.303, -0.034]], 0.0033), suede)
  }
  // Lacing stays on the boot shaft as the foot rolls forward.
  for (let i = 0; i < 6; i++)
    for (const s of [-1, 1]) {
      const y = -0.31 + i * 0.023
      p.sew(
        seam(
          [
            [-0.025, y, -0.064],
            [0, y + 0.006 * s, -0.073],
            [0.025, y + 0.012 * s, -0.064]
          ],
          0.0024,
          4
        ),
        0x8e704d
      )
    }
  const shin = p.finish()

  // The tongue overlaps the gaiter throughout the ankle's range of motion.
  p.sew(
    drape(
      [
        [-0.412, 0.067, 0.136, -0.064],
        [-0.396, 0.065, 0.129, -0.062],
        [-0.375, 0.062, 0.123, -0.056],
        [-0.351, 0.061, 0.081, -0.019],
        [-0.325, 0.061, 0.066, -0.005],
        [-0.298, 0.046, 0.051]
      ],
      24,
      folds(0.005)
    ),
    leather
  )
  p.sew(
    cut([
      [-0.456, 0.062, 0.124, -0.065],
      [-0.446, 0.066, 0.136, -0.062],
      [-0.414, 0.066, 0.138, -0.064],
      [-0.405, 0.067, 0.138, -0.064],
      [-0.398, 0.064, 0.13, -0.062]
    ]),
    sole
  )
  for (const s of [-1, 1]) {
    p.sew(
      seam(
        [
          [s * 0.045, -0.303, -0.034],
          [s * 0.046, -0.359, -0.081],
          [s * 0.045, -0.38, -0.144]
        ],
        0.0033
      ),
      suede
    )
  }
  p.sew(
    cut(
      [
        [-0.418, 0.068, 0.141, -0.064],
        [-0.41, 0.069, 0.14, -0.064]
      ],
      28
    ),
    0x433226
  )
  const boot = p.finish().translate(0, SHANK, 0)
  const coat: Pattern[] = [
    [-0.109, 0.185, 0.126],
    [-0.055, 0.189, 0.132],
    [0.048, 0.164, 0.113],
    [0.088, 0.158, 0.108],
    [0.133, 0.163, 0.114],
    [0.152, 0.175, 0.125],
    [0.21, 0.166, 0.123],
    [0.273, 0.176, 0.129],
    [0.32, 0.19, 0.139],
    [0.383, 0.195, 0.134],
    [0.435, 0.21, 0.122],
    [0.484, 0.224, 0.103],
    [0.512, 0.181, 0.086],
    [0.537, 0.114, 0.08],
    [0.55, 0.064, 0.062]
  ]
  const bodice = drape(coat, 48, (v, a, t) => {
    if (!ben) v.x *= 0.95 - 0.12 * sin(t * PI) ** 2
    folds(0.009)(v, a, t)
    const underBelt = spot(v.y - .175, 0, .09, 1)
    const pull = .011 * sin(78*v.y + 3*cos(a*3)) * underBelt
    v.x += pull*sin(a)
    v.z -= pull*cos(a)
    if (!ben && cos(a) > 0) v.z -= 0.03 * spot(v.y - 0.345, v.x, 0.073, 0.18)
  })
  const body = bodice.toNonIndexed(),
    bp = body.getAttribute("position")
  let vi = 0
  p.sew(body, cloth, (x, y) => {
    const k = 3 * Math.floor(vi++ / 3)
    if (bp.getZ(k) + bp.getZ(k + 1) + bp.getZ(k + 2) > -0.03 || bp.getY(k) + bp.getY(k + 1) + bp.getY(k + 2) < 0.046) return
    return [0.5 - x / (ben ? 0.45 : 0.41), 1 - y / 0.55]
  })
  p.sew(
    cut(
      [
        [0.008, 0.173, 0.122],
        [0.017, 0.177, 0.126],
        [0.079, 0.17, 0.119],
        [0.085, 0.163, 0.113]
      ],
      30
    ),
    leather
  )
  p.sew(soft(0.076, 0.056, 0.019).translate(0, 0.051, -0.128), brass)
  p.sew(soft(0.056, 0.035, 0.01).translate(0, 0.051, -0.137), leather)
  const bag = new Tailor(ben), pockets: Geo[] = []
  for (const s of [-1, 1]) {
    bag.sew(
      soft(0.093, 0.113, 0.053, 0.015)
        .rotateY(-s * 0.76)
        .translate(s * 0.134, 0.019, -0.094),
      leather
    )
    bag.sew(
      soft(0.101, 0.053, 0.022)
        .rotateY(-s * 0.76)
        .translate(s * 0.152, 0.049, -0.115),
      suede
    )
    bag.sew(round(0.007, 0.007, 0.007).translate(s * 0.159, 0.037, -0.126), brass)
    for (const edge of [-1, 1]) bag.sew(
      seam([[edge*.042,.066,-.01],[edge*.044,.043,-.012],[edge*.04,.025,-.012]],.0016,5)
        .rotateY(-s * .76).translate(s*.152,0,-.115),0xb58654)
    pockets.push(bag.finish().translate(-s*.134,-.067,.094))
  }
  let gear: THREE.BufferGeometry
  if (ben) {
    p.sew(
      drape(
        [
          [0.476, 0.081, 0.092],
          [0.5, 0.098, 0.096],
          [0.528, 0.096, 0.089],
          [0.54, 0.087, 0.088],
          [0.557, 0.077, 0.074]
        ],
        26,
        folds(0.011)
      ),
      0x803627
    )
    bag.sew(soft(0.32, 0.377, 0.16, 0.048).rotateX(-0.1).translate(0, 0.262, 0.176), 0x744725)
    bag.sew(soft(0.344, 0.16, 0.137, 0.037).translate(0, 0.382, 0.207), suede)
    bag.sew(new THREE.CylinderGeometry(0.076, 0.076, 0.395, 24).rotateZ(PI / 2).translate(0, 0.123, 0.255), 0x69634d)
    for (const s of [-1, 1]) {
      bag.sew(soft(0.029, 0.242, 0.019).translate(s * 0.096, 0.319, 0.276), leather)
      bag.sew(soft(0.039, 0.042, 0.016).translate(s * 0.096, 0.267, 0.29), brass)
      bag.sew(new THREE.CylinderGeometry(0.079, 0.079, 0.026, 24).rotateZ(PI / 2).translate(s * 0.13, 0.123, 0.255), leather)
    }
    // Rolled blanket ends, folded lid, leather tabs and keeper loops.
    for (const side of [-1, 1]) {
      for (let i = 1; i < 6; i++) bag.sew(new THREE.TorusGeometry(i * .013,.0034,5,20)
        .rotateY(PI/2).translate(side*.198,.123,.255), i % 2 ? 0x918264 : 0x5c573e)
      bag.sew(soft(.077,.16,.135,.029).translate(side*.168,.277,.175), suede)
      bag.sew(soft(.086,.048,.145,.013).translate(side*.171,.326,.175), leather)
      bag.sew(round(.008,.009,.009).translate(side*.215,.319,.175), brass)
      bag.sew(soft(.024,.043,.012,.003).translate(side*.096,.27,.3),leather)
      bag.sew(round(.005,.007,.006).translate(side*.096,.268,.309),brass)
    }
    for (const y of [.308,.441])
      bag.sew(seam([[-.16,y,.269],[0,y-.012,.277],[.16,y,.269]],.0033),0xaf8356)
    gear = bag.finish().translate(0,-.455,0)
  } else {
    const rows = subdivide<Pattern>([
      [-0.42, 0.318, 0.24, 0.065], [-0.29, 0.294, 0.212, 0.064],
      [-0.1, 0.25, 0.192, 0.066], [0.11, 0.221, 0.162, 0.062],
      [0.32, 0.225, 0.147, 0.05], [0.428, 0.264, 0.141, 0.02],
      [0.49, 0.253, 0.123, 0.014], [0.553, 0.132, 0.096, 0.017]
    ],0,.025)
    const cape = cut(rows, 80, (v, a, t) => {
      const flutes = .026 * sin(13*a + t*2.7 + sin(a*5)*.8) + .008 * sin(a*23 - t*3)
      const depth = flutes * (1 - t ** 4)
      v.x += depth * sin(a)
      v.y += .038 * cos(4*a) * (1-t) ** 3
      v.z += .078 * (1-t) ** 3 - depth * cos(a)
    })
    // Trim the front of the cape along the shoulders, leaving the knees free.
    cape.setIndex(Array.from(cape.index!.array).filter((_, k) => {
      const cell = Math.floor(k / 6), t = Math.floor(cell / 80) / (rows.length-1)
      return abs(cell % 80 - 39.5) > 20 - 10 * t ** 2
    }))
    cape.computeVertexNormals()
    const colors = new Float32Array(cape.attributes.position.count * 3)
    const dye = new THREE.Color()
    const uv = cape.attributes.uv
    for (let i = 0; i < uv.count; i++) {
      const hem = Math.floor(i / 81)
      const shade = .73 + .24 * cos(13 * tau * uv.getX(i) + uv.getY(i)*3)
      dye.setHex(hem === 1 ? 0xcc9853 : hem < 3 ? 0x451b1a : 0x862a2c).multiplyScalar(shade)
      dye.toArray(colors, i * 3)
      uv.setXY(i, uv.getX(i), 0.01 + .19 * uv.getY(i))
    }
    cape.setAttribute("color", new THREE.BufferAttribute(colors, 3))
    gear = cape.translate(0,-.455,0)
    shape(gear, "trail", (v) => {
      const drop = Math.max(0, -v.y)
      v.z += drop ** 1.7 * (.66 + .057 * cos(19*v.x + 7*v.y))
      v.y += drop ** 2 * .31
    })
    shape(gear, "sway", (v) => {
      const drop = Math.max(0, -v.y)
      v.x += drop ** 1.7 * .24
      v.z += drop ** 1.6 * (.12*sin(12*v.x+v.y*6) + .28*v.x)
    })
    p.sew(round(0.034, 0.036, 0.014).translate(-0.008, 0.478, -0.125), brass)
    p.sew(round(0.029, 0.03, 0.014).translate(-0.008, 0.478, -0.13), leather)
    for (let i = 0; i < 10; i++) p.sew(round(0.003, 0.004, 0.004).translate(-0.008 + 0.021 * sin((tau * i) / 10), 0.478 + 0.022 * cos((tau * i) / 10), -0.143), brass)
  }
  // Let the coat skirt overlap the trouser tops as each leg steps forward.
  p.sew(
    drape(
      [
        [-0.129, 0.207, 0.158],
        [-0.117, 0.211, 0.157],
        [-0.04, 0.195, 0.141],
        [0.024, 0.175, 0.131]
      ],
      30,
      folds(0.009)
    ),
    cloth
  )
  if (ben) {
    for (const s of [-1, 1])
      p.sew(
        seam(
          [
            [s * 0.134, 0.395, 0.155],
            [s * 0.128, 0.519, 0.063],
            [s * 0.139, 0.523, -0.058],
            [s * 0.161, 0.421, -0.102],
            [s * 0.151, 0.31, -0.114]
          ],
          0.016
        ),
        leather
      )
  }
  for (const side of [-1, 1]) {
    const x = side * 0.013
    p.sew(
      seam(
        [
          [x, 0.011, -0.132],
          [x, -0.05, -0.149],
          [x, -0.114, -0.164]
        ],
        0.003
      ),
      leather
    )
    p.sew(
      seam(
        [
          [side * 0.167, 0.46, -0.085],
          [side * 0.14, 0.345, -0.116],
          [side * 0.126, 0.21, -0.104],
          [side * 0.101, 0.091, -0.097]
        ],
        0.004
      ),
      ben ? 0x37362a : 0x45201f
    )
  }
  p.sew(
    cut(
      [
        [-0.124, 0.209, 0.162],
        [-0.118, 0.211, 0.162]
      ],
      32,
      folds(0.004)
    ),
    ben ? 0x2d3f32 : 0x542729
  )
  p.sew(round(0.009, 0.009, 0.006).translate(0.012, -0.056, -0.151), brass)
  // Fold the collar back in towards the neck, closing the shoulder opening.
  p.sew(cut([[.485,.102,.107],[.537,.091,.094],[.546,.072,.077],[.535,.039,.043]],36), ben ? 0x803627 : 0x632026)
  p.sew(cut([[.531,.079,.081],[.549,.082,.088],[.557,.039,.045]],32), ben ? 0x652921 : 0x541e21)
  const torso = p.finish()
  // The sleeve sections run down local -Z. Their pivots stay at shoulder and elbow.
  const sleeve = (rows: Pattern[], color: number, fold = 0.008) => p.sew(drape(rows, 32, folds(fold)).rotateX(PI / 2), color)
  sleeve(
    [
      [-0.355, 0.02, 0.025],
      [-0.325, 0.061, 0.064],
      [-0.299, 0.063, 0.063],
      [-0.261, 0.067, 0.065],
      [-0.227, 0.078, 0.073],
      [-0.188, 0.071, 0.073],
      [-0.122, 0.087, 0.079],
      [-0.072, 0.083, 0.086],
      [-0.018, 0.078, 0.086],
      [0.028, 0.066, 0.071],
      [0.061, 0.044, 0.052],
      [0.073, 0.005, 0.006]
    ],
    cloth
  )
  sleeve(
    [
      [-0.181, 0.081, 0.08],
      [-0.177, 0.087, 0.088],
      [-0.146, 0.091, 0.092],
      [-0.117, 0.096, 0.094],
      [-0.112, 0.091, 0.09]
    ],
    ben ? 0x44684b : 0x9a3330,
    0.004
  )
  sleeve(
    [
      [-0.154, 0.092, 0.093],
      [-0.15, 0.093, 0.094]
    ],
    0xd7bd8e,
    0.004
  )
  const arm = p.finish()
  sleeve(
    [
      [-0.23, 0.047, 0.046],
      [-0.189, 0.057, 0.055],
      [-0.156, 0.062, 0.061],
      [-0.125, 0.056, 0.056],
      [-0.094, 0.068, 0.066],
      [-0.069, 0.068, 0.064],
      [-0.048, 0.071, 0.071],
      [-0.02, 0.066, 0.067],
      [0.023, 0.053, 0.056],
      [0.058, 0.03, 0.032]
    ],
    cloth
  )
  sleeve(
    [
      [-0.296, 0.038, 0.038],
      [-0.26, 0.04, 0.042],
      [-0.224, 0.048, 0.047],
      [-0.184, 0.059, 0.062]
    ],
    leather,
    0.003
  )
  for (const z of [-0.246, -0.21])
    sleeve(
      [
        [z - 0.008, 0.052, 0.054],
        [z + 0.008, 0.054, 0.056]
      ],
      suede,
      0.002
    )
  const forearm = p.finish()
  p.sew(round(0.042, 0.049, 0.044), leather)
  for (let i = 0; i < 4; i++) p.sew(round(0.031, 0.012, 0.021).translate(-0.007, 0.031 - i * 0.021, -0.039), suede)
  p.sew(round(0.018, 0.035, 0.018).rotateX(-0.7).translate(0.026, 0.015, -0.029), leather)
  return { head: portrait(ben), torso, gear, pockets, pelvis, thigh, shin, boot, arm, forearm, hand: p.finish() }
}

const wardrobe = new Map<Team, ReturnType<typeof outfit>>()
export function partsOf(team: Team) {
  let p = wardrobe.get(team)
  if (!p) {
    p = outfit(team === "benandanti")
    wardrobe.set(team, p)
  }
  return p
}
