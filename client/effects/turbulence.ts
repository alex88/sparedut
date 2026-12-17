import * as THREE from "three"
import { rng } from "../models/kit.ts"

/** One seamless volume shared by all the effects. R holds four octaves
 * of value noise, G is distance to the nearest cell centre and BA
 * supplies two independent low frequencies for bending the flow. */
let field: THREE.Data3DTexture | undefined
export function turbulence() {
  if (field) return field
  const n = 64,
    size = n ** 3
  const pixels = new Uint8Array(4 * size)
  const random = rng(7621)
  const noise = new Float32Array(size)
  const wrap = (i: number) => i & (n - 1)
  function octave(cells: number, weight: number) {
    const grid = Float32Array.from({ length: cells ** 3 }, random)
    const mask = cells - 1
    const index = (x: number, y: number, z: number) => (x & mask) + cells * ((y & mask) + cells * (z & mask))
    const smooth = (f: number) => f * f * (3 - 2 * f)
    let i = 0
    for (let z = 0; z < n; z++) {
      const w = (z * cells) / n,
        k = Math.floor(w),
        tz = smooth(w - k)
      for (let y = 0; y < n; y++) {
        const v = (y * cells) / n,
          j = Math.floor(v),
          ty = smooth(v - j)
        for (let x = 0; x < n; x++) {
          const u = (x * cells) / n,
            l = Math.floor(u),
            tx = smooth(u - l)
          const a = grid[index(l, j, k)] * (1 - tx) + grid[index(l + 1, j, k)] * tx
          const b = grid[index(l, j + 1, k)] * (1 - tx) + grid[index(l + 1, j + 1, k)] * tx
          const c = grid[index(l, j, k + 1)] * (1 - tx) + grid[index(l + 1, j, k + 1)] * tx
          const d = grid[index(l, j + 1, k + 1)] * (1 - tx) + grid[index(l + 1, j + 1, k + 1)] * tx
          noise[i++] += weight * ((a * (1 - ty) + b * ty) * (1 - tz) + (c * (1 - ty) + d * ty) * tz)
        }
      }
    }
  }
  for (const channel of [0, 2, 3]) {
    noise.fill(0)
    if (channel === 0) {
      octave(8, 0.53)
      octave(16, 0.27)
      octave(32, 0.14)
      octave(64, 0.06)
    } else octave(4, 1)
    for (let i = 0; i < size; i++) pixels[4 * i + channel] = Math.round(255 * noise[i])
  }

  // Scatter the cells into the toroidal grid once instead of searching
  // neighbours at every sample of every ray.
  noise.fill(64)
  for (let k = 0; k < n; k += 8)
    for (let j = 0; j < n; j += 8)
      for (let i = 0; i < n; i += 8) {
        const a = i + random() * 8,
          b = j + random() * 8,
          c = k + random() * 8
        for (let z = Math.floor(c) - 7; z <= c + 8; z++) {
          for (let y = Math.floor(b) - 7; y <= b + 8; y++) {
            const dyz = (z - c) ** 2 + (y - b) ** 2
            if (dyz >= 64) continue
            const base = n * (wrap(y) + n * wrap(z))
            for (let x = Math.floor(a) - 7; x <= a + 8; x++) {
              const id = base + wrap(x)
              noise[id] = Math.min(noise[id], dyz + (x - a) ** 2)
            }
          }
        }
      }
  for (let i = 0; i < size; i++) pixels[4 * i + 1] = Math.round(255 * (1 - Math.sqrt(noise[i]) / 8))
  field = new THREE.Data3DTexture(pixels, n, n, n)
  field.wrapS = field.wrapT = field.wrapR = THREE.RepeatWrapping
  field.magFilter = field.minFilter = THREE.LinearFilter
  field.needsUpdate = true
  return field
}
