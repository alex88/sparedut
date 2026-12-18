import * as THREE from "three"
import { archPoints, boxAt, cylBetween, faceMatrix, quad, type V } from "./geo.ts"
import { lanterns } from "./time.ts"
import type { K, SceneryKit } from "./scenery.ts"

type Stonework = Pick<SceneryKit, "B" | "C">
const pale = "#e2d4bb",
  iron = "#423932",
  bronze = "#bd8c53"

/** Local coordinates follow the wall, with positive depth toward the street.
 * Everything ends up in the same static material batches as the structure. */
export function elevation({ B, C }: Stonework, origin: V, normal: V, depthScale = 1) {
  const basis = faceMatrix(normal, origin).scale(new THREE.Vector3(1, 1, depthScale))
  const add = (mat: K, g: THREE.BufferGeometry, color: string) => B.add(mat, g.applyMatrix4(basis), C(color))
  const block = (mat: K, color: string, x: number, y: number, z: number, w: number, h: number, d: number) =>
    add(mat, boxAt([x - w / 2, y - h / 2, z - d / 2], [x + w / 2, y + h / 2, z + d / 2]), color)
  const rod = (a: V, b: V, r: number, mat: K = "ferro", color = iron, n = 7) => add(mat, cylBetween(a, b, r, r, n), color)
  const ring = (x: number, y: number, z: number, r: number, t: number, mat: K = "pietraChiara", color = pale) =>
    add(mat, new THREE.TorusGeometry(r, t, 6, Math.max(14, Math.ceil(r * 22))).translate(x, y, z), color)

  // Each voussoir has its own front, soffit and two returns. The gaps
  // reveal the continuous arch behind, including at the springing line.
  function arch(x: number, y: number, z: number, r: number, width: number, point = 0, n = 10) {
    const inner = archPoints(r, point, n)
    const outer = archPoints(r + width, (point * (r + width)) / r, n)
    for (let i = 1; i < inner.length; i++) {
      const leap = i === n || i === n + 1
      const depth = z + (leap ? 0.085 : 0.018 * (i % 3))
      const face = (row: number[][], t: number, d: number): V => [x + row[i - 1][0] * (1 - t) + row[i][0] * t, y + row[i - 1][1] * (1 - t) + row[i][1] * t, d]
      const a = face(inner, 0.018, depth),
        b = face(inner, 0.982, depth),
        c = face(outer, 0.982, depth),
        d = face(outer, 0.018, depth)
      const tint = leap ? "#f2dfbe" : [pale, "#bcae99", "#d1c3ae", "#caba9c"][i % 4]
      const e = face(inner, 0.018, z - 0.15),
        f = face(inner, 0.982, z - 0.15)
      add("pietraChiara", quad(a, b, c, d), tint)
      add("pietraChiara", quad(e, f, b, a), "#a79680")
      add("pietraChiara", quad(e, a, d, face(outer, 0.018, z - 0.15)), tint)
      add("pietraChiara", quad(b, f, face(outer, 0.982, z - 0.15), c), tint)
    }
  }
  function column(x: number, y: number, z: number, h: number, r: number) {
    add("pietraChiara", cylBetween([x, y, z], [x, y + h, z], r, r * 0.84, 12), pale)
    for (const k of [0, h]) {
      const s = k === 0 ? 1 : -1
      for (const [u, w] of [
        [0.28, 1.66],
        [0.82, 1.42],
        [1.35, 1.14],
        [1.84, 1.28]
      ]) {
        add("pietraChiara", new THREE.CylinderGeometry(w * r, w * r, 0.5 * r, 12).translate(x, y + k + s * u * r, z), u === 0.82 ? "#af9f8c" : pale)
      }
    }
  }
  function rose(x: number, y: number, z: number, r: number) {
    // A pierced wheel over the painted glass, with scalloped outer lights.
    for (const [s, t, c] of [
      [1, 0.057, pale],
      [1.07, 0.024, "#998772"],
      [1.13, 0.052, pale],
      [0.22, 0.026, pale]
    ] as const)
      ring(x, y, z, s * r, t * r, "pietraChiara", c)
    const p = (a: number, s: number): V => [x + Math.sin(a) * s * r, y + Math.cos(a) * s * r, z + 0.025]
    for (let i = 0; i < 16; i++) {
      const a = (i * Math.PI) / 8
      rod(p(a, 0.22), p(a, 0.97), r * 0.021, "pietraChiara", pale)
      rod(p(a, 0.28), p(a, 0.34), r * 0.042, "pietraChiara", pale)
      const [u, v] = p(a + Math.PI / 16, 0.807)
      ring(u, v, z, 0.144 * r, r * 0.019)
      const [dx, dy] = p(a + Math.PI / 16, 0.535)
      add(
        "pietraChiara",
        new THREE.TorusGeometry(0.098 * r, 0.014 * r, 4, 14)
          .scale(0.92, 1.78, 1)
          .rotateZ(-a - Math.PI / 16)
          .translate(dx, dy, z),
        pale
      )
    }
    ring(x, y, z, 0.135 * r, 0.032 * r, "ferro", bronze)
  }
  function lantern(x: number, y: number, offset = 0.06) {
    const z = offset + 0.45
    lanterns(B).push(new THREE.Vector3(x, y, z + .14).applyMatrix4(basis))
    block("ferro", iron, x, y + 0.31, offset, 0.14, 0.51, 0.11)
    rod([x, y + 0.56, offset], [x, y + 0.56, z], 0.032)
    rod([x, y + 0.24, offset], [x, y + 0.56, z], 0.024)
    rod([x, y + 0.32, z], [x, y + 0.56, z], 0.029)
    add("ferro", new THREE.CylinderGeometry(0.036, 0.265, 0.17, 6).translate(x, y + 0.27, z), iron)
    add("luce", new THREE.CylinderGeometry(0.161, 0.119, 0.37, 6).translate(x, y, z), "#ffd892")
    add("ferro", new THREE.CylinderGeometry(0.181, 0.05, 0.13, 6).translate(x, y - 0.25, z), iron)
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3
      rod([x + 0.124 * Math.sin(a), y - 0.19, z + 0.124 * Math.cos(a)], [x + 0.168 * Math.sin(a), y + 0.19, z + 0.168 * Math.cos(a)], 0.016)
    }
  }
  function gate(x: number, y: number, z: number, w: number, h: number, color = "#75523c") {
    block("legno", "#30231b", x, y + h / 2, z - 0.04, w, h, 0.08)
    for (let i = 0; i < 10; i++) block("legno", color, x + ((i - 4.5) * w) / 10, y + h * 0.5, z + 0.02, w / 10 - 0.009, h - 0.03, 0.055)
    for (const side of [-1, 1]) {
      const mid = x + side * w * 0.25
      for (const t of [0.1, 0.43, 0.85]) {
        block("ferro", iron, mid, y + h * t, z + 0.076, w * 0.48, 0.082, 0.041)
        for (const a of [-0.19, 0, 0.19]) add("ferro", new THREE.IcosahedronGeometry(0.025).translate(mid + w * a, y + h * t, z + 0.1), bronze)
      }
      const lock = x + side * w * 0.065
      block("ferro", iron, lock, y + 1.1, z + 0.087, 0.14, 0.22, 0.07)
      ring(lock, y + 1, z + 0.137, 0.083, 0.016, "ferro", bronze)
    }
  }
  return { add, block, rod, ring, arch, column, rose, lantern, gate }
}
