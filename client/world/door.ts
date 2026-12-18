import * as THREE from "three"
import type { DoorDef } from "../../shared/map.ts"
import { woodTex } from "../models/kit.ts"
import { rng } from "./geo.ts"

/** Two matching sawn solids per plank. Their UVs share one origin, so the
 * grain runs across the split until the boards start pulling apart. */
function plank(edge: THREE.Vector2[], end: number, depth: number, offset: number) {
  const outline = new THREE.Shape([...edge, new THREE.Vector2(edge.at(-1)!.x, end), new THREE.Vector2(edge[0].x, end)])
  const geometry = new THREE.ExtrudeGeometry(outline, { depth, bevelEnabled: false })
  const { position, uv, normal } = geometry.attributes
  const colours = new THREE.BufferAttribute(new Float32Array(position.count * 3), 3)
  for (let i = 0; i < position.count; i++) {
    const split = Math.abs(normal.getZ(i)) < 0.1 && Math.abs(normal.getX(i)) < 0.999 && Math.abs(position.getY(i) - end) > 0.001
    if (split) colours.setXYZ(i, 1.65, 1.52, 1.3)
    else colours.setXYZ(i, 1, 1, 1)
    uv.setXY(i, position.getY(i) * 0.49, offset + position.getX(i) * 0.74 + position.getZ(i))
  }
  geometry.setAttribute("color", colours)
  const center = geometry.boundingBox ?? new THREE.Box3().setFromBufferAttribute(position as THREE.BufferAttribute)
  const y = (center.max.y + center.min.y) / 2
  geometry.translate(0, -y, -depth / 2)
  return { geometry, y, length: center.max.y - center.min.y }
}

/** Cosmetic only. The server decides when the way through opens. Planks
 * rotate about their own centres, then slide to rest on the threshold. */
export function breakableDoor({ min, max }: DoorDef, grain: THREE.Texture = woodTex()) {
  const width = max[0] - min[0], height = max[1] - min[1], length = max[2] - min[2]
  const span = Math.max(width, length), depth = Math.min(width, length, 0.115)
  const count = Math.max(3, Math.round(span / 0.2))
  const random = rng(count * 3807)
  const g = new THREE.Group()
  g.position.set((min[0] + max[0]) / 2, min[1], (min[2] + max[2]) / 2)
  if (length > width) g.rotation.y = -Math.PI / 2
  // Spring travel is measured along the plank normal. Transfer its
  // momentum once to released boards when the break snapshot arrives.
  let travel = 0, speedZ = 0
  const woods = [0xb38b65, 0x946d4d, 0xa57953, 0x895c3a].map((color) =>
    new THREE.MeshStandardMaterial({ color, name: "legno", map: grain, vertexColors: true, roughness: 0.86 }))
  const batten = new THREE.MeshStandardMaterial({ color: 0x5f3d25, name: "legno", map: grain, roughness: 0.77 })
  const iron = new THREE.MeshStandardMaterial({ name: "ferro", color: 0x685544, metalness: 0.65, roughness: 0.43 })
  function piece(m: THREE.Mesh, x: number, y: number, halfLength: number, halfDepth: number, side: number) {
    m.position.set(x, y, 0)
    m.rotation.order = "YXZ"
    m.castShadow = m.receiveShadow = true
    g.add(m)
    const home = m.position.clone()
    const speed = side * (0.82 + random() * 1.91)
    const velocity = new THREE.Vector3((random() - 0.5) * 1.8, 0.1 + random() * 1.9, speed)
    const start = velocity.clone()
    const yaw = (random() - 0.5) * 2.4
    const flex = (random() - 0.5) * 0.18
    const delay = random() * 0.088
    function pose(hurt: number) {
      m.position.copy(home)
      m.position.z = flex * hurt * 0.51
      m.rotation.set(hurt * flex * 0.61, hurt * flex, 0)
      m.scale.setScalar(1)
      velocity.copy(start)
    }
    function fall(t: number, dt: number) {
      if (t <= delay) return
      const scale = 1 - THREE.MathUtils.smoothstep(t, 7.5, 9.5)
      m.scale.setScalar(scale)
      m.rotation.y += yaw * dt * Math.exp(-t * 2.1)
      const flat = Math.abs(speed) * (t - delay) * 1.8
      const angle = THREE.MathUtils.smoothstep(flat, 0, 1.33) * Math.PI / 2
      m.rotation.x = side * angle + flex * Math.sin(t * 21) * Math.exp(-t * 4)
      velocity.y -= dt * 13.5
      m.position.addScaledVector(velocity, dt)
      const base = (halfLength * Math.abs(Math.cos(m.rotation.x)) + halfDepth * Math.abs(Math.sin(m.rotation.x))) * scale
      if (m.position.y <= base) {
        m.position.y = base
        if (velocity.y < -1.15) velocity.y *= -0.21
        else velocity.y = 0
        velocity.multiplyScalar(Math.exp(-dt * 7))
      }
    }
    return {
      pose, fall,
      impulse(z: number) {
        velocity.z += z
        velocity.y += Math.abs(z) * .28
      }
    }
  }

  const pieces: ReturnType<typeof piece>[] = []
  const half = span / count / 2
  for (let i = 0; i < count; i++) {
    const x = -span / 2 + span * (i + 0.5) / count
    const split = height * (0.33 + random() * 0.36)
    const cuts = 6 + Math.floor(random() * 9)
    const rake = (random() - 0.5) * 0.29
    const edge = Array.from({ length: cuts + 1 }, (_, j) => {
      const t = j === 0 || j === cuts ? j / cuts : (j + random() * 0.86 - 0.43) / cuts
      return new THREE.Vector2(half * (2 * t - 1), split + (t - 0.5) * rake + (random() - 0.5) * 0.29)
    })
    const wood = woods[Math.floor(random() * woods.length)]
    for (const end of [0, height - 0.014 * random()]) {
      const part = plank(edge, end, depth, x)
      const mesh = new THREE.Mesh(part.geometry, wood)
      if (i === count - 2 && end === 0) {
        const handle = new THREE.Mesh(new THREE.TorusGeometry(0.064, 0.012, 8, 24), iron)
        handle.position.set(0, Math.min(height * 0.42, split - 0.23) - part.y, depth / 2 + 0.04)
        const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.025, 0.078, 8).rotateX(Math.PI / 2), iron)
        pin.position.copy(handle.position)
        pin.position.y += 0.065
        pin.position.z -= 0.012
        mesh.add(pin, handle)
      }
      pieces.push(piece(mesh, x, part.y, part.length / 2, depth / 2, random() < 0.5 ? -1 : 1))
    }
  }
  for (const h of [0.19, 0.81]) {
    const brace = new THREE.Mesh(new THREE.BoxGeometry(span, 0.13, depth + 0.07), batten)
    pieces.push(piece(brace, 0, height * h, 0.065, depth / 2 + 0.035, h > 0.5 ? -1 : 1))
    const nail = new THREE.CylinderGeometry(0.018, 0.018, depth + 0.081, 7).rotateX(Math.PI / 2)
    for (let i = 0; i < count; i += 2) {
      const peg = new THREE.Mesh(nail, iron)
      peg.position.x = -span / 2 + span * (i + 0.5) / count
      brace.add(peg)
    }
  }
  let previous: number | null = null, age = 0
  function reset() {
    previous = null
    speedZ = travel = 0
    g.rotation.x = g.rotation.z = 0
    g.visible = true
    g.userData.broken = false
    for (const p of pieces) p.pose(0)
  }
  function update(hp: number, dt: number) {
    if ((hp > 0) !== (previous !== null && previous > 0)) {
      for (const board of g.children) board.castShadow = hp > 0
    }
    if (hp > 0) {
      if (speedZ || travel) {
        const t = Math.min(dt, .1)
        const envelope = Math.exp(-10 * t)
        const s = Math.sin(26 * t), c = Math.cos(26 * t)
        const b = (speedZ + 10 * travel) / 26
        speedZ = envelope * (speedZ * c - (26 * travel + 10 * b) * s)
        travel = envelope * (travel * c + b * s)
        if (Math.abs(travel) + Math.abs(speedZ) < .0005) speedZ = travel = 0
        g.rotation.x = Math.cos(g.rotation.y) * travel
        g.rotation.z = -Math.sin(g.rotation.y) * travel
      }
      if (hp !== previous) for (const p of pieces) p.pose((1 - hp) ** 2)
      g.visible = true
      g.userData.broken = false
    } else {
      // Joining after destruction must not replay it.
      if (previous !== 0) {
        age = previous === null ? 10 : 0
        for (const p of pieces) p.impulse(speedZ * 2.8)
        speedZ = travel = 0
        g.rotation.x = g.rotation.z = 0
      }
      g.userData.broken = true
      g.visible = age < 9.5
      if (g.visible && (age < 3 || age + dt > 7.5)) {
        const steps = Math.ceil(Math.min(dt, 0.12) * 120)
        for (let i = 0; i < steps; i++) {
          const step = Math.min(dt, 0.12) / steps
          age += step
          for (const p of pieces) p.fall(age, step)
        }
      } else age += dt
    }
    previous = hp
  }
  return {
    g, update, reset,
    shock(force: THREE.Vector3) {
      const along = length > width ? -force.x : force.z
      if (previous === 0) {
        if (age < 2) for (const p of pieces) p.impulse(along * 2.2)
      } else speedZ = THREE.MathUtils.clamp(speedZ + 1.9 * along, -2.3, 2.3)
    }
  }
}
