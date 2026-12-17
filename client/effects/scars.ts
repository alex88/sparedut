import * as THREE from "three"
import { canvasTexture } from "../models/kit.ts"
import { rng } from "../world/geo.ts"
import type { GroundTile } from "../world/ground.ts"
import type { P3, Quality } from "../contracts.ts"
import type { WeaponId } from "../../shared/weapons.ts"
import { finishes, surfaceIndex, type Surface } from "./surfaces.ts"

const rows = Object.keys(finishes) as Surface[]
const variants = 4
type Point = [number, number]
function paint(g: CanvasRenderingContext2D, kind: Surface, r: () => number) {
  const { rim } = finishes[kind]
  const glass = kind === "glass", grain = kind === "wood" || kind === "fibre", steel = kind === "metal"
  const dark = glass ? "#1b343d" : "#1d1613"
  const polar = (a: number, d: number): Point => [Math.cos(a) * d, Math.sin(a) * d]
  function path(points: Point[], colour: string, alpha: number, thickness = 0) {
    g.beginPath()
    for (const [x, y] of points) g.lineTo(x, y)
    g.globalAlpha = alpha
    if (thickness) {
      g.lineWidth = thickness
      g.strokeStyle = colour
      g.stroke()
    } else {
      g.fillStyle = colour
      g.fill()
    }
  }

  const haze = g.createRadialGradient(0, 0, 10, 0, 0, 85)
  haze.addColorStop(0, "#120c09d9")
  haze.addColorStop(1, "#1c161200")
  g.fillStyle = haze
  g.fillRect(-90, -90, 180, 180)

  // Slivers along the grain, or branching fractures with a lit edge.
  if (grain) {
    for (let i = 0; i < 38; i++) {
      const x = (r() - 0.5) * 41
      const length = (i % 2 ? 1 : -1) * (28 + (1 - Math.abs(x) / 22) * r() * 91)
      path([[x - r() * 5, 0], [x, length * 0.37], [x + r() * 6 - 3, length], [x + 1 + r() * 4, 0]], i % 3 ? dark : rim, 0.42 + r() * 0.54)
    }
  } else if (kind !== "soil") {
    const count = glass ? 13 : steel ? 15 : 5
    const spokes: Point[][] = []
    for (let j = 0; j < count; j++) {
      const a = (j + r() * 0.8) * 2 * Math.PI / count
      const d = (steel ? 36 : 58) + r() * 61
      const line = Array.from({ length: 10 }, (_, k) => polar(a + (r() - 0.5) * (steel ? 0.04 : 0.19), d * (k + 1) / 10))
      spokes.push(line)
      path(line, dark, 0.66, steel ? 1 : 2.2)
      if (!steel) path([line[4], polar(a - 0.21, d * 0.52), polar(a - 0.31, d * 0.8)], glass ? rim : dark, 0.73, 1.4)
      g.translate(1, 1)
      path(line, rim, glass ? 0.79 : 0.42, glass ? 1.53 : 1)
      g.translate(-1, -1)
    }
    if (glass) for (let i = 0; i < count; i++) {
      const a = spokes[i], b = spokes[(i + 1) % count]
      for (const t of [2, 4, 7]) if (r() > t * 0.09) path([a[t], b[t - 1]], rim, r() * 0.5 + 0.38, 1.6)
      if (r() < 0.5) path([a[2], a[6], b[4], b[2]], rim, 0.24)
    }
  }

  // Cut an asymmetric bowl from a pitted height field. Low frequencies set
  // the missing chunks, high frequencies break up the lip and exposed grit.
  const extent = 96
  const transform = g.getTransform()
  const x0 = transform.e - extent, y0 = transform.f - extent
  const image = g.getImageData(x0, y0, extent * 2, extent * 2)
  const data = image.data
  const field = Float32Array.from({ length: 64 * 64 }, () => r() - 0.5)
  function noise(x: number, y: number) {
    const ix = Math.floor(x), iy = Math.floor(y)
    const a = ix & 63, b = (ix + 1) & 63, c = (iy & 63) * 64, d = ((iy + 1) & 63) * 64
    const u = x - ix, v = y - iy
    return (field[c+a]*(1-u) + field[c+b]*u)*(1-v) + (field[d+a]*(1-u) + field[d+b]*u)*v
  }
  const colour = new THREE.Color(rim).convertLinearToSRGB()
  const outer = glass ? 21 : steel ? 34 : grain ? 22 : 38
  const inside = glass ? 6 : steel ? 15 : grain ? 10 : 12
  for (let y = -extent; y < extent; y++) for (let x = -extent; x < extent; x++) {
    const offset = ((y + extent) * extent * 2 + x + extent) * 4
    const v = grain ? y * 0.51 : y
    const radius = Math.hypot(x, v)
    const large = noise(x / 23, v / 23), grit = noise(x / 5, v / 5)
    const speck = r() - 0.5
    const rough = large * 31 + grit * 15 + speck * 9
    const edge = radius + (steel ? rough * 0.17 : rough) - outer
    if (edge > 0) {
      if (edge > 32 || r() * 48 > 0.43 + 5 * Math.exp(-edge * 0.12)) continue
      data[offset] = colour.r * 235
      data[offset+1] = colour.g * 235
      data[offset+2] = colour.b * 235
      data[offset+3] = 100 + r() * 125
      continue
    }
    const cut = radius + rough * 0.21 - inside
    const light = (v - x * 0.36) / (radius + 1)
    const wall = THREE.MathUtils.smoothstep(cut, -2, 15)
    const bevel = 1 - THREE.MathUtils.smoothstep(-edge, 0, steel ? 9 : 5)
    const value = 0.048 + wall * (0.53 + 0.26 * light + grit * 0.38 + large * 0.27)
      + bevel * (steel ? 0.54 : 0.22) + speck * (0.09 + wall * 0.75)
    data[offset] = colour.r * value * 255
    data[offset+1] = colour.g * value * 255
    data[offset+2] = colour.b * value * 255
    data[offset+3] = 255 - wall * (glass ? 67 : 27)
  }
  g.putImageData(image, x0, y0)
}

export function scarsAtlas() {
  return canvasTexture("surface-scars", variants * 256, rows.length * 256, (g) => {
    const r = rng(703)
    for (const [i, surface] of rows.entries()) for (let j = 0; j < variants; j++) {
      g.save()
      g.translate(j * 256 + 128, i * 256 + 128)
      paint(g, surface, r)
      g.restore()
    }
  })
}

/** One draw for the whole town. Only the marks attached to individual
 * movable boards need a separate transform. */
export function createScars(root: THREE.Object3D, tiles: readonly GroundTile[], moving: THREE.Object3D[], map = scarsAtlas()) {
  const find = surfaceIndex(root, tiles, moving)
  const material = new THREE.MeshLambertMaterial({
    map, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2
  })
  const geometry = new THREE.BufferGeometry()
  const capacity = { alta: 320, media: 200, bassa: 96 }
  let limit = capacity.media
  const stride = 96
  function buffer(name: string, components: number) {
    const a = new THREE.BufferAttribute(new Float32Array(stride * capacity.alta * components), components)
    geometry.setAttribute(name, a.setUsage(THREE.DynamicDrawUsage))
    return a
  }
  const pos = buffer("position", 3), normal = buffer("normal", 3), uv = buffer("uv", 2)
  const batch = new THREE.Mesh(geometry, material)
  batch.name = "impact:scars"
  batch.frustumCulled = false
  batch.receiveShadow = true
  batch.renderOrder = 1
  geometry.setDrawRange(0, 0)
  root.add(batch)
  let cursor = 0
  const attached: THREE.Mesh[] = []
  function remove(i: number) {
    const [m] = attached.splice(i, 1)
    m.removeFromParent()
    m.geometry.dispose()
  }
  function update() {
    for (let i = attached.length - 1; i >= 0; i--) {
      let parent = attached[i].parent
      while (parent && parent !== root && parent.visible) parent = parent.parent
      if (parent !== root) remove(i)
    }
  }
  function clear() {
    cursor = 0
    geometry.setDrawRange(0, 0)
    while (attached.length) remove(0)
  }
  function store(g: THREE.BufferGeometry) {
    const start = (cursor++ % limit) * stride
    const count = Math.min(stride, g.attributes.position.count)
    for (const a of [pos, normal, uv]) {
      const offset = start * a.itemSize
      const name = a === pos ? "position" : a === normal ? "normal" : "uv"
      a.array.set(g.attributes[name].array.subarray(0, count * a.itemSize), offset)
      if (a === pos) a.array.fill(0, offset + count * 3, offset + stride * 3)
      a.addUpdateRange(offset, stride * a.itemSize)
      a.needsUpdate = true
    }
    geometry.setDrawRange(0, Math.min(cursor, limit) * stride)
    g.dispose()
  }
  function impact(from: P3, at: P3, weapon: WeaponId) {
    const hit = find(from, at)
    if (!hit) return null
    const { surface } = hit.strike
    const scale = weapon === "doplete" ? 0.63 : weapon === "cjampanili" ? 1.43 : weapon === "mitraie" ? 1.24 : 1
    hit.strike.scale = scale
    const twist = (Math.random() - 0.5) * (surface === "wood" ? 0.14 : 2.1)
    const g = hit.project(finishes[surface].width * (0.87 + Math.random() * 0.29) * scale, twist)
    const attr = g.attributes.uv
    const column = Math.floor(Math.random() * variants)
    const row = rows.length - 1 - rows.indexOf(surface)
    for (let i = 0; i < attr.count; i++) attr.setXY(i, (column + attr.getX(i)) / variants, (row + attr.getY(i)) / rows.length)
    if (hit.owner) {
      if (attached.length >= 24) remove(0)
      const m = new THREE.Mesh(g, material)
      m.name = "impact:scar"
      m.renderOrder = 1
      m.receiveShadow = true
      hit.owner.add(m)
      attached.push(m)
    } else store(g)
    return hit.strike
  }
  function quality(q: Quality) {
    limit = capacity[q]
    cursor = Math.min(cursor, limit)
    geometry.setDrawRange(0, cursor * stride)
  }
  function underfoot([x, y, z]: P3) {
    return find([x, y + 0.24, z], [x, y, z])?.strike ?? null
  }
  return { impact, quality, update, clear, underfoot }
}
