import * as THREE from "three"
import type { Building } from "../../shared/map.ts"
import { bay, roomPlan, storey, type Interior } from "../../shared/interior.ts"
import { Inst, boxAt, cylBetween, quad, rng, type Batch, type V } from "./geo.ts"
import { workroom } from "./workrooms.ts"
import type { K } from "./scenery.ts"

const oak = "#986540",
  walnut = "#654533",
  stone = "#dac6a8",
  iron = "#39322e",
  linen = "#f4e3bf"
const accents = {
  weaver: "#9c3336",
  kitchen: "#4c6c56",
  study: "#345975",
  inn: "#794233",
  gallery: "#36586b",
  archive: "#80342e",
  clockmaker: "#476352",
  lampHouse: "#724435",
  minerals: "#355f60",
  survey: "#364d60",
  hearth: "#a63b29",
  apothecary: "#415e46",
  mason: "#425268",
  zucca: "#b04b19",
  candles: "#943541",
  infirmary: "#3a6559",
  garrison: "#893635",
  cheese: "#94601e",
  salumi: "#8b302f",
  bread: "#526c51",
  wine: "#61354d"
}

// The floor above can have a separate purpose.
const upstairs: Partial<Record<Interior["use"], Interior["use"]>> = {
  infirmary: "apothecary",
  garrison: "survey",
  bread: "hearth",
  cheese: "wine",
  wine: "salumi",
  salumi: "cheese",
  apothecary: "candles",
  mason: "survey",
  zucca: "hearth",
  candles: "apothecary"
}

/** Inset street bay and two storeys, batched with the surrounding architecture. */
export function furnish(B: Batch<K>, b: Building, room: Interior, root: THREE.Group) {
  let batch = B
  const { at, bounds, blocks, shell, furniture, half, height, props } = roomPlan(b)
  const accent = accents[room.use],
    plaster = room.use === "weaver" ? "#d39b84" : room.use === "kitchen" ? "#e6d9c9" : "#ddbd86"
  const barracks = room.use === "infirmary" || room.use === "garrison"
  const snowy = ["inn", "survey", "lampHouse", "minerals", "hearth"].includes(room.use)
  const random = rng(9812)
  function put(k: K, c: string, g: THREE.BufferGeometry) {
    batch.add(k, g, new THREE.Color(c))
  }
  function box(k: K, c: string, start: V, end: V) {
    const { min, max } = bounds(start, end)
    put(k, c, boxAt(min, max))
  }
  function rail(a: V, c: V, r: number, colour = iron, k: K = "ferro") {
    put(k, colour, cylBetween(at(...a), at(...c), r, r, 8))
  }
  const board = (a: V, c: V, t = oak) => box("legno", t, a, c)
  const cloth = (a: V, c: V, t = linen) => box("stoffa", t, a, c)
  // Leave the rear of the terrace to the continuous outer elevation.
  for (const [i, block] of blocks.slice(shell, furniture).entries()) {
    const k = block.mat === "legno" ? "legno" : block.mat === "pietraChiara" ? "pietraChiara" : "intonaco"
    if (i === 0) box(k, "#c4ab90", [8.6, 0, -bay], [8.95, height, bay])
    else put(k, k === "legno" ? walnut : k === "intonaco" ? plaster : stone, boxAt(block.min, block.max))
  }
  const width = half - bay > 5 ? bay : half
  for (const s of [-1, 1]) {
    const z = s * bay
    box("intonaco", "#dcc6ab", [0.48, 0, z - 0.01], [8.6, 7.2, z + 0.01])
    if (width > bay) box("intonaco", plaster, [0, 0, s === 1 ? bay : -width], [0.48, height, s === 1 ? width : -bay])
    box("pietraChiara", stone, [-0.11, 0.02, s === 1 ? 1.23 : -width], [0.08, 0.56, s === 1 ? width : -1.23])
    // Carved corbels below the balcony and paneled ends.
    for (let j = 0; j < 4; j++) box("pietraChiara", stone, [-0.55 - j * 0.3, 2.73 + j * 0.154, s * 2 - 0.14], [0, 2.89 + j * 0.154, s * 2 + 0.14])
    board([-1.9, storey + 0.91, s * 2.55 - 0.12], [0.01, storey + 0.99, s * 2.55 + 0.12])
  }
  board([-1.92, storey + 0.91, -2.47], [-1.64, storey + 0.99, 2.47], walnut)
  for (let i = -10; i <= 10; i++) {
    const z = 0.24 * i
    board([-1.88, storey + 0.02, z - 0.105], [-1.82, storey + 0.88, z + 0.105], i % 2 ? oak : walnut)
    cloth([-1.891, storey + 0.31, z - 0.022], [-1.88, storey + 0.68, z + 0.022], stone)
  }
  // Window boxes of trailing geraniums, bare in snowy Raibl.
  if (barracks) {
    // Battalion colours hung over the central rail.
    cloth([-1.96, storey - 0.13, -1.12], [-1.92, storey + 1.01, 1.12], accent)
    for (const s of [-1, 1]) cloth([-1.97, storey - 0.13, s - 0.046], [-1.96, storey + 1.01, s + 0.046], stone)
    rail([-2.03, 4.07, 0], [-1.96, 4.07, 0], 0.35, "#cc9e53")
    rail([-2.047, 4.07, 0], [-2.03, 4.07, 0], 0.25, accent)
  } else for (const z of [-1.57, 1.57]) {
    box("stoffa", "#9b5135", [-2.15, 4.01, z - 0.6], [-1.88, 4.29, z + 0.6])
    box("stoffa", "#ba6946", [-2.2, 4.27, z - 0.65], [-1.89, 4.33, z + 0.65])
    if (snowy) cloth([-2.18, 4.33, z - 0.63], [-1.9, 4.39, z + 0.63])
    else
      for (let j = 0; j < 20; j++) {
        const u = z + random() * 1.14 - 0.57,
          y = 4.37 + random() * 0.23
        put("stoffa", j % 2 ? "#506427" : "#3f582a", new THREE.IcosahedronGeometry(0.125).translate(...at(-2.11, y - 0.09, u)))
        put("stoffa", j % 2 ? "#e8333e" : "#c5193a", new THREE.IcosahedronGeometry(0.078).translate(...at(-2.16, y, u)))
      }
  }
  for (const z of [-4, 0, 4]) {
    box("pietraChiara", stone, [-0.11, 7.53, z - 0.78], [0.01, 8.35, z + 0.78])
    box("vetro", linen, [-0.125, 7.62, z - 0.69], [-0.11, 8.26, z + 0.69])
    for (let i = -1; i <= 1; i++) board([-0.16, 7.6, z + i * 0.4 - 0.025], [-0.125, 8.27, z + i * 0.4 + 0.025])
  }
  // Timber panelling and newels on the closed side of the staircase.
  for (let i = 1; i <= 10; i++) {
    const z = -3.85 + 0.74 * i,
      h = 0.36 * i
    board([6.27, 0.022, z - 0.74], [6.36, h - 0.14, z], "#946744")
    board([6.23, 0.023, z - 0.091], [6.27, h - 0.09, z + 0.018], walnut)
  }
  for (let i = 0; i < 20; i++) {
    const z = -3.85 + 0.37 * i,
      y = (storey * (i + 1)) / 20
    board([6.34, y - 0.19, z - 0.022], [8.6, y + 0.008, z + 0.37], i % 2 ? oak : "#aa794d")
  }
  rail([8.46, 0.92, -3.85], [8.46, storey + 0.92, 3.55], 0.052, walnut, "legno")
  for (const z of [-3.85, -0.15, 3.55]) rail([8.46, 0.92 + ((z + 3.85) * storey) / 7.4, z], [8.6, 0.92 + ((z + 3.85) * storey) / 7.4, z], 0.024)
  // Closed panes on each side of the open doors, deep sills and plank shutters.
  const glass = new Inst(),
    shutters = new Inst(),
    leaves: number[] = []
  const forward = new THREE.Vector3(...at(0, 0, 0)).sub(new THREE.Vector3(...at(1, 0, 0))).normalize()
  const swing = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), forward)
  function leaf(u: number, x: number, h: number, w: number, height: number, d: number) {
    shutters.push(new THREE.Matrix4().compose(new THREE.Vector3(...at(x, h, u)), swing, new THREE.Vector3(w, height, d)), new THREE.Color(accent))
  }
  function sash(y: number, z: number) {
    box("pietraChiara", stone, [-0.12, y - 0.1, z - 0.84], [0.06, y + 1.79, z + 0.84])
    box("pietraChiara", "#ebd9c1", [-0.3, y - 0.17, z - 0.95], [0.02, y, z + 0.95])
    for (const side of [-1, 1]) {
      const u = z + side * 1.14
      leaves.push(shutters.mats.length)
      leaf(u, -0.125, y + 0.83, 0.64, 1.66, 0.11)
      for (let i = 0; i < 8; i++) leaf(u, -0.196, y + i * 0.202 + 0.085, 0.62, 0.09, 0.032)
    }
    for (const d of [-0.135, 0.51]) {
      glass.push(new THREE.Matrix4().compose(new THREE.Vector3(...at(d, y + 0.815, z)), swing, new THREE.Vector3(1.4, 1.63, 0.02)))
      for (const u of [-0.7, 0, 0.7]) board([d - 0.05, y, z + u - 0.036], [d + 0.05, y + 1.69, z + u + 0.036], walnut)
      for (const h of [0, 0.83, 1.66]) board([d - 0.04, y + h, z - 0.72], [d + 0.04, y + h + 0.056, z + 0.72], oak)
    }
  }
  for (const y of [0, storey]) {
    const use = y ? upstairs[room.use] ?? room.use : room.use
    const display = workroom(use, y, accent, { at, put, box, rail })
    // A cut runner and brass stair nosings give both landings a clear edge.
    if (display || room.use === "clockmaker" || room.use === "gallery" || room.use === "archive") {
      cloth([1.13, y + 0.026, -1.03], [5.26, y + 0.034, 1.03], accent)
      for (const side of [-1, 1]) {
        const z = side * 0.92
        cloth([1.13, y + 0.035, z - 0.033], [5.26, y + 0.04, z + 0.033], "#e7b662")
        for (let j = 0; j < 20; j++) {
          const d = 1.19 + j * 0.204
          cloth([d, y + 0.035, z * 0.85 - 0.046], [d + 0.096, y + 0.039, z * 0.85 + 0.046])
        }
      }
      if (!y)
        for (let j = 0; j < 20; j++) {
          const z = -3.85 + 0.37 * j,
            h = (storey * (j + 1)) / 20
          box("ferro", "#c89b56", [6.35, h + 0.009, z - 0.022], [8.58, h + 0.014, z + 0.017])
        }
    }
    // Boarded floors keep damp street textures outside. Stop at the stairwell.
    for (let j = 0; j < 40; j++) {
      const z = -6 + 0.3 * j
      board([0.48, y - 0.02, z], [y && z < 3.55 ? 6.35 : 8.6, y + 0.023, z + 0.298], j % 4 ? "#d09966" : "#b58761")
    }
    for (let i = -5; i <= 5; i++) {
      board([0.48, y + 3.12, i - 0.086], [y || i >= 4 ? 8.6 : 6.35, y + 3.36, i + 0.086], walnut)
    }
    for (const s of [-1, 1]) {
      board([0.48, y + 0.024, s * 5.94 - 0.04], [8.6, y + 0.27, s * 5.94 + 0.04], walnut)
      const u = s * 1.35
      box("pietraChiara", stone, [-0.19, y, u - 0.125], [0.5, y + 2.86, u + 0.125])
      for (let j = 0; j < 6; j++) box("pietraChiara", stone, [-0.235, y + 0.47 * j, u - 0.16], [-0.18, y + 0.47 * j + 0.45, u + 0.16])
      sash(y + 0.88, s * 3.86)
      if (width >= 9) sash(y + 0.88, s * 7.7)
      // Linen drawn towards tiebacks. Each vertical panel folds in depth.
      rail([0.72, y + 2.86, s * 2.86], [0.72, y + 2.86, s * 4.86], 0.026)
      for (const side of [-1, 1]) {
        function point(i: number, j: number): V {
          const t = j / 12,
            u = i / 24
          const pinch = Math.exp(-((t - 0.65) ** 2) * 44)
          return at(
            0.73 + Math.sin(u * 25) * (0.056 - 0.036 * pinch) + 0.09 * t * t,
            y + 2.85 - t * (2.25 + 0.045 * Math.cos(25 * u)),
            s * 3.86 + side * (0.98 - u * (0.71 - 0.54 * pinch))
          )
        }
        for (let j = 0; j < 12; j++)
          for (let i = 0; i < 24; i++)
            put("stoffa", j === 11 || j === 7 ? accent : linen, quad(point(i, j), point(i + 1, j), point(i + 1, j + 1), point(i, j + 1)))
      }
    }
    box("pietraChiara", stone, [-0.26, y + 2.87, -1.6], [0.51, y + 3.12, 1.6])
    // A trestle table and bench, with a woven runner and a copper pendant.
    const index = y ? 3 : 0
    batch = B.prop(props[index].name)
    for (const d of [1.52, 3.46]) {
      for (const z of [2.67, 3.57]) board([d - 0.071, y + 0.02, z - 0.071], [d + 0.071, y + 0.78, z + 0.071], walnut)
      board([d - 0.085, y + 0.19, 2.6], [d + 0.085, y + 0.3, 3.64], walnut)
    }
    board([1.44, y + 0.03, 2.7], [3.54, y + 0.75, 3.54], walnut)
    board([1.3, y + 0.744, 2.52], [3.68, y + 0.84, 3.72])
    cloth([2.11, y + 0.842, 2.49], [2.87, y + 0.85, 3.75])
    for (const d of [2.18, 2.24, 2.74, 2.8]) cloth([d, y + 0.85, 2.49], [d + 0.024, y + 0.855, 3.75], accent)
    // Workbench contents share the breakable table's batch. No floating
    // folios, pigments or watch parts after the table is shot apart.
    const brass = "#c9984a"
    if (display) display.table()
    else if (room.use === "archive") {
      for (let i = 0; i < (y ? 6 : 3); i++) {
        const h = y + 0.86 + i * 0.062
        board([1.54, h, 2.81], [1.97, h + 0.061, 3.42], i % 2 ? accent : walnut)
        cloth([1.54, h + 0.01, 2.806], [1.92, h + 0.051, 3.43])
      }
      for (let i = 0; i < 2; i++) {
        const x = 2.19 + i * 0.38
        cloth([x, y + 0.857, 2.83], [x + 0.374, y + 0.87, 3.39])
        for (let j = 0; j < 11; j++) {
          const z = 2.89 + 0.042 * j
          cloth([x + 0.033, y + 0.87, z], [x + 0.28 + 0.062 * random(), y + 0.874, z + 0.009], j ? walnut : accent)
        }
      }
      for (const z of [2.78, 2.92, 3.06]) rail([3.3, y + 0.92, z], [3.3, y + 0.92, z + 0.12], 0.063, linen, "stoffa")
    } else if (room.use === "gallery") {
      let pigment = 0
      for (const colour of [accent, "#953927", "#d59649", "#364038", "#e7d999"]) {
        const d = 1.65 + pigment++ * 0.38
        rail([d, y + 0.86, 3.42], [d, y + 0.94, 3.42], 0.073, colour, "stoffa")
      }
      rail([2, y + 0.86, 2.84], [2, y + 1.09, 2.84], 0.117, "#944735", "stoffa")
      for (let i = -2; i <= 2; i++) {
        rail([2, y + 0.98, 2.84], [2 + 0.093 * i, y + 1.37, 2.85], 0.012, oak, "legno")
        rail([2 + 0.093 * i, y + 1.37, 2.85], [2 + 0.11 * i, y + 1.44, 2.85], 0.019, iron)
      }
    } else if (room.use === "clockmaker") {
      for (const [d, r] of [
        [1.87, 0.26],
        [2.4, 0.22],
        [2.9, 0.13]
      ]) {
        const centre = at(d, y + 0.88, 3.1)
        put("ferro", brass, new THREE.TorusGeometry(r, 0.027, 5, 28).rotateX(Math.PI / 2).translate(...centre))
        rail([d, y + 0.86, 3.1], [d, y + 0.97, 3.1], 0.05, brass)
        for (let i = 0; i < 6; i++) {
          const a = (i * Math.PI) / 3
          rail([d, y + 0.88, 3.1], [d + r * Math.cos(a), y + 0.88, 3.1 + r * Math.sin(a)], 0.015, brass)
        }
      }
    }
    batch = B.prop(props[index + 1].name)
    for (const d of [1.52, 3.46]) board([d - 0.071, y + 0.02, 4.14], [d + 0.071, y + 0.42, 4.4], walnut)
    board([1.36, y + 0.4, 4.04], [3.62, y + 0.48, 4.52])
    batch = B
    rail([2.49, y + 2.25, 3.12], [2.49, y + 3.25, 3.12], 0.018)
    put("ferro", "#ba7339", cylBetween(at(2.49, y + 2.18, 3.12), at(2.49, y + 2.42, 3.12), 0.34, 0.08, 16))
    B.add("luce", new THREE.SphereGeometry(0.112, 10, 8).translate(...at(2.49, y + 2.15, 3.12)), new THREE.Color(3, 1.75, 0.72))
    batch = B.prop(props[index + 2].name)
    // Wall cupboard. The osteria stores green bottles, the study bound
    // volumes, the kitchen terracotta and the weaver dyed spools of wool.
    for (const d of [1.72, 3, 4.28]) board([d - 0.04, y, d === 3 ? -5.93 : -5.94], [d + 0.04, y + 2.18, -5.5], walnut)
    board([1.76, y + 0.02, -5.91], [4.24, y + 2.14, -5.86], walnut)
    for (let row = 0; row < 5; row++) {
      const h = y + 0.1 + row * 0.5
      board([1.67, h, -5.94], [4.33, h + 0.08, -5.48])
      if (row === 4) continue
      if (display?.shelf) {
        display.shelf(h - y + 0.08)
        continue
      }
      for (let i = 0; i < 12; i++) {
        if (random() < 0.18) continue
        const d = 1.86 + i * 0.19 + (i > 5 ? 0.18 : 0),
          z = -5.66
        const colour = [accent, "#cc9f58", "#784634", "#758874", "#e3d8b8"][Math.floor(random() * 5)]
        if (room.use === "study" || room.use === "archive") {
          board([d - 0.073, h + 0.08, z - 0.155], [d + 0.073, h + 0.34 + random() * 0.13, z + 0.15], colour)
          cloth([d - 0.066, h + 0.14, z + 0.15], [d + 0.066, h + 0.163, z + 0.155], "#d4b674")
        } else if (room.use === "inn") {
          rail([d, h + 0.08, z], [d, h + 0.31, z], 0.066, "#465b39", "ferro")
          rail([d, h + 0.31, z], [d, h + 0.44, z], 0.028, "#49552e", "ferro")
          rail([d, h + 0.14, z], [d, h + 0.23, z], 0.068, linen, "stoffa")
        } else if (room.use === "weaver") {
          rail([d, h + 0.08, z], [d, h + 0.38, z], 0.035, oak, "legno")
          rail([d, h + 0.11, z], [d, h + 0.35, z], 0.087, colour, "stoffa")
        } else {
          put("stoffa", "#b76841", cylBetween(at(d, h + 0.08, z), at(d, h + 0.26, z), 0.053, 0.091, 10))
          rail([d, h + 0.24, z], [d, h + 0.265, z], 0.094, linen, "stoffa")
        }
      }
    }
    batch = B
    if (display) {
      display.wall()
      continue
    }
    // Locally themed pieces on the far wall, visible from the street.
    if (room.use === "clockmaker") {
      for (const d of [1.73, 3.05, 4.37]) {
        const h = y + 2.05
        board([d - 0.33, y + 0.14, 5.75], [d + 0.33, h, 5.97], walnut)
        board([d - 0.24, y + 0.28, 5.73], [d + 0.24, h, 5.75], iron)
        rail([d, h - 0.35, 5.7], [d, y + 0.55, 5.7], 0.021, brass)
        rail([d, y + 0.55, 5.71], [d, y + 0.55, 5.65], 0.164, brass)
        rail([d, h, 5.96], [d, h, 5.62], 0.5, walnut, "legno")
        rail([d, h, 5.62], [d, h, 5.59], 0.441, linen, "stoffa")
        for (let i = 0; i < 12; i++) {
          const x = Math.sin((i * Math.PI) / 6),
            v = Math.cos((i * Math.PI) / 6)
          rail([d + 0.34 * x, h + 0.34 * v, 5.58], [d + 0.413 * x, h + 0.413 * v, 5.58], 0.019)
        }
        rail([d, h, 5.56], [d - 0.14, h + 0.2, 5.56], 0.03)
        rail([d, h, 5.55], [d + 0.31, h + 0.12 * (d - 3), 5.55], 0.017)
      }
      continue
    }
    if (room.use === "gallery") {
      // Gilded frame with overlapping mountain ridges and a village skyline.
      board([1.09, y + 0.87, 5.79], [5.16, y + 2.95, 5.97], walnut)
      box("ferro", brass, [1.16, y + 0.94, 5.76], [5.09, y + 2.88, 5.79])
      cloth([1.21, y + 1, 5.74], [5.04, y + 2.82, 5.76], y ? "#be866b" : "#7ba2b0")
      rail([3.95, y + 2.47, 5.74], [3.95, y + 2.47, 5.73], 0.2, "#ffdf95", "stoffa")
      for (let k = 0; k < 3; k++) {
        const z = 5.72 - 0.01 * k
        let last = 1.5
        for (let i = 0; i < 32; i++) {
          const x = 1.21 + (3.83 * i) / 32,
            next = x + 3.83 / 32
          const h = 1.88 - 0.29 * k + 0.43 * Math.sin(i * 0.39 + k) ** 2 + 0.22 * random()
          put("stoffa", ["#7b8282", "#485d60", "#293d35"][k], quad(at(x, y + 1, z), at(next, y + 1, z), at(next, y + h, z), at(x, y + last, z)))
          last = h
        }
      }
      for (let i = 0; i < 14; i++) {
        const d = 1.72 + i * 0.196
        cloth([d, y + 1.02, 5.66], [d + 0.18, y + 1.21 + (i === 5 ? 0.63 : 0.22 * random()), 5.69], i % 2 ? stone : "#b07856")
      }
      continue
    }
    // Friulian blue and gold wall hanging with an embroidered spread eagle.
    cloth([2, y + 1.03, 5.86], [4.14, y + 2.76, 5.91], "#224676")
    rail([1.87, y + 2.78, 5.86], [4.27, y + 2.78, 5.86], 0.042, oak, "legno")
    const gold = "#ffca4b"
    cloth([2.96, y + 1.42, 5.81], [3.16, y + 2.21, 5.86], gold)
    cloth([3.06, y + 2.13, 5.8], [3.32, y + 2.26, 5.86], gold)
    for (const side of [-1, 1])
      for (let i = 0; i < 6; i++) {
        const d = 3.06 + side * (0.15 + 0.107 * i)
        cloth([d - 0.053, y + 1.82 + i * 0.028, 5.815], [d + 0.053, y + 2.04 + i * 0.096, 5.86], gold)
      }
  }
  const panes = glass.build(
    new THREE.BoxGeometry(),
    new THREE.MeshStandardMaterial({ name: "vetro", color: "#638c9c", roughness: 0.14, metalness: 0.6 })
  )
  const slats = shutters.build(new THREE.BoxGeometry(), new THREE.MeshLambertMaterial({ name: "legno" }), true)
  slats.userData.leaves = leaves
  slats.userData.parts = 9
  root.add(panes, slats)
}
