/** Cut limestone around the cathedral and terracotta courses at the fair.
 * Everything in the training lane stays below the painted cues at 25 mm. */
import * as THREE from "three"
import { SQUARE } from "../../shared/maps/sagre.ts"
import { WALL } from "../../shared/maps/venzone.ts"
import { boxAt, quad, rng, type V } from "./geo.ts"
import type { SceneryKit } from "./scenery.ts"

export function inlays({ B, C, map }: SceneryKit) {
  const fair = map.id === "sagre"
  const r = rng(668)
  const calcite = C("#ded6c6"),
    brick = C("#b86641"),
    slate = C("#625950")
  const course = (x: number, z: number, alongX: boolean, length: number, width: number, pitch: number, tint: THREE.Color) => {
    const n = Math.round(length / pitch)
    for (let i = 0; i < n; i++) {
      const centre = (length * (i + 0.5)) / n
      const w = (alongX ? length / n : width) / 2 - 0.005,
        d = (alongX ? width : length / n) / 2 - 0.005
      const u = x + (alongX ? centre : 0),
        v = z + (alongX ? 0 : centre)
      const colour = tint.clone().multiplyScalar(0.69 + r() * 0.33)
      const ring = (inset: number, y: number): [V, V, V, V] => [
        [u - w + inset, y, v - d + inset],
        [u - w + inset, y, v + d - inset],
        [u + w - inset, y, v + d - inset],
        [u + w - inset, y, v - d + inset]
      ]
      const base = ring(0, -0.013),
        top = ring(0.012, (fair ? 0.018 : 0.029) + r() * 0.003)
      B.add("pietraChiara", quad(...top), colour)
      for (let j = 0; j < 4; j++) {
        const next = (j + 1) % 4
        B.add("pietraChiara", quad(base[j], base[next], top[next], top[j]), colour)
      }
    }
  }
  const drain = (x: number, z: number) => {
    const part = (a: number, b: number, w: number, d: number, h: number, tone: string) => {
      B.add("ferro", boxAt([x + a - w / 2, -0.01, z + b - d / 2], [x + a + w / 2, h, z + b + d / 2]), C(tone))
    }
    part(0, 0, 0.53, 0.53, 0.014, "#161512")
    for (const side of [-0.241, 0.241]) part(side, 0, 0.046, 0.53, 0.019, "#57483c")
    for (let i = -5; i <= 5; i++) part(0, i * 0.05, 0.43, 0.026, 0.021, "#736356")
  }
  const medallion = (x: number, z: number, radius: number) => {
    for (let i = 0; i < 64; i++) {
      const p = (j: number, d: number): V => [x + Math.sin((j * Math.PI) / 32) * d, 0.018, z + Math.cos((j * Math.PI) / 32) * d]
      const radii = [radius - 0.43, radius - 0.32, radius, radius + 0.12]
      for (let k = 1; k < radii.length; k++) {
        const a = radii[k - 1],
          b = radii[k] - 0.009
        const hue = k === 2 ? (i % 2 ? (fair ? brick : slate) : calcite) : slate
        B.add("pietraChiara", quad(p(i, a), p(i, b), p(i + 0.98, b), p(i + 0.98, a)), hue)
      }
    }
  }
  if (fair) {
    const from = map.bounds.minX + 6
    for (const sign of [-1, 1]) {
      const z = 4.58 * sign
      course(from, z, true, SQUARE.minX - from, 0.32, 0.94, calcite)
      course(from, z + 0.27 * sign, true, SQUARE.minX - from, 0.21, 0.38, brick)
      for (let x = from + 9; x < SQUARE.minX; x += 18) drain(x, 4.1 * sign)
      course(SQUARE.minX, sign * 22, true, 58, 0.42, 0.71, brick)
      course(SQUARE.minX, sign * 21.66, true, 58, 0.21, 0.88, calcite)
    }
    course(SQUARE.minX, -21.5, false, 43, 0.26, 0.56, calcite)
    medallion(SQUARE.maxX - 12, 0, 6.85)
  } else {
    for (const sign of [-1, 1]) {
      const start = sign === 1 ? 12 : -WALL.inZ
      for (const side of [-1, 1]) {
        course(side * 3, start, false, WALL.inZ - 12, 0.39, 1.22, calcite)
        course(side * 2.7, start, false, WALL.inZ - 12, 0.18, 0.51, slate)
        course(side === 1 ? 3.2 : -WALL.inX, sign * 12, true, WALL.inX - 3.2, 0.37, 1.12, calcite)
        for (let z = 18; z < 94; z += 15) drain(side * 2.29, sign * z)
      }
      course(3.21, -42 + sign * 3.4, true, 16, 0.22, 0.85, calcite)
    }
    medallion(-4.5, 0, 3.54)
    medallion(17.5, -42, 2.77)
  }
}
