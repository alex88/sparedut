import * as THREE from "three"
import { cabinPlan } from "../../shared/cabin.ts"
import { bay, roomPlan } from "../../shared/interior.ts"
import type { Block, MapDef } from "../../shared/map.ts"
import { actors } from "../models/distance.ts"
import type { Quality } from "../contracts.ts"

/** A rectangular patch inside a solid wall. An entire detail cluster must
 * project inside this same rectangle and lie behind it before we can omit it. */
type Screen = { axis: "x" | "z"; other: "z" | "x"; plane: number; left: number; right: number; low: number; high: number }

export function wallScreen(b: Block): Screen | null {
  if (b.look !== "muro" || b.mat === "invisibile" || b.max[1] - b.min[1] < 2) return null
  const x = b.max[0] - b.min[0] < b.max[2] - b.min[2]
  const along = x ? 2 : 0,
    depth = x ? 0 : 2
  if (b.max[along] - b.min[along] < 3) return null
  return {
    axis: x ? "x" : "z",
    other: x ? "z" : "x",
    plane: (b.min[depth] + b.max[depth]) * 0.5,
    left: b.min[along] + 0.15,
    right: b.max[along] - 0.15,
    low: b.min[1] + 0.15,
    high: b.max[1] - 0.15
  }
}

export function occluded(eye: THREE.Vector3, box: THREE.Box3, wall: Screen) {
  const { axis, other, plane, left, right, low, high } = wall
  const delta = plane - eye[axis]
  if (Math.abs(delta) < 0.25 || (delta > 0 ? box.min[axis] <= plane : box.max[axis] >= plane)) return false
  for (let i = 0; i < 2; i++) {
    const k = delta / ((i ? box.min : box.max)[axis] - eye[axis])
    if (
      eye.y + (box.min.y - eye.y) * k < low ||
      eye.y + (box.max.y - eye.y) * k > high ||
      eye[other] + (box.min[other] - eye[other]) * k < left ||
      eye[other] + (box.max[other] - eye[other]) * k > right
    )
      return false
  }
  return true
}

/** Only opt-in, static details are compacted. Collision, impact geometry,
 * moving objects, opaque cover and the silhouettes of buildings never change. */
export function detail(mesh: THREE.InstancedMesh, distance: number, coarse?: THREE.BufferGeometry) {
  mesh.userData.range = distance
  if (coarse) {
    mesh.userData.coarse = coarse
    mesh.addEventListener("dispose", () => coarse.dispose())
  }
  return mesh
}

function partition(mesh: THREE.InstancedMesh) {
  const hillside = !!mesh.userData.hillside
  const size = hillside ? 56 : 6
  const transforms = mesh.instanceMatrix.array.slice()
  const tints = mesh.instanceColor?.array.slice()
  const m = new THREE.Matrix4(),
    bounds = new THREE.Box3()
  mesh.geometry.computeBoundingBox()
  mesh.computeBoundingSphere()
  const cells = new Map<string, { box: THREE.Box3; ids: number[] }>()
  for (let i = 0; i < mesh.count; i++) {
    mesh.getMatrixAt(i, m)
    const p = m.elements
    const key = [Math.floor(p[12] / size), Math.floor(p[13] / (hillside ? size : 5)), Math.floor(p[14] / size)].join(",")
    let cell = cells.get(key)
    if (!cell) cells.set(key, (cell = { box: new THREE.Box3(), ids: [] }))
    cell.box.union(bounds.copy(mesh.geometry.boundingBox!).applyMatrix4(m))
    cell.ids.push(i)
  }
  const proxy = mesh.userData.coarse as THREE.BufferGeometry | undefined
  const far = proxy ? new THREE.InstancedMesh(proxy, mesh.material, mesh.count) : null
  if (far) {
    far.count = 0
    far.receiveShadow = mesh.receiveShadow
    far.boundingSphere = mesh.boundingSphere!.clone()
    if (tints) far.setColorAt(0, new THREE.Color())
    mesh.parent!.add(far)
  }
  const groups = Array.from(cells.values(), (c) => {
    c.box.expandByScalar(hillside ? 2 : 0.35)
    return { ...c, level: -1 }
  })
  const output = far ? [mesh, far] : [mesh]
  for (const o of output) {
    o.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    o.instanceColor?.setUsage(THREE.DynamicDrawUsage)
  }
  const foliage = !Array.isArray(mesh.material) && mesh.material.userData.wind === "grass"
  let lastStride = 0
  return (eye: THREE.Vector3, frustum: THREE.Frustum, walls: Screen[], scale: number, mirror: boolean, vegetation: Quality) => {
    const density = foliage ? vegetation === "bassa" ? 4 : vegetation === "media" ? 2 : 1 : 1
    let dirty = lastStride !== density
    lastStride = density
    const end = mesh.userData.range * scale
    for (const g of groups) {
      const d = g.box.distanceToPoint(eye)
      let level = 1
      if (d > end || (!mirror && !mesh.castShadow && !frustum.intersectsBox(g.box))) level = 0
      else if (!hillside && d > 5 && !mirror && !mesh.castShadow && walls.some((w) => occluded(eye, g.box, w))) level = 0
      else if (d > end * 0.56) level = 2
      if (g.level !== level) {
        g.level = level
        dirty = true
      }
    }
    if (!dirty) return
    for (const o of output) o.count = 0
    for (const g of groups) {
      if (!g.level) continue
      const o = far && g.level === 2 ? far : mesh
      // Thin scattered litter and blades in the distance. Use a fixed
      // subset so turning the camera never shuffles the surviving details.
      const stride = density * (g.level === 2 && !far ? 3 : 1)
      for (let j = 0; j < g.ids.length; j += stride) {
        const id = g.ids[j],
          dst = o.count++
        for (let k = 0; k < 16; k++) o.instanceMatrix.array[dst * 16 + k] = transforms[id * 16 + k]
        if (o.instanceColor && tints) for (let k = 0; k < 3; k++) o.instanceColor.array[dst * 3 + k] = tints[id * 3 + k]
      }
    }
    for (const o of output)
      for (const attr of [o.instanceMatrix, o.instanceColor]) {
        if (!attr || !o.count) continue
        attr.clearUpdateRanges()
        attr.addUpdateRange(0, o.count * attr.itemSize)
        attr.needsUpdate = true
      }
  }
}

/** Keep the map's one draw per material. Adjacent triangles in a static
 * batch mostly belong to the same building. Clip small consecutive ranges
 * together, preserving order, vertex data and material seams. The original
 * index stays resident for shadow views and water reflections. */
export function staticRanges(mesh: THREE.Mesh) {
  const geo = mesh.geometry
  const indices = geo.index!
  const n = indices.count
  const packed = indices.array instanceof Uint16Array ? new Uint16Array(2 * n) : new Uint32Array(2 * n)
  packed.set(indices.array)
  const stream = new THREE.BufferAttribute(packed, 1).setUsage(THREE.DynamicDrawUsage)
  geo.setIndex(stream)
  geo.setDrawRange(0, n)
  const points = geo.getAttribute("position")
  const step = 96 * 3
  const ranges: { box: THREE.Box3; visible: boolean }[] = []
  const vertex = new THREE.Vector3()
  for (let i = 0; i < n; i += step) {
    const box = new THREE.Box3()
    for (let j = i; j < Math.min(n, i + step); j++) box.expandByPoint(vertex.fromBufferAttribute(points, packed[j]))
    ranges.push({ box: box.expandByScalar(.35), visible: true })
  }
  let start = 0, count = n
  mesh.onBeforeShadow = () => geo.setDrawRange(0, n)
  mesh.onAfterShadow = () => geo.setDrawRange(start, count)
  const padded = new THREE.Box3()
  return (eye: THREE.Vector3, frustum: THREE.Frustum, mirror: boolean) => {
    let dirty = false
    for (const range of ranges) {
      // Include turns and steps smaller than the visibility refresh threshold.
      const show = mirror || frustum.intersectsBox(padded.copy(range.box).expandByScalar(.025 * range.box.distanceToPoint(eye)))
      if (range.visible !== show) {
        range.visible = show
        dirty = true
      }
    }
    if (!dirty) return
    let write = n
    for (let i = 0; i < ranges.length;) {
      if (!ranges[i].visible) { i++; continue }
      const from = step * i
      while (i < ranges.length && ranges[i].visible) i++
      const end = Math.min(n, step * i)
      packed.copyWithin(write, from, end)
      write += end - from
    }
    count = write - n
    start = count === n ? 0 : n
    geo.setDrawRange(start, count)
    stream.clearUpdateRanges()
    if (start && count) {
      stream.addUpdateRange(start, count)
      stream.needsUpdate = true
    }
  }
}

// The interior shell is closed except at the central doors. Seen from
// outside, the projection of a prop must overlap a door to be visible.
// Cabins have two open ends. Test only the end separating eye and box.
export function entrances(map: MapDef) {
  const byName = new Map<string, (eye: THREE.Vector3, box: THREE.Box3) => boolean>()
  for (const building of map.buildings) {
    const room = building.room && roomPlan(building)
    const cabin = building.cabin && cabinPlan(building)
    if (!room && !cabin) continue
    const plan = room || cabin!
    const front = new THREE.Vector3(...(room ? room.at(.24, 0, 0) : cabin!.at(0, 0, -cabin!.d + .18)))
    const end = new THREE.Vector3(...(room ? room.at(8.6, 0, 0) : cabin!.at(0, 0, cabin!.d - .18)))
    const axis = front.x === end.x ? "z" : "x"
    const across = axis === "x" ? "z" : "x"
    const sign = Math.sign(end[axis] - front[axis])
    const length = Math.abs(end[axis] - front[axis])
    const half = room ? bay : cabin!.w
    const door = (room ? 1.23 : cabin!.opening) + .32
    function blocked(eye: THREE.Vector3, box: THREE.Box3) {
      const depth = sign * (eye[axis] - front[axis])
      if (room && depth > length + .35) return true
      if (depth >= -.3 && depth <= length + .3)
        return depth > .32 && depth < length - .32 && Math.abs(eye[across] - front[across]) > half + .4
      const plane = (depth < 0 ? front : end)[axis]
      const a = (plane - eye[axis]) / (box.min[axis] - eye[axis])
      const b = (plane - eye[axis]) / (box.max[axis] - eye[axis])
      if (a <= 0 || b <= 0 || a >= 1 || b >= 1) return false
      const offset = eye[across] - front[across]
      const left = box.min[across] - eye[across], right = box.max[across] - eye[across]
      return offset + Math.min(left * a, left * b) > door || offset + Math.max(right * a, right * b) < -door
    }
    for (const prop of plan.props) byName.set(prop.name, blocked)
  }
  return byName
}

export function visibility(root: THREE.Group, map: MapDef, statics: THREE.Mesh[] = []) {
  const portals = entrances(map)
  const ranges = statics.filter(m => !m.userData.prop && (m.geometry.index?.count ?? 0) >= 12288).map(staticRanges)
  const walls = map.blocks.map(wallScreen).filter((w) => w !== null)
  // Only cull the render meshes. Their parent controls breakage and is
  // also read by the simulation. Union each prop's materials for one test.
  const props = new Map<string, { box: THREE.Box3; parts: THREE.Mesh[] }>()
  const meshes: THREE.InstancedMesh[] = []
  root.traverse((o) => {
    if (o instanceof THREE.Mesh && o.userData.prop) {
      let prop = props.get(o.userData.prop)
      if (!prop) props.set(o.userData.prop, prop = { box: new THREE.Box3(), parts: [] })
      o.geometry.computeBoundingBox()
      prop.box.union(o.geometry.boundingBox)
      prop.parts.push(o)
    }
    if (o instanceof THREE.InstancedMesh && o.userData.range && o.count) meshes.push(o)
  })
  const batches = meshes.map(partition)
  const frustum = new THREE.Frustum(),
    vp = new THREE.Matrix4()
  const previous = new THREE.Matrix4(),
    last = new THREE.Vector3(Infinity, 0, 0),
    rotation = new THREE.Quaternion()
  let quality = ""
  return (camera: THREE.PerspectiveCamera, q: Quality, vegetation = q, reflections = q === "alta") => {
    // Players move even when the camera is stationary. Playback has
    // its own group and retains the original full-detail close-ups.
    if (root.parent) for (const actor of root.parent.children) actors.get(actor)?.(camera, q)
    const mode = q + vegetation + reflections
    if (
      mode === quality &&
      last.distanceToSquared(camera.position) < 0.045 &&
      rotation.angleTo(camera.quaternion) < 0.016 &&
      previous.equals(camera.projectionMatrix)
    )
      return
    quality = mode
    last.copy(camera.position)
    rotation.copy(camera.quaternion)
    previous.copy(camera.projectionMatrix)
    frustum.setFromProjectionMatrix(vp.multiplyMatrices(previous, camera.matrixWorldInverse))
    const reflect = reflections && (map.id === "maran" || map.id === "predil")
    for (const compact of ranges) compact(last, frustum, reflect)
    for (const [name, { box, parts }] of props) {
      const hidden = !reflect && box.distanceToPoint(last) > 3 &&
        (portals.get(name)?.(last, box) || walls.some(wall => occluded(last, box, wall)))
      for (const mesh of parts) mesh.visible = !hidden
    }
    for (const batch of batches) batch(last, frustum, walls, q === "alta" ? 1.32 : q === "media" ? 1 : 0.65, reflect, vegetation)
  }
}
