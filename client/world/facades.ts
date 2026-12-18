import { detail } from "./visibility.ts"
import * as THREE from "three"
import { Inst, rng } from "./geo.ts"

/** Keep the long-range colour and the individual painted details of each house.
 * The outer skin has an independent, metre-scaled pair of texture coordinates.
 * The mask keeps the stone grain off merchandise behind the glass. */
export function finishFacade(m: THREE.MeshStandardMaterial, colour: THREE.Texture, normal: THREE.Texture, mean: THREE.Color) {
  const church = m.name === "duomo"
  m.bumpMap = null
  m.normalMap = normal
  m.normalScale.setScalar(church ? 0.78 : 0.67)
  m.customProgramCacheKey = () => "facade-" + m.name
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uGrain = { value: colour }
    sh.uniforms.uAverage = { value: mean }
    sh.vertexShader = "attribute float finish; varying float vFinish;\n" + sh.vertexShader.replace(
      "#include <uv_vertex>", `
      #include <uv_vertex>
      vFinish = finish;
      vNormalMapUv = vec2(position.x + position.z, position.y) / ${church ? "2.3" : "4.3"};
      `)
    sh.fragmentShader = "varying float vFinish; uniform sampler2D uGrain; uniform vec3 uAverage;\n" +
      sh.fragmentShader.replace("#include <map_fragment>", `
        #include <map_fragment>
        float closeUp = vFinish * (1. - smoothstep(4., 30., length(vViewPosition)));
        vec3 grain = texture2D(uGrain, vNormalMapUv).rgb / uAverage;
        diffuseColor.rgb *= mix(vec3(1.), clamp(grain, .18, 2.45), closeUp * .55);
      `).replace("#include <normal_fragment_maps>", THREE.ShaderChunk.normal_fragment_maps.replace("mapN.xy *= normalScale;", "mapN.xy *= normalScale * closeUp;"))
  }
  m.needsUpdate = true
}

// On the repeated fittings, UVs follow the cut of each board / stone, even
// on the backs of open shutters. An offset gives adjacent boards different grain.
export function finishJoinery(m: THREE.MeshStandardMaterial, colour: THREE.Texture, normal: THREE.Texture, mean: THREE.Color) {
  m.map = colour
  m.normalMap = normal
  m.normalScale.setScalar(0.69)
  m.color.setRGB(1 / mean.r, 1 / mean.g, 1 / mean.b)
  m.customProgramCacheKey = () => "joinery"
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace("#include <uv_vertex>", `
      #include <uv_vertex>
      vec3 dims = vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz));
      vec2 size = vec2(abs(normal.x) > .5 ? dims.z : dims.x, abs(normal.y) > .5 ? dims.z : dims.y);
      vec3 anchor = instanceMatrix[3].xyz;
      vMapUv = vNormalMapUv = ((uv - .5) * size + vec2(anchor.x + anchor.z, anchor.y)) * .64;
    `)
  }
  m.needsUpdate = true
}

// Centre and half-width on the photograph, then sill and spring line as a fraction of the street storey.
export type Bay = { u: number; r: number; bottom: number; top: number; kind: "door" | "glass" | "grille" }
const door = (u: number, r: number, top: number): Bay => ({ u, r, bottom: 0.027, top, kind: "door" })
const shop = (u: number, r: number, bottom: number, top: number): Bay => ({ u, r, bottom, top, kind: "glass" })
const grille = (u: number): Bay => ({ u, r: 0.051, bottom: 0.39, top: 0.806, kind: "grille" })

export function streetBays(trade: boolean, tile: number): Bay[] {
  if (!trade) return [grille(0.206), door(0.51, [0.078, 0.119, 0.114, 0.085][tile], tile === 2 ? 0.84 : 0.703), grille(0.81)]
  switch (tile) {
    case 0: return [shop(0.204, 0.123, 0.168, 0.707), door(0.523, 0.094, 0.64), shop(0.83, 0.083, 0.218, 0.68)]
    case 1: return [shop(0.289, 0.197, 0.034, 0.65), door(0.823, 0.075, 0.678)]
    case 2: return [shop(0.199, 0.127, 0.047, 0.71), door(0.515, 0.087, 0.656), shop(0.814, 0.084, 0.21, 0.711)]
    default: return [shop(0.199, 0.116, 0.183, 0.68), door(0.515, 0.086, 0.617), shop(0.832, 0.082, 0.209, 0.69)]
  }
}

const paint = (s: string) => new THREE.Color(s)
const limestone = paint("#b9a792"), pale = paint("#d6c6ae"), base = paint("#8a7a69")
const bronze = paint("#ac7641"), iron = paint("#393634"), oak = paint("#613c26"), walnut = paint("#41291f")
const finishes = ["#667264", "#554441", "#734938", "#625954", "#51443d", "#465747", "#645044", "#536454"].map(paint)

export function joinery(root: THREE.Group, sky: THREE.Texture, foliage: THREE.Texture) {
  const sprigs = new Inst(), blooms = new Inst(), rings = new Inst(), studs = new Inst()
  const plant = rng(805)
  const reds = ["#9f2022", "#db3630", "#f56955", "#ac2937"].map(paint)
  const pinks = ["#c5546e", "#ffa6ac", "#ef859c", "#fff4e3"].map(paint)
  const clay = paint("#9c5232")
  const stone = new THREE.MeshStandardMaterial({ name: "limestone", roughness: 0.87 })
  const wood = new THREE.MeshStandardMaterial({ name: "timber", roughness: 0.69 })
  const metal = new THREE.MeshStandardMaterial({ name: "ferro", roughness: 0.47, metalness: 0.52 })
  // A thin layer over the recessed shop interiors. The reflected ridge line
  // shifts across the panes as one walks under the portico.
  const glass = new THREE.MeshBasicMaterial({ name: "vetro", transparent: true, depthWrite: false })
  const warmth = glass.userData.warmth = { value: 0 }
  glass.onBeforeCompile = (sh) => {
    sh.uniforms.uWarmth = warmth
    sh.uniforms.uRidge = { value: sky }
    sh.vertexShader = "varying vec3 vEye, vFace; varying float occupied;\n" + sh.vertexShader.replace("#include <begin_vertex>", `
      #include <begin_vertex>
      vEye = (instanceMatrix * vec4(position,1.)).xyz - cameraPosition;
      vFace = normalize(instanceMatrix[2].xyz);
      occupied = step(.58,fract(sin(dot(instanceMatrix[3].xz,vec2(13.13,71.11)))*1734.));
    `)
    sh.fragmentShader = "uniform sampler2D uRidge; varying vec3 vEye, vFace; uniform float uWarmth; varying float occupied;\n" + sh.fragmentShader.replace("#include <opaque_fragment>", `
      vec3 eye = normalize(vEye);
      vec3 d = reflect(eye, vFace);
      vec2 uv = vec2(.5 + atan(d.x,-d.z)/3.14159265, .56 + asin(d.y)*.45);
      vec3 reflected = texture2D(uRidge, uv).rgb;
      float grazing = pow(1. - abs(dot(eye, vFace)), 3.);
      outgoingLight = reflected * vec3(.4,.55,.63) + vec3(.012,.021,.024);
      outgoingLight *= 1. - .84*uWarmth;
      outgoingLight += vec3(1.8,.74,.19)*uWarmth*occupied;
      diffuseColor.a = .275 + grazing * .43 + .19*uWarmth*occupied;
      #include <opaque_fragment>
    `)
  }
  const block = new THREE.BoxGeometry(), pane = new THREE.PlaneGeometry()
  const random = rng(918)
  const transform = new THREE.Matrix4()
  const scale = new THREE.Vector3()
  const shutters = new Map<Inst, number[]>()
  const groups = new Map<number, Inst[]>()
  function wall(space: THREE.Matrix4, length: number) {
    const mid = new THREE.Vector3(length / 2, 0, 0).applyMatrix4(space)
    const sector = Math.floor(mid.z / 32) * 2 + Number(mid.x > 0)
    if (!groups.has(sector)) groups.set(sector, [new Inst(), new Inst(), new Inst(), new Inst()])
    const [cut, board, ironwork, panes] = groups.get(sector)!
    const piece = (batch: Inst, tint: THREE.Color, x: number, y: number, z: number, w: number, h: number, d: number, angle = 0, tilt = 0) => {
      if (tilt) transform.makeRotationZ(tilt)
      else transform.makeRotationY(angle)
      transform.scale(scale.set(w, h, d)).setPosition(x, y, z).premultiply(space)
      batch.push(transform, tint)
    }

    function flowers(c: number, y: number, r: number) {
      const w = Math.min(r * 1.65, 1.21)
      piece(cut, clay, c, y + 0.077, 0.182, w, 0.17, 0.228)
      piece(cut, clay, c, y + 0.17, 0.182, w + 0.048, 0.054, 0.264)
      const palette = plant() > 0.44 ? reds : pinks
      for (let i = 0; i < 9; i++) {
        const a = i / 8, x = c + (a - 0.5) * w
        const reach = 0.07 + plant() * 0.17
        for (let j = 0; j < 3; j++) {
          const size = 0.3 + plant() * 0.25
          const rot = new THREE.Euler(plant() - 0.5, plant() * 2 - 1, plant() * 6)
          transform.makeRotationFromEuler(rot).scale(scale.set(size, size, 1))
            .setPosition(x, y + (j ? 0.2 : -0.02) + 0.098 * plant(), j ? 0.21 : 0.365).premultiply(space)
          sprigs.push(transform, pale)
        }
        for (let j = 0; j < 8; j++) {
          const size = 0.023 + plant() * 0.026
          piece(blooms, palette[j % 4], x + plant() * 0.14 - 0.07, y + 0.16 + reach + plant() * 0.077,
            0.245 + plant() * 0.14, size, size, size, plant() * 5)
        }
      }
    }

    function window(c: number, y: number, high: number, width: number, trade: boolean, tile: number) {
      const h = high - y, mid = y + h / 2, r = width * 0.055
      const shade = finishes[tile + (trade ? 4 : 0)]
      piece(cut, base, c, y - 0.139, 0.066, 2 * r + 0.34, 0.13, 0.21)
      piece(cut, pale, c, y - 0.045, 0.11, 2 * r + 0.47, 0.085, 0.42)
      piece(cut, limestone, c, high + 0.052, 0.052, 2 * r + 0.29, 0.116, 0.24)
      piece(cut, pale, c, high + 0.14, 0.076, 2 * r + 0.42, 0.066, 0.3)
      const open = trade || random() < 0.49
      if (open) {
        if (!trade) piece(board, walnut, c, mid, -0.134, 2 * r, h, 0.04)
        piece(panes, pale, c, mid, -0.091, 2 * r, h, 1)
        piece(board, oak, c, mid, -0.067, 0.053, h, 0.045)
        for (const t of [0.34, 0.68]) piece(board, oak, c, y + h * t, -0.065, 2 * r, 0.034, 0.033)
      }
      for (const s of [-1, 1]) {
        piece(cut, limestone, c + s * (r + 0.043), mid, -0.021, 0.106, h, 0.28)
        const angle = open ? 0.13 + random() ** 3 * 1.1 : Math.PI
        const reach = open ? r * 0.94 : r - 0.005
        const pivot = c + s * (open ? r + 0.083 : r)
        const slat = (color: THREE.Color, u: number, v: number, z: number, w: number, height: number, d: number) => {
          const a = Math.cos(angle), b = Math.sin(angle)
          piece(board, color, pivot + s * (u * a - z * b), v, (open ? 0.152 : -0.01) + u * b + z * a, w, height, d, -s * angle)
        }
        let leaves = shutters.get(board)
        if (!leaves) shutters.set(board, leaves = [])
        leaves.push(board.mats.length)
        slat(shade, reach / 2, mid, 0, reach, h - 0.028, 0.063)
        for (const k of [0.107, 0.888]) slat(shade, reach / 2, y + k * h, open ? 0.048 : -0.048, reach, 0.09, 0.044)
        slat(shade, reach - 0.042, mid, open ? 0.038 : -0.038, 0.078, h - 0.031, 0.03)
        for (const k of [0.107, 0.888]) {
          const t = open ? 0.079 : -0.079
          const dx = 0.2 * reach
          piece(ironwork, iron, pivot + s * (dx * Math.cos(angle) - t * Math.sin(angle)), y + h * k,
            (open ? 0.152 : -0.01) + dx * Math.sin(angle) + t * Math.cos(angle), reach * 0.42, 0.039, 0.026, -s * angle)
        }
      }
      if (open && plant() < (trade ? 0.74 : 0.19)) flowers(c, y, r)
    }

    function entrance(bay: Bay, c: number, r: number, floor: number, height: number, square: boolean) {
      const y = floor + bay.bottom * height, high = floor + bay.top * height
      const mid = (high + y) / 2, h = high - y
      const door = bay.kind === "door", barred = bay.kind === "grille"
      const trim = barred ? 0.12 : 0.18
      const rise = square || !door ? 0 : Math.min(height * 0.208, r)
      for (const s of [-1, 1]) {
        const post = c + s * (r + trim * 0.45)
        piece(cut, limestone, post, mid, -0.055, trim, h, 0.39)
        piece(cut, base, post, y + 0.11, 0.005, trim + 0.05, 0.22, 0.33)
        piece(cut, pale, post, high - 0.056, 0.009, trim + 0.076, 0.11, 0.38)
        piece(board, walnut, c + s * (r - 0.036), mid, -0.125, 0.082, h, 0.128)
      }
      piece(cut, base, c, y - 0.065, -0.012, 2 * r + 2 * trim, 0.13, 0.53)
      piece(board, oak, c, high - 0.043, -0.116, 2 * r, 0.086, 0.144)
      if (!rise) piece(cut, limestone, c, high + 0.057, 0.02, 2 * r + trim * 2, 0.122, 0.23)
      if (door) {
        if (rise) {
          // Wrought-iron fanlight, independent of the two door leaves.
          for (let i = 1; i < 10; i++) {
            const a = i * Math.PI / 10
            const dx = Math.cos(a) * r, dy = Math.sin(a) * rise
            piece(ironwork, iron, c + dx / 2, high + dy / 2, 0.032, Math.hypot(dx, dy), 0.032, 0.03, 0, Math.atan2(dy, dx))
          }
          piece(board, walnut, c, high, 0.021, r * 2, 0.092, 0.092)
          // Segmented archivolt. The centre voussoir projects beyond its neighbours.
          const n = 15
          for (let j = 0; j < n; j++) {
            const a = (j + 0.5) * Math.PI / n
            const dx = (r + 0.08) * Math.sin(a), dy = (rise + 0.08) * Math.cos(a)
            const key = j === 7
            piece(cut, key ? pale : limestone, c + (r + 0.08) * Math.cos(a), high + (rise + 0.08) * Math.sin(a),
              key ? 0.115 : 0.047 + (j % 2) * 0.013, Math.hypot(dx, dy) * Math.PI / n * 1.12, key ? 0.256 : 0.175, 0.204, 0, -Math.atan2(dy, dx))
          }
        }
        const leaf = r - 0.046
        for (const s of [-1, 1]) {
          const x = c + s * (r / 2 - 0.018)
          piece(board, oak, x, mid, -0.163, leaf, h, 0.085)
          for (const side of [-1, 1]) piece(board, walnut, x + side * (leaf / 2 - 0.046), mid, -0.096, 0.086, h - 0.102, 0.065)
          for (const k of [0.066, 0.277, 0.873]) piece(board, oak, x, y + h * k, -0.094, leaf - 0.17, 0.12, 0.056)
          const lock = c + s * Math.min(r * 0.36, 0.25)
          piece(studs, iron, lock, y + 1.08, -0.112, 0.098, 0.118, 0.04)
          piece(studs, bronze, lock, y + 1.08, -0.061, 0.049, 0.05, 0.056)
          piece(rings, bronze, lock, y + 0.993, -0.026, 0.09, 0.099, 0.09)
          for (const k of [0.066, 0.277, 0.873]) {
            for (const a of [-0.31, 0.31]) piece(studs, iron, x + a * leaf, y + h * k, -0.066, 0.019, 0.019, 0.014)
          }
        }
      } else {
        piece(panes, pale, c, mid, -0.143, 2 * r, h, 1)
        const batch = barred ? ironwork : board, tint = barred ? iron : oak
        const n = barred ? 6 : r > 1.5 ? 4 : 2
        for (let i = 1; i < n; i++) piece(batch, tint, c + r * (i * 2 / n - 1), mid, -0.081, barred ? 0.025 : 0.061, h, 0.068)
        for (const k of barred ? [0.17, 0.51, 0.84] : [0.05, 0.82]) piece(batch, tint, c, y + k * h, -0.069, 2 * r, barred ? 0.028 : 0.076, 0.06)
      }
    }

    function eaves(start: number, width: number, y: number) {
      const count = Math.ceil(width / 0.59)
      for (let i = 0; i < count; i++) {
        piece(board, oak, start + width * (i + 0.5) / count, y - 0.226, 0.18, 0.136, 0.181, 0.49)
      }
    }
    return { window, entrance, eaves }
  }
  function build() {
    root.add(
      sprigs.build(pane, new THREE.MeshLambertMaterial({ map: foliage, side: THREE.DoubleSide, alphaTest: 0.41 }), true),
      detail(blooms.build(new THREE.IcosahedronGeometry(), new THREE.MeshLambertMaterial()), 34, new THREE.OctahedronGeometry()),
      detail(rings.build(new THREE.TorusGeometry(1, 0.188, 6, 18), metal), 41, new THREE.TorusGeometry(1, 0.19, 3, 8)),
      detail(studs.build(new THREE.SphereGeometry(1, 8, 5), metal), 27, new THREE.OctahedronGeometry())
    )
    for (const batches of groups.values()) {
      for (const [i, batch] of batches.entries()) {
        if (!batch.mats.length) continue
        const mesh = batch.build(i === 3 ? pane : block, [stone, wood, metal, glass][i], i < 2)
        if (i === 3) mesh.userData.panes = true
        if (shutters.has(batch)) mesh.userData.leaves = shutters.get(batch)
        mesh.name = "glemone:" + ["stone", "wood", "metal", "glass"][i]
        root.add(mesh)
      }
    }
  }
  return { wall, build }
}
