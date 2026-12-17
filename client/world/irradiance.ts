/** Coarse, static light transport through the actual walls, terraces and roof slabs.
 * One voxel per metre. The same field can light both architecture and moving objects. */
import * as THREE from "three"
import type { MapDef } from "../../shared/map.ts"
import { CASONS, CASON_TOP } from "../../shared/maps/maran.ts"

export function irradianceGrid(map: MapDef, sun: THREE.Vector3) {
  const b = map.bounds
  const origin = new THREE.Vector3(b.minX - 4, -2, b.minZ - 4)
  const width = Math.ceil(b.maxX - b.minX) + 8
  const depth = Math.ceil(b.maxZ - b.minZ) + 8
  const levels = 34
  const plane = width * depth,
    count = levels * plane
  const solid = new Uint8Array(count)
  const fill = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) => {
    const start = Math.max(0, Math.round(x0 - origin.x))
    const end = Math.min(width, Math.max(start + 1, Math.round(x1 - origin.x)))
    const north = Math.max(0, Math.round(z0 - origin.z))
    const south = Math.min(depth, Math.max(north + 1, Math.round(z1 - origin.z)))
    const bottom = Math.max(0, Math.floor(y0 - origin.y))
    const top = Math.min(levels, Math.ceil(y1 - origin.y))
    if (end <= start || south <= north) return
    for (let y = bottom; y < top; y++)
      for (let z = north; z < south; z++) {
        const i = y * plane + z * width
        solid.fill(1, i + start, i + end)
      }
  }
  for (const { min, max, mat, look } of map.blocks) {
    if (mat === "invisibile" || max[1] - min[1] < 0.28 || look === "parapetto") continue
    fill(...min, ...max)
  }
  if (map.id === "maran") for (const c of CASONS) fill(c.minX, 0, c.minZ, c.maxX, CASON_TOP, c.maxZ)
  for (const w of map.wedges) {
    for (let z = w.z0; z < w.z1; z++) {
      const h = w.y0 + ((w.y1 - w.y0) * (z + 0.5 - w.z0)) / (w.z1 - w.z0)
      fill(w.x0, h - 0.6, z, w.x1, h, z + 1)
    }
  }
  // Rasterize the direction to the sun one slice at a time. The reach
  // from one level to the next depends on the sun elevation.
  const sky = new Uint8Array(count)
  const sunlit = new Uint8Array(count)
  const data = new Uint8Array(count * 4)
  const dx = sun.x / sun.y,
    dz = sun.z / sun.y
  for (let y = levels - 1; y >= 0; y--) {
    const sx = Math.round((y + 1) * dx) - Math.round(y * dx)
    const sz = Math.round((y + 1) * dz) - Math.round(y * dz)
    for (let z = 0; z < depth; z++)
      for (let x = 0; x < width; x++) {
        const i = y * plane + z * width + x
        if (solid[i]) continue
        const up = i + plane
        if (y === levels - 1 || !x || !z || x === width - 1 || z === depth - 1) sky[i] = 255
        else sky[i] = Math.round((sky[up] * 4 + sky[up - 1] + sky[up + 1] + sky[up - width] + sky[up + width]) / 8)
        sunlit[i] = y === levels - 1 || x + sx < 0 || x + sx >= width || z + sz < 0 || z + sz >= depth ? 255 : sunlit[up + sx + width * sz]
      }
  }

  // A lit face becomes a secondary source. Diffuse through air only, so
  // light can come around a doorway but cannot pass through a solid wall.
  let bounce = new Uint8Array(count),
    next = new Uint8Array(count)
  for (let i = plane + width; i < count - plane - width; i++) {
    if (solid[i]) continue
    const sides = solid[i - 1] + solid[i + 1] + solid[i - width] + solid[i + width]
    const contact = (sides + solid[i + plane] + solid[i - plane]) / 6
    data[i * 4] = sky[i]
    data[i * 4 + 2] = Math.round(255 * Math.max(0.1, 1 - contact))
    bounce[i] = Math.min(255, sunlit[i] * (sides * 0.74 + solid[i - plane] * 0.56))
  }
  for (let step = 0; step < 4; step++) {
    for (let i = plane + width; i < count - plane - width; i++) {
      if (solid[i]) continue
      const sum = bounce[i - 1] + bounce[i + 1] + bounce[i - width] + bounce[i + width] + bounce[i + plane] + bounce[i - plane]
      next[i] = Math.max(bounce[i], Math.round(sum * 0.15))
    }
    const swap = bounce
    bounce = next
    next = swap
  }
  for (let i = 0; i < count; i++) data[4 * i + 1] = bounce[i]
  // Smooth sky visibility laterally to soften the metre grid along edges.
  for (let i = plane + width; i < count - plane - width; i++) {
    if (solid[i]) continue
    data[i * 4] = Math.round((sky[i] * 4 + sky[i - 1] + sky[i + 1] + sky[i - width] + sky[i + width]) / 8)
  }
  // Store X,Z,Y in that order so all horizontal runs are contiguous.
  return { data, origin, width, depth, levels }
}

export function lightVolume(grid: ReturnType<typeof irradianceGrid>) {
  const texture = new THREE.Data3DTexture(grid.data, grid.width, grid.depth, grid.levels)
  texture.magFilter = texture.minFilter = THREE.LinearFilter
  texture.needsUpdate = true
  return texture
}

/** Trilinear sky access and bounced sunlight for the separate weapon camera.
 * The point is in world metres. Outside the bake use the unobstructed sky. */
export function sampleLight(grid: ReturnType<typeof irradianceGrid>, point: THREE.Vector3, result: THREE.Vector2) {
  const { origin, width, depth, levels, data } = grid
  const x = point.x - origin.x - 0.5,
    y = point.y - origin.y - 0.5,
    z = point.z - origin.z - 0.5
  const ix = Math.floor(x),
    iy = Math.floor(y),
    iz = Math.floor(z)
  if (ix < 0 || iy < 0 || iz < 0 || ix + 1 >= width || iy + 1 >= levels || iz + 1 >= depth) return result.set(1, 0)
  result.set(0, 0)
  for (let i = 0; i < 8; i++) {
    const dx = i & 1,
      dy = (i >> 1) & 1,
      dz = (i >> 2) & 1
    const weight = ((1 - Math.abs(x - ix - dx)) * (1 - Math.abs(y - iy - dy)) * (1 - Math.abs(z - iz - dz))) / 255
    const index = 4 * (ix + dx + width * (iz + dz + depth * (iy + dy)))
    result.x += data[index] * weight
    result.y += data[index + 1] * weight
  }
  return result
}
