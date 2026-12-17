/**
 * A map's visible world, built from the same data as the collisions
 * (`shared/maps/`). Everything you can touch matches the blocks and ramps; on top there
 * are only thin decorations: windows, arches, roofs, statues, signs.
 * Gemona (Duomo, bell tower, Comune) is drawn here; the other maps add their
 * monuments through a scenery (`client/world/maps/`).
 * Static geometry merged by material, instanced repeats, canvas textures.
 */
import * as THREE from "three"
import { buildingBlocks, type Block, type Building, type MapDef, type Mat } from "../shared/map.ts"
import { CAMPANILE, COMUNE, DUOMO, G_DUOMO, G_LOW, G_MID } from "../shared/maps/glemone.ts"
import type { WorldFrame, WorldScene, Quality } from "./contracts.ts"
import { makeSky, makeTown, nearGround, SKIES } from "./world/backdrop.ts"
import { atmosphere } from "./world/atmosphere.ts"
import { createDynamic } from "./world/dynamic.ts"
import { buildGlemone, chest, cistern, foothills, plazaWall, townElevation } from "./world/maps/glemone.ts"
import { SCENERY } from "./world/maps/index.ts"
import type { K, SceneryKit, SceneryLive } from "./world/scenery.ts"
import { archPanel, archRing, Batch, boxAt, cylBetween, face, faceMatrix, Inst, orient, quad, rng, spandrel, sphere, tri, vault, type V } from "./world/geo.ts"
import { atlasDisc, atlasQuad, makeAtlas, makeSignSheet, makeTextures, setAnisotropy, type Region, type SignSpec } from "./world/tex.ts"

const SCALES: Record<K, number> = {
  pietra: 3,
  pietraChiara: 3,
  intonaco: 4,
  porfido: 2.5,
  legno: 2,
  cassa: 1,
  fen: 1.5,
  coppi: 2,
  erba: 3,
  marmo: 2.5,
  ferro: 1,
  pavimento: 1.6,
  stoffa: 1,
  vetro: 1,
  luce: 1,
  acqua: 3,
  terra: 3,
  roccia: 4,
  sacs: 1.2,
  atlas: 1
}

const C = (hex: string) => new THREE.Color(hex)
const PLASTER: Partial<Record<Mat, string>> = {
  intonacoOcra: "#e0ac66",
  intonacoRosa: "#e3a090",
  intonacoBianco: "#efe8d8",
  intonacoGiallo: "#ecc864"
}
const PALETTE = ["#e0ac66", "#e3a090", "#efe8d8", "#ecc864", "#d98f6a", "#e8d2b0", "#c9b48a", "#f0dcb8"]
const SHUTTERS = ["#4d6b3a", "#3f5e45", "#6b4a2e", "#7d8f74", "#5e3326", "#56704f"].map(C)

/** A map's ground: `terreno` blocks and ramps. */
function groundOf(map: MapDef) {
  const terrain = map.blocks.filter((b) => b.look === "terreno")
  return (x: number, z: number): number => {
    for (const w of map.wedges) {
      if (x >= w.x0 && x <= w.x1 && z >= w.z0 && z <= w.z1) return w.y0 + ((w.y1 - w.y0) * (z - w.z0)) / (w.z1 - w.z0)
    }
    let y = -Infinity
    for (const b of terrain) if (x >= b.min[0] && x <= b.max[0] && z >= b.min[2] && z <= b.max[2]) y = Math.max(y, b.max[1])
    return y === -Infinity ? 0 : y
  }
}

type Rect = { minX: number; maxX: number; minZ: number; maxZ: number }
/** Is a point just outside a façade free (neither inside another building nor outside the world)? */
function openOf(map: MapDef) {
  const solids: Rect[] = map.buildings.map((b) => ({ minX: b.min[0], maxX: b.max[0], minZ: b.min[2], maxZ: b.max[2] }))
  if (map.id === "glemone") solids.push(DUOMO, COMUNE, CAMPANILE)
  const { minX, maxX, minZ, maxZ } = map.bounds
  return (x: number, z: number): boolean => {
    if (x < minX || x > maxX || z < minZ || z > maxZ) return false
    return !solids.some((r) => x > r.minX && x < r.maxX && z > r.minZ && z < r.maxZ)
  }
}

// --- the world -----------------------------------------------------------------------------

export function createWorld(scene: THREE.Scene, renderer: THREE.WebGLRenderer, map: MapDef): WorldScene {
  setAnisotropy(renderer.capabilities.getMaxAnisotropy())
  const tex = makeTextures()
  const atlas = makeAtlas()
  const R = rng(2024)
  const gemona = map.id === "glemone"
  const scenery = map.id === "glemone" ? null : SCENERY[map.id]
  const town = gemona || map.id === "venzone" || map.id === "sagre"
  const groundAt = groundOf(map)
  const open = openOf(map)
  const { blocks: BLOCKS, wedges: WEDGES, buildings: BUILDINGS, jumpPads: JUMP_PADS, bounds: BOUNDS } = map
  /** Everything belonging to the map: removed in one go on map change. */
  const root = new THREE.Group()
  root.name = `mappa-${map.id}`
  scene.add(root)

  // Late-afternoon light (low sun from the south-west, warm sky, haze) or a moonlit night.
  const skyKind = scenery?.light?.sky ?? "di"
  const palette = gemona
    ? { ...SKIES.di, horizon: "#c5d3df", hemi: { sky: "#d0e4ff", ground: "#cbb39a", intensity: 1.68 }, sun: { color: "#ffe3bd", intensity: 3.82 } }
    : SKIES[skyKind]
  const sunDir = new THREE.Vector3(...(scenery?.light?.sun ?? (gemona ? [-.75,.61,.41] : [-0.77, 0.44, 0.54]))).normalize()
  const horizon = new THREE.Color(palette.horizon)
  scene.fog = new THREE.FogExp2(horizon.getHex(), scenery?.light?.fog ?? 0.00145)
  scene.background = horizon
  const sky = makeSky(sunDir, skyKind)
  if (gemona) foothills(sky.material as THREE.ShaderMaterial)
  root.add(sky)
  const hemi = new THREE.HemisphereLight(palette.hemi.sky, palette.hemi.ground, palette.hemi.intensity)
  root.add(hemi)
  const sun = new THREE.DirectionalLight(palette.sun.color, palette.sun.intensity)
  const focus = new THREE.Vector3((BOUNDS.minX + BOUNDS.maxX) / 2, 10, (BOUNDS.minZ + BOUNDS.maxZ) / 2)
  sun.position.copy(focus).addScaledVector(sunDir, 260)
  sun.target.position.copy(focus)
  sun.castShadow = true
  const sm = renderer.capabilities.maxTextureSize >= 8192 ? 4096 : 2048
  sun.shadow.mapSize.set(sm, sm)
  sun.shadow.bias = -0.00016
  sun.shadow.normalBias = 0.037
  sun.shadow.radius = 1.55
  {
    // The shadow frustum tightly wraps the playable town (plus the bell tower and nearby castle).
    const cam = new THREE.OrthographicCamera()
    cam.position.copy(sun.position)
    cam.lookAt(focus)
    cam.updateMatrixWorld()
    const box = new THREE.Box3()
    const v = new THREE.Vector3()
    for (const x of [BOUNDS.minX - 2, BOUNDS.maxX + 2]) for (const y of [-3, 58]) for (const z of [BOUNDS.minZ - 2, BOUNDS.maxZ + 2]) box.expandByPoint(v.set(x, y, z).applyMatrix4(cam.matrixWorldInverse))
    const s = sun.shadow.camera
    s.left = box.min.x
    s.right = box.max.x
    s.bottom = box.min.y
    s.top = box.max.y
    s.near = Math.max(1, -box.max.z - 60)
    s.far = -box.min.z + 10
    s.updateProjectionMatrix()
  }
  root.add(sun, sun.target)

  // Environment map from the sky, for metals, glass, water and marble.
  const pmrem = new THREE.PMREMGenerator(renderer)
  const envScene = new THREE.Scene()
  envScene.add(makeSky(sunDir, skyKind))
  const envMap = pmrem.fromScene(envScene, 0, 0.1, 10).texture
  pmrem.dispose()

  // --- materials ---
  const lam = (map: THREE.Texture | null, extra: THREE.MeshLambertMaterialParameters = {}) => new THREE.MeshLambertMaterial({ map, vertexColors: true, ...extra })
  const MATS: Record<K, THREE.Material> = {
    pietra: lam(tex.pietra, { bumpMap: tex.pietra, bumpScale: 1.2 }),
    pietraChiara: lam(tex.pietraChiara),
    intonaco: lam(tex.intonaco),
    porfido: new THREE.MeshStandardMaterial({ map: tex.porfido, vertexColors: true, roughness: 0.82, bumpMap: tex.porfido, bumpScale: 0.033 }),
    legno: lam(tex.legno),
    cassa: lam(tex.cassa),
    fen: lam(tex.fen),
    coppi: lam(tex.coppi, { bumpMap: tex.coppi, bumpScale: 1 }),
    erba: lam(tex.erba),
    marmo: new THREE.MeshStandardMaterial({ map: tex.marmo, vertexColors: true, roughness: 0.35, envMap, envMapIntensity: 0.6 }),
    ferro: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.6, envMap }),
    pavimento: new THREE.MeshStandardMaterial({ map: tex.pavimento, vertexColors: true, roughness: 0.3, envMap, envMapIntensity: 0.5 }),
    stoffa: lam(null, { side: THREE.DoubleSide }),
    vetro: new THREE.MeshStandardMaterial({ color: "#26303c", vertexColors: true, roughness: 0.12, metalness: 0.5, envMap, envMapIntensity: 1.2 }),
    luce: new THREE.MeshBasicMaterial({ vertexColors: true }),
    // not too mirror-like: with the tight highlights of point lights some GPUs (at half
    // precision) overflow and the pixel turns black
    acqua: new THREE.MeshStandardMaterial({ color: "#3c7380", vertexColors: true, roughness: 0.2, metalness: 0.2, envMap, transparent: true, opacity: 0.88 }),
    terra: lam(tex.terra, { bumpMap: tex.terra, bumpScale: 1.2 }),
    roccia: lam(tex.roccia, { bumpMap: tex.roccia, bumpScale: 1.6 }),
    sacs: lam(tex.sacs, { bumpMap: tex.sacs, bumpScale: 1.4 }),
    atlas: lam(atlas.texture, { alphaTest: 0.5, side: THREE.DoubleSide })
  }
  for (const [k, m] of Object.entries(MATS)) m.name = k
  const B = new Batch<K>(gemona ? {...SCALES,porfido:3.7} : SCALES, ["atlas"])

  // Repeated instances.
  const I = {
    vetro: new Inst(),
    cornice: new Inst(),
    scuri: new Inst(),
    porta: new Inst(),
    vaso: new Inst(),
    capitello: new Inst(),
    base: new Inst(),
    comignolo: new Inst()
  }
  const M = new THREE.Matrix4()
  const S = new THREE.Matrix4()
  const place = (n: V, p: V, sx = 1, sy = 1, sz = 1) => faceMatrix(n, p, M).multiply(S.makeScale(sx, sy, sz))

  const matKey = (m: Mat): K => (m.startsWith("intonaco") ? "intonaco" : (m as K))
  const matColor = (m: Mat) => C(PLASTER[m] ?? "#ffffff")

  // --- 1. ground and ramps -----------------------------------------------------------------
  const isTerrain = (b: Block) => b.look === "terreno"
  /** The Batch material for a map `Mat`. */
  const surface = (m: Mat): K => (m === "invisibile" ? "pietra" : matKey(m))
  for (const b of BLOCKS) {
    // invisible ground is drawn by the scenery (irregular banks, at Maran)
    if (!isTerrain(b) || b.mat === "invisibile") continue
    const k = surface(b.mat)
    B.add(k, face(b.min, b.max, "top"), matColor(b.mat))
    if (gemona) {
      // the step to the south is a stone retaining wall, with a light coping
      B.add("pietra", face(b.min, b.max, "south"), C("#d8d0c4"))
      B.add("pietraChiara", boxAt([b.min[0], b.max[1] - 0.25, b.max[2]], [b.max[0], b.max[1], b.max[2] + 0.06]))
      continue
    }
    // Sides of the terraces: only visible where the ground beside them is lower.
    const sideKey: K = k === "porfido" ? "pietra" : k === "erba" ? "terra" : k
    for (const side of ["east", "west", "south", "north"] as const) {
      const [x0, , z0] = b.min
      const [x1, y1, z1] = b.max
      const probe = side === "east" ? [x1 + 0.3, (z0 + z1) / 2] : side === "west" ? [x0 - 0.3, (z0 + z1) / 2] : side === "south" ? [(x0 + x1) / 2, z1 + 0.3] : [(x0 + x1) / 2, z0 - 0.3]
      const inside = probe[0] > BOUNDS.minX && probe[0] < BOUNDS.maxX && probe[1] > BOUNDS.minZ && probe[1] < BOUNDS.maxZ
      if (inside && groundAt(probe[0], probe[1]) >= y1 - 0.05) continue
      B.add(sideKey, face(b.min, b.max, side), C("#d8d0c4"))
    }
  }
  for (const w of WEDGES) {
    // the same solid as the collider (base half a metre below the lowest point): a raised
    // ramp, like a staircase, is visible from below and from the ends too
    const yb = Math.min(w.y0, w.y1) - 0.5
    const top = surface(w.mat)
    const sideKey: K = top === "porfido" ? "pietra" : top === "erba" ? "terra" : top
    B.add(top, orient(quad([w.x0, w.y0, w.z0], [w.x0, w.y1, w.z1], [w.x1, w.y1, w.z1], [w.x1, w.y0, w.z0]), [0, 1, 0]), matColor(w.mat))
    B.add(sideKey, orient(quad([w.x0, yb, w.z0], [w.x0, yb, w.z1], [w.x0, w.y1, w.z1], [w.x0, w.y0, w.z0]), [-1, 0, 0]))
    B.add(sideKey, orient(quad([w.x1, yb, w.z0], [w.x1, yb, w.z1], [w.x1, w.y1, w.z1], [w.x1, w.y0, w.z0]), [1, 0, 0]))
    B.add(sideKey, orient(quad([w.x0, yb, w.z0], [w.x1, yb, w.z0], [w.x1, w.y0, w.z0], [w.x0, w.y0, w.z0]), [0, 0, -1]))
    B.add(sideKey, orient(quad([w.x0, yb, w.z1], [w.x1, yb, w.z1], [w.x1, w.y1, w.z1], [w.x0, w.y1, w.z1]), [0, 0, 1]))
    B.add(sideKey, orient(quad([w.x0, yb, w.z0], [w.x1, yb, w.z0], [w.x1, yb, w.z1], [w.x0, yb, w.z1]), [0, -1, 0]))
  }
  // The terraces continue beyond the edges, under the rest of the town.
  if (gemona) for (const g of nearGround()) {
    B.add("erba", face(g.min, g.max, "top"), C("#c8c4a0"))
    for (const s of ["south", "north"] as const) B.add("pietra", face(g.min, g.max, s), C("#b8b0a4"))
  }

  // --- 2. buildings ---------------------------------------------------------------------
  const buildingKeys = new Set<string>()
  const key = (b: Block) => `${b.min.join()}|${b.max.join()}`
  BUILDINGS.forEach((b, bi) => {
    for (const blk of buildingBlocks(b)) if (blk.look === "muro") buildingKeys.add(key(blk))
    if (!gemona) drawBuilding(b, bi)
  })
  if (gemona) buildGlemone(B,root,BUILDINGS)

  /** Break points along an axis: a different house every 6-10 m. */
  function breaks(a0: number, a1: number, seed: number): number[] {
    const r = rng(seed)
    const out = [a0]
    let a = a0
    while (a1 - a > 12) {
      a += 6 + r() * 4
      out.push(a)
    }
    out.push(a1)
    return out
  }

  function drawBuilding(b: Building, bi: number) {
    const [x0, y0, z0] = b.min
    const [x1, y1, z1] = b.max
    const base = matColor(b.mat)
    const bx = breaks(x0, x1, bi * 7 + 1)
    const bz = breaks(z0, z1, bi * 7 + 2)
    const segColor = (i: number) => {
      const r = rng(bi * 31 + i * 7)
      return i % 2 === 0 || r() < 0.3 ? base.clone().offsetHSL(0, 0, (r() - 0.5) * 0.05) : C(PALETTE[Math.floor(r() * PALETTE.length)])
    }
    const segAt = (axis: "x" | "z", a: number) => {
      const br = axis === "x" ? bx : bz
      let i = 0
      while (i < br.length - 2 && a > br[i + 1]) i++
      return i + (axis === "x" ? 0 : 3)
    }
    const p = b.portico
    const top = p ? y0 + p.height : y0
    const blocks = buildingBlocks(b).filter((k) => k.look === "muro")

    for (const blk of blocks) {
      const [ax0, ay0, az0] = blk.min
      const [ax1, ay1, az1] = blk.max
      for (const side of ["east", "west", "south", "north"] as const) {
        const alongX = side === "south" || side === "north"
        const br = alongX ? bx : bz
        for (let i = 0; i < br.length - 1; i++) {
          const a = Math.max(br[i], alongX ? ax0 : az0)
          const c = Math.min(br[i + 1], alongX ? ax1 : az1)
          if (c - a < 0.01) continue
          const mn: V = alongX ? [a, ay0, az0] : [ax0, ay0, a]
          const mx: V = alongX ? [c, ay1, az1] : [ax1, ay1, c]
          B.add("intonaco", face(mn, mx, side), segColor(i + (alongX ? 0 : 3)))
        }
      }
      if (ay0 > y0 + 0.01) B.add("intonaco", face(blk.min, blk.max, "bottom"), C("#f2ece0"))
      if (b.roof === "piano") B.add("intonaco", face(blk.min, blk.max, "top"), base)
    }

    // Exposed faces: plinth, string course, cornice, windows.
    type F = { n: V; plane: number; a0: number; a1: number; y0: number; y1: number; alongX: boolean; inner: boolean }
    const faces: F[] = []
    for (const blk of blocks) {
      const [ax0, ay0, az0] = blk.min
      const [ax1, ay1, az1] = blk.max
      const inner = !!p && ay1 <= top + 0.01
      faces.push({ n: [1, 0, 0], plane: ax1, a0: az0, a1: az1, y0: ay0, y1: ay1, alongX: false, inner: inner && p!.side === "east" })
      faces.push({ n: [-1, 0, 0], plane: ax0, a0: az0, a1: az1, y0: ay0, y1: ay1, alongX: false, inner: inner && p!.side === "west" })
      faces.push({ n: [0, 0, 1], plane: az1, a0: ax0, a1: ax1, y0: ay0, y1: ay1, alongX: true, inner: inner && p!.side === "south" })
      faces.push({ n: [0, 0, -1], plane: az0, a0: ax0, a1: ax1, y0: ay0, y1: ay1, alongX: true, inner: inner && p!.side === "north" })
    }
    const at = (f: F, a: number, y: number, out = 0): V => (f.alongX ? [a, y, f.plane + f.n[2] * out] : [f.plane + f.n[0] * out, y, a])
    const outside = (f: F, a: number) => {
      if (f.inner) return true
      const [x, , z] = at(f, a, 0, 0.6)
      return open(x, z)
    }
    const floors: number[] = [y0 + 1.6]
    for (let y = (p ? top : y0 + 3.4) + 1.7; y + 0.75 < y1 - 0.7; y += 3.1) floors.push(y)

    for (const f of faces) {
      const len = f.a1 - f.a0
      const n = Math.floor((len - 0.8) / 3)
      if (n < 1) continue
      const ground = f.y0 <= y0 + 0.01
      // plinth and cornice (only where the façade is visible)
      if (ground && outside(f, (f.a0 + f.a1) / 2)) {
        const lo = at(f, f.a0, f.y0), hi = at(f, f.a1, f.y0 + 0.7, 0.05)
        B.add("pietra", boxAt([Math.min(lo[0], hi[0]), lo[1], Math.min(lo[2], hi[2])], [Math.max(lo[0], hi[0]), hi[1], Math.max(lo[2], hi[2])]), C("#c9c0b2"))
      }
      if (f.y1 >= y1 - 0.01 && outside(f, (f.a0 + f.a1) / 2)) {
        const lo = at(f, f.a0 - 0.2, y1 - 0.45), hi = at(f, f.a1 + 0.2, y1 - 0.1, 0.28)
        B.add("pietraChiara", boxAt([Math.min(lo[0], hi[0]), lo[1], Math.min(lo[2], hi[2])], [Math.max(lo[0], hi[0]), hi[1], Math.max(lo[2], hi[2])]))
      }
      if (f.y0 <= top + 0.01 && f.y1 > top + 1 && p && !f.inner && outside(f, (f.a0 + f.a1) / 2)) {
        const lo = at(f, f.a0, top + 0.05),
          hi = at(f, f.a1, top + 0.3, 0.12)
        B.add("pietraChiara", boxAt([Math.min(lo[0], hi[0]), lo[1], Math.min(lo[2], hi[2])], [Math.max(lo[0], hi[0]), hi[1], Math.max(lo[2], hi[2])]))
      }
      if (ground && !f.inner && outside(f, f.a0 + 0.28)) {
        // Copper rainwater pipe with iron clasps, close against the wall.
        const pipe = (y: number, out = 0.12) => at(f, f.a0 + 0.28, y, out)
        B.add("ferro", cylBetween(pipe(f.y0), pipe(f.y1 - 0.6), 0.076), C("#995638"))
        B.add("ferro", cylBetween(pipe(f.y1 - 0.6), pipe(f.y1 - 0.28, 0.56), 0.076), C("#995638"))
        for (let y = f.y0 + 0.5; y < f.y1 - 0.6; y += 2.4) B.add("ferro", cylBetween(pipe(y), pipe(y + 0.095), 0.092), C("#443638"))
      }
      for (let i = 0; i < n; i++) {
        const a = f.a0 + (len * (i + 0.5)) / n
        if (!outside(f, a)) continue
        const seg = segAt(f.alongX ? "x" : "z", a)
        const shutter = SHUTTERS[(seg + bi) % SHUTTERS.length].clone().offsetHSL(0, 0, (R() - 0.5) * 0.04)
        const [ox, , oz] = at(f, a, 0, 0.6)
        const gnd = groundAt(ox, oz)
        floors.forEach((yc, fl) => {
          if (yc - 1.3 < f.y0 - 0.01 || yc + 1.1 > f.y1) return
          if (fl === 0) {
            if (f.inner) {
              // shop under the arcade: door and shop window
              if (i % 2 === 0) door(f.n, at(f, a, f.y0), 1.3, 2.5, shutter)
              else win(f.n, at(f, a, f.y0 + 1.5), 1.6, 1.8, null, false)
              return
            }
            if (yc - 1.6 < gnd - 0.1) return
            if (i % 3 === 1 && Math.abs(gnd - f.y0) < 0.05) door(f.n, at(f, a, f.y0), 1.2, 2.4, shutter)
            else {
              win(f.n, at(f, a, yc + 0.12), 1.12, 1.34, shutter, town && i % 2 === 0)
              if (town && i % 3 === 0 && f.y1 > yc + 1.7) awning(f.n, at(f, a, yc + 1.45), bi + i)
            }
            return
          }
          if (yc - 0.75 < gnd + 2) return
          const balcony = fl === 1 && i % 3 === 1 && (b.name.includes("Vie Bini") || (town && (bi + i) % 2 === 0))
          if (balcony) {
            balconyAt(f.n, at(f, a, yc - 1.0))
            win(f.n, at(f, a, yc - 0.0), 1.0, 2.0, shutter, false)
          } else win(f.n, at(f, a, yc), 1.0, 1.5, shutter, R() < 0.35)
        })
      }
    }

    if (b.roof === "falde") {
      const { ridge, alongZ, rise } = roof(x0, z0, x1, z1, y1, segColor(0))
      // chimneys
      const r = rng(bi * 13 + 5)
      const len = alongZ ? z1 - z0 : x1 - x0
      const hw = (alongZ ? x1 - x0 : z1 - z0) / 2
      for (let k = 0; k < Math.max(2, Math.round(len / 9)); k++) {
        const u = (alongZ ? z0 : x0) + len * (0.1 + 0.8 * r())
        const w = (alongZ ? (x0 + x1) / 2 : (z0 + z1) / 2) + (r() - 0.5) * hw * 0.9
        const y = ridge - (Math.abs(w - (alongZ ? (x0 + x1) / 2 : (z0 + z1) / 2)) / hw) * rise - 0.9
        I.comignolo.push(M.makeTranslation(alongZ ? w : u, y, alongZ ? u : w), base.clone().offsetHSL(0, 0, -0.05))
      }
    }
  }

  /** Pitched roof (ridge along the long side): tiles, gables, eaves soffit, ridge. */
  function roof(x0: number, z0: number, x1: number, z1: number, yTop: number, gable: THREE.Color, rise0?: number, gableKey: K = "intonaco") {
    const alongZ = z1 - z0 >= x1 - x0
    const P = (u: number, y: number, w: number): V => (alongZ ? [w, y, u] : [u, y, w])
    const [u0, u1, w0, w1] = alongZ ? [z0, z1, x0, x1] : [x0, x1, z0, z1]
    const wc = (w0 + w1) / 2, hw = (w1 - w0) / 2
    const rise = rise0 ?? Math.min(hw * 0.55, 4.5)
    const s = rise / hw
    const o = 0.6
    const ye = yTop - o * s, yr = yTop + rise
    const U0 = u0 - o, U1 = u1 + o
    const slope = Math.hypot(hw + o, rise + o * s)
    const dirW = (sign: number): V => (alongZ ? [sign, 0, 0] : [0, 0, sign])
    for (const [we, sign] of [[w0 - o, -1], [w1 + o, 1]] as const) {
      const n = dirW(sign)
      B.add("ferro", cylBetween(P(U0, ye - 0.06, we), P(U1, ye - 0.06, we), 0.095), C("#704638"))
      for (let u = u0; u < u1; u += 1.3) {
        B.add("legno", cylBetween(P(u, ye - 0.28, we), P(u, ye - 0.15, we - sign * 0.66), 0.105, 0.13, 4), C("#996c53"))
      }
      const up: V = [n[0] * 0.5, 1, n[2] * 0.5]
      B.add("coppi", orient(quad(P(U0, ye, we), P(U1, ye, we), P(U1, yr, wc), P(U0, yr, wc), (U1 - U0) / 2.6, slope / 2.6), up), C("#ffffff"), true)
      B.add("legno", orient(quad(P(U0, ye - 0.18, we), P(U1, ye - 0.18, we), P(U1, yr - 0.18, wc), P(U0, yr - 0.18, wc)), [-up[0], -1, -up[2]]), C("#8a6a4a"))
      B.add("legno", orient(quad(P(U0, ye - 0.22, we), P(U1, ye - 0.22, we), P(U1, ye + 0.02, we), P(U0, ye + 0.02, we)), n), C("#6a4a30"))
    }
    for (const [u, sign] of [[u0, -1], [u1, 1]] as const) {
      const n: V = alongZ ? [0, 0, sign] : [sign, 0, 0]
      B.add(gableKey, orient(tri(P(u, yTop, w0), P(u, yTop, w1), P(u, yr, wc)), n), gable)
      // roof edge over the gable
      for (const we of [w0 - o, w1 + o]) {
        B.add("coppi", orient(quad(P(u + sign * o, ye - 0.2, we), P(u + sign * o, yr - 0.2, wc), P(u + sign * o, yr + 0.02, wc), P(u + sign * o, ye + 0.02, we)), n), C("#b07060"))
      }
    }
    const a = P(U0, yr - 0.05, wc - 0.2), c = P(U1, yr + 0.18, wc + 0.2)
    B.add("coppi", boxAt([Math.min(a[0], c[0]), a[1], Math.min(a[2], c[2])], [Math.max(a[0], c[0]), c[1], Math.max(a[2], c[2])]), C("#9a5a48"))
    return { ridge: yr, alongZ, rise }
  }

  function win(n: V, p: V, w: number, h: number, shutter: THREE.Color | null, vase: boolean) {
    I.vetro.push(place(n, [p[0] + n[0] * 0.03, p[1], p[2] + n[2] * 0.03], w, h), C(R() < 0.21 ? "#ffa564" : "#a8d1ee"))
    I.cornice.push(place(n, p, w, h / 1.5))
    if (shutter) I.scuri.push(place(n, p, w, h / 1.5), shutter)
    if (vase) I.vaso.push(place(n, [p[0], p[1] - h / 2 - 0.05, p[2]], w, 1))
  }
  function door(n: V, p: V, w: number, h: number, tint: THREE.Color) {
    I.porta.push(place(n, [p[0], p[1] + h / 2, p[2]], w, h), tint.clone().lerp(C("#8a5a32"), 0.55))
    I.cornice.push(place(n, [p[0], p[1] + h / 2, p[2]], w, h / 1.5))
  }
  function awning(n: V, p: V, seed: number) {
    const m = faceMatrix(n, p)
    const dye = C(["#b33722", "#186760", "#ca7033", "#264659"][seed % 4])
    const canvas = C("#fff4d6")
    for (let i = 0; i < 9; i++) {
      const u = (i - 4.5) * 0.25
      const color = i % 2 === 0 ? dye : canvas
      B.add("stoffa", quad([u, 0, 0], [u + 0.25, 0, 0], [u + 0.25, -0.4, 0.94], [u, -0.4, 0.94]).applyMatrix4(m), color)
      B.add("stoffa", quad([u, -0.4, 0.94], [u + 0.25, -0.4, 0.94], [u + 0.25, -0.55, 0.94], [u, -0.55, 0.94]).applyMatrix4(m), color)
      B.add("stoffa", tri([u, -0.55, 0.94], [u + 0.25, -0.55, 0.94], [u + 0.125, -0.61, 0.94]).applyMatrix4(m), color)
    }
    for (const x of [-1.08, 1.08]) B.add("ferro", cylBetween([x, -0.66, 0], [x, -0.41, 0.94], 0.022).applyMatrix4(m), C("#32271d"))
  }
  function balconyAt(n: V, p: V) {
    const m = faceMatrix(n, p)
    const slab = boxAt([-1, -0.12, 0], [1, 0, 0.7]).applyMatrix4(m)
    B.add("pietraChiara", slab)
    const rail = [boxAt([-1, 0.9, 0.62], [1, 0.95, 0.68]), boxAt([-1, 0.9, 0], [-0.95, 0.95, 0.68]), boxAt([0.95, 0.9, 0], [1, 0.95, 0.68])]
    for (let i = 0; i <= 12; i++) rail.push(boxAt([-0.98 + i * 0.163, 0, 0.63], [-0.96 + i * 0.163, 0.9, 0.66]))
    for (const s of [-1, 1]) for (let i = 1; i <= 3; i++) rail.push(boxAt([s * 0.985 - 0.015, 0, i * 0.17], [s * 0.985 + 0.015, 0.9, i * 0.17 + 0.02]))
    for (const g of rail) B.add("ferro", g.applyMatrix4(m), C("#2a2622"))
  }

  // --- 3. generic blocks ----------------------------------------------------------------
  const camp = (b: Block) => gemona && b.min[0] === CAMPANILE.minX && b.max[0] === CAMPANILE.maxX && b.min[2] === CAMPANILE.minZ && b.max[1] === CAMPANILE.floor + CAMPANILE.height
  const comuneUpper = (b: Block) => gemona && b.min[0] === COMUNE.minX && b.max[0] === COMUNE.maxX && b.min[1] === COMUNE.floor + COMUNE.loggiaHeight
  const inDuomo = (b: Block) => gemona && b.min[0] >= DUOMO.minX && b.max[0] <= DUOMO.maxX && b.min[2] >= DUOMO.minZ && b.max[2] <= DUOMO.maxZ
  for (const b of BLOCKS) {
    if (b.mat === "invisibile" || isTerrain(b) || buildingKeys.has(key(b)) || camp(b)) continue
    const k = matKey(b.mat)
    const col = matColor(b.mat)
    const [x0, y0, z0] = b.min
    const [x1, y1, z1] = b.max
    if (b.look === "fontana") {
      if (gemona) cistern(B, b)
      else fountain(b)
      continue
    }
    if (b.look === "bancarele") {
      stall(b)
      continue
    }
    if (b.look === "cassa" && b.mat === "legno" && !inDuomo(b)) {
      // wooden crates: the box split into ~1.4 m crates
      const nx = Math.max(1, Math.round((x1 - x0) / 1.4)), nz = Math.max(1, Math.round((z1 - z0) / 1.4))
      for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
        if (gemona) {
          const w=(x1-x0)/nx, d=(z1-z0)/nz
          chest(B,x0+i*w+.015,y0,z0+j*d+.015,w-.03,y1-y0,d-.03)
          continue
        }
        const g = new THREE.BoxGeometry((x1 - x0) / nx, y1 - y0, (z1 - z0) / nz)
        g.translate(x0 + ((x1 - x0) * (i + 0.5)) / nx, (y0 + y1) / 2, z0 + ((z1 - z0) * (j + 0.5)) / nz)
        B.add("cassa", g, C("#ffffff").offsetHSL(0, 0, (R() - 0.5) * 0.12), true)
      }
      continue
    }
    if (b.look === "cassa" && b.mat === "legno") {
      // church pews: seat, backrest and sides within the same volume
      B.add("legno", boxAt(b.min, b.max), C("#735443"))
      B.add("legno", boxAt([x0 - 0.04, y0, z1 - 0.12], [x1 + 0.04, y1 + 0.02, z1]), C("#624632"))
      continue
    }
    if (gemona && b.look === "cassa" && b.mat === "pietraChiara") {
      plazaWall(B, b)
      continue
    }
    if (comuneUpper(b)) {
      // councilFront owns the entire north wall, including the recessed windows.
      for (const s of ["east", "west", "south", "bottom"] as const) B.add("intonaco", face(b.min, b.max, s), C("#d0bfa5"))
      B.add("pietraChiara", face(b.min, b.max, "top"), C("#e8dcc8"))
      continue
    }
    if (b.look === "pilastro") {
      if (gemona) B.add("pietra", boxAt(b.min, b.max), C(inDuomo(b) ? "#87837c":"#ccc0ad"))
      else B.add(k, boxAt(b.min, b.max), col)
      const w = x1 - x0
      I.capitello.push(new THREE.Matrix4().compose(new THREE.Vector3((x0 + x1) / 2, y1 - 0.2 * w, (z0 + z1) / 2), new THREE.Quaternion(), new THREE.Vector3(w, w, z1 - z0)))
      I.base.push(new THREE.Matrix4().compose(new THREE.Vector3((x0 + x1) / 2, y0, (z0 + z1) / 2), new THREE.Quaternion(), new THREE.Vector3(w, w, z1 - z0)))
      continue
    }
    if (b.look === "parapetto") {
      B.add(k, boxAt(b.min, b.max), col)
      B.add("pietraChiara", boxAt([x0 - 0.05, y1, z0 - 0.05], [x1 + 0.05, y1 + 0.06, z1 + 0.05]), C("#f0e8da"))
      continue
    }
    if (gemona && b.min[2] === COMUNE.minZ + COMUNE.loggiaDepth && y0 === COMUNE.floor && b.mat === "intonacoBianco") {
      B.add("pietra",boxAt(b.min,b.max), C("#958876"))
      continue
    }
    B.add(k, boxAt(b.min, b.max), k === "pietra" && inDuomo(b) ? C("#e6e0d6") : col)
  }

  // --- 4-6. Gemona only: Duomo, bell tower, Comune -------------------------------------------
  const altarLight = new THREE.PointLight("#ffb46a", 27, 22, 1.3)
  const naveLight = new THREE.PointLight("#ffc888", 23, 20, 1.3)
  const clockHands: THREE.Mesh[] = []
  if (gemona) {
  // --- 4. Duomo of Santa Maria Assunta ----------------------------------------------------
  {
    const { minX, maxX, minZ, maxZ, floor: f, height: h } = DUOMO
    const top = f + h
    const fz = maxZ
    const stone = C("#f1ece2")
    const add = (k: K, g: THREE.BufferGeometry, c = stone) => B.add(k, g, c)
    roof(minX, minZ, maxX, maxZ - 1.2, top + .8, C("#d8d2c6"), 6.5, "pietra")
    // sides: pilaster strips and pointed lancet windows
    for (const [x, nx] of [[minX, -1], [maxX, 1]] as const) {
      for (let z = minZ + 3; z < maxZ - 2; z += 6) {
        add("pietraChiara", boxAt([nx < 0 ? x - 0.3 : x, f, z - 0.3], [nx < 0 ? x : x + 0.3, top, z + 0.3]))
        if (nx > 0 && z > -83 && z < -76) continue
        const zc = z + 3
        if (zc > maxZ - 1.5) continue
        const m = faceMatrix([nx, 0, 0], [x + nx * 0.088, f + 13, zc])
        B.add("vetro", archPanel(0.45, 2.6, 0.25).applyMatrix4(m), C("#c8a070"))
        B.add("pietraChiara", archRing(0.45, 0.65, 0.2, 0.25).applyMatrix4(m), stone)
      }
    }
    add("pietraChiara", archRing(2.5, 3.0, 0.4, 0.4).rotateY(Math.PI / 2).translate(maxX + 0.1, f + 4.5 - 1.6, -79.5))

    // interior: diamond floor, arcades above the columns, beams, altar and lights
    B.add("pietra", face([minX + 1.2, f, minZ+1.2], [maxX - 1.2, f + 0.015, fz - 1.2], "top"),C("#736860"))
    const cols = [-93, -87, -81, -75, -69]
    const spans: [number, number][] = []
    let prev = minZ + 1.2
    for (const z of cols) {
      spans.push([prev, z - 0.6])
      prev = z + 0.6
    }
    spans.push([prev, fz - 1.2])
    for (const x of [-5, 5]) for (const [a, b] of spans) {
      const g = spandrel((b - a) / 2, top - (f + 14), 1.2, 0.15).rotateY(Math.PI / 2).translate(x, f + 14, (a + b) / 2)
      add("pietraChiara", g, C("#ebe3d4"))
    }
    for (const z of cols) add("legno", boxAt([minX + 1.2, top - 0.5, z - 0.25], [maxX - 1.2, top, z + 0.25]), C("#6a4630"))
    for (let z = minZ + 2; z < fz - 1.2; z += 2) add("legno", boxAt([minX + 1.2, top - 0.25, z - 0.1], [maxX - 1.2, top - 0.05, z + 0.1]), C("#7a5638"))
    // Recessed apse with three stone tabernacles.
    for(const x of [-3.9,0,3.9]){
      const high=x===0?9:6.8
      const wall=minZ+1.24
      B.add("legno",archPanel(1.72,high,.14).translate(x,f,wall),C("#54382e"))
      for (const [r,d] of [[1.55,.14],[1.84,.045]]) {
        B.add("pietra",archRing(r,r+d,.24,.14).translate(x,f+high,wall+.13),C("#c7b598"))
        for(const s of [-1,1]) B.add("pietra",cylBetween([x+s*r,f,wall+.11],[x+s*r,f+high,wall+.11],d+.06),C("#b5a488"))
      }
      for(const h of [high*.29,high-.6,high]) B.add("pietra",boxAt([x-1.82,f+h,wall],[x+1.82,f+h+.15,wall+.47]),C("#b7a688"))
      const gold=C("#c0a376")
      add("marmo",boxAt([x-.09,f+high*.36,wall+.12],[x+.09,f+high*.86,wall+.28]),gold)
      add("marmo",boxAt([x-1,f+high*.68,wall+.12],[x+1,f+high*.71,wall+.28]),gold)
    }
    // candles on the altar
    const altarTop = f + 1.4
    for (let i = 0; i < 6; i++) {
      const x = -1.6 + i * 0.64
      add("marmo", new THREE.CylinderGeometry(0.06, 0.08, 0.1, 8).translate(x, altarTop + 0.05, -96.75), C("#d4a84a"))
      B.add("luce", new THREE.CylinderGeometry(0.035, 0.035, 0.4, 6).translate(x, altarTop + 0.3, -96.75), C("#e8e0cc"))
      B.add("luce", new THREE.ConeGeometry(0.03, 0.09, 6).translate(x, altarTop + 0.55, -96.75), new THREE.Color(4, 2.4, 0.9))
    }
    add("marmo", boxAt([-0.05, altarTop, -97.1], [0.05, altarTop + 1.1, -97.0]), C("#d4a84a"))
    add("marmo", boxAt([-0.35, altarTop + 0.7, -97.1], [0.35, altarTop + 0.8, -97.0]), C("#d4a84a"))
    // chandeliers: chain and ring of lights
    for (const z of [-72, -84]) {
      B.add("ferro", cylBetween([0, top, z], [0, f + 9, z], 0.03), C("#3a3028"))
      B.add("ferro", new THREE.TorusGeometry(1.0, 0.05, 5, 20).rotateX(Math.PI / 2).translate(0, f + 9, z), C("#8a6a3a"))
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2
        B.add("luce", sphere([Math.cos(a), f + 9.15, z + Math.sin(a)], 0.07, 1.4, 6), new THREE.Color(3, 1.9, 0.8))
      }
    }
  }
  altarLight.position.set(0, DUOMO.floor + 4, -94)
  naveLight.position.set(0, DUOMO.floor + 8.5, -80)
  root.add(altarLight, naveLight)

  // --- 5. Bell tower -------------------------------------------------------------------
  {
    const { minX, maxX, minZ, maxZ, floor: f, height, balcony } = CAMPANILE
    const cut = f + 13
    const belfry = f + 32
    const topY = f + height
    // the medieval part that survived '76, darker; then the reconstruction
    B.add("pietra", boxAt([minX, f, minZ], [maxX, cut, maxZ]), C("#a8a194"))
    B.add("pietra", boxAt([minX, cut, minZ], [maxX, belfry, maxZ]), C("#f2ede4"))
    B.add("pietra", boxAt([minX - 0.06, cut - 0.15, minZ - 0.06], [maxX + 0.06, cut + 0.35, maxZ + 0.06]), C("#c07a5a"))
    B.add("pietra", boxAt([minX - 0.04, cut + 0.35, minZ - 0.04], [maxX + 0.04, cut + 0.5, maxZ + 0.04]), C("#9a5a40"))
    // corbels under the gallery
    const w = 1.6
    for (let s = minX - w + 0.4; s < maxX + w - 0.2; s += 1.2) {
      for (const z of [minZ - w + 0.1, maxZ + w - 0.4]) B.add("pietraChiara", boxAt([s - 0.12, balcony - 1.0, Math.min(z, z + 0.3)], [s + 0.12, balcony - 0.4, Math.max(z, z + 0.3)]))
    }
    for (let s = minZ + 0.4; s < maxZ; s += 1.2) {
      for (const x of [minX - w + 0.1, maxX + w - 0.4]) B.add("pietraChiara", boxAt([x, balcony - 1.0, s - 0.12], [x + 0.3, balcony - 0.4, s + 0.12]))
    }
    // slit windows
    for (const [n, px, pz] of [[[0, 0, 1], (minX + maxX) / 2, maxZ], [[0, 0, -1], (minX + maxX) / 2, minZ], [[1, 0, 0], maxX, (minZ + maxZ) / 2], [[-1, 0, 0], minX, (minZ + maxZ) / 2]] as [V, number, number][]) {
      for (const y of [f + 9, f + 17, f + 27]) {
        const m = faceMatrix(n, [px + n[0] * 0.07, y, pz + n[2] * 0.07])
        B.add("vetro", archPanel(0.28, 1.1, 0).applyMatrix4(m), C("#555"))
        B.add("pietraChiara", archRing(0.28, 0.42, 0.12, 0).applyMatrix4(m))
      }
      // belfry: open mullioned windows
      const m = faceMatrix(n, [px, belfry, pz])
      const spring = 5
      for (const x of [-1.175, 1.175]) B.add("pietraChiara", spandrel(1.0, topY - belfry - spring, 0.8).translate(x, spring, -0.4).applyMatrix4(m), C("#f2ede4"))
      B.add("pietraChiara", cylBetween([0, 0, -0.4], [0, spring, -0.4], 0.18).applyMatrix4(m), C("#e8dfcc"))
      B.add("pietraChiara", boxAt([-2.3, -0.3, -0.1], [2.3, 0, 0.15]).applyMatrix4(m))
    }
    for (const [x, z] of [[minX, minZ], [maxX - 1.3, minZ], [minX, maxZ - 1.3], [maxX - 1.3, maxZ - 1.3]]) B.add("pietra", boxAt([x, belfry, z], [x + 1.3, topY, z + 1.3]), C("#f2ede4"))
    B.add("pietra", boxAt([minX, belfry - 0.01, minZ], [maxX, belfry + 0.3, maxZ]), C("#d8d2c6"))
    B.add("pietraChiara", boxAt([minX - 0.3, topY - 0.3, minZ - 0.3], [maxX + 0.3, topY + 0.2, maxZ + 0.3]))
    B.add("pietra", boxAt([minX, topY + 0.2, minZ], [maxX, topY + 1.8, maxZ]), C("#f2ede4"))
    B.add("pietraChiara", boxAt([minX - 0.25, topY + 1.8, minZ - 0.25], [maxX + 0.25, topY + 2.1, maxZ + 0.25]))
    const cx = (minX + maxX) / 2, cz = (minZ + maxZ) / 2
    B.add("pietra", new THREE.CylinderGeometry(2.7, 2.9, 2.2, 8).translate(cx, topY + 3.2, cz), C("#ece6da"))
    B.add("coppi", new THREE.ConeGeometry(3.1, 6.5, 8).translate(cx, topY + 7.55, cz), C("#9aa89a"))
    for (const [x, z] of [[minX, minZ], [maxX, minZ], [minX, maxZ], [maxX, maxZ]]) B.add("pietraChiara", new THREE.ConeGeometry(0.4, 1.6, 4).translate(x, topY + 2.9, z))
    // the golden angel on top
    const ay = topY + 10.8
    B.add("marmo", sphere([cx, ay, cz], 0.3), C("#e0b850"))
    B.add("marmo", cylBetween([cx, ay + 0.2, cz], [cx, ay + 1.4, cz], 0.32, 0.15), C("#e0b850"))
    B.add("marmo", sphere([cx, ay + 1.6, cz], 0.18), C("#e0b850"))
    for (const s of [-1, 1]) B.add("marmo", boxAt([cx + s * 0.1, ay + 0.6, cz - 0.04], [cx + s * 0.85, ay + 1.5, cz + 0.04]).rotateZ(0), C("#e0b850"))
    // bells
    const bellProf = [[0, 1], [0.25, 0.98], [0.32, 0.8], [0.38, 0.4], [0.55, 0.05], [0.58, 0], [0, 0]].map(([x, y]) => new THREE.Vector2(x, y))
    for (const [dx, s] of [[-1.4, 0.9], [0, 1.2], [1.4, 0.8]] as const) {
      const g = new THREE.LatheGeometry(bellProf, 16).scale(s * 1.3, s * 1.2, s * 1.3).translate(cx + dx, belfry + 3.6 - s * 1.2, cz)
      B.add("ferro", g, C("#b08040"))
    }
    B.add("legno", boxAt([minX + 0.6, belfry + 3.6, cz - 0.2], [maxX - 0.6, belfry + 4.0, cz + 0.2]), C("#5a3a22"))
  }

  // --- 6. Palazzo Comunale and loggia ------------------------------------------------------
  {
    const { minX, maxX, minZ, floor: f, loggiaDepth, loggiaHeight: lh, roof: rf } = COMUNE
    const colsX = [-15.5, -9.5, -3.5, 2.5, 8.5, 14.5]
    const wh = C("#f4eee2")
    for (let i = 0; i < colsX.length - 1; i++) {
      const a = (colsX[i + 1] - (colsX[i] + 1)) / 2
      const xm = colsX[i] + 1 + a
      B.add("pietra", spandrel(a, a + 0.15, 1).translate(xm, f + lh - a - 0.15, minZ + 0.5), C("#c9bdac"))
      B.add("intonaco", vault(a, 0.9, loggiaDepth - 1).translate(xm, f + lh - 0.9, minZ + 1), wh)
    }
    for (const x of [minX + 0.5, maxX - 0.5]) {
      const a = (loggiaDepth - 1) / 2
      B.add("pietra", spandrel(a, a + 0.15, 1).rotateY(Math.PI / 2).translate(x, f + lh - a - 0.15, minZ + 1 + a), C("#efe7d8"))
    }
    // main doors at the back of the loggia
    for (const x of [-6, 0, 6]) door([0, 0, -1], [x, f, minZ + loggiaDepth], 1.8, 3.2, C("#5a3a22"))
    // string course, cornice, quoins
    B.add("pietraChiara", boxAt([minX - 0.1, f + lh, minZ - 0.18], [maxX + 0.1, f + lh + 0.3, minZ]))
    B.add("pietraChiara", boxAt([minX - 0.2, rf - 0.4, minZ - 0.3], [maxX + 0.2, rf - 0.1, minZ]))
    for (let y = f + lh + 0.3; y < rf - 0.4; y += 0.6) for (const x of [minX, maxX]) {
      const wq = ((y - f) / 0.6) % 2 < 1 ? 0.9 : 0.6
      B.add("pietraChiara", boxAt([x < 0 ? x - 0.04 : x - wq, y, minZ - 0.04], [x < 0 ? x + wq : x + 0.04, y + 0.55, minZ + 0.6]))
    }
    balconyAt([0, 0, -1], [0, f + lh + 1.9, minZ])
    // sign and flags (Italy and Friuli)
    B.add("atlas", atlasQuad(atlas.signs.municipio, 0.7).rotateY(Math.PI).translate(0, f + lh + 0.95, minZ - 0.21))
    for (const [x, cols] of [[-1.6, ["#2a8a4a", "#f2f2f2", "#c83a3a"]], [1.6, ["#2a5ab8", "#2a5ab8", "#2a5ab8"]]] as const) {
      const base: V = [x, f + lh + 2.1, minZ - 0.6]
      const tip: V = [x + (x < 0 ? -0.6 : 0.6), f + lh + 3.8, minZ - 1.6]
      B.add("ferro", cylBetween(base, tip, 0.03), C("#3a3028"))
      cols.forEach((c, i) => {
        const a: V = [tip[0], tip[1] - 0.05, tip[2] + 0.33 * i]
        B.add("stoffa", quad([a[0], a[1] - 1.0, a[2]], [a[0], a[1] - 1.0, a[2] + 0.33], [a[0], a[1], a[2] + 0.33], a), C(c))
      })
      if (x > 0) B.add("stoffa", tri([tip[0] + 0.01, tip[1] - 0.25, tip[2] + 0.3], [tip[0] + 0.01, tip[1] - 0.85, tip[2] + 0.3], [tip[0] + 0.01, tip[1] - 0.55, tip[2] + 0.75]), C("#f0c830"))
    }
    // clock tower
    const tz = 88
    B.add("pietraChiara", boxAt([-3.3, rf + 9, tz - 0.3], [3.3, rf + 9.35, 94.3]))
    B.add("coppi", new THREE.ConeGeometry(4.6, 3.2, 4).rotateY(Math.PI / 4).translate(0, rf + 9.35 + 1.6, 91), C("#ffffff"))
    B.add("ferro", cylBetween([0, rf + 12.4, 91], [0, rf + 14, 91], 0.04), C("#3a3028"))
    B.add("ferro", boxAt([0, rf + 13.6, 90.98], [0.6, rf + 13.9, 91.02]), C("#3a3028"))
    const cy = rf + 6.3
    B.add("atlas", atlasDisc(atlas.clock, 1.3, 40).rotateY(Math.PI).translate(0, cy, tz - 0.03))
    B.add("pietraChiara", new THREE.TorusGeometry(1.38, 0.12, 6, 40).translate(0, cy, tz - 0.05))
    for (const [len, wdt] of [[0.75, 0.09], [1.1, 0.06]] as const) {
      const g = new THREE.BoxGeometry(wdt, len, 0.03).translate(0, len / 2 - 0.12, 0)
      const hand = new THREE.Mesh(g, MATS.ferro)
      hand.position.set(0, cy, tz - 0.09)
      hand.rotation.y = Math.PI
      root.add(hand)
      clockHands.push(hand)
    }
  }
  {
    // vertex colours for the clock hands (the ferro material uses vertexColors)
    for (const h of clockHands) {
      const n = h.geometry.getAttribute("position").count
      h.geometry.setAttribute("color", new THREE.BufferAttribute(new Float32Array(n * 3).fill(0.08), 3))
    }
  }

  }

  // --- 7. Via Bini arcades: arches, ribs, vaults, signs ------------------------------------
  const porticoSigns = ["ostarie", "latarie", "frico", "farmacie"] as const
  let signIdx = 0
  BUILDINGS.forEach((b) => {
    const p = b.portico
    if (!p || (p.side !== "east" && p.side !== "west")) return
    const [x0, y0] = b.min
    const x1 = b.max[0]
    const top = y0 + p.height
    const cols = buildingBlocks(b).filter((k) => k.look === "pilastro").sort((a, c) => a.min[2] - c.min[2])
    const outerX = p.side === "east" ? x1 - 0.4 : x0 + 0.4
    const innerX = p.side === "east" ? x1 - p.depth : x0 + p.depth
    const depth = p.depth - 0.8
    const ribX = p.side === "east" ? innerX + depth / 2 : x0 + 0.8 + depth / 2
    const vaultX = p.side === "east" ? innerX : x0 + 0.8
    for (let i = 0; i < cols.length; i++) {
      const c = cols[i]
      // transverse rib from the column to the wall
      const rib = spandrel(depth / 2, depth / 2 + 0.15, 0.45).rotateY(0).translate(ribX, top - depth / 2 - 0.15, (c.min[2] + c.max[2]) / 2)
      B.add(gemona ? "pietra" : "pietraChiara", rib, C(gemona ? "#aaa193" : "#ece4d4"))
      if (i === cols.length - 1) break
      const za = c.max[2], zb = cols[i + 1].min[2]
      const a = (zb - za) / 2
      const zm = za + a
      B.add(gemona ? "pietra" : "pietraChiara", spandrel(a, a + 0.15, 0.8).rotateY(Math.PI / 2).translate(outerX, top - a - 0.15, zm), C(gemona ? "#c9bdac" : "#efe7d8"))
      if (gemona) {
        const sign = p.side === "east" ? 1 : -1
        const spring = top - a - 0.15
        const front = outerX + sign * 0.42
        B.add("pietraChiara", archRing(a, a + 0.15, 0.157, 0, 24).rotateY(Math.PI / 2).translate(front, spring, zm), C("#b4a897"))
        B.add("pietraChiara", boxAt([front - 0.131, top - 0.221, zm - 0.115], [front + 0.131, top, zm + 0.115]), C("#cabba3"))
      }
      B.add("intonaco", vault(a, 0.7, depth).rotateY(Math.PI / 2).translate(vaultX, top - 0.7, zm), C("#f6f0e4"))
      // sign hanging mid-arcade, readable as you walk
      if (i % 3 === 1) {
        const id = porticoSigns[signIdx++ % porticoSigns.length]
        const reg: Region = atlas.signs[id]
        const sh = 0.42
        const sw = Math.min(depth * 0.85, sh * reg.aspect)
        // two faces back to back, so it reads correctly from both sides
        B.add("atlas", atlasQuad(reg, sw / reg.aspect, sw).translate(ribX, top - 1.05, zm + 0.01))
        B.add("atlas", atlasQuad(reg, sw / reg.aspect, sw).rotateY(Math.PI).translate(ribX, top - 1.05, zm - 0.01))
        for (const dz of [-sw / 2 + 0.1, sw / 2 - 0.1]) B.add("ferro", cylBetween([ribX + dz, top - 0.85, zm], [ribX + dz, top - 0.3, zm], 0.012), C("#2a2622"))
      }
    }
  })

  // --- 8. fountains, market stalls, cjars di fen --------------------------------------------
  function fountain(b: Block) {
    const [x0, y0, z0] = b.min
    const [x1, y1, z1] = b.max
    const big = y1 - y0 > 1.2
    for (const s of ["east", "west", "south", "north"] as const) B.add("pietraChiara", face(b.min, b.max, s), C("#efe8da"))
    const rim = 0.28
    B.add("pietraChiara", boxAt([x0 - 0.05, y1 - 0.2, z0 - 0.05], [x1 + 0.05, y1, z0 + rim]))
    B.add("pietraChiara", boxAt([x0 - 0.05, y1 - 0.2, z1 - rim], [x1 + 0.05, y1, z1 + 0.05]))
    B.add("pietraChiara", boxAt([x0 - 0.05, y1 - 0.2, z0 + rim], [x0 + rim, y1, z1 - rim]))
    B.add("pietraChiara", boxAt([x1 - rim, y1 - 0.2, z0 + rim], [x1 + 0.05, y1, z1 - rim]))
    B.add("pietra", face([x0 + rim, y0, z0 + rim], [x1 - rim, y1 - 0.5, z1 - rim], "top"), C("#6a7a78"))
    B.add("acqua", face([x0 + rim, y0, z0 + rim], [x1 - rim, y1 - 0.12, z1 - rim], "top"))
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2
    const ht = big ? 2.4 : 1.2
    B.add("pietraChiara", cylBetween([cx, y1 - 0.12, cz], [cx, y1 + ht, cz], big ? 0.28 : 0.15, big ? 0.2 : 0.12, 10))
    B.add("pietraChiara", new THREE.CylinderGeometry(big ? 0.9 : 0.45, big ? 0.3 : 0.18, 0.25, 16).translate(cx, y1 + ht * 0.65, cz))
    B.add("acqua", new THREE.CylinderGeometry(big ? 0.82 : 0.4, big ? 0.82 : 0.4, 0.02, 16).translate(cx, y1 + ht * 0.65 + 0.12, cz))
    if (big) {
      // a small statue on top: the Madonna in her mantle
      B.add("pietraChiara", cylBetween([cx, y1 + ht, cz], [cx, y1 + ht + 1.0, cz], 0.32, 0.14), C("#f0e8d8"))
      B.add("pietraChiara", sphere([cx, y1 + ht + 1.15, cz], 0.15), C("#f0e8d8"))
    }
    // water jets
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const a: V = [cx + dx * 0.15, y1 + ht * 0.6, cz + dz * 0.15]
      const m: V = [cx + dx * (big ? 1.0 : 0.6), y1 + ht * 0.5, cz + dz * (big ? 1.0 : 0.6)]
      const e: V = [cx + dx * (big ? 1.3 : 0.75), y1 - 0.12, cz + dz * (big ? 1.3 : 0.75)]
      B.add("acqua", cylBetween(a, m, 0.022, 0.02, 5), C("#d8f0ff"))
      B.add("acqua", cylBetween(m, e, 0.02, 0.03, 5), C("#d8f0ff"))
    }
  }

  function stall(b: Block) {
    const [x0, y0, z0] = b.min
    const [x1, y1, z1] = b.max
    const malandanti = (z0 + z1) / 2 > 0
    B.add("legno", boxAt(b.min, b.max), C("#e0b088"))
    // cart wheels on the short sides
    for (const x of [x0 - 0.06, x1 + 0.06]) {
      B.add("legno", new THREE.CylinderGeometry(0.75, 0.75, 0.1, 16).rotateZ(Math.PI / 2).translate(x, 0.78, (z0 + z1) / 2), C("#9a6a44"))
      B.add("ferro", new THREE.TorusGeometry(0.75, 0.04, 4, 20).rotateY(Math.PI / 2).translate(x + Math.sign(x - x0 - 0.1) * 0.02, 0.78, (z0 + z1) / 2), C("#2a2622"))
    }
    // shelves with cheese wheels and frico, on both long sides
    for (const [z, d] of [[z0, -1], [z1, 1]] as const) {
      B.add("legno", boxAt([x0 + 0.2, y0 + 0.95, Math.min(z, z + d * 0.4)], [x1 - 0.2, y0 + 1.02, Math.max(z, z + d * 0.4)]), C("#8a5a38"))
      for (let x = x0 + 0.6; x < x1 - 0.4; x += 0.62) {
        const wheel = R() < 0.6
        const r0 = wheel ? 0.24 : 0.17
        const stack = wheel ? 1 + Math.floor(R() * 2) : 1
        for (let k = 0; k < stack; k++) B.add("marmo", new THREE.CylinderGeometry(r0, r0, wheel ? 0.13 : 0.05, 14).translate(x, y0 + 1.02 + (wheel ? 0.065 : 0.025) + k * 0.135, z + d * 0.2), C(wheel ? "#f0d080" : "#d89a38"))
      }
      // salami and garlic braids hanging from the eaves
      for (let x = x0 + 0.5; x < x1 - 0.3; x += 0.8) {
        B.add("legno", cylBetween([x, y1 - 0.35, z + d * 0.6], [x, y1 + 0.05, z + d * 0.6], 0.05, 0.05, 6), C(R() < 0.5 ? "#7a2a22" : "#efe2c0"))
      }
    }
    // striped gabled awning
    const cols = malandanti ? ["#c8394e", "#f4ead2"] : ["#3f8a3a", "#f4ead2"]
    const ridgeY = y1 + 0.75, eaveY = y1 + 0.15
    const zc = (z0 + z1) / 2
    for (const [ze, d] of [[z0 - 0.75, -1], [z1 + 0.75, 1]] as const) {
      const n = Math.round((x1 - x0 + 0.6) / 0.5)
      for (let i = 0; i < n; i++) {
        const a = x0 - 0.3 + ((x1 - x0 + 0.6) * i) / n, c = x0 - 0.3 + ((x1 - x0 + 0.6) * (i + 1)) / n
        B.add("stoffa", orient(quad([a, eaveY, ze], [c, eaveY, ze], [c, ridgeY, zc], [a, ridgeY, zc]), [0, 1, d]), C(cols[i % 2]))
        // the valance
        B.add("stoffa", tri([a, eaveY, ze], [c, eaveY, ze], [(a + c) / 2, eaveY - 0.22, ze]), C(cols[i % 2]))
      }
    }
    for (const x of [x0 + 0.1, x1 - 0.1]) for (const z of [z0 + 0.1, z1 - 0.1]) B.add("legno", boxAt([x - 0.05, y1, z - 0.05], [x + 0.05, eaveY + 0.2, z + 0.05]), C("#5a3a22"))
  }

  // Cjar di fen: wooden hay cart, the hay breathes in update.
  const hay: THREE.Mesh[] = []
  {
    const hayParts: THREE.BufferGeometry[] = []
    const r = rng(77)
    for (let i = 0; i < 9; i++) {
      const g = new THREE.SphereGeometry(0.75, 10, 7)
      g.scale(1 + r() * 0.3, 0.55 + r() * 0.25, 0.8 + r() * 0.2)
      g.translate((r() - 0.5) * 1.3, 0.15 + r() * 0.2, (r() - 0.5) * 0.5)
      hayParts.push(g)
    }
    const top = new THREE.SphereGeometry(0.8, 12, 8).scale(1.2, 0.7, 0.8).translate(0, 0.45, 0)
    hayParts.push(top)
    const hayBatch = new Batch<"fen">({ fen: 1.2 })
    for (const g of hayParts) hayBatch.add("fen", g, gemona ? C("#c7b9a2") : undefined)
    const hayMesh = hayBatch.build({ fen: MATS.fen })[0]
    for (const pad of JUMP_PADS) {
      const [px, py, pz] = pad.at
      const rotY = Math.abs(pad.launch[2]) > Math.abs(pad.launch[0]) ? 0 : Math.PI / 2
      const m = new THREE.Matrix4().makeRotationY(rotY).setPosition(px, py, pz)
      const L = 1.4, W = 0.85, bed = 0.6
      const parts: [THREE.BufferGeometry, string][] = [
        [boxAt([-L, bed, -W], [L, bed + 0.12, W]), "#8a5a34"],
        [boxAt([-L, bed + 0.12, -W], [L, bed + 0.5, -W + 0.08]), "#a06a40"],
        [boxAt([-L, bed + 0.12, W - 0.08], [L, bed + 0.5, W]), "#a06a40"],
        [boxAt([L - 0.08, bed + 0.12, -W], [L, bed + 0.7, W]), "#a06a40"],
        [boxAt([-L, bed + 0.12, -W], [-L + 0.08, bed + 0.7, W]), "#a06a40"],
        [new THREE.CylinderGeometry(0.06, 0.06, 2 * W + 0.4, 6).rotateX(Math.PI / 2).translate(0, 0.55, 0), "#4a3a2a"]
      ]
      for (const s of [-1, 1]) {
        if (gemona) {
          const z = s * (W + .17)
          B.add("ferro",new THREE.TorusGeometry(.531,.033,6,32).translate(0,.55,z).applyMatrix4(m),C("#534c44"))
          parts.push([new THREE.TorusGeometry(.49,.04,5,28).translate(0,.55,z),"#937455"])
          parts.push([cylBetween([0,.55,z-.114],[0,.55,z+.114],.108),"#ac947d"])
          for(const x of [-1.25,-.6,.6,1.25])parts.push([boxAt([x-.05,bed,s*W-.05],[x+.05,bed+.71,s*W+.05]),"#94785e"])
        } else parts.push([new THREE.CylinderGeometry(0.55, 0.55, 0.1, 16).rotateX(Math.PI / 2).translate(0, 0.55, s * (W + 0.12)), "#6a4428"])
        for (let k = 0; k < 6; k++) parts.push([boxAt([-0.03, 0, -0.03], [0.03, 0.5, 0.03]).rotateZ((k / 6) * Math.PI * 2).translate(0, 0.55, s * (W + 0.18)), "#5a3a22"])
        parts.push([cylBetween([-L, bed + 0.05, s * 0.5], [-L - 1.6, 0.05, s * 0.4], 0.05), "#7a5434"])
      }
      for (const [g, c] of parts) B.add("legno", g.applyMatrix4(m), C(c))
      const h = new THREE.Mesh(hayMesh.geometry, MATS.fen)
      h.position.set(px, py + bed + 0.12, pz)
      h.rotation.y = rotY
      h.castShadow = true
      h.receiveShadow = true
      root.add(h)
      hay.push(h)
    }
  }

  // --- 9. signs and lanterns (Gemona) -------------------------------------------
  if (gemona) {
  // Wall signs.
  const sign = (reg: Region, n: V, p: V, h: number) => B.add("atlas", atlasQuad(reg, h).applyMatrix4(faceMatrix(n, [p[0] + n[0] * 0.04, p[1], p[2] + n[2] * 0.04])))
  sign(atlas.signs.cineteca, [1, 0, 0], [-28, G_DUOMO + 3.9, -45], 0.75)
  sign(atlas.signs.viebini, [1, 0, 0], [-5, G_MID + 4.9, -26.5], 0.35)
  sign(atlas.signs.viebini, [-1, 0, 0], [5, G_LOW + 4.9, 24.5], 0.35)
  sign(atlas.signs.place, [1, 0, 0], [-27, G_LOW + 3.2, 47], 0.35)
  sign(atlas.signs.farmacie, [-1, 0, 0], [28, G_LOW + 3.0, 28], 0.6)
  sign(atlas.signs.ostarie, [-1, 0, 0], [28, G_MID + 3.0, -2], 0.6)

  // Wall lanterns (lit glass, iron bracket).
  const lantern = (n: V, p: V) => {
    const m = faceMatrix(n, p)
    const parts: [K, THREE.BufferGeometry, THREE.Color][] = [
      ["ferro", boxAt([-0.03, 0.25, 0], [0.03, 0.3, 0.55]), C("#2a2622")],
      ["ferro", cylBetween([0, 0, 0], [0, 0.27, 0.45], 0.02), C("#2a2622")],
      ["ferro", new THREE.ConeGeometry(0.18, 0.18, 4).rotateY(Math.PI / 4).translate(0, 0.12, 0.55), C("#2a2622")],
      ["luce", new THREE.BoxGeometry(0.2, 0.28, 0.2).translate(0, -0.12, 0.55), new THREE.Color(2.4, 1.6, 0.8)],
      ["ferro", boxAt([-0.12, -0.28, 0.43], [0.12, -0.25, 0.67]), C("#2a2622")]
    ]
    for (const [k, g, c] of parts) B.add(k, g.applyMatrix4(m), c)
  }
  for (const z of [-24, -14]) {
    lantern([1, 0, 0], [-5, G_MID + 5.6, z])
    lantern([-1, 0, 0], [5, G_MID + 5.6, z + 5])
  }
  for (const z of [26, 36]) {
    lantern([1, 0, 0], [-5, G_LOW + 5.6, z])
    lantern([-1, 0, 0], [5, G_LOW + 5.6, z + 5])
  }
  for (const x of [-12, 12]) lantern([0, 0, -1], [x, G_LOW + 4.8, COMUNE.minZ + 6])
  lantern([1, 0, 0], [-28, G_DUOMO + 3.5, -38])
  lantern([-1, 0, 0], [20, G_DUOMO + 3.5, -46])

  }

  // --- 9b. the other maps' scenery ---------------------------------------------------------
  const paint = (specs: readonly SignSpec[]) => {
    const { texture, regions } = makeSignSheet(specs)
    const material = new THREE.MeshLambertMaterial({ map: texture, alphaTest: 0.5, side: THREE.DoubleSide })
    material.name = "insegnis"
    return { material, regions }
  }
  const kit: SceneryKit = { map, B, I, root, MATS, tex, atlas, R, C, groundAt, face, orient, cylBetween, sphere, roof, win, door, paint }
  const air = atmosphere(kit)
  const live: SceneryLive = scenery?.build(kit) ?? {}

  // --- 10. assembly --------------------------------------------------------------------
  const statics = B.build(MATS, { cast: (k) => k !== "luce" && k !== "acqua" && k !== "atlas" && k !== "vetro" && k !== "erba" })
  for (const m of statics) root.add(m)

  // Instance geometries.
  const glassGeo = new THREE.PlaneGeometry(1, 1)
  const frameGeo = (() => {
    const g = [
      boxAt([-0.62, 0.75, -0.02], [0.62, 0.93, 0.12]),
      boxAt([-0.68, -0.85, -0.02], [0.68, -0.75, 0.2]),
      boxAt([-0.62, -0.75, -0.02], [-0.5, 0.75, 0.08]),
      boxAt([0.5, -0.75, -0.02], [0.62, 0.75, 0.08]),
      boxAt([-0.71, 0.89, 0], [0.71, 0.98, 0.18]),
      boxAt([-0.73, 0.96, 0], [0.73, 1.01, 0.22]),
      boxAt([-0.023, -0.75, 0.034], [0.023, 0.75, 0.071]),
      boxAt([-0.5, 0.2, 0.034], [0.5, 0.245, 0.071])
    ]
    const b = new Batch<"x">({ x: 1 })
    for (const p of g) b.add("x", p, undefined, true)
    return b.build({ x: MATS.pietraChiara })[0].geometry
  })()
  const shutterGeo = (() => {
    const b = new Batch<"x">({ x: 1 })
    for (const s of [-1, 1]) {
      const g = new THREE.BoxGeometry(0.5, 1.5, 0.04)
      g.translate(s * 0.88, 0, 0.04)
      b.add("x", g, undefined, true)
      for (const y of [-0.61, 0, 0.61]) b.add("x", new THREE.BoxGeometry(0.49, 0.07, 0.046).translate(s * 0.88, y, 0.081), C("#baa883"), true)
      for (const u of [-0.2, 0.2]) b.add("x", new THREE.BoxGeometry(0.052, 1.48, 0.036).translate(s * 0.88 + u, 0, 0.066), C("#d2bca4"), true)
    }
    return b.build({ x: MATS.legno })[0].geometry
  })()
  const doorGeo = (() => {
    const b = new Batch<"x">({ x: 1 })
    b.add("x", new THREE.BoxGeometry(1, 1, 0.06).translate(0, 0, 0.01), C("#c5a686"), true)
    for (const x of [-0.23, 0.23]) {
      for (const y of [-0.28, 0.092, 0.35]) {
        b.add("x", new THREE.BoxGeometry(0.405, y === 0.35 ? 0.15 : 0.31, 0.028).translate(x, y, 0.066), C("#ffebc1"), true)
        b.add("x", new THREE.BoxGeometry(0.34, y === 0.35 ? 0.12 : 0.27, 0.032).translate(x, y, 0.068), C("#cead88"), true)
      }
      b.add("x", sphere([x * 0.34, -0.024, 0.106], 0.046, 0.47), new THREE.Color(3, 2, 0.63), true)
    }
    return b.build({ x: MATS.legno })[0].geometry
  })()
  const vaseGeo = (() => {
    const b = new Batch<"x">({ x: 1 })
    b.add("x", boxAt([-0.4, -0.18, 0.12], [0.4, 0, 0.34]), C("#b0603a"), true)
    const r = rng(9)
    b.add("x", boxAt([-0.435, -0.055, 0.11], [0.435, 0.005, 0.37]), C("#d97b4c"), true)
    for (let i = 0; i < 10; i++) {
      const x = r() * 0.74 - 0.37
      const y = r() * 0.2
      b.add(
        "x",
        new THREE.IcosahedronGeometry(0.1)
          .scale(0.86, 1.65, 0.85)
          .rotateZ(r() - 0.5)
          .translate(x, y, 0.28),
        C(i % 2 ? "#53832a" : "#224822")
      )
      b.add("x", new THREE.IcosahedronGeometry(0.079).translate(x, y + 0.13, 0.34), C(i % 3 ? "#f43627" : "#ffbc42"))
    }
    for (let i = 0; i < 9; i++) {
      const s = new THREE.SphereGeometry(0.09 + r() * 0.04, 6, 4).translate(-0.34 + i * 0.085, 0.04 + r() * 0.06, 0.2 + r() * 0.1)
      b.add("x", s, C(i % 3 === 1 ? "#4a7a2a" : r() < 0.6 ? "#d8303a" : "#f07aa0"), true)
    }
    return b.build({ x: MATS.legno })[0].geometry
  })()
  const capGeo = (() => {
    const b = new Batch<"x">({ x: 1 })
    b.add("x", new THREE.CylinderGeometry(0.9, 0.62, 0.5, 4, 1).rotateY(Math.PI / 4).translate(0, -0.25, 0), undefined, true)
    b.add("x", boxAt([-0.68, 0, -0.68], [0.68, 0.2, 0.68]), undefined, true)
    return b.build({ x: MATS.pietraChiara })[0].geometry
  })()
  const baseGeo = (() => {
    const b = new Batch<"x">({ x: 1 })
    b.add("x", boxAt([-0.66, 0, -0.66], [0.66, 0.22, 0.66]), undefined, true)
    b.add("x", new THREE.CylinderGeometry(0.58, 0.72, 0.18, 4).rotateY(Math.PI / 4).translate(0, 0.31, 0), undefined, true)
    return b.build({ x: MATS.pietraChiara })[0].geometry
  })()
  const chimGeo = (() => {
    const b = new Batch<"x">({ x: 1 })
    b.add("x", boxAt([-0.35, 0, -0.35], [0.35, 2.4, 0.35]), C("#f0e8dc"), true)
    b.add("x", boxAt([-0.48, 2.4, -0.48], [0.48, 2.52, 0.48]), C("#a85a40"), true)
    b.add("x", boxAt([-0.25, 2.52, -0.25], [0.25, 2.85, 0.25]), C("#a85a40"), true)
    b.add("x", boxAt([-0.4, 2.85, -0.4], [0.4, 2.95, 0.4]), C("#8a4a36"), true)
    return b.build({ x: MATS.intonaco })[0].geometry
  })()
  const shutterMat = new THREE.MeshLambertMaterial({ map: tex.dipinto, vertexColors: true })
  const doorMat = new THREE.MeshLambertMaterial({ map: tex.legno, vertexColors: true })
  const vaseMat = new THREE.MeshLambertMaterial({ vertexColors: true })
  const glassMat = new THREE.MeshStandardMaterial({ color: "#455769", roughness: 0.19, metalness: 0.35, envMap, envMapIntensity: 1.35 })
  // A pale reflected sky over a dark interior, with fine warm curtains at the edges.
  glassMat.onBeforeCompile = (sh) => {
    sh.vertexShader = "varying vec2 vPane;\n" + sh.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\n vPane = uv;")
    sh.fragmentShader =
      "varying vec2 vPane;\n" +
      sh.fragmentShader.replace(
        "#include <color_fragment>",
        `
      #include <color_fragment>
      float drape = smoothstep(.34,.37,abs(vPane.x-.5) - .055*sin(vPane.y*3.14));
      float ripple = sin(vPane.x*130.)*.08;
      diffuseColor.rgb *= .26 + vPane.y*.76;
      diffuseColor.rgb += drape * vec3(.32,.23,.15) * (.44+ripple);
      #ifdef USE_COLOR
      if (vColor.r > .8) totalEmissiveRadiance += vec3(.65,.27,.078) * (.43+.55*vPane.y+ripple);
      #endif
    `
      )
  }
  root.add(
    I.vetro.build(glassGeo, glassMat),
    I.cornice.build(frameGeo, new THREE.MeshLambertMaterial({ map: tex.pietraChiara, vertexColors: true }), true),
    I.scuri.build(shutterGeo, shutterMat, true),
    I.porta.build(doorGeo, doorMat),
    I.vaso.build(vaseGeo, vaseMat),
    I.capitello.build(capGeo, MATS.pietraChiara, true),
    I.base.build(baseGeo, MATS.pietraChiara),
    I.comignolo.build(chimGeo, MATS.intonaco, true)
  )

  // Backdrop.
  if (scenery) root.add(...scenery.backdrop(kit))
  else root.add(makeTown({ ...tex, facciata:townElevation() }))

  // Dynamic parts.
  const dyn = createDynamic(root, envMap, map)

  // --- menu camera: a slow tour around Duomo, bell tower and Via Bini -------------------------
  const v3 = (p: V) => new THREE.Vector3(...p)
  const camPath = new THREE.CatmullRomCurve3(
    scenery ? scenery.menu.path.map(v3) : [
      new THREE.Vector3(0, 21, -22),
      new THREE.Vector3(-15, 15, -40),
      new THREE.Vector3(-4, 12, -50),
      new THREE.Vector3(12, 16, -50),
      new THREE.Vector3(32, 30, -48),
      new THREE.Vector3(18, 24, -12),
      new THREE.Vector3(2, 15, 4),
      new THREE.Vector3(-14, 22, 34),
      new THREE.Vector3(2, 28, 22)
    ],
    true,
    "centripetal"
  )
  const lookPath = new THREE.CatmullRomCurve3(
    scenery ? scenery.menu.look.map(v3) : [
      new THREE.Vector3(0, 17, -66),
      new THREE.Vector3(3, 14, -62),
      new THREE.Vector3(5, 13, -62),
      new THREE.Vector3(21, 26, -80),
      new THREE.Vector3(0, 10, -30),
      new THREE.Vector3(0, 6, -2),
      new THREE.Vector3(0, 5, 40),
      new THREE.Vector3(0, 9, 85),
      new THREE.Vector3(5, 18, -60)
    ],
    true,
    "centripetal"
  )
  const look = new THREE.Vector3()
  const PERIOD = 150

  const setQuality = (q: Quality) => {
    const shadows = q !== "bassa"
    const changed = renderer.shadowMap.enabled !== shadows
    renderer.shadowMap.enabled = shadows
    renderer.shadowMap.type = THREE.PCFShadowMap
    // On "media" the town doesn't move: the shadow map is rendered once and that's it.
    renderer.shadowMap.autoUpdate = q === "alta"
    renderer.shadowMap.needsUpdate = true
    const size = q === "alta" ? sm : 2048
    sun.shadow.radius = size === 4096 ? 1.6 : 1.1
    sun.shadow.normalBias = size === 4096 ? 0.037 : 0.061
    if (sun.shadow.mapSize.x !== size) {
      sun.shadow.mapSize.set(size, size)
      sun.shadow.map?.dispose()
      sun.shadow.map = null
    }
    altarLight.visible = naveLight.visible = q !== "bassa"
    air.setQuality(q)
    live.setQuality?.(q)
    if (changed) root.traverse((o) => {
      const m = (o as THREE.Mesh).material
      if (m) for (const x of Array.isArray(m) ? m : [m]) x.needsUpdate = true
    })
  }

  return {
    setQuality,
    light: { sun, hemisphere: hemi, direction: sunDir, environment: envMap },
    update(dt: number, t: number, frame: WorldFrame) {
      ;(sky.material as THREE.ShaderMaterial).uniforms.uTime.value = t
      for (const [i, h] of hay.entries()) {
        const b = Math.sin(t * 2.1 + i * 1.3)
        h.scale.set(1 - b * 0.015, 1 + b * 0.05, 1 - b * 0.015)
      }
      altarLight.intensity = 27 * (0.9 + 0.06 * Math.sin(t * 13) + 0.04 * Math.sin(t * 29 + 1))
      // the clock shows the real time
      const d = new Date()
      const min = d.getMinutes() + d.getSeconds() / 60
      const hr = (d.getHours() % 12) + min / 60
      if (clockHands.length) {
        clockHands[0].rotation.z = -(hr / 12) * Math.PI * 2
        clockHands[1].rotation.z = -(min / 60) * Math.PI * 2
      }
      air.update(t)
      live.update?.(t)
      dyn.update(dt, t, frame)
    },
    turretMuzzle: dyn.turretMuzzle,
    dispose() {
      scene.remove(root)
      root.traverse((o) => {
        const mesh = o as THREE.Mesh
        if (mesh instanceof THREE.InstancedMesh) mesh.dispose()
        mesh.geometry?.dispose()
        const m = mesh.material
        if (m) for (const x of Array.isArray(m) ? m : [m]) x.dispose()
      })
      sun.shadow.map?.dispose()
      air.dispose()
      envMap.dispose()
    },
    menuCamera(t: number, camera: THREE.PerspectiveCamera) {
      const s = (t / PERIOD) % 1
      camPath.getPoint(s, camera.position)
      lookPath.getPoint(s, look)
      camera.lookAt(look)
    }
  }
}
