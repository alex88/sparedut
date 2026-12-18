import * as THREE from "three"
import type { Interior } from "../../shared/interior.ts"
import type { V } from "./geo.ts"
import type { K } from "./scenery.ts"

type Fittings = {
  box: (mat: K, colour: string, a: V, b: V) => void
  rail: (a: V, b: V, radius: number, colour?: string, mat?: K) => void
  put: (mat: K, colour: string, g: THREE.BufferGeometry) => void
  at: (d: number, h: number, u: number) => V
}

const brass = "#d49a46",
  coal = "#302e2c",
  pine = "#bf8958",
  oak = "#684432",
  cream = "#f4e4bc",
  copper = "#ac522a"

/** Local coordinates follow the wall, even when the staircase is mirrored.
 * The caller switches the active batch before drawing each breakable item. */
export function workroom(
  use: Interior["use"],
  y: number,
  accent: string,
  { box, rail, put, at }: Fittings
): { table(): void; wall(): void; shelf?(h: number): void } | null {
  function block(x: number, h: number, z: number, w: number, t: number, d: number, c = oak, mat: K = "legno") {
    box(mat, c, [x - w / 2, y + h, z - d / 2], [x + w / 2, y + h + t, z + d / 2])
  }
  function rod(a: V, b: V, r: number, c = brass, m: K = "ferro") {
    rail([a[0], y + a[1], a[2]], [b[0], y + b[1], b[2]], r, c, m)
  }
  function disc(x: number, h: number, r: number, c: string, z = 5.64) {
    rod([x, h, z + 0.052], [x, h, z], r, c)
  }
  function panel(tint: string) {
    block(3, 0.81, 5.86, 4.12, 2.1, 0.19, oak)
    block(3, 0.89, 5.745, 3.98, 1.94, 0.04, brass, "ferro")
    block(3, 0.93, 5.708, 3.9, 1.86, 0.04, tint, "stoffa")
  }
  function chart() {
    panel(cream)
    for (let i = 0; i < 15; i++) block(1.25 + i * 0.25, 1.03, 5.683, 0.009, 1.65, 0.008, "#908673", "stoffa")
    for (let i = 0; i < 7; i++) block(3, 1.12 + i * 0.24, 5.677, 3.63, 0.009, 0.009, "#908673", "stoffa")
    for (let j = 0; j < 4; j++) {
      const point = (i: number): V => [
        1.23 + i * 0.217,
        1.33 + 0.31 * j + 0.13 * Math.cos(i * 0.75 + j + y) + 0.09 * Math.sin(i * 1.6),
        5.66
      ]
      for (let i = 0; i < 16; i++) rod(point(i), point(i + 1), 0.019, j === 2 ? "#ab4131" : accent, "stoffa")
    }
    for (const x of [1.73, 2.67, 4.27]) disc(x, 1.69 + 0.25 * Math.sin(x * 5), 0.059, "#bb4328", 5.61)
  }
  function lantern(x: number, h: number, z: number) {
    for (const dy of [0, 0.28]) rod([x, h + dy, z], [x, h + dy + 0.047, z], 0.105, brass)
    rod([x, h + 0.04, z], [x, h + 0.28, z], 0.065, "#ffce70", "luce")
    for (const s of [-1, 1]) {
      rod([x + s * 0.083, h + 0.04, z], [x + s * 0.083, h + 0.31, z], 0.012, coal)
      rod([x + s * 0.083, h + 0.31, z], [x, h + 0.42, z], 0.011, coal)
    }
  }
  function ore(x: number, h: number, z: number, i: number) {
    const tint = ["#5b756f", "#938575", "#876548", "#cdd3c8", "#636573"][(i + (y ? 2 : 0)) % 5]
    put(
      "pietra",
      tint,
      new THREE.DodecahedronGeometry(0.125)
        .scale(1, 0.83, 1.14)
        .rotateY(i)
        .translate(...at(x, y + h + 0.1, z))
    )
    for (let j = -1; j <= 1; j++) {
      put(
        "ferro",
        j === 0 ? tint : cream,
        new THREE.ConeGeometry(0.045, 0.15 + (i % 3) * 0.035, 5).rotateZ(0.41 * j).translate(...at(x + j * 0.052, y + h + 0.208, z))
      )
    }
  }
  function shelf(h: number) {
    for (let i = 0; i < 6; i++) {
      const x = 1.94 + 0.418 * i + (i >= 3 ? 0.04 : 0)
      if (use === "minerals") ore(x, h, -5.68, i)
      else if (use === "lampHouse") {
        rod([x, h, -5.68], [x, h + 0.25, -5.68], 0.109, i % 2 ? coal : copper)
        rod([x, h + 0.25, -5.68], [x, h + 0.28, -5.68], 0.116, brass)
      } else {
        const c = i % 2 ? accent : pine
        block(x, h, -5.68, 0.342, 0.305, 0.317, c)
        block(x, h + 0.12, -5.512, 0.166, 0.074, 0.021, cream, "stoffa")
      }
    }
  }
  switch (use) {
    case "survey":
      return {
        shelf,
        wall: chart,
        table() {
          block(2.42, 0.858, 3.1, 1.8, 0.02, 0.78, cream, "stoffa")
          for (let i = 0; i < 5; i++) rod([1.62, 0.89, 2.81 + i * 0.13], [2.53, 0.89, 2.81 + i * 0.12], 0.009, accent, "stoffa")
          for (const dx of [-0.22, 0, 0.22])
            rod([2.94 + dx, 0.89, 3.03 + (dx ? 0.16 : -0.18)], [2.94, 1.36, 3.04], 0.029, pine, "legno")
          rod([2.94, 1.32, 3.04], [2.94, 1.4, 3.04], 0.155)
          rod([2.94, 1.41, 3.04], [2.94, 1.56, 3.04], 0.047, coal)
          rod([2.68, 1.54, 3.04], [3.23, 1.54, 3.04], 0.073)
          rod([3.21, 1.54, 3.04], [3.25, 1.54, 3.04], 0.09, coal)
        }
      }
    case "lampHouse":
      return {
        shelf,
        wall() {
          panel("#473632")
          for (let i = 0; i < 5; i++) {
            const x = 1.49 + i * 0.75
            rod([x, 2.43, 5.67], [x, 2.43, 5.4], 0.035)
            rod([x, 2.43, 5.48], [x, 2.08, 5.48], 0.012, coal)
            lantern(x, 1.66, 5.48)
            block(x, 1.24, 5.66, 0.35, 0.15, 0.04, cream, "stoffa")
            for (let j = 0; j <= i; j++) block(x - 0.114 + j * 0.051, 1.26, 5.63, 0.023, 0.1, 0.014, coal, "ferro")
          }
        },
        table() {
          for (const x of [1.64, 2.38, 3.16]) lantern(x, 0.855, 3.19)
          rod([1.65, 0.91, 2.78], [2.69, 0.91, 2.78], 0.042, pine, "legno")
          block(1.8, 0.864, 2.78, 0.13, 0.115, 0.39, coal, "ferro")
        }
      }
    case "minerals":
      return {
        shelf,
        wall() {
          panel("#3d5153")
          for (let i = 0; i < 3; i++) {
            const h = 1.04 + i * 0.55
            block(3, h, 5.49, 3.87, 0.064, 0.43, pine)
            for (let j = 0; j < 8; j++) {
              const x = 1.43 + j * 0.45
              ore(x, h + 0.064, 5.5, i + j)
              block(x, h - 0.043, 5.252, 0.24, 0.084, 0.027, cream, "stoffa")
            }
          }
        },
        table() {
          for (let i = 0; i < 5; i++) ore(1.68 + 0.415 * i, 0.857, 3.09, i)
        }
      }
    case "hearth":
      return {
        wall() {
          block(3, 0.03, 5.72, 2.2, 1.4, 0.51, coal, "pietra")
          block(3, 0.28, 5.45, 1.52, 0.88, 0.04, "#160d08", "stoffa")
          block(3, 1.39, 5.64, 2.48, 0.15, 0.66, pine)
          block(3, 1.54, 5.76, 1.24, 1.58, 0.46, "#dcc79f", "intonaco")
          for (let i = 0; i < 7; i++)
            rod([2.45 + i * 0.18, 0.36, 5.38], [2.45 + i * 0.18, 0.65 + 0.21 * Math.sin(i * 3.54), 5.41], 0.075, "#db612c", "luce")
          for (const x of [1.5, 4.5]) {
            disc(x, 1.85, 0.29, copper, 5.7)
            rod([x, 2.08, 5.73], [x, 2.54, 5.73], 0.039, coal)
          }
        },
        table() {
          for (const x of [1.75, 2.49, 3.23]) {
            rod([x, 0.858, 3.14], [x, 0.902, 3.14], 0.239, cream, "stoffa")
            rod([x, 0.906, 3.14], [x, 0.948, 3.14], 0.169, "#f6b74e", "stoffa")
            rod([x, 0.858, 2.75], [x, 1.016, 2.75], 0.096, copper)
          }
        }
      }
    default:
      return null
  }
}
