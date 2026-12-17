import * as THREE from "three"
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js"
import type { Block } from "../../shared/map.ts"
import type { Batch, V } from "./geo.ts"
import type { K } from "./scenery.ts"

// Deform by position so that the duplicated vertices at the hard edges
// stay welded. Use the same stone for exposed corners and fallen rubble.
export function brokenStone(w: number, h: number, d: number, seed: number) {
  const g = new RoundedBoxGeometry(w, h, d, 1, Math.min(w, h, d) * 0.21)
  const p = g.attributes.position
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      y = p.getY(i),
      z = p.getZ(i)
    p.setXYZ(
      i,
      x + w * 0.044 * Math.sin(5.3 * y + 4 * z + seed),
      y + h * 0.095 * Math.cos(4 * x - 6 * z + seed),
      z + d * 0.047 * Math.cos(5 * y - 3 * x - seed)
    )
  }
  g.computeVertexNormals()
  return g
}

/** A broken top course and exposed headers on the ends of a ruined wall. */
export function ruins(B: Batch<K>, b: Block, random: () => number) {
  const [x0, y0, z0] = b.min,
    [x1, y1, z1] = b.max
  const across = x1 - x0 > z1 - z0
  const len = across ? x1 - x0 : z1 - z0,
    thick = Math.min(x1 - x0, z1 - z0)
  const place = (a: number, y: number): V => (across ? [x0 + a, y, z0 + thick / 2] : [x0 + thick / 2, y, z0 + a])
  const stone = (a: number, y: number, w: number, h: number, d: number) => {
    const g = brokenStone(w, h, d, random() * 7)
    if (!across) g.rotateY(Math.PI / 2)
    B.add("pietra", g.translate(...place(a, y)), new THREE.Color("#baa994").multiplyScalar(0.64 + 0.55 * random()))
  }
  let u = 0
  while (u < len - 0.04) {
    const w = Math.min(len - u, 0.29 + 0.63 * random())
    const h = 0.14 + random() * 0.29
    stone(u + w * 0.5, y1 + 0.15 * h, w, h, thick + 0.08)
    if (random() > 0.56) stone(u + w * 0.5, y1 + 0.72 * h, w * 0.8, 0.18, thick * 0.84)
    u += w
  }
  for (const s of [-1, 1]) {
    for (let i = 0; i < Math.floor((y1 - y0) / 0.355); i++) {
      const l = 0.4 + random() * 0.4
      stone((s < 0 ? 0 : len) - s * (l * 0.5 - 0.028), y0 + 0.174 + i * 0.355, l, 0.34, thick + 0.125)
    }
  }
}

/** Fold the fabric around a packed centre, pinching the tied ends. UVs
 * stay attached to each sack as the courses are staggered and tilted. */
export function sandbags(B: Batch<K>, b: Block, random: () => number) {
  const [x0, y0, z0] = b.min,
    [x1, y1, z1] = b.max
  const rows = Math.max(1, Math.round((z1 - z0) / 0.79))
  const layers = Math.max(1, Math.round((y1 - y0) / 0.25))
  const width = (z1 - z0) / rows,
    height = (y1 - y0) / layers
  const count = Math.ceil((x1 - x0) / 0.92)
  const unit = (x1 - x0) / count
  for (let row = 0; row < rows; row++)
    for (let layer = 0; layer < layers; layer++) {
      const shift = ((layer + row) % 2) * 0.5
      for (let i = 0; i < count + shift; i++) {
        const start = Math.max(0, i - shift),
          end = Math.min(count, i + 1 - shift)
        const length = (end - start) * unit
        const g = new RoundedBoxGeometry(length, height, width, 1, height * 0.43)
        const p = g.attributes.position
        for (let j = 0; j < p.count; j++) {
          const x = p.getX(j),
            y = p.getY(j),
            z = p.getZ(j)
          const u = (x * 2) / length,
            v = (z * 2) / width
          p.setXYZ(
            j,
            x * 1.022,
            y * (1.15 - 0.46 * u * u - 0.22 * v * v) + 0.018 * Math.cos(v * 5 + u * 3),
            z * (1.04 - 0.105 * u * u + 0.035 * Math.sin(u * 11))
          )
        }
        g.computeVertexNormals()
        g.rotateY((random() - 0.5) * 0.084).rotateZ((random() - 0.5) * 0.074)
        g.translate(x0 + (unit * (start + end)) / 2, y0 + height * (layer + 0.5), z0 + width * (row + 0.5))
        B.add("sacs", g, new THREE.Color("#bcad8d").multiplyScalar(0.59 + random() * 0.44), true)
      }
    }
}
