/** Glemone. The upper and lower storeys follow the same solids as the simulation,
 * including the returns underneath the porticoes. One indexed mesh per elevation sheet. */
import { timeSlice } from "../../loading.ts"
import * as THREE from "three"
import { buildingBlocks, type Block, type Building } from "../../../shared/map.ts"
import { bay } from "../../../shared/interior.ts"
import { furnish } from "../interior.ts"
import { SAGRE } from "../../../shared/maps/sagre.ts"
import { COMUNE, DUOMO, LINDENS } from "../../../shared/maps/glemone.ts"
import { archPanel, archRing, boxAt, cylBetween, faceMatrix, orient, quad, rng, tri, type Batch, type V } from "../geo.ts"
import { cloudField } from "../backdrop.ts"
import { sprays } from "../foliage.ts"
import { joinery, streetBays } from "../facades.ts"
import type { K } from "../scenery.ts"

const C = (color: string) => new THREE.Color(color)
const sheets = new Map<string, THREE.Texture>()
const sheetsLoading = new Map<string, Promise<void>>()
const required = new Set<string>()
export function beginElevations() {
  required.clear()
}
export async function elevationsReady() {
  await Promise.all([...required].map((name) => sheetsLoading.get(name)))
}
export function townElevation() {
  return plate("cjasis")
}
export function plate(name: string) {
  required.add(name)
  let t = sheets.get(name)
  if (!t) {
    const texture = new THREE.Texture()
    const loaded = new THREE.ImageLoader().loadAsync("/glemone/" + name + ".webp").then((image) => {
      texture.image = image
      texture.needsUpdate = true
    })
    sheetsLoading.set(name, loaded)
    // Keep the rejection observable until the stage checks the completed build.
    void loaded.catch(() => sheets.delete(name))
    t = texture
    t.colorSpace = THREE.SRGBColorSpace
    t.anisotropy = 8
    sheets.set(name, t)
  }
  return t
}

export function foothills(sky: THREE.ShaderMaterial) {
  const peaks = plate("prealpi")
  peaks.wrapS = THREE.MirroredRepeatWrapping
  sky.uniforms.uPeaks = { value: peaks }
  sky.fragmentShader = `
 varying vec3 vDir;
 uniform sampler2D uPeaks;
 uniform vec3 uSun, uZenith, uHorizon, uHalo, uDisc;
 uniform float uStars, uClock;
 uniform float uTime;
 ${cloudField}
 void main(){
  vec3 d=normalize(vDir);
  vec2 uv=vec2(0.5+atan(d.x,-d.z)/3.14159265,0.562+asin(d.y)*.45+.13*max(d.z,0.));
  vec3 landscape=texture2D(uPeaks,uv).rgb;
  landscape=mix(landscape,vec3(.143,.288,.50),smoothstep(.88,1.055,uv.y));
  // Keep the mountain panorama fixed beneath a shearing layer of high cloud.
  if (d.y > .26) {
    vec2 drift=uTime*uFlow*.011;
    vec2 q=d.xz/(d.y+.14)*vec2(2.6,4.2);
    float mass=billows(q-drift)+.13*(noise(q*4.-drift*2.)-.5);
    float alpha=smoothstep(.48,.72,mass+.38*uClimate.x)*smoothstep(.26,.55,d.y);
    landscape=mix(landscape,mix(vec3(.94,.92,.9),vec3(.46,.51,.59),mass),(.44+.42*uClimate.x)*alpha);
  }
  landscape=landscape*(1.-.38*uClimate.x)+vec3(.39,.5,.69)*uClimate.w;
  float haze=.28*(1.-smoothstep(-.05,.51,d.y))+.09*max(d.z,0.);
  float alignment=max(0.,dot(d,uSun));
  float glare=pow(alignment,12.);
  vec3 ridge=mix(landscape,vec3(.75,.805,.89),haze)+vec3(1.,.84,.64)*glare*.37;
  if(uClock>.5){
    float twilight=1.-smoothstep(.15,.55,uSun.y);
    vec3 tint=mix(vec3(1.),vec3(1.09,.61,.38),twilight);
    vec3 peaks=landscape*mix(tint,vec3(.054,.103,.19),uStars);
    vec3 sky=mix(uHorizon,uZenith,smoothstep(.04,.77,d.y));
    float high=smoothstep(.19,.62,d.y);
    ridge=mix(peaks,sky,high*.82)+uHalo*glare*.46;
    ridge+=uDisc*smoothstep(.99969,.99994,alignment)*smoothstep(.07,.24,d.y);
    vec2 grid=floor(vec2(atan(d.z,d.x)*250.,asin(d.y)*260.));
    ridge+=vec3(.78,.89,1.)*step(.997,hash(grid))*uStars*high;
  }
  gl_FragColor=vec4(ridge,1.);
  #include <colorspace_fragment>
 }`
}

class Elevation {
  xyz: number[] = []
  uv: number[] = []
  rgb: number[] = []
  finish: number[] = []
  indices: number[] = []
  point(x: number, y: number, z: number, u: number, v: number, tint: THREE.Color, light: number, grain = 1) {
    this.finish.push(grain)
    this.xyz.push(x, y, z)
    this.uv.push(u, 1 - v)
    this.rgb.push(tint.r * light, tint.g * light, tint.b * light)
  }
  cell(stride: number) {
    const i = this.xyz.length / 3 - 1
    this.indices.push(i - stride - 1, i - stride, i, i - stride - 1, i, i - 1)
  }
  geometry() {
    const g = new THREE.BufferGeometry()
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.xyz, 3))
    g.setAttribute("uv", new THREE.Float32BufferAttribute(this.uv, 2))
    g.setAttribute("color", new THREE.Float32BufferAttribute(this.rgb, 3))
    g.setAttribute("finish", new THREE.Float32BufferAttribute(this.finish, 1))
    g.setIndex(this.indices)
    g.computeVertexNormals()
    return g
  }
  mount(root: THREE.Group, name: string) {
    if (!this.indices.length) return
    const g = this.geometry()
    const map = plate(name)
    const mesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map, bumpMap: map, bumpScale: name === "duomo" ? 0.042 : 0.023, vertexColors: true, roughness: 0.93 }))
    mesh.material.name = name === "duomo" ? "duomo" : "facciata"
    mesh.castShadow = mesh.receiveShadow = true
    root.add(mesh)
  }
}

type Masonry = Batch<K>
const lime = C("#decdb5"),
  iron = C("#494741"),
  copper = C("#6f5446")
function roof(B: Masonry, b: Building, random: () => number, flues?: V[]) {
  const [x0, , z0] = b.min,
    [x1, y, z1] = b.max
  const w = x1 - x0,
    d = z1 - z0,
    run = Math.min(w, d) * 0.48
  const alongX = w > d
  const ridge = y + run * 0.45
  const p: V = alongX ? [x0 + run, ridge, (z0 + z1) / 2] : [(x0 + x1) / 2, ridge, z0 + run]
  const q: V = alongX ? [x1 - run, ridge, (z0 + z1) / 2] : [(x0 + x1) / 2, ridge, z1 - run]
  const corners: V[] = [
    [x0 - 0.42, y, z0 - 0.42],
    [x1 + 0.42, y, z0 - 0.42],
    [x1 + 0.42, y, z1 + 0.42],
    [x0 - 0.42, y, z1 + 0.42]
  ]
  const tips = alongX ? [p, q, q, p] : [p, p, q, q]
  const fired = C("#9da39a").multiplyScalar(0.7 + random() * 0.4)
  B.add("legno", boxAt([x0 - 0.41, y - 0.14, z0 - 0.41], [x1 + 0.41, y - 0.02, z1 + 0.41]), C("#806c57"))
  B.add("coppi", cylBetween(p, q, 0.125), fired)
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4,
      a = corners[i],
      c = corners[j],
      r = tips[i],
      s = tips[j]
    B.add("coppi", orient(r === s ? tri(a, c, r) : quad(a, c, s, r), [0, 1, 0]), fired)
    B.add("coppi", cylBetween(a, r, 0.102), fired)
    B.add("ferro", cylBetween(a, c, 0.086), copper)
  }
  // Venetian chimney hoods, open on four sides.
  for (let i = 0; i < Math.ceil(Math.max(w, d) / 13); i++) {
    const t = Math.min(0.89, ((i + 0.35) * 13) / Math.max(w, d))
    const x = alongX ? x0 + t * w : x0 + w * 0.32,
      z = alongX ? z0 + d * 0.32 : z0 + t * d
    const top = ridge + 0.45 + random() * 1.25
    const slab = (h: number, r: number, m: K) => B.add(m, boxAt([x - r, top + h, z - r], [x + r, top + h + 0.12, z + r]), m === "coppi" ? fired : lime)
    B.add("intonaco", boxAt([x - 0.31, y, z - 0.32], [x + 0.31, top, z + 0.32]), lime)
    slab(0, 0.42, "pietraChiara")
    for (const a of [-0.24, 0.24])
      for (const c of [-0.24, 0.24]) B.add("pietra", boxAt([x + a - 0.08, top, z + c - 0.08], [x + a + 0.08, top + 0.51, z + c + 0.08]), lime)
    slab(0.48, 0.47, "coppi")
    flues?.push([x, top + .58, z])
  }
}

const frames = [0.205, 0.51, 0.813]
const cols = [0.005, ...frames.flatMap((x) => [-0.109, -0.099, -0.067, -0.059, -0.054, -0.048, 0.048, 0.054, 0.059, 0.067, 0.099, 0.109].map((t) => x + t)), 0.995]
const upstairs = [0.606, 0.564, 0.539, 0.53, 0.522, 0.362, 0.352, 0.342, 0.278, 0.252, 0.242, 0.234, 0.058, 0.05, 0.04, 0.005]
// One continuous profile from plaster to shutter to recessed glazing. The narrow
// strips either side of the opening form the jambs, so no wall sits behind a pane.
function sash(u: number, v: number) {
  const d = Math.min(...frames.map((x) => Math.abs(x - u)))
  const edge = Math.min(Math.abs(v - 0.146) - 0.096, Math.abs(v - 0.441) - 0.089)
  if (edge > 0.001 || d > 0.102) return 0
  if (d > 0.062) return 0.085
  if (d > 0.056 || edge > -0.004) return 0.038
  return d > 0.051 ? -0.133 : -0.182
}

/** The front of the upper loggia replaces the north face of the solid completely. */
export function councilFront() {
  const front = new Elevation()
  const { minX, maxX, minZ, roof, loggiaHeight, floor } = COMUNE
  const base = floor + loggiaHeight
  const rows = [0.599, 0.56, 0.54, 0.53, 0.522, 0.362, 0.352, 0.341, 0.315, 0.303]
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j < rows.length; j++) {
      const v = rows[j]
      const y = base + (roof - base) * (0.599 - v) / 0.296
      for (let k = 0; k < cols.length; k++) {
        const u = cols[k]
        const x = maxX - (maxX - minX) / 3 * (i + (u - 0.005) / 0.99)
        const relief = sash(u, v)
        front.point(x, y, minZ - relief, (1 + u) * 0.5, (1 + v) * 0.5, lime, relief < 0 ? 0.78 : 1)
        if (j && k) front.cell(cols.length)
      }
    }
  }
  return front
}

/** Town elevations share the same bay coordinates and fittings. The street
 * frontage and roofline follow the buildings in the selected map. */
export async function houses(B: Masonry, root: THREE.Group, buildings: readonly Building[], district: "glemone" | "sagre" | "venzone" | "predil" = "glemone", flues?: V[]) {
  const fittings = joinery(root, plate("prealpi"), sprays())
  const shop = new Elevation(),
    house = new Elevation(),
    random = rng({ glemone: 521, venzone: 891, sagre: 625, predil: 777 }[district])
  const palette = ["#ffffff", "#eed3bb", "#e4dfd5", "#ecd6c9", "#dbd3bc", "#e4e6df"].map(C)
  const pause = timeSlice()
  for (const building of buildings) {
    await pause()
    roof(B, building, random, flues)
    const room = building.room
    if (room) furnish(B, building, room, root)
    for (const solid of buildingBlocks(room ? { ...building, room: undefined } : building)) {
      if (solid.look !== "muro") continue
      const [x0, y0, z0] = solid.min,
        [x1, y1, z1] = solid.max
      const upper = y1 === building.max[1],
        lower = y0 === building.min[1]
      const middle = upper ? (lower ? y0 + Math.min(3.82, (y1 - y0) * 0.39) : y0) : y1
      if (!lower) B.add("intonaco", boxAt([x0, y0, z0], [x1, y0 + 0.11, z1]), C("#948065"))
      function row(normal: V, origin: V, length: number) {
        // Preserve the rest of the terrace around the open, furnished bay.
        const street = normal[0] ? (normal[0] > 0 ? "east" : "west") : (normal[2] > 0 ? "south" : "north")
        if (room?.side === street && length === (normal[0] ? z1 - z0 : x1 - x0)) {
          const end = length / 2 - bay
          if (end > 5) {
            row(normal, origin, end)
            row(normal, [origin[0] + normal[2] * (length - end), 0, origin[2] - normal[0] * (length - end)], end)
          }
          return
        }
        // Long terraced rows have hidden party walls. Close them with a
        // single plane. Never spawn shop interiors behind the neighbouring bay.
        const fair = district === "sagre"
        const space = faceMatrix(normal, origin)
        const outside = new THREE.Vector3(length / 2, 0, 0.1).applyMatrix4(space)
        const { minX, maxX, minZ, maxZ } = SAGRE.bounds
        const buried =
          fair &&
          (outside.z < minZ ||
            outside.z > maxZ ||
            outside.x < minX ||
            outside.x > maxX ||
            buildings.some((b) => outside.x > b.min[0] && outside.x < b.max[0] && outside.z > b.min[2] && outside.z < b.max[2]))
        if (buried) {
          B.add("intonaco", quad([0, y0, 0], [length, y0, 0], [length, y1, 0], [0, y1, 0]).applyMatrix4(space), lime)
          return
        }
        const details = fittings.wall(space, length)
        // Keep the street-level relief behind the training targets and signs.
        const lowerDetails = fair ? fittings.wall(space.clone().scale(new THREE.Vector3(1,1,.29)), length) : details
        const put = (mat: K, g: THREE.BufferGeometry, tint: THREE.Color) => B.add(mat, g.applyMatrix4(space), tint)
        const rail = (a: V, b: V, r: number, c = iron) => put("ferro", cylBetween(a, b, r, r, 5), c)
        const count = Math.max(1, Math.round(length / 10.6)),
          width = length / count
        const front = normal[0] * origin[0] + normal[2] * origin[2] < 0
        const service = !!building.portico && !upper
        const vtx = new THREE.Vector3()
        let last = -1
        for (let i = 0; i < count; i++) {
          const x = width * i
          let tile = (random() * 4) | 0
          if (tile === last) tile = (tile + 1) % 4
          last = tile
          const trade = district === "predil" ? building.name.includes("Ostarie") && front : service || (front && random() < (fair ? 0.68 : 0.58))
          const facade = trade ? shop : house
          const tint = palette[Math.floor(random() * palette.length)].clone()
          if (district === "venzone") tint.lerp(C("#e8e3d8"), 0.46)
          if (district === "predil") tint.multiply(C("#d1dae0"))
          if (fair) tint.multiply(C(tile % 2 ? "#ffedc9" : "#f8dbbd"))
          const X = (u: number) => x + width * (u - 0.005) / 0.99
          const Y = (v: number) => middle + (y1 - middle) * (0.606 - v) / 0.601
          const point = (u: number, v: number, y: number, depth: number, light: number, grain: number) => {
            vtx.set(X(u), y, depth).applyMatrix4(space)
            facade.point(vtx.x, vtx.y, vtx.z, ((tile % 2) + u) * 0.5, ((tile >> 1) + v) * 0.5, tint, light, grain)
          }
          if (lower) {
            // Different widths and sill heights for the café, wine shop and houses.
            // Trace the jambs in the wall itself so the viewer can look into each recess.
            const bays = streetBays(trade, tile)
            const height = middle - y0
            let from = 0.005
            for (const [j, bay] of bays.entries()) {
              const { u, r, bottom, top } = bay
              const next = bays[j + 1]
              const end = next ? (u + r + next.u - next.r) / 2 : 0.995
              const us = [from, u - r - 0.006, u - r, u + r, u + r + 0.006, end]
              const levels = [0, bottom - 0.016, bottom, top, top + 0.014, 1]
              for (const [row, level] of levels.entries()) {
                for (const [k, pos] of us.entries()) {
                  const inset = (k === 2 || k === 3) && (row === 2 || row === 3)
                  const light = (service ? 0.73 : 1) * (level < 0.03 ? 0.6 : inset ? 0.64 : 1)
                  point(pos, 0.995 - level * 0.389, y0 + level * height, inset ? -0.254 : 0, light, inset ? 0 : 1)
                  if (row && k) facade.cell(us.length)
                }
              }
              lowerDetails.entrance(bay, X(u), r * width / 0.99, y0, height, !trade && tile === 2)
              from = end
            }
          }
          if (upper) {
            for (const [j, v] of upstairs.entries()) {
              for (const [k, u] of cols.entries()) {
                const relief = sash(u, v)
                const light = (relief < 0 ? 0.74 : 1) * (v < 0.05 ? 0.42 + v * 11 : 1)
                point(u, v, Y(v), relief, light, relief ? 0.04 : 1)
                if (k && j) facade.cell(cols.length)
              }
            }
            put("pietraChiara", boxAt([x, middle - 0.03, -0.05], [x + width, middle + 0.09, 0.115]), lime)
            details.eaves(x, width, y1)
            for (const cx of frames) {
              details.window(X(cx), Y(0.53), Y(0.352), width, trade, tile)
              details.window(X(cx), Y(0.242), Y(0.05), width, trade, tile)
            }
            if (front && (trade || random() < 0.42)) {
              const c = x + 0.51 * width,
                y = middle + (y1 - middle) * 0.081
              const r = width * 0.124
              put("pietraChiara", boxAt([c - r, y - 0.14, -0.01], [c + r, y, 0.84]), lime)
              for (const s of [-1, 1]) {
                const end = c + s * (r - 0.05)
                rail([end, y - 0.1, 0.69], [end, y - 0.58, 0.02], 0.041)
                for (const h of [0.08, 0.87]) rail([end, y + h, 0.79], [end, y + h, 0], 0.024)
                for (let l = 0; l < 5; l++) rail([end, y, l * 0.155], [end, y + 0.87, l * 0.155], 0.014)
              }
              for (const h of [0.07, 0.69, 0.875]) rail([c - r, y + h, 0.79], [c + r, y + h, 0.79], 0.024)
              for (let l = -8; l <= 8; l++) {
                const a = c + (l * (r - 0.05)) / 8
                rail([a, y, 0.79], [a, y + 0.87, 0.79], 0.016)
              }
            }
          }
          if (lower && trade && !service && (!fair || Math.abs(origin[2]) > 10) && random() < 0.53) {
            const y = middle - 0.38,
              a = x + 0.055 * width,
              b = x + 0.355 * width
            const cloth = C(random() < 0.5 ? "#893928" : "#3e5a56")
            const stripes = Math.floor((b - a) * 2) * 2 + 1
            for (let l = 0; l < stripes; l++) {
              const u = a + (b - a) * l / stripes, v = a + (b - a) * (l + 1) / stripes
              const tint = l % 2 ? lime : cloth
              put("stoffa", quad([u, y, 0], [v, y, 0], [v, y - 0.48, 1.27], [u, y - 0.48, 1.27]), tint)
              const drop = (n: number): V => [u + (v - u) * n, y - 0.609 - 0.066 * Math.sin(Math.PI * n), 1.27]
              for (let j = 0; j < 4; j++) {
                const p = drop(j / 4), q = drop((j + 1) / 4)
                put("stoffa", quad(p, q, [q[0], y - 0.48, 1.27], [p[0], y - 0.48, 1.27]), tint)
              }
            }
            for (const end of [a, b]) rail([end, y - 0.49, 1.26], [end, y - 1.1, 0], 0.024)
          }
          if (fair) continue
          const a = x + 0.045 * width
          rail([a, y0 + 0.05, 0.105], [a, y1 - 0.32, 0.105], 0.068, copper)
          if (upper) rail([a, y1 - 0.32, 0.105], [a, y1, 0.43], 0.069, copper)
          for (let h = y0 + 0.7; h < y1; h += 2.9) rail([a, h, 0.105], [a, h + 0.068, 0.105], 0.091)
        }
      }
      row([1, 0, 0], [x1, 0, z1], z1 - z0)
      row([-1, 0, 0], [x0, 0, z0], z1 - z0)
      row([0, 0, 1], [x0, 0, z1], x1 - x0)
      row([0, 0, -1], [x1, 0, z0], x1 - x0)
    }
  }
  if (district === "glemone") {
    councilFront().mount(root, "cjasis")
    const { minX, maxX, minZ, roof: cornice, loggiaHeight, floor } = COMUNE
    const base = floor + loggiaHeight
    const width = (maxX - minX) / 3
    const windows = fittings.wall(faceMatrix([0, 0, -1], [maxX, 0, minZ]), maxX - minX)
    const Y = (v: number) => base + (cornice - base) * (0.599 - v) / 0.296
    for (let i = 0; i < 3; i++) {
      for (const cx of frames) windows.window(width * (i + (cx - 0.005) / 0.99), Y(0.53), Y(0.352), width, false, 3)
    }
    for (const x of [-10.65, 10.65]) B.add("ferro", cylBetween([x, base, minZ - 0.24], [x, cornice, minZ - 0.24], 0.082), copper)
  }
  fittings.build()
  shop.mount(root, "borgo")
  house.mount(root, "cjasis")
}

// Register the carved elevation to the playable door jambs. Densely sample the
// mouldings, rose and statuary, retaining real apertures for all three portals.
function cathedral(B: Masonry, root: THREE.Group) {
  const { floor, maxZ: z } = DUOMO
  const front = new Elevation()
  const stone = C("#fff9f0")
  function sample(keys: number[][], step: number) {
    const out: number[][] = []
    for (let i = 1; i < keys.length; i++) {
      const [x, u] = keys[i - 1],
        [y, v] = keys[i]
      const n = Math.ceil((y - x) / step)
      for (let j = 0; j < n; j++) out.push([x + ((y - x) * j) / n, u + ((v - u) * j) / n])
    }
    out.push(keys[keys.length - 1])
    return out
  }
  const xs = sample(
    [
      [-14, 17],
      [-12.6, 64],
      [-9, 170],
      [-6.5, 255],
      [-2.5, 543],
      [0, 624],
      [2.5, 700],
      [6.5, 988],
      [9, 1075],
      [12.6, 1186],
      [14, 1236]
    ],
    0.125
  )
  const ys = sample(
    [
      [floor, 1244],
      [10.5, 1063],
      [12, 1028],
      [24, 397],
      [31.7, 92]
    ],
    0.12
  )
  const bead = (x: number, r: number, width: number) => Math.max(0, 1 - Math.abs(x - r) / width)
  for (let j = 0; j < ys.length; j++) {
    const [h, v] = ys[j]
    for (let i = 0; i < xs.length; i++) {
      const [x, u] = xs[i]
      const slope = Math.abs(x) / 14
      const y = h <= 24 ? h : h - (h - 24) * slope
      // The pitched border in the sheet is straight in image space. Use the
      // image-space abscissa here, since the portal registration warps world X.
      const eave = 90 + 0.532 * Math.abs(u - 625)
      const py = h <= 24 ? v : 397 + ((h - 24) / 7.7) * (eave - 397)
      const a = Math.abs(u - 625)
      const rose = Math.hypot(a, py - 426)
      let depth = 0.067 + 0.35 * bead(rose, 187, 13) + 0.18 * bead(rose, 164, 9)
      let ao = rose < 155 ? 0.73 : 1
      const arch = Math.hypot(a, Math.max(0, 1017 - py))
      if (py > 780) depth += 0.39 * bead(arch, 191, 21) + 0.23 * bead(arch, 155, 13) + 0.22 * bead(arch, 118, 16)
      const side = Math.hypot(Math.abs(a - 410), Math.max(0, 1052 - py))
      if (py > 900) depth += 0.22 * bead(side, 99, 13) + 0.14 * bead(side, 74, 9)
      if (py > 628 && py < 793 && a < 255) {
        depth += 0.28 + 0.17 * Math.cos(((a - 24) * Math.PI) / 27)
        ao *= 0.88
      }
      depth += 0.21 * bead(py, 794, 8) + 0.22 * bead(py, 1219, 12) + 0.19 * bead(a, 588, 21)
      depth += 0.21 * bead(Math.hypot(a - 433, py - 699), 70, 10)
      if (py > 332 && py < 655) depth += 0.46 * bead(u, 939, 55)
      front.point(x, y, z + depth, u / 1254, py / 1254, stone, ao)
      if (!i || !j) continue
      const mid = Math.abs((x + xs[i - 1][0]) * 0.5)
      if ((mid < 2.5 && h <= 12) || (mid > 6.5 && mid < 9 && h <= 10.5)) continue
      front.cell(xs.length)
    }
  }
  front.mount(root, "duomo")
  // A rose on the nave side, and timber trusses above the nave.
  for (const [x, r, cy] of [
    [0, 3.8, 20.1],
    [-9.8, 1.56, 16],
    [9.8, 1.56, 16]
  ]) {
    const frame = new THREE.CircleGeometry(r, 56)
    const uv = frame.getAttribute("uv")
    for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.498 + (uv.getX(i) - 0.5) * 0.298, 0.66 + (uv.getY(i) - 0.5) * 0.298)
    const glass = new THREE.Mesh(frame, new THREE.MeshBasicMaterial({ map: plate("duomo"), color: "#e3d3b0" }))
    glass.rotation.y = Math.PI
    glass.position.set(x, cy, z - 1.23)
    root.add(glass)
    B.add("pietra", new THREE.TorusGeometry(r, 0.136, 8, 48).translate(x, cy, z - 1.27), lime)
  }
  for (const side of [-1, 1])
    for (const bay of [-69, -75, -81, -87, -93]) {
      B.add("legno", cylBetween([side * 5, 21, bay], [side * 1.6, 23.7, bay], 0.2, 0.19, 8), C("#543b2a"))
      B.add("pietra", cylBetween([side * 5, 6.1, bay], [side * 5, 6.45, bay], 1.03, 0.86, 8), C("#a69984"))
      B.add("pietra", cylBetween([side * 5, 19.5, bay], [side * 5, 19.95, bay], 0.85, 1.04, 8), lime)
    }

  for (const [x, r, h] of [
    [-7.75, 1.25, 4.5],
    [0, 2.5, 6],
    [7.75, 1.25, 4.5]
  ]) {
    // Mouldings continue the portal columns up and over each door.
    for (const offset of r > 2 ? [0.43, 0.88, 1.24] : [0.34, 0.62]) {
      const ring = new THREE.TorusGeometry(r + offset, 0.113, 9, 64, Math.PI)
      ring.scale(1, r > 2 ? 0.87 : 0.96, 1)
      B.add("pietraChiara", ring.translate(x, floor + h, z + 0.232), C("#ccbba4"))
    }
    B.add(
      "pietra",
      archRing(r, r + 0.29, 0.37, 0, 26)
        .rotateY(Math.PI)
        .translate(x, floor + h, z - 1.23),
      lime
    )
    B.add("pietraChiara", boxAt([x - r, floor + h, z - 0.2], [x + r, floor + h + 0.16, z + 0.16]), lime)
    for (const s of [-1, 1]) {
      const edge = x + r * s
      B.add("pietra", boxAt([edge + 0.145 * s - 0.145, floor, z - 1.61], [edge + 0.145 * s + 0.145, floor + h, z - 1.19]), lime)
      B.add("legno", boxAt([edge - 0.045, floor, z - 1.19], [edge + 0.045, floor + h, z + 0.105]), C("#685041"))
      for (const t of [0.22, h * 0.36, h * 0.77, h - 0.18]) B.add("ferro", boxAt([edge - 0.06, floor + t, z - 1.2], [edge + 0.06, floor + t + 0.07, z + 0.12]), iron)
      for (const offset of r > 2 ? [0.43, 0.88, 1.24] : [0.34, 0.62]) {
        const a = edge + s * offset
        B.add("pietraChiara", cylBetween([a, floor + 0.37, z + 0.21], [a, floor + h, z + 0.21], 0.119, 0.114, 12), lime)
        for (const dy of [0.4, h - 0.1]) B.add("pietraChiara", cylBetween([a, floor + dy - 0.1, z + 0.21], [a, floor + dy + 0.1, z + 0.21], 0.165, 0.195), lime)
      }
    }
  }
  for (const s of [-1, 1]) {
    const x = s * 13.53
    B.add("pietraChiara", cylBetween([x, 23.9, z - 0.29], [x, 26.35, z - 0.29], 0.47, 0.36), stone)
    for (const y of [24, 24.3, 25.9, 26.26]) B.add("pietraChiara", cylBetween([x, y, z - 0.29], [x, y + 0.135, z - 0.29], 0.53, 0.6), stone)
    B.add("pietraChiara", cylBetween([x, 26.36, z - 0.29], [x, 28.64, z - 0.29], 0.49, 0.045), stone)
  }
  B.add("pietraChiara", boxAt([-0.12, 31.42, z - 0.44], [0.12, 33.2, z - 0.18]), lime)
  B.add("pietraChiara", boxAt([-0.58, 32.51, z - 0.44], [0.58, 32.72, z - 0.18]), lime)
}

function trees(B: Masonry, root: THREE.Group) {
  const random = rng(416),
    sprigs: THREE.Matrix4[] = [],
    hues: THREE.Color[] = []
  const twig = (a: V, b: V, r: number, tip: number) => B.add("legno", cylBetween(a, b, r, tip, 7), C("#716155"))
  for (const [x, y, z] of LINDENS) {
    B.add("pietra", boxAt([x - 0.76, y, z - 0.76], [x + 0.76, y + 0.5, z + 0.76]), C("#999081"))
    B.add("terra", boxAt([x - 0.68, y + 0.49, z - 0.68], [x + 0.68, y + 0.515, z + 0.68]), C("#594536"))
    for (const s of [-0.7, 0.7]) {
      B.add("pietraChiara", boxAt([x + s - 0.09, y + 0.42, z - 0.79], [x + s + 0.09, y + 0.57, z + 0.79]), lime)
      B.add("pietraChiara", boxAt([x - 0.61, y + 0.42, z + s - 0.09], [x + 0.61, y + 0.57, z + s + 0.09]), lime)
    }
    const height = 6 + random() * 3
    const fork: V = [x + 0.09, y + 2.6, z - 0.09]
    twig([x, y + 0.5, z], fork, 0.28, 0.18)
    twig(fork, [x, y + height - 0.4, z], 0.18, 0.065)
    for (let j = 0; j < 15; j++) {
      const angle = j * 2.4 + random() * 0.5,
        t = j / 15
      const r = (1 - t * 0.68) * (1.85 + random() * 1.23)
      const dx = Math.cos(angle) * r,
        dz = Math.sin(angle) * r
      const level = y + 3.46 + t * (height - 3.1)
      const elbow: V = [x + 0.43 * dx, level - 0.74, z + 0.43 * dz]
      twig([x, y + 2.24 + t * (height - 3.15), z], elbow, 0.116 - t * 0.05, 0.058)
      for (let k = 0; k < 4; k++) {
        const end: V = [x + dx + random() - 0.5, level + random() * 0.9, z + dz + random() - 0.5]
        twig(elbow, end, 0.052, 0.016)
        for (let n = 0; n < 4; n++) {
          const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(random() * 3, random() * 6, random() * 6))
          const size = 1.35 + random() * 0.96
          m.scale(new THREE.Vector3(size, size, 1)).setPosition(end[0] + random() - 0.5, end[1] + random() - 0.35, end[2] + random() - 0.5)
          sprigs.push(m)
          hues.push(C("#fcffea").multiplyScalar(0.56 + random() * 0.57 + t * 0.33))
        }
      }
    }
  }
  const leaves = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(),
    new THREE.MeshLambertMaterial({ map: sprays(), alphaTest: 0.39, side: THREE.DoubleSide }),
    sprigs.length
  )
  sprigs.forEach((m, i) => {
    leaves.setMatrixAt(i, m)
    leaves.setColorAt(i, hues[i])
  })
  leaves.castShadow = leaves.receiveShadow = true
  root.add(leaves)
}

function paving(B: Masonry) {
  const pale = C("#a9a69c"),
    slate = C("#736e68")
  // Cut-stone lines follow each sloping section of the three streets.
  const path = [
    [-31, 6],
    [-28, 6],
    [-20, 3],
    [10, 3],
    [18, 0],
    [46, 0]
  ]
  for (const axis of [-23, 0, 25])
    for (const offset of axis ? [-2.72, 2.72] : [-4.58, -1.03, 1.03, 4.58]) {
      const x = axis + offset,
        r = Math.abs(offset) > 2 ? 0.17 : 0.225
      for (let j = 1; j < path.length; j++) {
        const [a, y] = path[j - 1],
          [b, h] = path[j]
        const point = (u: number, z: number, dy: number): V => [x + u, y + dy + ((h - y) * (z - a)) / (b - a), z]
        for (let z = a; z < b; z++) {
          if (Math.abs(offset) < 2 && z >= -2 && z < 6) continue // Fountain inlay
          const end = z + 0.988
          const rim = (w: number, inset: number, dy: number) => [
            point(-w, z + inset, dy), point(-w, end - inset, dy), point(w, end - inset, dy), point(w, z + inset, dy)
          ] as const
          const top = rim(r - 0.018, 0.013, 0.034), base = rim(r, 0, -0.011)
          const tint = C("#c7c0b4").multiplyScalar(0.82 + 0.18 * Math.sin(z * 64.8 + x))
          B.add("pietraChiara", quad(...top), tint)
          for (let i = 0; i < 4; i++) {
            const j = (i + 1) % 4
            B.add("pietraChiara", quad(base[i], base[j], top[j], top[i]), tint)
          }
        }
        // Slotted iron storm drains set into the inner edge of the outer kerbs.
        if (y !== h || Math.abs(offset) < 2) continue
        for (const z of [-18, -5, 6, 20, 31, 43]) {
          if (z < a || z >= b) continue
          const centre = x - Math.sign(offset) * (r + 0.22)
          const bar = (u: number, v: number, w: number, d: number, height: number, color: THREE.Color) => {
            B.add("ferro", boxAt([centre + u - w / 2, y - 0.01, z + v - d / 2], [centre + u + w / 2, y + height, z + v + d / 2]), color)
          }
          bar(0, 0, 0.4, 0.63, 0.016, C("#121312"))
          for (const side of [-1, 1]) bar(0.183 * side, 0, 0.032, 0.63, 0.026, iron)
          for (let i = -5; i <= 5; i++) bar(0, i * 0.059, 0.334, 0.023, 0.027, iron)
          bar(0, 0, 0.018, 0.63, 0.029, copper)
        }
      }
    }
  for (const [x, y, z, scale] of [
    [0, 6, -50, 1],
    [0, 3, 2, 0.52],
    [0, 0, 61, 1.35]
  ]) {
    const point = (r: number, i: number): V => [x + scale * r * Math.sin((i * Math.PI) / 32), y + 0.025, z + scale * r * Math.cos((i * Math.PI) / 32)]
    for (let i = 0; i < 64; i++) {
      for (const [a, b] of [
        [0.06, 1.02],
        [5.47, 5.75],
        [5.75, 6.52],
        [6.52, 6.73],
        [7.09, 7.21]
      ]) {
        B.add("pietra", quad(point(a, i), point(b, i), point(b, i + 1), point(a, i + 1)), b - a > 0.8 || b - a < 0.4 ? slate : i % 2 ? lime : pale)
      }
      if (i % 4 === 0) {
        const len = i % 8 ? 3.5 : 5.46
        B.add("pietraChiara", tri(point(1.02, i - 2), point(len, i), point(1.02, i)), pale)
        B.add("pietraChiara", tri(point(1.02, i), point(len, i), point(1.02, i + 2)), slate)
      }
    }
  }
  for (const [z, y] of [
    [-24, 10.5],
    [-13, 10],
    [25, 7],
    [37, 7.2]
  ]) {
    const point = (i: number): V => [i, y + i * i * 0.041, z + i * 0.105]
    for (let i = -5; i < 5; i++) B.add("ferro", cylBetween(point(i), point(i + 1), 0.018, 0.018, 4), iron)
    B.add("ferro", cylBetween(point(0), [0, y - 0.48, z], 0.035), iron)
    B.add("ferro", cylBetween([0, y - 0.55, z], [0, y - 0.28, z], 0.43, 0.09, 18), C("#425a55"))
    B.add("luce", new THREE.SphereGeometry(0.162, 12, 8).translate(0, y - 0.58, z), C("#ffecd3"))
  }
}

export async function buildGlemone(B: Masonry, root: THREE.Group, buildings: readonly Building[], flues?: V[]) {
  const pause = timeSlice()
  await houses(B, root, buildings, "glemone", flues)
  await pause()
  cathedral(B, root)
  await pause()
  trees(B, root)
  await pause()
  paving(B)
}

/** Octagonal limestone cistern with a scalloped bronze bowl, finial and four curved jets. */
export function cistern(B: Masonry, b: Block) {
  const [x0, y, z0] = b.min,
    [x1, top, z1] = b.max
  const x = (x0 + x1) / 2,
    z = (z0 + z1) / 2,
    h = top - y,
    r = (x1 - x0) * 0.538
  const bowl = h > 1 ? 1.38 : 0.77
  const turn = (k: K, profile: number[][], tint: THREE.Color, segments = 8) => {
    const shape = new THREE.LatheGeometry(
      profile.map(([u, v]) => new THREE.Vector2(u, v)),
      segments
    )
    B.add(k, shape.rotateY(Math.PI / segments).translate(x, top, z), tint)
  }
  turn(
    "pietra",
    [
      [r, -h],
      [r, -h + 0.14],
      [r - 0.105, -h + 0.19],
      [r - 0.132, -0.22],
      [r, -0.15],
      [r, 0],
      [r - 0.28, 0],
      [r - 0.28, -0.43],
      [0, -0.43]
    ],
    C("#c4bcaa")
  )
  turn(
    "pietraChiara",
    [
      [r - 0.04, -0.2],
      [r + 0.04, -0.12],
      [r + 0.04, -0.05],
      [r, 0.01],
      [r - 0.25, 0.01],
      [r - 0.28, -0.05]
    ],
    C("#aca594")
  )
  turn(
    "acqua",
    [
      [r - 0.25, -0.107],
      [0, -0.107]
    ],
    C("#97adb1")
  )
  turn(
    "pietra",
    [
      [0.57, -0.3],
      [0.58, 0.11],
      [0.49, 0.18],
      [0.39, 0.21],
      [0.26, bowl - 0.26],
      [0.46, bowl - 0.24]
    ],
    lime,
    16
  )
  turn(
    "ferro",
    [
      [0.12, bowl - 0.32],
      [0.41, bowl - 0.26],
      [0.61, bowl - 0.22],
      [0.76, bowl - 0.12],
      [0.82, bowl],
      [0.79, bowl + 0.06],
      [0.72, bowl],
      [0.6, bowl - 0.08],
      [0, bowl - 0.13]
    ],
    C("#466158"),
    36
  )
  turn(
    "acqua",
    [
      [0.735, bowl - 0.018],
      [0, bowl - 0.018]
    ],
    C("#bacdd4"),
    36
  )
  turn(
    "pietra",
    [
      [0.185, bowl - 0.13],
      [0.19, bowl + 0.26],
      [0.11, bowl + 0.37],
      [0.14, bowl + 0.44],
      [0, bowl + 0.53]
    ],
    lime,
    16
  )
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4,
      dx = Math.sin(a),
      dz = Math.cos(a)
    const px = x + dx * (r - 0.1) * 0.924,
      pz = z + dz * (r - 0.1) * 0.924
    B.add("ferro", new THREE.TorusGeometry(0.117, 0.023, 6, 16).rotateY(a).translate(px, top - h * 0.5, pz), C("#5c5044"))
    if (i % 2) continue
    const path = []
    for (let j = 0; j < 13; j++) {
      const t = j / 12,
        d = 0.1 + t * (r - 0.65)
      path.push(new THREE.Vector3(x + dx * d, top + bowl + 0.25 + 0.73 * t - (bowl + 1.13) * t * t, z + dz * d))
    }
    B.add("acqua", new THREE.TubeGeometry(new THREE.CatmullRomCurve3(path), 14, 0.026, 6), C("#e9f4f4"))
  }
}

/** Slatted merchant chests with recessed timber faces, straps and nail heads. */
export function chest(B: Masonry, x: number, y: number, z: number, w: number, h: number, d: number) {
  const wood = C("#a18c74"),
    band = C("#514c42")
  B.add("legno", boxAt([x + 0.035, y + 0.018, z + 0.035], [x + w - 0.035, y + h - 0.02, z + d - 0.035]), C("#685749"))
  for (let i = 0; i < 6; i++) {
    const a = y + (h * i) / 6 + 0.009,
      b = y + (h * (i + 1)) / 6 - 0.009
    for (const offset of [0, d - 0.048]) B.add("legno", boxAt([x + 0.014, a, z + offset], [x + w - 0.014, b, z + offset + 0.048]), wood)
    for (const offset of [0, w - 0.048]) B.add("legno", boxAt([x + offset, a, z + 0.025], [x + offset + 0.048, b, z + d - 0.025]), wood)
    B.add("legno", boxAt([x + (w * i) / 6 + 0.008, y + h - 0.064, z], [x + (w * (i + 1)) / 6 - 0.008, y + h, z + d]), wood)
  }
  for (const a of [x + 0.095, x + w - 0.15]) {
    B.add("ferro", boxAt([a, y + 0.012, z - 0.012], [a + 0.055, y + h + 0.009, z + d + 0.012]), band)
    for (const t of [y + 0.12, y + h - 0.12])
      for (const offset of [0, d]) B.add("ferro", cylBetween([a + 0.027, t, z + offset - 0.024], [a + 0.027, t, z + offset + 0.024], 0.016, 0.016, 6), copper)
  }
}

/** One shell for the churchyard walls. Only the coping closes the top.
 * A full-height core behind it would put two different stones in the same depth pixels. */
export function plazaWall(B: Pick<Masonry, "add">, { min, max }: Block) {
  const [x0, floor, z0] = min
  const [x1, top, z1] = max
  const rim = (y: number, overhang: number): [V, V, V, V] => [
    [x0 - overhang, y, z0 - overhang],
    [x0 - overhang, y, z1 + overhang],
    [x1 + overhang, y, z1 + overhang],
    [x1 + overhang, y, z0 - overhang]
  ]
  const stone = C("#d5c6b0")
  const shade = C("#ac9c87")
  let lower = rim(floor, 0.055)
  const course = (y: number, overhang: number, color: THREE.Color, material: K = "pietraChiara") => {
    const upper = rim(y, overhang)
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4
      B.add(material, quad(lower[i], lower[j], upper[j], upper[i]), color)
    }
    lower = upper
  }
  course(floor + 0.105, 0.055, shade)
  course(floor + 0.135, 0, stone)
  course(top - 0.19, 0, C("#aba69d"), "pietra")
  course(top - 0.155, 0.06, shade)
  course(top - 0.12, 0.06, shade)
  course(top - 0.12, 0.135, shade)
  course(top - 0.022, 0.135, stone)
  course(top, 0.113, stone)
  B.add("pietraChiara", quad(...lower), stone)
}

/** Backlit leaded glazing on the nave side of the six outer lancet bays. */
export function lancet(B: Masonry, side: number, z: number) {
  const x = side * 12.77, sill = DUOMO.floor + 10.4
  const basis = faceMatrix([-side, 0, 0], [x, sill + 2.6, z])
  const limestone = C("#cdc6b6")
  B.add("pietraChiara", archRing(.45,.66,.29,.25).applyMatrix4(basis), limestone)
  B.add("pietraChiara", boxAt([x-.27,sill-.16,z-.74],[x+.27,sill,z+.74]), limestone)
  const lit = side < 0
  B.add("luce", archPanel(.45,2.6,.25).applyMatrix4(basis), lit ? new THREE.Color(3.4,2.2,1.03) : C("#b1c8d6"))
  const lead = C("#52432f")
  for(const s of [-1,1]) {
    const u = z + s*.55
    B.add("pietraChiara", boxAt([x-.147,sill,u-.1],[x+.147,sill+2.6,u+.1]), limestone)
    const v = z+s*.34
    const px=x-side*.018
    B.add("luce", boxAt([px-.007,sill,v-.078],[px+.007,sill+2.59,v+.078]), lit ? new THREE.Color(.25,.87,1.57) : C("#4a8196"))
  }
  const front=x-side*.052
  for(const u of [-.25,0,.25])B.add("ferro", boxAt([front-.021,sill,z+u-.016],[front+.021,sill+(u===0?3.13:2.91),z+u+.016]),lead)
  for(let i=0;i<5;i++){
    const y=sill+.25+i*.61
    B.add("ferro",boxAt([front-.028,y-.018,z-.45],[front+.028,y+.018,z+.45]),lead)
    if(i===4)break
    B.add("luce",new THREE.PlaneGeometry(.193,.193).rotateZ(Math.PI/4).rotateY(-side*Math.PI/2)
      .translate(front-side*.04,y+.305,z),lit?new THREE.Color(2.1,.23,.032):C("#8a5444"))
  }
}
