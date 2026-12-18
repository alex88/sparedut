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
  function bottle(x: number, h: number, z: number, c: string) {
    rod([x, h, z], [x, h + 0.221, z], 0.081, c)
    rod([x, h + 0.2, z], [x, h + 0.312, z], 0.036, c)
    rod([x, h + 0.05, z], [x, h + 0.156, z], 0.084, cream, "stoffa")
    rod([x, h + 0.309, z], [x, h + 0.35, z], 0.039, pine, "legno")
  }
  function pumpkin(x: number, h: number, z: number, r: number, i: number) {
    const c = ["#b86519", "#ef8525", "#738343", "#dca442"][(i + (y ? 2 : 0)) % 4]
    for (let j = 0; j < 7; j++) {
      const a = (j * Math.PI * 2) / 7
      put(
        "stoffa",
        c,
        new THREE.SphereGeometry(r * 0.734, 7, 5)
          .scale(0.86, 1, 0.86)
          .translate(...at(x + r * 0.51 * Math.cos(a), y + h + r * 0.73, z + r * 0.51 * Math.sin(a)))
      )
    }
    rod([x, h + r * 1.32, z], [x - 0.06, h + r * 1.81, z + 0.033], r * 0.126, "#61512b", "legno")
  }
  function candle(x: number, h: number, z: number, t: number) {
    rod([x, h, z], [x, h + 0.065, z], 0.118)
    rod([x, h + 0.065, z], [x, h + t, z], 0.058, cream, "stoffa")
    put("luce", "#ffc351", new THREE.OctahedronGeometry(0.044).scale(0.7, 1.84, 0.7).translate(...at(x, y + h + t + 0.07, z)))
  }
  function wheel(x: number, h: number, z: number, i: number) {
    rod([x, h, z], [x, h + 0.249, z], 0.314, i % 2 ? "#d28832" : "#e4ad43", "stoffa")
    rod([x, h + 0.083, z], [x, h + 0.142, z], 0.318, i % 2 ? accent : "#b33c26", "stoffa")
    rod([x, h + 0.248, z], [x, h + 0.255, z], 0.155, cream, "stoffa")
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
    case "apothecary":
      return {
        shelf(h) {
          for (let i = 0; i < 8; i++) bottle(1.91 + i * 0.31, h, -5.7, i % 3 === 0 ? copper : accent)
        },
        wall() {
          block(3, 2.58, 5.75, 4.2, 0.12, 0.19)
          for (let i = 0; i < 8; i++) {
            const x = 1.28 + i * 0.49,
              h = 2.04 + Math.sin(i * 3.6) * 0.16
            rod([x, 2.64, 5.63], [x, h, 5.54], 0.017, cream, "stoffa")
            for (let j = -2; j <= 2; j++) {
              rod([x, h + 0.14, 5.54], [x + j * 0.08, h - 0.4, 5.49], 0.032, "#688048", "stoffa")
              rod(
                [x + j * 0.08, h - 0.36, 5.49],
                [x + j * 0.094, h - 0.63 + Math.sin(j) * 0.08, 5.47],
                0.05,
                i % 3 ? "#9073ad" : "#efd097",
                "stoffa"
              )
            }
          }
        },
        table() {
          for (let i = 0; i < 5; i++) bottle(1.62 + i * 0.32, 0.858, 3.21 + 0.18 * Math.sin(i * 2), i % 2 ? copper : accent)
          rod([3.17, 0.858, 2.95], [3.17, 1.08, 2.95], 0.183, cream, "pietra")
          rod([3.17, 1.05, 2.95], [3.39, 1.35, 2.95], 0.051, pine, "legno")
        }
      }
    case "mason":
      return {
        shelf,
        wall() {
          panel("#474645")
          for (const x of [1.94, 4.06]) {
            block(x, 0.35, 5.56, 0.36, 1.19, 0.23, cream, "pietra")
            block(x, 1.47, 5.55, 0.54, 0.12, 0.29, pine, "pietra")
          }
          for (let i = 0; i < 11; i++) {
            const p = (j: number): V => [3 + 1.06 * Math.cos((j * Math.PI) / 11), 1.6 + 1.06 * Math.sin((j * Math.PI) / 11), 5.51]
            rod(p(i + 0.04), p(i + 0.96), i === 5 ? 0.235 : 0.177, i % 2 ? "#c9b394" : cream, "pietra")
          }
          disc(3, 1.63, 0.37, brass, 5.57)
          disc(3, 1.63, 0.27, accent, 5.51)
        },
        table() {
          block(2.06, 0.857, 3.11, 0.86, 0.26, 0.56, cream, "pietra")
          block(2.06, 1.117, 3.11, 0.69, 0.08, 0.42, "#c4b8a1", "pietra")
          for (let i = 0; i < 3; i++) rod([2.62, 0.886, 2.76 + i * 0.112], [3.12, 0.886, 2.76 + i * 0.115], 0.026, coal)
          rod([2.61, 0.94, 3.37], [3.42, 0.94, 3.37], 0.044, pine, "legno")
          block(3.21, 0.86, 3.37, 0.19, 0.16, 0.38)
        }
      }
    case "zucca":
      return {
        wall() {
          for (let i = 0; i < 2; i++) {
            const h = 1.01 + i * 0.86
            block(3, h, 5.63, 4.52, 0.095, 0.64)
            for (let j = 0; j < 6; j++) pumpkin(1.16 + j * 0.73, h + 0.095, 5.58, 0.22 + 0.051 * Math.sin(j * 3.58 + i), j + i)
          }
        },
        table() {
          pumpkin(1.83, 0.856, 3.11, 0.289, 1)
          pumpkin(2.56, 0.856, 3.31, 0.204, 2)
          pumpkin(3.14, 0.856, 2.95, 0.234, 0)
        }
      }
    case "candles":
      return {
        shelf,
        wall() {
          panel(accent)
          for (const s of [-1, 1]) {
            for (let i = 1; i < 5; i++) {
              const x = 3 + s * i * 0.398,
                h = 1.06 + 0.21 * i
              rod([x, 1.01, 5.49], [x, h, 5.49], 0.036)
              candle(x, h, 5.49, 0.32)
            }
          }
          block(3, 0.99, 5.52, 3.61, 0.074, 0.41, brass, "ferro")
          disc(3, 2.17, 0.436, brass, 5.61)
          disc(3, 2.17, 0.31, cream, 5.55)
        },
        table() {
          for (let i = 0; i < 6; i++) candle(1.71 + i * 0.32, 0.858, 3.12 + 0.17 * Math.sin(i * 5), 0.31 + 0.14 * Math.cos(i * 1.6))
        }
      }
    case "infirmary":
      return {
        shelf(h) {
          for (let i = 0; i < 8; i++) bottle(1.91 + i * 0.31, h, -5.7, i % 3 ? accent : copper)
        },
        wall() {
          panel("#e4d9b7")
          // The field hospital's staff and serpent, flanked by the medicine ledgers.
          rod([3, 1.14, 5.55], [3, 2.61, 5.55], 0.062, oak)
          const snake = (i: number): V => [3 + 0.25 * Math.sin(i * 0.65), 1.25 + i * 0.065, 5.55 - 0.13 * Math.cos(i * 0.65)]
          for (let i = 0; i < 19; i++) rod(snake(i), snake(i + 1), 0.048, accent)
          disc(2.84, 2.5, 0.092, accent, 5.36)
          for (const x of [1.73, 4.27]) {
            block(x, 1.3, 5.63, 0.67, 1.05, 0.043, cream, "stoffa")
            for (let j = 0; j < 9; j++) block(x, 1.39 + j * 0.1, 5.59, 0.48 - 0.09 * Math.sin(j), 0.02, 0.04, accent, "stoffa")
          }
        },
        table() {
          block(2.36, 0.857, 3.16, 1.68, 0.04, 0.77, "#dbe1cd", "ferro")
          for (let i = 0; i < 4; i++) {
            const x = 1.72 + i * 0.236
            rod([x, 0.999, 2.96], [x, 0.999, 3.34], 0.1, cream, "stoffa")
            rod([x, 0.999, 2.95], [x, 0.999, 2.96], 0.052, pine)
          }
          for (let i = 0; i < 3; i++) bottle(2.81 + i * 0.268, i === 2 ? 0.86 : 0.899, 3.13, i ? copper : accent)
        }
      }
    case "garrison":
      return {
        shelf,
        wall() {
          rod([0.93, 2.72, 5.67], [5.07, 2.72, 5.67], 0.044)
          for (let j = 0; j < 3; j++) {
            const x = 1.68 + j * 1.32
            block(x, 1.07, 5.63, 1.1, 1.65, 0.046, j === 1 ? accent : "#244855", "stoffa")
            for (const s of [-1, 1]) block(x + s * 0.46, 1.07, 5.591, 0.039, 1.64, 0.046, brass, "stoffa")
            for (let k = 0; k < 11; k++) block(x + 0.1 * (k - 5), 0.976, 5.62, 0.042, 0.098, 0.047, brass, "stoffa")
            disc(x, 1.9, 0.314, brass, 5.541)
            disc(x, 1.9, 0.208, coal, 5.48)
            for (const k of [-1, 1]) rod([x + k * 0.21, 1.66, 5.46], [x - k * 0.21, 2.14, 5.46], 0.024, cream)
          }
        },
        table() {
          for (const x of [1.93, 2.98]) {
            rod([x, 0.86, 3.13], [x, 1.33, 3.13], 0.302, accent, "legno")
            for (const h of [0.861, 1.27]) rod([x, h, 3.13], [x, h + 0.07, 3.13], 0.335)
            rod([x, 1.34, 3.13], [x, 1.35, 3.13], 0.29, cream, "stoffa")
            for (let j = 0; j < 16; j++) {
              const tie = (i: number): V => [
                x + Math.sin((i * Math.PI) / 8) * 0.322,
                i % 2 ? 1.31 : 0.887,
                3.13 + Math.cos((i * Math.PI) / 8) * 0.322
              ]
              rod(tie(j), tie(j + 1), 0.014, cream, "stoffa")
            }
          }
          for (const s of [-1, 1]) rod([1.66, 1.38, 3.13 + s * 0.11], [2.28, 1.382, 3.13 - s * 0.17], 0.021, pine, "legno")
        }
      }
    case "cheese":
      return {
        wall() {
          for (let j = 0; j < 3; j++) {
            const h = 0.68 + 0.71 * j
            block(3, h, 5.61, 4.59, 0.094, 0.711)
            for (let i = 0; i < 6; i++) {
              const x = 1.17 + i * 0.73
              wheel(x, h + 0.094, 5.56, i + j)
              if ((i + j) % 3 !== 1) wheel(x, h + 0.343, 5.56, i + j + 1)
            }
          }
        },
        table() {
          for (let j = 0; j < 2; j++) wheel(1.81, 0.855 + j * 0.249, 3.13, j)
          wheel(2.69, 0.855, 3.19, 3)
          rod([3.18, 0.856, 2.7], [3.18, 0.856, 3.06], 0.043, pine, "legno")
          block(3.18, 0.857, 3.277, 0.112, 0.036, 0.44, "#c0c3bc", "ferro")
        }
      }
    case "salumi":
      return {
        shelf,
        wall() {
          rod([0.93, 2.73, 5.56], [5.07, 2.73, 5.56], 0.061, oak, "legno")
          for (const x of [1.01, 4.99]) rod([x, 2.73, 5.56], [x, 2.73, 6], 0.036, coal)
          for (let j = 0; j < 9; j++) {
            const x = 1.267 + j * 0.428,
              h = 1.72 + 0.23 * Math.cos(j * 2.7)
            rod([x, h + 0.35, 5.55], [x, 2.75, 5.55], 0.018, cream, "stoffa")
            put(
              "stoffa",
              j % 2 ? "#9e462b" : "#803736",
              new THREE.SphereGeometry(0.138, 8, 7).scale(1, 3.34, 1).translate(...at(x, y + h, 5.55))
            )
            for (let i = -1; i <= 1; i++)
              rod([x, h + i * 0.217, 5.55], [x, h + i * 0.217 + 0.021, 5.55], i ? 0.13 : 0.142, cream, "stoffa")
          }
        },
        table() {
          block(2.43, 0.856, 3.11, 1.63, 0.068, 0.76, pine)
          rod([1.79, 1.066, 3.19], [2.538, 1.066, 3.19], 0.136, accent, "stoffa")
          for (let j = 0; j < 6; j++) {
            const x = 2.61 + j * 0.087
            rod([x, 0.937 + j * 0.013, 3.09], [x, 0.96 + j * 0.013, 3.09], 0.139, "#d17048", "stoffa")
          }
          bottle(3.37, 0.857, 3.37, "#414e36")
        }
      }
    case "bread":
      return {
        wall() {
          block(3, 0.03, 5.69, 2.66, 1.68, 0.574, "#a76a46", "mattoni")
          disc(3, 1.63, 1.243, "#c68859", 5.34)
          disc(3, 1.49, 0.79, "#442522", 5.28)
          block(3, 0.76, 5.26, 1.57, 0.79, 0.06, "#291710", "stoffa")
          for (let j = 0; j < 12; j++) {
            const x = 2.35 + 0.118 * j
            rod([x, 0.89, 5.17], [x, 1.37 + 0.24 * Math.cos(4 * j), 5.18], 0.064, j % 2 ? "#ffbb51" : "#d35423", "luce")
          }
          block(3, 0.726, 5.267, 2.72, 0.16, 0.454, cream, "pietra")
          for (const x of [1.24, 4.76]) {
            rod([x, 0.66, 5.62], [x, 2.52, 5.62], 0.043, pine, "legno")
            block(x, 1.756, 5.59, 0.453, 0.79, 0.075, pine)
          }
        },
        table() {
          for (let j = 0; j < 4; j++) {
            const x = 1.68 + j * 0.52
            put(
              "stoffa",
              j % 2 ? "#e69b4a" : "#c8792e",
              new THREE.SphereGeometry(0.209, 10, 7).scale(1, 0.77, 1.91).translate(...at(x, y + 1.013, 3.11))
            )
            for (let i = -1; i <= 1; i++)
              rod([x - 0.087, 1.153, 3.078 + 0.14 * i], [x + 0.084, 1.153, 3.134 + 0.14 * i], 0.018, cream, "stoffa")
          }
        }
      }
    case "wine":
      return {
        shelf(h) {
          for (let i = 0; i < 8; i++) bottle(1.91 + i * 0.31, h, -5.7, i % 3 === 0 ? copper : accent)
        },
        wall() {
          block(3, 0.461, 5.526, 4.574, 0.16, 0.611)
          for (let j = 0; j < 5; j++) {
            const x = 1.51 + (j % 3) * 1.49 + (j >= 3 ? 0.745 : 0),
              h = j >= 3 ? 2.267 : 1.168
            rod([x, h, 5.98], [x, h, 5.352], 0.636, oak, "legno")
            disc(x, h, 0.647, coal, 5.297)
            rod([x, h, 5.299], [x, h, 5.257], 0.563, pine, "legno")
            for (let k = -2; k <= 2; k++) {
              const dz = Math.sqrt(0.55 * 0.55 - k * k * 0.034)
              rod([x + k * 0.184, h - dz, 5.242], [x + k * 0.184, h + dz, 5.242], 0.012, oak, "legno")
            }
            rod([x, h - 0.31, 5.25], [x, h - 0.31, 5.053], 0.051)
            rod([x, h - 0.31, 5.05], [x, h - 0.425, 5.05], 0.038)
          }
        },
        table() {
          for (let j = 0; j < 3; j++) bottle(1.67 + j * 0.29, 0.858, 3.18 + j * 0.099, j % 2 ? accent : "#38513a")
          for (const x of [2.83, 3.24]) {
            rod([x, 0.86, 3.02], [x, 0.879, 3.02], 0.086)
            rod([x, 0.879, 3.02], [x, 1.01, 3.02], 0.022)
            rod([x, 1, 3.02], [x, 1.132, 3.02], 0.092)
          }
        }
      }
    default:
      return null
  }
}
