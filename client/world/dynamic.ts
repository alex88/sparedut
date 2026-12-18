/**
 * The moving parts: pickups, frico flags, the culine (hill) circle,
 * the cjar on its track (Spingi il Cjar), the storm wall (La Tampieste),
 * the mitraie turrets that turn and heat up, the doors to break down, the casot's panel to tear off.
 */
import * as THREE from "three"
import { instances } from "../instances.ts"
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js"
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js"
import { distantWeapon } from "../models/detailed.ts"
import { burlapTex, canvasTexture, satinTex, woodTex } from "../models/kit.ts"
import { TEAMS, type MapDef, type PanelDef, type PickupKind, type Team } from "../../shared/map.ts"
import { TURRET } from "../../shared/weapons.ts"
import { breakableDoor } from "./door.ts"
import { pressure } from "../effects/pressure.ts"
import type { P3, WorldFrame } from "../contracts.ts"

export const TEAM_COLOR: Record<Team, THREE.Color> = {
  benandanti: new THREE.Color("#7fd16b"),
  malandanti: new THREE.Color("#d0435a")
}

/** Merges per-vertex-coloured primitives into a single geometry. */
function bake(parts: [THREE.BufferGeometry, string][]): THREE.BufferGeometry {
  const c = new THREE.Color()
  const list = parts.map(([g0, hex]) => {
    const g = g0.index ? g0.toNonIndexed() : g0
    for (const k of Object.keys(g.attributes)) if (k !== "position" && k !== "normal") g.deleteAttribute(k)
    c.set(hex)
    const n = g.getAttribute("position").count
    const col = new Float32Array(n * 3)
    for (let i = 0; i < n; i++) col.set([c.r, c.g, c.b], i * 3)
    g.setAttribute("color", new THREE.BufferAttribute(col, 3))
    return g
  })
  return mergeGeometries(list)!
}

function fricoDisc(r: number, h: number): [THREE.BufferGeometry, string][] {
  const disc = new THREE.CylinderGeometry(r, r * 0.96, h, 36)
  const crust = new THREE.TorusGeometry(r * 0.93, h * 0.55, 8, 36)
  crust.rotateX(Math.PI / 2)
  const out: [THREE.BufferGeometry, string][] = [[disc, "#e8b648"], [crust, "#b8742a"]]
  // crispy bubbles
  for (let i = 0; i < 24; i++) {
    const a = i * 2.4, d = r * Math.sqrt((i + 1) / 36)
    const b = new THREE.SphereGeometry(r * 0.09, 6, 4)
    b.scale(1, 0.4, 1)
    b.translate(Math.cos(a) * d, h / 2, Math.sin(a) * d)
    out.push([b, ["#c27020", "#eb9934", "#ffe191"][i % 3]])
  }
  return out
}

function pickupGeo(kind: PickupKind): THREE.BufferGeometry {
  switch (kind) {
    case "frico": {
      const g = bake(fricoDisc(0.36, 0.09))
      g.rotateX(Math.PI / 2.6)
      return g
    }
    case "gubane": {
      // spiral of golden pastry on a domed base
      const pts: THREE.Vector3[] = []
      for (let i = 0; i <= 80; i++) {
        const a = (i / 80) * Math.PI * 5
        const r = 0.04 + (i / 80) * 0.26
        pts.push(new THREE.Vector3(Math.cos(a) * r, 0.16 - (i / 80) * 0.1, Math.sin(a) * r))
      }
      const tube = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 120, 0.055, 6)
      const dome = new THREE.SphereGeometry(0.32, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2)
      dome.scale(1, 0.45, 1)
      const sugar = new THREE.CylinderGeometry(0.33, 0.33, 0.03, 20)
      sugar.translate(0, -0.01, 0)
      const pastry: [THREE.BufferGeometry, string][] = [[dome, "#914427"], [tube, "#eb9e48"], [sugar, "#78351d"]]
      for (let i = 0; i < 40; i++) {
        const { x, y, z } = pts[i * 2]
        pastry.push([new THREE.IcosahedronGeometry(0.012).translate(x, y + 0.055, z), i % 4 ? "#fff0bc" : "#884e26"])
      }
      return bake(pastry)
    }
    case "sgnape": {
      const prof = [[0, 0], [0.13, 0], [0.14, 0.02], [0.14, 0.34], [0.12, 0.4], [0.05, 0.47], [0.045, 0.62], [0.05, 0.64], [0, 0.64]]
      const bottle = new THREE.LatheGeometry(prof.map(([x, y]) => new THREE.Vector2(x, y)), 14)
      const label = new THREE.CylinderGeometry(0.143, 0.143, 0.14, 14, 1, true)
      label.translate(0, 0.18, 0)
      const cork = new THREE.CylinderGeometry(0.04, 0.035, 0.07, 8)
      cork.translate(0, 0.67, 0)
      const band = new THREE.TorusGeometry(0.143, 0.009, 5, 28).rotateX(Math.PI / 2)
      const g = bake([[bottle, "#69c8b1"], [label, "#144342"], [cork, "#8a6238"],
        [band.clone().translate(0, 0.246, 0), "#ffc466"], [band.translate(0, 0.114, 0), "#ffc466"],
        [new THREE.BoxGeometry(0.068, 0.068, 0.294).rotateZ(Math.PI / 4).translate(0, 0.18, 0), "#ffde8c"]])
      g.translate(0, -0.3, 0)
      return g
    }
    case "munizions": {
      const crate = new RoundedBoxGeometry(0.62, 0.4, 0.44, 2, 0.025)
      const parts: [THREE.BufferGeometry, string][] = [[crate, "#376262"]]
      for (const y of [-0.12, 0.12]) {
        const slat = new RoundedBoxGeometry(0.64, 0.06, 0.46, 1, 0.012)
        slat.translate(0, y, 0)
        parts.push([slat, "#d19a4e"])
      }
      for (let i = 0; i < 5; i++) {
        const b = new THREE.CylinderGeometry(0.035, 0.035, 0.16, 8)
        b.translate(-0.2 + i * 0.1, 0.28, 0)
        const tip = new THREE.ConeGeometry(0.035, 0.07, 8)
        tip.translate(-0.2 + i * 0.1, 0.395, 0)
        parts.push([b, "#c99a3a"], [tip, "#b06a3a"])
      }
      return bake(parts)
    }
    case "lanciafrico": {
      const tube = new THREE.CylinderGeometry(0.13, 0.15, 1.0, 14, 1, true)
      tube.rotateZ(Math.PI / 2.4)
      tube.translate(0, 0.15, 0)
      const ring1 = new THREE.TorusGeometry(0.15, 0.03, 6, 14)
      ring1.rotateY(Math.PI / 2)
      ring1.rotateZ(Math.PI / 2.4 - Math.PI / 2)
      ring1.translate(0.42, 0.33, 0)
      const parts: [THREE.BufferGeometry, string][] = [[tube, "#c4713c"], [ring1, "#8a4a22"]]
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2
        const leg = new THREE.CylinderGeometry(0.02, 0.02, 0.6, 5)
        leg.rotateZ(0.35)
        leg.rotateY(a)
        leg.translate(Math.cos(a) * 0.1, -0.2, -Math.sin(a) * 0.1)
        parts.push([leg, "#4a3a2a"])
      }
      const disc = fricoDisc(0.12, 0.04).map(([g, c]) => {
        g.rotateZ(Math.PI / 2.4)
        g.translate(0.5, 0.36, 0)
        return [g, c] as [THREE.BufferGeometry, string]
      })
      return bake([...parts, ...disc])
    }
  }
}

const KIND_GLOW: Record<PickupKind, string> = {
  frico: "#ffc94a",
  gubane: "#ff9a4a",
  sgnape: "#9ef2c8",
  munizions: "#ffe08a",
  lanciafrico: "#ff7a3a"
}

/** Glowing ring on the ground, additive. */
function glowMaterial(color: THREE.Color | string, opacity = 0.6): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({ color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })
}

/** The mitraie on a tripod with its shield: `yaw` turns the shield and the gun, `pitch` only the gun. */
/** Fit a copy to the existing world prop. Each world owns and disposes its own meshes. */
function placedModel(id: "mitraie" | "panel", size: THREE.Vector3, center: THREE.Vector3) {
  const shape = distantWeapon(id)?.clone()
  if (!shape) return null
  const bounds = new THREE.Box3().setFromObject(shape, true)
  shape.position.sub(bounds.getCenter(new THREE.Vector3()))
  shape.traverse((part) => {
    if (!(part instanceof THREE.Mesh)) return
    part.geometry = part.geometry.clone()
    part.material = part.material.clone()
    part.castShadow = true
    part.receiveShadow = true
  })
  const g = new THREE.Group()
  g.scale.copy(size).divide(bounds.getSize(new THREE.Vector3()))
  g.position.copy(center)
  g.add(shape)
  return g
}

function turretModel(envMap: THREE.Texture | null) {
  const steel = new THREE.MeshStandardMaterial({ color: "#595752", map: satinTex(), metalness: 0.5, roughness: 0.45, envMap })
  const dark = new THREE.MeshStandardMaterial({ color: "#2a2c2e", metalness: 0.4, roughness: 0.55, envMap })
  const olive = new THREE.MeshStandardMaterial({ color: "#334739", map: satinTex(), metalness: 0.3, roughness: 0.7 })
  const wood = new THREE.MeshLambertMaterial({ color: "#7a5030", map: woodTex() })
  const brass = new THREE.MeshStandardMaterial({ color: "#c9a043", metalness: 0.6, roughness: 0.35 })
  const hot = new THREE.MeshStandardMaterial({ color: "#52534d", map: satinTex(), metalness: 0.5, roughness: 0.4, emissive: new THREE.Color(0, 0, 0), envMap })
  const root = new THREE.Group()
  const mesh = (g: THREE.BufferGeometry, m: THREE.Material, parent: THREE.Object3D, x = 0, y = 0, z = 0) => {
    const o = new THREE.Mesh(g, m)
    o.position.set(x, y, z)
    o.castShadow = true
    parent.add(o)
    return o
  }
  // tripod: three legs from the pivot to the ground
  const PIV = TURRET.pivot
  for (const a of [Math.PI, Math.PI / 3, -Math.PI / 3]) {
    const foot = new THREE.Vector3(Math.sin(a) * 0.75, 0, Math.cos(a) * 0.75)
    const top = new THREE.Vector3(0, PIV - 0.1, 0)
    const leg = mesh(new THREE.CylinderGeometry(0.03, 0.04, foot.distanceTo(top), 6), dark, root)
    leg.position.copy(foot).add(top).multiplyScalar(0.5)
    leg.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), top.clone().sub(foot).normalize())
  }
  mesh(new THREE.CylinderGeometry(0.07, 0.09, 0.2, 10), dark, root, 0, PIV - 0.1, 0)
  const yawG = new THREE.Group()
  yawG.position.y = PIV
  root.add(yawG)
  // the shield, curved, with the slit for aiming
  const shield = new THREE.CylinderGeometry(1.6, 1.6, 0.66, 18, 1, true, -0.28, 0.56).rotateY(Math.PI).translate(0, 0, 1.6)
  const sh = mesh(shield, olive, yawG, 0, -0.12, -0.42)
  ;(sh.material as THREE.Material).side = THREE.DoubleSide
  mesh(new THREE.BoxGeometry(0.06, 0.4, 0.06), dark, yawG, 0, -0.1, -0.3)
  const pitchG = new THREE.Group()
  yawG.add(pitchG)
  const standIn = new THREE.Group()
  pitchG.add(standIn)
  // the gun: water jacket (reddens with heat), receiver, spade grips
  mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.75, 16).rotateX(Math.PI / 2), hot, standIn, 0, 0.06, -0.55)
  mesh(new THREE.CylinderGeometry(0.03, 0.035, 0.18, 10).rotateX(Math.PI / 2), dark, standIn, 0, 0.06, -1.0)
  const muzzle = new THREE.Object3D()
  muzzle.position.set(0, 0.06, -1.1)
  pitchG.add(muzzle)
  mesh(new THREE.BoxGeometry(0.16, 0.15, 0.4), steel, standIn, 0, 0.05, -0.02)
  mesh(new THREE.BoxGeometry(0.12, 0.02, 0.2), steel, standIn, 0, 0.13, 0.05)
  for (const gx of [-0.09, 0.09]) {
    mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.12, 8), wood, standIn, gx, 0.04, 0.3)
    mesh(new THREE.BoxGeometry(0.02, 0.02, 0.12), dark, standIn, gx, 0.1, 0.24)
    mesh(new THREE.BoxGeometry(0.02, 0.02, 0.12), dark, standIn, gx, -0.02, 0.24)
  }
  // ammo box and belt
  mesh(new THREE.BoxGeometry(0.14, 0.18, 0.28), olive, standIn, 0.2, -0.05, 0)
  for (let i = 0; i < 5; i++) mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.06, 6).rotateZ(Math.PI / 2), brass, standIn, 0.11, 0.06 - i * 0.02, -0.02)
  const heated = [hot]
  function dress() {
    if (!standIn.visible) return
    const model = placedModel("mitraie", new THREE.Vector3(0.37, 0.3, 1.4), new THREE.Vector3(0.051, 0.013, -0.4))
    if (!model) return
    model.traverse((o) => {
      if (o instanceof THREE.Mesh && ["fir", "stained"].includes(o.material.name)) heated.push(o.material)
    })
    pitchG.add(model)
    // The fitted mesh is recentered and scaled. Transfer its marker into
    // the same moving frame as the stand-in's marker.
    const tip = model.getObjectByName("muzzle")
    if (tip) pitchG.worldToLocal(tip.getWorldPosition(muzzle.position))
    standIn.visible = false
  }
  // steam when overheated: puffs rising from the jacket
  const steamMat = new THREE.MeshBasicMaterial({ color: "#e8eef0", transparent: true, opacity: 0.35, depthWrite: false })
  const steam = Array.from({ length: 5 }, (_, i) => {
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), steamMat)
    m.position.set(0, 0.12, -0.3 - i * 0.12)
    m.visible = false
    pitchG.add(m)
    return m
  })
  return { root, yawG, pitchG, dress, heated, steam, muzzle }
}

/**
 * A closed gate of the training's fair (the size of its block): a tall fence of posts and rails
 * with a striped pole along the top, as high as the way it closes, so nobody tries to jump it.
 * One merged mesh per gate.
 */
function gateModel(min: readonly number[], max: readonly number[]) {
  const w = max[0] - min[0]
  const h = max[1] - min[1]
  const d = max[2] - min[2]
  const alongZ = d > w
  const span = alongZ ? d : w
  const thick = alongZ ? w : d
  /** A box `len` long across the way, centred at `a` along it and `y` up. */
  const across = (a: number, y: number, len: number, height: number, depth: number) => {
    const g = new THREE.BoxGeometry(alongZ ? depth : len, height, alongZ ? len : depth)
    g.translate(alongZ ? 0 : a, y, alongZ ? a : 0)
    return g
  }
  const parts: [THREE.BufferGeometry, string][] = []
  const posts = Math.max(2, Math.round(span / 3) + 1)
  for (let i = 0; i < posts; i++) parts.push([across(-span / 2 + (span * i) / (posts - 1), 0, 0.16, h, thick * 0.6), "#5a3c22"])
  for (let k = 0; k < 5; k++) parts.push([across(0, -h / 2 + 0.35 + k * ((h - 0.9) / 4), span, 0.14, thick * 0.35), k % 2 ? "#8a6038" : "#7a5434"])
  // the striped pole on top, red and white like a level crossing
  const stripes = Math.max(2, Math.round(span / 0.8))
  for (let i = 0; i < stripes; i++) parts.push([across(-span / 2 + (span * (i + 0.5)) / stripes, h / 2 - 0.12, span / stripes, 0.22, thick * 0.7), i % 2 ? "#f2ead8" : "#c0392b"])
  const m = new THREE.Mesh(bake(parts), new THREE.MeshLambertMaterial({ vertexColors: true }))
  m.castShadow = true
  m.position.set((min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2)
  m.visible = false
  return m
}

/**
 * A panel in its wall (the size of its block): weathered planks with battens on the inward side.
 * `board` is what comes away; `gap` is what stays once it has: splintered plank ends on the sill
 * and under the lintel, shown only then.
 */
function panelModel(p: PanelDef) {
  const g = new THREE.Group()
  const w = Math.abs(p.max[0] - p.min[0]) * Math.abs(p.inward[2]) + Math.abs(p.max[2] - p.min[2]) * Math.abs(p.inward[0])
  const h = p.max[1] - p.min[1]
  const d = 0.06
  const plank = new THREE.MeshLambertMaterial({ color: "#86603c", map: woodTex() })
  const dark = new THREE.MeshLambertMaterial({ color: "#5c3f26", map: woodTex() })
  const board = new THREE.Group()
  const standIn = new THREE.Group()
  board.add(standIn)
  function dress() {
    if (!standIn.visible) return
    const model = placedModel("panel", new THREE.Vector3(w, h, 0.13), new THREE.Vector3())
    if (!model) return
    board.add(model)
    standIn.visible = false
  }
  const n = 4
  for (let i = 0; i < n; i++) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w / n - 0.012, h - 0.01, d), i % 2 ? dark : plank)
    m.position.x = -w / 2 + (w * (i + 0.5)) / n
    standIn.add(m)
  }
  for (const y of [-h * 0.3, h * 0.3]) {
    const b = new THREE.Mesh(new THREE.BoxGeometry(w - 0.06, 0.08, 0.03), dark)
    b.position.set(0, y, d / 2 + 0.015)
    standIn.add(b)
  }
  g.add(board)
  const gap = new THREE.Group()
  for (let i = 0; i < 7; i++) {
    const top = i % 2 === 0
    const s = new THREE.Mesh(new THREE.BoxGeometry(0.05 + (i % 3) * 0.03, 0.05 + ((i * 7) % 5) * 0.025, 0.04), i % 3 ? plank : dark)
    s.position.set(-w / 2 + 0.07 + (i * (w - 0.14)) / 6, top ? h / 2 - 0.03 : -h / 2 + 0.03, 0)
    s.rotation.z = ((i * 37) % 9 - 4) * 0.06
    gap.add(s)
  }
  gap.visible = false
  g.add(gap)
  g.position.set((p.min[0] + p.max[0]) / 2, (p.min[1] + p.max[1]) / 2, (p.min[2] + p.max[2]) / 2)
  // the board's face looks out of the wall, its battens into the room
  g.rotation.y = Math.atan2(p.inward[0], p.inward[2])
  return { g, board, gap, dress }
}

export function createDynamic(scene: THREE.Object3D, envMap: THREE.Texture | null, map: MapDef) {
  const { pickups: PICKUPS, hill: HILL, track: TRACK } = map
  // --- turrets and doors ---
  const turrets = map.turrets.map((spot) => {
    const t = turretModel(envMap)
    t.root.position.set(spot.at[0], spot.at[1], spot.at[2])
    scene.add(t.root)
    return { ...t, spot, yaw: spot.yaw, pitch: 0 }
  })
  const doors = map.doors.map((d) => {
    if (d.furniture) {
      const g = new THREE.Group()
      g.name = d.name
      for (const m of scene.children.filter((o) => o.userData.prop === d.name)) g.add(m)
      scene.add(g)
      // Furniture is baked in map coordinates. A damped rattle returns it
      // exactly to the collider unless the host removes it first.
      const recoil = new THREE.Vector3()
      let age = 1
      return {
        g,
        reset() { g.visible = true; age = 1; g.position.setScalar(0) },
        shock(force: THREE.Vector3) { recoil.copy(force); age = 0 },
        update(hp: number, dt: number) {
          g.visible = hp > 0
          if (age >= 1) return
          age += dt
          g.position.copy(recoil).multiplyScalar(age >= 1 ? 0 : .065 * Math.sin(30 * age) * Math.exp(-8 * age))
        }
      }
    }
    const door = breakableDoor(d)
    scene.add(door.g)
    return door
  })
  const panels = (map.panels ?? []).map((p) => {
    const m = panelModel(p)
    scene.add(m.g)
    // the same board lying flat on the ground, where its carrier fell
    const dropped = panelModel(p)
    const loose = dropped.g
    loose.rotation.set(-Math.PI / 2, 0, 0.4)
    loose.visible = false
    scene.add(loose)
    return { ...m, loose, dressLoose: dropped.dress }
  })
  // The training's gates: drawn only while they close the way. Open is how a plain map's physics starts.
  const gates = (map.gates ?? []).map((g) => {
    const m = gateModel(g.min, g.max)
    scene.add(m)
    return m
  })
  const hotColor = new THREE.Color()
  // --- pickups ---
  const pickMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.1, envMap, emissive: "#3a2410", emissiveIntensity: 0.6 })
  const ghostMat = new THREE.MeshBasicMaterial({ color: "#fff4dc", transparent: true, opacity: 0.16, depthWrite: false })
  // One additive draw for the floor rings. The pickups themselves
  // share a pair of batches per shape (solid and waiting to respawn).
  const ringGeo = new THREE.RingGeometry(0.45, 0.62, 32).rotateX(-Math.PI / 2)
  const batch = (geo: THREE.BufferGeometry, mat: THREE.Material) => {
    const mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, PICKUPS.length))
    mesh.count = 0
    mesh.frustumCulled = false
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    scene.add(mesh)
    return mesh
  }
  const rings = batch(ringGeo, glowMaterial("#ffffff", .55))
  rings.setColorAt(0, new THREE.Color())
  const shapes = new Map<PickupKind, { solid: THREE.InstancedMesh; ghost: THREE.InstancedMesh }>()
  const pickups = PICKUPS.map((p, i) => {
    let pair = shapes.get(p.kind)
    if (!pair) {
      const geo = pickupGeo(p.kind)
      shapes.set(p.kind, pair = { solid: batch(geo, pickMat), ghost: batch(geo, ghostMat) })
    }
    const [x, y, z] = p.at
    const bounds = new THREE.Sphere(new THREE.Vector3(x, y + .65, z), 1.4)
    return { ...pair, phase: i * 1.7, x, y, z, bounds, colour: new THREE.Color(KIND_GLOW[p.kind]) }
  })
  const parts = [rings, ...Array.from(shapes.values()).flatMap(p => [p.solid, p.ghost])]
  const transform = new THREE.Matrix4()
  const view = new THREE.Frustum()

  // --- frico flags ---
  const flags = TEAMS.map((team) => {
    const g = new THREE.Group()
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 3.2, 8), new THREE.MeshLambertMaterial({ color: "#5a3c22", map: woodTex() }))
    pole.position.y = 1.6
    const wheel = new THREE.Mesh(bake(fricoDisc(0.55, 0.18)), pickMat)
    wheel.rotation.x = Math.PI / 2
    wheel.position.y = 3.55
    const cloth = canvasTexture("flag-" + team, 384, 256, (ctx, w, h) => {
      ctx.fillStyle = TEAM_COLOR[team].getStyle()
      ctx.fillRect(0, 0, w, h)
      ctx.strokeStyle = ctx.fillStyle = "#ffe3a1"
      ctx.lineWidth = 6
      ctx.strokeRect(12, 12, w - 24, h - 24)
      ctx.translate(w / 2, h / 2)
      const points = team === "benandanti" ? 16 : 8
      ctx.beginPath()
      for (let i = 0; i < points; i++) {
        const angle = 2 * Math.PI * i / points
        const radius = i % 2 ? 36 : 94
        ctx.lineTo(Math.cos(angle) * radius, Math.sin(angle) * radius)
      }
      ctx.closePath()
      ctx.fill()
      ctx.fillStyle = "#143232"
      ctx.beginPath()
      ctx.arc(0, 0, 22, 0, 2 * Math.PI)
      ctx.fill()
    })
    const bannerGeo = new THREE.PlaneGeometry(1.3, 0.85, 24, 4)
    bannerGeo.translate(0.7, 0, 0)
    const banner = new THREE.Mesh(bannerGeo, new THREE.MeshLambertMaterial({ map: cloth, side: THREE.DoubleSide, emissive: TEAM_COLOR[team], emissiveIntensity: 0.14 }))
    banner.position.y = 2.55
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 30, 12, 1, true), new THREE.ShaderMaterial({
      uniforms: { uColor: { value: TEAM_COLOR[team] } },
      vertexShader: "varying float vY; void main() { vY = position.y / 30.0 + 0.5; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      fragmentShader: "uniform vec3 uColor; varying float vY; void main() { gl_FragColor = vec4(uColor * pow(1.0 - vY, 3.0) * 0.32, 1.0); }",
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide
    }))
    beam.position.y = 15
    const base = new THREE.Mesh(new THREE.RingGeometry(0.9, 1.3, 40).rotateX(-Math.PI / 2), glowMaterial(TEAM_COLOR[team], 0.5))
    base.position.y = 0.03
    g.add(pole, wheel, banner, beam, base)
    g.visible = false
    scene.add(g)
    const rest = Float32Array.from(bannerGeo.getAttribute("position").array)
    return { team, g, wheel, banner, beam, base, rest }
  })

  // --- culine ---
  const hillMat = new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color(1, 1, 1) }, uTime: { value: 0 }, uPulse: { value: 0 } },
    vertexShader: "varying vec2 vP; void main() { vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: /* glsl */ `
      uniform vec3 uColor; uniform float uTime, uPulse;
      varying vec2 vP;
      void main() {
        float r = length(vP) / ${HILL.radius.toFixed(2)};
        float edge = smoothstep(0.86, 0.98, r) * (1.0 - smoothstep(0.98, 1.02, r));
        float a = atan(vP.y, vP.x);
        float dash = step(0.5, fract(a * 6.0 / 3.14159 + uTime * 0.25));
        float inner = smoothstep(0.8, 0.84, r) * (1.0 - smoothstep(0.84, 0.86, r)) * dash;
        float fill = 0.10 * smoothstep(0.2, 1.0, r);
        float p = 1.0 + uPulse * (0.6 * sin(uTime * 7.0));
        gl_FragColor = vec4(uColor * (edge * 1.3 + inner * 0.8 + fill) * p, 1.0);
      }`,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2
  })
  const hillDisc = new THREE.Mesh(new THREE.CircleGeometry(HILL.radius + 0.1, 72), hillMat)
  hillDisc.rotation.x = -Math.PI / 2
  hillDisc.position.set(HILL.at[0], HILL.at[1] + 0.05, HILL.at[2])
  const curtainMat = new THREE.ShaderMaterial({
    uniforms: { uColor: hillMat.uniforms.uColor, uTime: hillMat.uniforms.uTime, uPulse: hillMat.uniforms.uPulse },
    vertexShader: "varying float vY; void main() { vY = uv.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: "uniform vec3 uColor; uniform float uTime, uPulse; varying float vY; void main() { float p = 1.0 + uPulse * 0.6 * sin(uTime * 7.0); gl_FragColor = vec4(uColor * pow(1.0 - vY, 2.0) * 0.35 * p, 1.0); }",
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide
  })
  const curtain = new THREE.Mesh(new THREE.CylinderGeometry(HILL.radius, HILL.radius, 2.4, 72, 1, true), curtainMat)
  curtain.position.set(HILL.at[0], HILL.at[1] + 1.2, HILL.at[2])
  const hill = new THREE.Group()
  hill.add(hillDisc, curtain)
  hill.visible = false
  scene.add(hill)
  const neutral = new THREE.Color("#fff6e0")
  const amber = new THREE.Color("#ffb347")

  // --- the cjar and its track ---
  const cart = new THREE.Group()
  const wheels: THREE.Mesh[] = []
  {
    const wood = new THREE.MeshLambertMaterial({ color: "#8a5a34", map: woodTex() })
    const dark = new THREE.MeshLambertMaterial({ color: "#5a3a22", map: woodTex() })
    const hay = new THREE.MeshLambertMaterial({ color: "#f5ce70", map: burlapTex() })
    const L = 1.5, W = 0.85, bed = 0.62
    const boxes: [number, number, number, number, number, number, THREE.Material][] = [
      [L * 2, 0.12, W * 2, 0, bed, 0, wood],
      [L * 2, 0.45, 0.07, 0, bed + 0.3, -W, wood],
      [L * 2, 0.45, 0.07, 0, bed + 0.3, W, wood],
      [0.07, 0.6, W * 2, -L, bed + 0.36, 0, wood],
      [0.07, 0.6, W * 2, L, bed + 0.36, 0, wood],
      [0.1, 0.1, W * 2 + 0.5, -L * 0.6, 0.55, 0, dark],
      [0.1, 0.1, W * 2 + 0.5, L * 0.6, 0.55, 0, dark]
    ]
    for (const [w, h, d, x, y, z, m] of boxes) {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m)
      mesh.position.set(x, y, z)
      mesh.castShadow = true
      cart.add(mesh)
    }
    // the drawbar, for pulling
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2, 6).rotateZ(Math.PI / 2), dark)
    pole.position.set(L + 0.95, 0.45, 0)
    cart.add(pole)
    // One spinning mesh per wheel, with a clear gap between the spokes.
    const parts: [THREE.BufferGeometry, string][] = [
      [new THREE.TorusGeometry(0.5, 0.055, 8, 32), "#aa6735"],
      [new THREE.TorusGeometry(0.54, 0.025, 6, 32), "#243738"],
      [new THREE.CylinderGeometry(0.13, 0.13, 0.19, 16).rotateX(Math.PI / 2), "#5b351f"],
      [new THREE.CylinderGeometry(0.08, 0.08, 0.21, 12).rotateX(Math.PI / 2), "#e8ac55"]
    ]
    for (let k = 0; k < 6; k++) parts.push([new THREE.BoxGeometry(0.05, 1, 0.05).rotateZ(k * Math.PI / 6), "#81522f"])
    const wheelGeo = bake(parts)
    const wheelMat = new THREE.MeshLambertMaterial({ vertexColors: true })
    for (const x of [-L * 0.6, L * 0.6]) for (const z of [-W - 0.2, W + 0.2]) {
      const wheel = new THREE.Mesh(wheelGeo, wheelMat)
      wheel.position.set(x, 0.55, z)
      wheel.castShadow = true
      cart.add(wheel)
      wheels.push(wheel)
    }
    // the load: a heap of hay
    const r = (i: number) => (Math.sin(i * 12.9898) * 43758.5453) % 1
    for (let i = 0; i < 7; i++) {
      const lump = new THREE.Mesh(new THREE.SphereGeometry(0.7, 10, 7), hay)
      lump.scale.set(1 + Math.abs(r(i)) * 0.4, 0.55, 0.9)
      lump.position.set(-1 + i * 0.33, bed + 0.5 + Math.abs(r(i + 9)) * 0.2, (r(i + 3) - 0.5) * 0.4)
      lump.castShadow = true
      cart.add(lump)
    }
  }
  const pushRing = new THREE.Mesh(new THREE.RingGeometry(3.7, 4, 48).rotateX(-Math.PI / 2), glowMaterial("#7fd16b", 0.5))
  pushRing.position.y = 0.05
  cart.add(pushRing)
  cart.visible = false
  scene.add(cart)

  // the track: a dashed ribbon just above the ground
  const trail = (() => {
    const pos: number[] = []
    const uv: number[] = []
    let along = 0
    for (let i = 1; i < TRACK.length; i++) {
      const a = TRACK[i - 1]
      const b = TRACK[i]
      const dx = b[0] - a[0]
      const dz = b[2] - a[2]
      const len = Math.hypot(dx, b[1] - a[1], dz)
      const nx = (-dz / Math.max(1e-6, Math.hypot(dx, dz))) * 0.18
      const nz = (dx / Math.max(1e-6, Math.hypot(dx, dz))) * 0.18
      const y0 = a[1] + 0.06
      const y1 = b[1] + 0.06
      const quad = [
        [a[0] - nx, y0, a[2] - nz, along], [a[0] + nx, y0, a[2] + nz, along], [b[0] + nx, y1, b[2] + nz, along + len],
        [a[0] - nx, y0, a[2] - nz, along], [b[0] + nx, y1, b[2] + nz, along + len], [b[0] - nx, y1, b[2] - nz, along + len]
      ]
      for (const [x, y, z, u] of quad) {
        pos.push(x, y, z)
        uv.push(u, 0)
      }
      along += len
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3))
    g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2))
    const mat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 } },
      vertexShader: "varying float vU; void main() { vU = uv.x; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      fragmentShader: "uniform float uTime; varying float vU; void main() { float d = step(0.5, fract(vU * 0.5 - uTime * 0.6)); gl_FragColor = vec4(vec3(1.0, 0.9, 0.6) * d * 0.5, 1.0); }",
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -2
    })
    const m = new THREE.Mesh(g, mat)
    m.visible = false
    scene.add(m)
    return { m, mat }
  })()
  let cartLast: { x: number; z: number } | null = null
  let wheelA = 0

  // --- the storm: a closing wall of hail ---
  const stormMat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 } },
    vertexShader: "varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: /* glsl */ `
      uniform float uTime;
      varying vec2 vUv;
      float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      void main() {
        // falling streaks of hail, denser at the bottom
        vec2 q = vec2(vUv.x * 900.0, vUv.y * 40.0 + uTime * 9.0);
        float streak = step(0.93, h(floor(q))) * (1.0 - fract(q.y));
        float base = 0.28 + 0.2 * (1.0 - vUv.y);
        vec3 col = mix(vec3(0.35, 0.45, 0.6), vec3(0.85, 0.92, 1.0), streak);
        gl_FragColor = vec4(col, base + streak * 0.5);
      }`,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    fog: false
  })
  const storm = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 70, 96, 1, true), stormMat)
  storm.renderOrder = 2
  storm.visible = false
  scene.add(storm)

  return {
    barriers: [...doors.map((d) => d.g), ...panels.map((p) => p.board), ...gates],
    shock(at: P3, radius: number, trace: NonNullable<WorldFrame["trace"]>) {
      const centre = new THREE.Vector3(...at)
      const point = new THREE.Vector3()
      for (const [i, d] of map.doors.entries()) {
        const { min, max } = d
        point.set((min[0]+max[0])/2, (min[1]+max[1])/2, (min[2]+max[2])/2)
        const strength = pressure(centre, point, radius, trace, i)
        if (strength) doors[i].shock(point.sub(centre).setLength(strength))
      }
    },
    resetDoors() {
      for (const door of doors) door.reset()
    },
    turretMuzzle(i: number) {
      return turrets[i]?.muzzle
    },
    update(dt: number, t: number, frame: WorldFrame) {
      turrets.forEach((tu, i) => {
        const v = frame.turrets[i]
        const yaw = v?.manned ? v.yaw : tu.spot.yaw
        const pitch = v?.manned ? v.pitch : -0.05
        // the gun follows its user's aim; when idle it straightens back
        let dy = yaw - tu.yaw
        dy -= Math.round(dy / (2 * Math.PI)) * 2 * Math.PI
        // its own gunner's view has no handheld inertia: the gun is exactly where they aim
        const k = v?.mine ? 1 : Math.min(1, dt * (v?.manned ? 25 : 3))
        tu.yaw += dy * k
        tu.pitch += (pitch - tu.pitch) * k
        tu.yawG.rotation.y = tu.yaw
        tu.pitchG.rotation.x = tu.pitch
        // recoil: back along the barrel, the pivot stays put
        const back = v?.recoil ?? 0
        tu.pitchG.position.set(0, -Math.sin(tu.pitch) * back, Math.cos(tu.pitch) * back)
        const heat = v?.heat ?? 0
        hotColor.setRGB(1.6 * heat * heat, 0.35 * heat * heat * heat, 0)
        if (v?.jammed) hotColor.multiplyScalar(0.8 + 0.4 * Math.sin(t * 9))
        tu.dress()
        for (const surface of tu.heated) surface.emissive.copy(hotColor)
        tu.steam.forEach((m, j) => {
          m.visible = !!v?.jammed
          if (!m.visible) return
          const ph = (t * 0.8 + j * 0.2) % 1
          m.position.y = 0.12 + ph * 0.7
          m.scale.setScalar(0.6 + ph * 1.4)
        })
      })
      doors.forEach((d, i) => d.update(frame.doors[i] ?? 1, dt))
      for (let i = 0; i < panels.length; i++) {
        // null is "off", its gap open; a panel the frame does not mention is on its wall
        const tear = i < frame.panels.length ? frame.panels[i] : 0
        const p = panels[i]
        p.dress()
        p.board.visible = tear !== null
        p.gap.visible = tear === null
        // while being torn off it shakes and leans into the room, more as the tear goes on
        const k = tear ?? 0
        p.board.rotation.set(Math.sin(t * 31) * 0.03 * k, 0, Math.sin(t * 23) * 0.02 * k)
        p.board.position.z = 0.06 * k
        const lying = frame.lyingPanels[i] ?? null
        p.loose.visible = lying !== null
        if (lying) {
          p.dressLoose()
          p.loose.position.set(lying[0], lying[1] + 0.04, lying[2])
        }
      }
      for (let i = 0; i < gates.length; i++) gates[i].visible = frame.gates[i] ?? false
      const c = frame.cart
      cart.visible = trail.m.visible = !!c
      if (c) {
        cart.position.set(c.at[0], c.at[1], c.at[2])
        // the cjar faces along the track: its length is on the x axis
        cart.rotation.y = c.yaw + Math.PI / 2
        if (cartLast) wheelA -= Math.hypot(c.at[0] - cartLast.x, c.at[2] - cartLast.z) / 0.55
        cartLast = { x: c.at[0], z: c.at[2] }
        for (const w of wheels) w.rotation.z = wheelA
        ;(pushRing.material as THREE.MeshBasicMaterial).color.copy(c.contested ? amber : c.pushers > 0 ? TEAM_COLOR.benandanti : neutral)
        trail.mat.uniforms.uTime.value = t
      } else cartLast = null
      const s = frame.storm
      storm.visible = !!s
      if (s) {
        storm.position.set(s.x, 20, s.z)
        storm.scale.set(s.radius, 1, s.radius)
        stormMat.uniforms.uTime.value = t
      }
      const eye = frame.camera
      view.setFromProjectionMatrix(transform.multiplyMatrices(eye.projectionMatrix, eye.matrixWorldInverse))
      for (const mesh of parts) mesh.count = 0
      pickups.forEach((p, i) => {
        const state = frame.pickups[i] ?? "up"
        if (state === "absent") return
        if (map.id !== "maran" && map.id !== "predil" && !view.intersectsSphere(p.bounds)) return
        const mesh = state === "up" ? p.solid : p.ghost
        const y = p.y + 1 + Math.sin(t * 2 + p.phase) * .12
        mesh.setMatrixAt(mesh.count++, transform.makeRotationY(t * 1.3 + p.phase).setPosition(p.x, y, p.z))
        if (state !== "up") return
        const size = 1 + Math.sin(t * 3 + p.phase) * .08
        rings.setColorAt(rings.count, p.colour)
        rings.setMatrixAt(rings.count++, transform.makeScale(size, 1, size).setPosition(p.x, p.y + .04, p.z))
      })
      for (const mesh of parts) instances(mesh, mesh.count)

      for (const f of flags) {
        const v = frame.flags?.[f.team]
        f.g.visible = !!v
        if (!v) continue
        f.g.position.set(v.pos[0], v.pos[1], v.pos[2])
        const carried = v.state === "carried"
        f.g.scale.setScalar(carried ? 0.45 : 1)
        f.g.rotation.z = v.state === "dropped" ? 0.22 : 0
        f.beam.visible = !carried
        f.base.visible = v.state === "base"
        f.wheel.rotation.z = t * 0.8
        // the banner waves
        const pos = f.banner.geometry.getAttribute("position") as THREE.BufferAttribute
        for (let i = 0; i < pos.count; i++) {
          const x = f.rest[i * 3]
          const y = f.rest[i * 3 + 1]
          pos.setY(i, y + 0.025 * x * Math.cos(5 * x - 5 * t))
          pos.setZ(i, (Math.sin(x * 3.2 - t * 6 + y) * 0.12 + Math.cos(x * 11 - t * 8) * 0.028) * x)
        }
        pos.needsUpdate = true
        f.banner.geometry.computeVertexNormals()
      }

      hill.visible = !!frame.hill
      if (frame.hill) {
        const h = frame.hill
        const u = hillMat.uniforms
        u.uTime.value = t
        u.uPulse.value = h.contested ? 1 : 0
        const target = h.contested ? amber : h.owner ? TEAM_COLOR[h.owner] : neutral
        ;(u.uColor.value as THREE.Color).lerp(target, Math.min(1, dt * 6))
      }
    }
  }
}
