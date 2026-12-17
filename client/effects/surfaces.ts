import * as THREE from "three"
import { DecalGeometry } from "three/addons/geometries/DecalGeometry.js"
import type { P3 } from "../contracts.ts"
import { scans, type GroundTile, type Scan } from "../world/ground.ts"

export type Surface = "stone" | "plaster" | "wood" | "metal" | "glass" | "soil" | "fibre" | "brick"
export interface Strike {
  point: THREE.Vector3
  normal: THREE.Vector3
  direction: THREE.Vector3
  surface: Surface
  scan?: Scan
  scale: number
}

// Width includes the outer hairline cracks, not just the entry hole.
export const finishes = {
  stone:   { width: 0.235, rim: "#d9cdb5", shade: "#5c5148", dust: 0xc6b7a2 },
  plaster: { width: 0.302, rim: "#fff1d2", shade: "#795e49", dust: 0xe7d6bb },
  brick:   { width: 0.29, rim: "#efad75", shade: "#793d2b", dust: 0xc3825e },
  wood:    { width: 0.32, rim: "#f1bd76", shade: "#76401e", dust: 0xc19869 },
  metal:   { width: 0.17, rim: "#f6f7ff", shade: "#4b5360", dust: 0x949597 },
  glass:   { width: 0.45, rim: "#f0ffff", shade: "#70979f", dust: 0xc8e1e6 },
  soil:    { width: 0.23, rim: "#96724a", shade: "#4e3824", dust: 0x9d876f },
  fibre:   { width: 0.18, rim: "#dfc187", shade: "#86653c", dust: 0xb9a479 }
} satisfies Record<Surface, object>

const names: Record<string, Surface> = {
  wood: "wood", stone: "stone", brick: "brick",
  pietra: "stone", pietraChiara: "stone", roccia: "stone", ruderi: "stone", duomo: "stone", marmo: "stone",
  pavimento: "stone", porfido: "stone", limestone: "stone", intonaco: "plaster", facciata: "plaster",
  mattoni: "brick", coppi: "brick", legno: "wood", timber: "wood", cassa: "wood", canne: "wood",
  ferro: "metal", lamiera: "metal", vetro: "glass", terra: "soil", erba: "soil",
  fen: "fibre", sacs: "fibre", stoffa: "fibre"
}

// One small run of faces in a merged mesh, or one complete instance. Keep the
// world's buffers in place, without a second copy of the town's triangles.
interface Patch {
  missing?: () => boolean
  geometry: THREE.BufferGeometry
  start: number
  end: number
  bounds: THREE.Box3
  matrix?: THREE.Matrix4
  surface: Surface
  scan?: Scan
  road?: boolean
  owner?: THREE.Mesh
}

const cell = (x: number) => Math.floor(x / 6)
const key = (x: number, z: number) => x * 65536 + z
function cells(box: THREE.Box3, visit: (id: number) => void) {
  for (let x = cell(box.min.x); x <= cell(box.max.x); x++)
    for (let z = cell(box.min.z); z <= cell(box.max.z); z++) visit(key(x, z))
}

function triangles(p: Patch, visit: (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3) => void) {
  const { attributes, index } = p.geometry
  const read = (v: THREE.Vector3, i: number) => {
    v.fromBufferAttribute(attributes.position, index ? index.getX(i) : i)
    if (p.matrix) v.applyMatrix4(p.matrix)
    return v
  }
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3()
  for (let i = p.start; i < p.end; i += 3) visit(read(a, i), read(b, i + 1), read(c, i + 2))
}

function meshPatch(m: THREE.Mesh, surface: Surface, matrix: THREE.Matrix4): Patch {
  const geometry = m.geometry
  if (!geometry.boundingBox) geometry.computeBoundingBox()
  const bounds = geometry.boundingBox!.clone().applyMatrix4(matrix)
  return { geometry, start: 0, end: geometry.index?.count ?? geometry.attributes.position.count, bounds, surface, matrix }
}

/** Server rays end at the collision hull, rounded to centimetres. Look only
 * along the last part of the ray, including recessed panes and raised trim. */
export function surfaceIndex(root: THREE.Object3D, tiles: readonly GroundTile[], moving: THREE.Object3D[]) {
  const grid = new Map<number, Patch[]>()
  function put(patch: Patch) {
    cells(patch.bounds, (id) => {
      const bucket = grid.get(id)
      if (bucket) bucket.push(patch)
      else grid.set(id, [patch])
    })
  }
  for (const mesh of root.children) {
    if (!(mesh instanceof THREE.Mesh) || !mesh.visible || mesh.material instanceof Array) continue
    const surface = names[mesh.material.name]
    if (!surface) continue
    const g = mesh.geometry
    mesh.updateWorldMatrix(true, false)
    if (moving.includes(mesh)) continue
    if (mesh instanceof THREE.InstancedMesh) {
      // The road grids change every few steps. Index the source tiles below.
      if (g.hasAttribute("edges")) continue
      for (let i = 0; i < mesh.count; i++) {
        const transform = new THREE.Matrix4()
        mesh.getMatrixAt(i, transform)
        const patch = meshPatch(mesh, surface, transform.premultiply(mesh.matrixWorld))
        if (mesh.userData.leaves || surface === "glass") patch.missing = () => mesh.userData.removed?.has(i)
        put(patch)
      }
    } else {
      const matrix = mesh.matrixWorld.equals(new THREE.Matrix4()) ? undefined : mesh.matrixWorld.clone()
      const pos = g.attributes.position
      const count = g.index?.count ?? pos.count
      const v = new THREE.Vector3()
      for (let start = 0; start < count; start += 96) {
        const end = Math.min(start + 96, count)
        const bounds = new THREE.Box3()
        for (let i = start; i < end; i++) bounds.expandByPoint(v.fromBufferAttribute(pos, g.index ? g.index.getX(i) : i))
        bounds.applyMatrix4(mesh.matrixWorld)
        put({ geometry: g, surface, bounds, start, end, matrix })
      }
    }
  }

  // The same terrace edges, ramp gradients and tidal shore as the renderer.
  const road = new THREE.BufferGeometry()
  const coords = new Float32Array(tiles.length * 18)
  road.setAttribute("position", new THREE.BufferAttribute(coords, 3))
  for (const [i, tile] of tiles.entries()) {
    const { x, y, z, width, length, rise, shift = 0, endWidth = width } = tile
    const X = x + shift, Y = y + rise, Z = z + length
    coords.set([x,y,z, X,Y,Z, x+width,y,z, x+width,y,z, X,Y,Z, X+endWidth,Y,Z], i * 18)
    const bounds = new THREE.Box3().setFromArray(coords.subarray(i * 18, i * 18 + 18))
    put({ geometry: road, bounds, start: i * 6, end: i * 6 + 6, surface: names[scans[tile.stone].base], scan: tile.stone, road: true })
  }

  function nearby(box: THREE.Box3) {
    const patches = new Set<Patch>()
    cells(box, (id) => {
      const bucket = grid.get(id)
      if (bucket) for (const p of bucket) if (!p.missing?.() && p.bounds.intersectsBox(box)) patches.add(p)
    })
    for (const group of moving) {
      if (!group.visible || group.userData.broken) continue
      group.updateWorldMatrix(true, true)
      group.traverseVisible((m) => {
        if (!(m instanceof THREE.Mesh) || m.name === "impact:scar") return
        const p = meshPatch(m, names[m.material.name] ?? "wood", m.matrixWorld)
        if (p.bounds.intersectsBox(box)) patches.add({ ...p, owner: m })
      })
    }
    return patches
  }

  const projector = new THREE.Mesh()
  return (from: P3, at: P3) => {
    const point = new THREE.Vector3(...at)
    const direction = point.clone().sub(new THREE.Vector3(...from))
    const reach = direction.length()
    if (reach < 1e-5) return null
    direction.normalize()
    const back = Math.min(reach, 0.62)
    const ray = new THREE.Ray(point.clone().addScaledVector(direction, -back), direction)
    const box = new THREE.Box3().setFromPoints([ray.origin, point.clone().addScaledVector(direction, 0.32)]).expandByScalar(0.008)
    const intersection = new THREE.Vector3(), normal = new THREE.Vector3()
    let nearest = back + 0.32
    let hit: Patch | undefined
    for (const p of nearby(box)) {
      if (!ray.intersectsBox(p.bounds)) continue
      triangles(p, (a, b, c) => {
        if (!ray.intersectTriangle(a, b, c, true, intersection)) return
        const distance = intersection.distanceTo(ray.origin)
        if (distance >= nearest) return
        nearest = distance
        hit = p
        point.copy(intersection)
        THREE.Triangle.getNormal(a, b, c, normal)
      })
    }
    if (!hit) return null
    const target: Patch = hit
    const strike: Strike = { point, normal, direction, surface: target.surface, scan: target.scan, scale: 1 }

    // Clip to matching front faces. A hole at a window edge must stop at
    // the jamb. Moving pieces take their own clipped triangles with them.
    function project(size: number, twist: number) {
      const vertices: number[] = []
      const n = new THREE.Vector3(), nearest = new THREE.Vector3()
      const area = new THREE.Box3().setFromCenterAndSize(point, new THREE.Vector3().setScalar(size * 1.5))
      for (const p of target.owner ? [target] : nearby(area)) {
        if (p.surface !== target.surface || p.owner !== target.owner) continue
        triangles(p, (a, b, c) => {
          if (THREE.Triangle.getNormal(a, b, c, n).dot(normal) < 0.73) return
          if (Math.abs(n.dot(nearest.subVectors(point, a))) > 0.024) return
          if (!area.intersectsTriangle(new THREE.Triangle(a, b, c))) return
          for (const v of [a, b, c]) vertices.push(v.x, v.y, v.z)
        })
      }
      const g = new THREE.BufferGeometry()
      g.setAttribute("position", new THREE.Float32BufferAttribute(vertices, 3))
      g.computeVertexNormals()
      const basis = new THREE.Matrix4().lookAt(normal, new THREE.Vector3(), new THREE.Vector3(0, 1, 0))
      basis.multiply(new THREE.Matrix4().makeRotationZ(twist))
      projector.geometry = g
      const decal = new DecalGeometry(projector, point, new THREE.Euler().setFromRotationMatrix(basis), new THREE.Vector3(size, size, 0.045))
      g.dispose()
      if (target.road) decal.translate(0, 0.012, 0)
      if (target.owner) decal.applyMatrix4(target.owner.matrixWorld.clone().invert())
      return decal
    }
    return { strike, owner: target.owner, project }
  }
}
