/** Furniture follows the server's destructible cover snapshots. Panes and
 * shutter leaves dress solid walls, so their fragments are purely visual. */
import * as THREE from "three"
import { pressure } from "./pressure.ts"
import { instances } from "../instances.ts"
import type { DoorDef } from "../../shared/map.ts"
import type { PhysicsWorld } from "../../shared/physics.ts"
import type { P3, Quality } from "../contracts.ts"
import type { Strike } from "./surfaces.ts"
import { rng } from "../world/geo.ts"

type Trace = PhysicsWorld["raycast"]
type Kind = "glass" | "leaf" | "wood" | "stone"
interface Fitting {
  mesh: THREE.InstancedMesh
  first: number
  matrices: THREE.Matrix4[]
  glass: boolean
  centre: THREE.Vector3
  normal: THREE.Vector3
  size: THREE.Vector3
  inverse: THREE.Matrix4
  missing: boolean
}
interface Chunk {
  kind: Kind
  p: THREE.Vector3
  size: THREE.Vector3
  v: THREE.Vector3
  q: THREE.Quaternion
  spin: THREE.Vector3
  age: number
  tint: THREE.Color
  sleep: boolean
}

const unit = new THREE.Box3(new THREE.Vector3(-0.5, -0.5, -0.5), new THREE.Vector3(0.5, 0.5, 0.5))
const removed = new THREE.Matrix4().makeScale(0, 0, 0).setPosition(0, -500, 0)
const cap = 220
function fittings(root: THREE.Object3D) {
  const result: Fitting[] = []
  for (const m of root.children) {
    if (!(m instanceof THREE.InstancedMesh)) continue
    const glass = m.userData.panes || m.material.name === "vetro"
    const starts: number[] = glass ? Array.from({ length: m.count }, (_, i) => i) : (m.userData.leaves ?? [])
    for (const first of starts) {
      const matrices = Array.from({ length: glass ? 1 : (m.userData.parts ?? 4) }, (_, j) => {
        const pose = new THREE.Matrix4()
        m.getMatrixAt(first + j, pose)
        return pose
      })
      const matrix = matrices[0]
      const size = new THREE.Vector3().setFromMatrixScale(matrix)
      if (glass) size.z = 0.04
      const centre = new THREE.Vector3().setFromMatrixPosition(matrix)
      const normal = new THREE.Vector3().setFromMatrixColumn(matrix, 2).normalize()
      const inverse = new THREE.Matrix4()
        .compose(centre, new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().extractRotation(matrix)), size)
        .invert()
      result.push({ mesh: m, first, matrices, glass, centre, normal, size, inverse, missing: false })
    }
  }
  return result
}
function change(f: Fitting, missing: boolean) {
  f.missing = missing
  const hidden: Set<number> = (f.mesh.userData.removed ??= new Set<number>())
  for (const [j, m] of f.matrices.entries()) {
    const idx = f.first + j
    if (missing) hidden.add(idx)
    else hidden.delete(idx)
    f.mesh.setMatrixAt(idx, missing ? removed : m)
  }
  f.mesh.instanceMatrix.needsUpdate = true
}

export function destruction(root: THREE.Object3D, ground: (x: number, z: number) => number, shadows: () => void) {
  const targets = fittings(root)
  const random = rng(4137)
  const pieces: Chunk[] = []
  let limit = cap
  const add = (g: THREE.BufferGeometry, m: THREE.Material) => {
    const mesh = new THREE.InstancedMesh(g, m, cap)
    mesh.name = "fragments"
    // Include the instance-colour shader in the initial compile.
    mesh.setColorAt(0, new THREE.Color())
    mesh.count = 0
    mesh.frustumCulled = false
    mesh.visible = false
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    mesh.receiveShadow = true
    root.add(mesh)
    return mesh
  }
  const shard = new THREE.BufferGeometry()
  shard.setAttribute("position", new THREE.Float32BufferAttribute([-0.52, -0.4, 0, 0.47, -0.37, 0, 0.16, 0.68, 0], 3))
  shard.computeVertexNormals()
  const glass = add(
    shard,
    new THREE.MeshStandardMaterial({ roughness: 0.08, metalness: 0.44, transparent: true, opacity: 0.76, depthWrite: false, side: THREE.DoubleSide })
  )
  const boards = add(new THREE.BoxGeometry(), new THREE.MeshLambertMaterial())
  const blocks = add(new THREE.DodecahedronGeometry(0.57), new THREE.MeshLambertMaterial())
  const batches = [boards, glass, blocks]
  const tmp = new THREE.Matrix4(),
    axis = new THREE.Vector3(),
    delta = new THREE.Vector3()
  const ray = new THREE.Ray(),
    hit = new THREE.Vector3()
  function spawn(kind: Kind, p: THREE.Vector3, v: THREE.Vector3, size: THREE.Vector3, tint: THREE.Color, q = new THREE.Quaternion()) {
    if (pieces.length >= limit) pieces.shift()
    pieces.push({
      kind,
      p,
      v,
      size,
      tint,
      q,
      age: 0,
      sleep: false,
      spin: new THREE.Vector3(random() - 0.5, random() - 0.5, random() - 0.5).multiplyScalar(kind === "leaf" ? 6 : 19)
    })
  }
  function detach(f: Fitting, source: THREE.Vector3) {
    change(f, true)
    const n = f.normal.clone()
    if (delta.subVectors(source, f.centre).dot(n) < 0) n.negate()
    const q = new THREE.Quaternion().setFromRotationMatrix(tmp.extractRotation(f.matrices[0]))
    if (!f.glass) {
      const colour = new THREE.Color("#6c4734")
      if (f.mesh.instanceColor) f.mesh.getColorAt(f.first, colour)
      spawn("leaf", f.centre.clone().addScaledVector(n, 0.22), n.multiplyScalar(2.6).setY(1.4), f.size, colour, q)
    } else {
      for (let i = 0; i < 24; i++) {
        const p = new THREE.Vector3(random() - 0.5, random() - 0.5, 0).applyMatrix4(f.matrices[0]).addScaledVector(n, 0.27)
        const v = new THREE.Vector3(random() * 3 - 1.5, random() * 4 - 1, random() * 3 - 1.5).addScaledVector(n, random() * 4 + 1)
        spawn(
          "glass",
          p,
          v,
          new THREE.Vector3(0.06 + random() * 0.2, 0.04 + random() * 0.26, 0.014),
          new THREE.Color("#c7eeff").multiplyScalar(0.65 + random()),
          q.clone()
        )
      }
    }
    shadows()
  }
  function shot(from: P3, to: P3): Strike | null {
    const eye = new THREE.Vector3(...from),
      end = new THREE.Vector3(...to)
    const direction = end.clone().sub(eye).normalize()
    if (!direction.lengthSq()) return null
    let near = eye.distanceTo(end) + 0.35,
      found: Fitting | undefined
    const point = new THREE.Vector3()
    for (const f of targets) {
      if (f.missing || f.centre.distanceToSquared(end) > 16) continue
      ray.set(eye, direction).applyMatrix4(f.inverse)
      if (!ray.intersectBox(unit, hit)) continue
      hit.multiply(f.size).applyMatrix4(tmp.extractRotation(f.matrices[0])).add(f.centre)
      const distance = hit.distanceTo(eye)
      if (distance >= near) continue
      near = distance
      found = f
      point.copy(hit)
    }
    if (!found) return null
    detach(found, eye)
    const normal = found.normal.clone()
    if (normal.dot(direction) > 0) normal.negate()
    return { point, direction, normal, scale: 1.35, surface: found.glass ? "glass" : "wood" }
  }
  function rubble(point: THREE.Vector3, normal: THREE.Vector3, count: number, tint = "#b5a28a") {
    for (let i = 0; i < count; i++) {
      const scale = 0.05 + random() * 0.14
      const v = new THREE.Vector3(random() * 3 - 1.5, random() * 4, random() * 3 - 1.5).addScaledVector(normal, 1 + random() * 3)
      spawn(
        "stone",
        point.clone().addScaledVector(normal, 0.18),
        v,
        new THREE.Vector3(scale, scale * 0.76, scale * 1.35),
        new THREE.Color(tint).multiplyScalar(0.63 + random() * 0.58)
      )
    }
  }
  function blast(at: P3, radius: number, trace: Trace) {
    const centre = new THREE.Vector3(...at)
    // Lift loose fragments again without extending their pooled lifetime.
    for (const c of pieces) {
      const push = pressure(centre, c.p, radius, trace)
      if (push < .06) continue
      c.sleep = false
      delta.subVectors(c.p, centre).normalize()
      c.v.addScaledVector(delta, (c.kind === "stone" ? 3 : 7) * push)
      c.v.y = Math.max(c.v.y, 3 * push)
      c.spin.addScaledVector(delta, 8 * push)
    }
    for (const f of targets) {
      if (f.missing || f.centre.distanceToSquared(centre) > radius * radius) continue
      delta.subVectors(f.centre, centre)
      const length = delta.length()
      const block = trace(centre, delta.normalize(), length)
      if (!block || block.dist > length - 0.31) detach(f, centre)
    }
    for (let i = 0; i < 8; i++) {
      delta.set(Math.cos(i * 0.7854), 0.27, Math.sin(i * 0.7854)).normalize()
      const wall = trace(centre, delta, radius)
      if (wall && wall.door === null) rubble(centre.clone().addScaledVector(delta, wall.dist), new THREE.Vector3().copy(wall.normal), 4)
    }
  }
  function furniture(d: DoorDef) {
    const p = new THREE.Vector3(),
      size = new THREE.Vector3()
    new THREE.Box3(new THREE.Vector3(...d.min), new THREE.Vector3(...d.max)).getCenter(p)
    size.subVectors(new THREE.Vector3(...d.max), new THREE.Vector3(...d.min))
    for (let i = 0; i < (d.furniture === "cupboard" ? 26 : 16); i++) {
      const offset = new THREE.Vector3(random() - 0.5, random() - 0.5, random() - 0.5).multiply(size)
      const v = offset
        .clone()
        .multiplyScalar(3.2)
        .setY(1 + random() * 4)
      spawn(
        "wood",
        p.clone().add(offset),
        v,
        new THREE.Vector3(0.19 + random() * 0.63, 0.032 + random() * 0.048, 0.065 + random() * 0.16),
        new THREE.Color(i % 2 ? "#b28454" : "#70432e")
      )
    }
  }
  function integrate(c: Chunk, dt: number, trace?: Trace) {
    c.v.y -= 12.5 * dt
    const length = c.v.length() * dt
    if (length < 0.000001) return
    const radius = c.kind === "leaf" ? 0.09 : Math.max(0.018, c.size.y * 0.32)
    delta.copy(c.v).normalize()
    const result = trace?.(c.p, delta, length + radius)
    if (result && result.dist > 0) {
      c.p.addScaledVector(delta, Math.max(0, result.dist - radius))
      axis.copy(result.normal)
    } else {
      c.p.addScaledVector(c.v, dt)
      const floor = ground(c.p.x, c.p.z) + radius
      if (c.p.y > floor || c.v.y > 0) return
      c.p.y = floor
      axis.set(0, 1, 0)
    }
    const speed = c.v.dot(axis)
    if (speed < 0) c.v.addScaledVector(axis, -1.34 * speed).multiplyScalar(0.68)
    c.spin.multiplyScalar(0.63)
    if (axis.y > 0.62 && c.v.length() < 1.25) {
      c.sleep = true
      c.q.setFromUnitVectors(delta.set(0, c.kind === "wood" ? 1 : 0, c.kind === "wood" ? 0 : 1), axis)
    }
  }
  function update(dt: number, trace?: Trace) {
    if (!pieces.length) return
    for (const batch of batches) batch.count = 0
    const steps = Math.max(1, Math.ceil(dt * 60))
    for (let i = pieces.length - 1; i >= 0; i--) {
      const c = pieces[i]
      c.age += dt
      if (c.age > 7.5) {
        pieces.splice(i, 1)
        continue
      }
      if (!c.sleep) {
        c.q.multiply(turn.setFromEuler(rotation.set(c.spin.x * dt, c.spin.y * dt, c.spin.z * dt)))
        for (let j = 0; j < steps && !c.sleep; j++) integrate(c, dt / steps, trace)
      }
      const batch = c.kind === "glass" ? glass : c.kind === "stone" ? blocks : boards
      tmp.compose(c.p, c.q, delta.copy(c.size).multiplyScalar(1 - THREE.MathUtils.smoothstep(c.age, 6.5, 7.5)))
      batch.setMatrixAt(batch.count, tmp)
      batch.setColorAt(batch.count++, c.tint)
    }
    for (const batch of batches) instances(batch, batch.count)
  }
  const turn = new THREE.Quaternion(),
    rotation = new THREE.Euler()
  return {
    shot,
    blast,
    furniture,
    rubble,
    update,
    quality(q: Quality) {
      limit = q === "alta" ? cap : q === "media" ? 130 : 56
      pieces.splice(0, Math.max(0, pieces.length - limit))
    },
    reset() {
      for (const f of targets) if (f.missing) change(f, false)
      pieces.length = 0
      for (const b of batches) {
        b.visible = false
        b.count = 0
      }
      shadows()
    }
  }
}
