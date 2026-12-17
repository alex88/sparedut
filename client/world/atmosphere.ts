/** Local colour, ground contact and weather. Everything here belongs to the current map. */
import * as THREE from "three"
import { DUOMO } from "../../shared/maps/glemone.ts"
import { rng } from "./geo.ts"
import type { SceneryKit } from "./scenery.ts"
import type { Quality } from "../contracts.ts"
import { canvasTexture } from "../models/kit.ts"

/** One metre-scale noise texture with independent channels for grime, plaster chips and mineral flecks. */
function weathering() {
  return canvasTexture(
    "weather",
    512,
    512,
    (ctx, w, h) => {
      const rand = rng(812)
      const image = ctx.createImageData(w, h)
      const layers = [4, 8, 16, 32, 64, 128].map((n) => {
        const field = Float32Array.from({ length: n * n }, rand)
        const sample = (x: number, y: number) => field[(x % n) + (y % n) * n]
        return (x: number, y: number) => {
          const a = (x * n) / w,
            b = (y * n) / h
          const u = Math.floor(a),
            v = Math.floor(b)
          const mix = THREE.MathUtils.lerp
          return mix(mix(sample(u, v), sample(u + 1, v), a - u), mix(sample(u, v + 1), sample(u + 1, v + 1), a - u), b - v)
        }
      })
      for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++) {
          const i = (x + y * w) * 4
          const f = layers[0](x, y) * 0.39 + layers[1](x, y) * 0.24 + layers[2](x, y) * 0.16 + layers[3](x, y) * 0.12 + layers[4](x, y) * 0.09
          const grain = rand()
          image.data[i] = 128 + (f - 0.5) * 420
          image.data[i + 1] = 255 * THREE.MathUtils.smoothstep(f + (layers[5](x, y) - 0.5) * 0.23 + grain * 0.09, 0.63, 0.73)
          image.data[i + 2] = 170 * grain + layers[5](x, y) * 85
          image.data[i + 3] = 255
        }
      ctx.putImageData(image, 0, 0)
    },
    false
  )
}

/** The footprints cast a soft contact shadow even without screen-space occlusion. */
function footprints({ map, groundAt }: SceneryKit) {
  const { minX, minZ, maxX, maxZ } = map.bounds
  const c = document.createElement("canvas")
  const scale = 5
  c.width = (maxX - minX) * scale
  c.height = (maxZ - minZ) * scale
  const g = c.getContext("2d")!
  g.fillStyle = g.shadowColor = "white"
  g.shadowBlur = 7
  for (const { min, max, look, mat } of map.blocks) {
    if (look === "terreno" || mat === "invisibile" || look === "copertura") continue
    const base = groundAt((min[0] + max[0]) / 2, (min[2] + max[2]) / 2)
    if (min[1] > base + 0.3 || max[1] < base + 0.18) continue
    g.fillRect((min[0] - minX) * scale, (min[2] - minZ) * scale, (max[0] - min[0]) * scale, (max[2] - min[2]) * scale)
  }
  const mapTex = new THREE.CanvasTexture(c)
  mapTex.flipY = false
  return { mapTex, bounds: new THREE.Vector4(minX, minZ, 1 / (maxX - minX), 1 / (maxZ - minZ)) }
}

// A short parallax search along the eye ray. The dark mortar sits below the
// worn crowns. Sample albedo and normals at the same offset and fade by distance.
const PAVING = /* glsl */ `
  vec2 stoneOffset = vec2(0.);
  #if defined(USE_NORMALMAP_TANGENTSPACE) && defined(USE_MAP)
    vec3 eyeRay = cameraPosition - vTown;
    float amount = uRelief * (1.0 - smoothstep(4., 13., length(eyeRay)));
    vec2 dx = dFdx(vMapUv), dy = dFdy(vMapUv);
    if (amount > 0.001) {
      vec2 ray = -eyeRay.xz / max(abs(eyeRay.y), 0.9) * amount;
      float cavity = 0.;
      for (int i = 0; i < 5; i++) {
        vec3 c = textureGrad(map, vMapUv + ray * cavity, dx, dy).rgb;
        float depth = 1. - smoothstep(.024, .20, dot(c, vec3(.299, .587, .114)));
        cavity += clamp(depth - cavity, 0., .2);
      }
      stoneOffset = ray * cavity;
    }
  #endif
`

function surfaces(kit: SceneryKit, relief: { value: number }) {
  const { mapTex, bounds } = footprints(kit)
  const detail = weathering()
  const alpine = kit.map.id === "predil"
  for (const key of ["porfido", "terra", "erba", "intonaco", "pietra", "pietraChiara", "legno", "coppi", "roccia", "sacs", "cassa", "mattoni", "canne", "ruderi", "lamiera"] as const) {
    const mat = kit.MATS[key]
    const ground = key === "porfido" || key === "terra" || key === "erba"
    const plaster = key === "intonaco"
    // This is applied after the base map, so both drawn and photographed surfaces get the same weather.
    mat.customProgramCacheKey = () => `weather-${key}-${alpine}`
    mat.onBeforeCompile = (sh) => {
      if (key === "porfido") {
        sh.uniforms.uRelief = relief
        sh.fragmentShader = "uniform float uRelief;\n" + sh.fragmentShader
          .replace("#include <map_fragment>", PAVING + THREE.ShaderChunk.map_fragment.replace("vMapUv", "(vMapUv + stoneOffset)"))
          .replace("#include <normal_fragment_maps>", THREE.ShaderChunk.normal_fragment_maps.replaceAll("vNormalMapUv", "(vNormalMapUv + stoneOffset)"))
          .replace("#include <roughnessmap_fragment>", `
            #include <roughnessmap_fragment>
            roughnessFactor = clamp(roughnessFactor + .17 * (patina.g - .5) - .21 * patina.r, .42, .94);`)
      }
      sh.uniforms.uDetail = { value: detail }
      sh.uniforms.uContact = { value: mapTex }
      sh.uniforms.uRect = { value: bounds }
      sh.vertexShader =
        "varying vec3 vTown;\n" +
        sh.vertexShader.replace(
          "#include <begin_vertex>",
          `
        #include <begin_vertex>
        vec4 townPoint = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          townPoint = instanceMatrix * townPoint;
        #endif
        vTown = (modelMatrix * townPoint).xyz;`
        )
      sh.fragmentShader =
        "varying vec3 vTown; uniform vec4 uRect; uniform sampler2D uContact, uDetail;\n" +
        sh.fragmentShader.replace(
          "#include <color_fragment>",
          `
          #include <color_fragment>
          vec2 coords = ${ground ? "vTown.xz" : "vec2(vTown.x + vTown.z, vTown.y + vTown.z * .37)"};
          vec3 patina = texture2D(uDetail, coords * 0.103).rgb;
          float grit = texture2D(uDetail, coords * .88).b;
          diffuseColor.rgb *= 0.78 + patina.r * .30 + grit * .14;
          ${
            plaster
              ? `
            float chip = smoothstep(.5,.8,patina.g + (grit-.5)*.54);
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.34,.22,.14) * (grit+.5), chip*.42);
          `
              : ""
          }
          ${
            ground
              ? `
            float contact = texture2D(uContact, (vTown.xz-uRect.xy)*uRect.zw).a;
            diffuseColor.rgb *= (1.0 - 0.78 * contact) * mix(vec3(1.), vec3(.61,.74,.57), patina.g * .50);
            ${alpine ? "diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.72,.80,.85), smoothstep(.48,.92,patina.g + grit*.23) * .31);" : ""}
          `
              : ""
          }`
        )
    }
  }
  return mapTex
}

/** A single batch of tapering blades and little flower heads, kept low at the edges of cover. */
function verge({ map, groundAt, root }: SceneryKit) {
  const meadow = map.id === "osoppo" || map.id === "trincee" || map.id === "maran"
  const cold = map.id === "predil"
  const r = rng(736)
  const pos: number[] = [],
    rgb: number[] = []
  const green = new THREE.Color(cold ? "#977744" : "#54753a")
  const light = new THREE.Color(cold ? "#fff3c8" : "#c5c458")
  const tip = new THREE.Color()
  const tuft = (x: number, z: number) => {
    if(map.id === "glemone" && x > DUOMO.minX && x < DUOMO.maxX && z > DUOMO.minZ && z < DUOMO.maxZ) return
    const y = groundAt(x, z)
    const h = (meadow ? 0.28 : 0.16) * (0.25 + 0.85 * r())
    const flower = r() < 0.14
    for (let j = 0; j < 8; j++) {
      const a = r() * 6.28,
        u = Math.cos(a),
        v = Math.sin(a)
      const dx = x + (r() - 0.5) * 0.14,
        dz = z + (r() - 0.5) * 0.14
      const w = 0.014 + 0.014 * r()
      pos.push(dx - v * w, y - 0.018, dz + u * w, dx + v * w, y - 0.018, dz - u * w, dx + u * h * 0.69, y + h * (0.6 + r()), dz + v * h * 0.69)
      tip.copy(green).lerp(light, 0.18 + 0.82 * r())
      if (flower && j < 3) tip.set(j === 1 ? "#ff8c35" : "#ffe67e")
      rgb.push(green.r * 0.4, green.g * 0.4, green.b * 0.4, green.r, green.g, green.b, tip.r, tip.g, tip.b)
    }
  }
  for (const { min, max, look, mat } of map.blocks) {
    const hut = map.id === "maran" && mat === "invisibile" && max[0] - min[0] >= 6
    if (look === "terreno" || look === "copertura" || (mat === "invisibile" && !hut)) continue
    if (min[1] > groundAt(min[0], min[2]) + 0.25) continue
    const dx = max[0] - min[0],
      dz = max[2] - min[2]
    for (let i = 0; i < (dx + dz) * (meadow ? 1.5 : 0.55); i++) {
      const side = r() < 0.5,
        margin = r() * 0.28 + 0.035
      if (r() < dx / (dx + dz)) tuft(min[0] + dx * r(), side ? min[2] - margin : max[2] + margin)
      else tuft(side ? min[0] - margin : max[0] + margin, min[2] + dz * r())
    }
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3))
  geo.setAttribute("color", new THREE.Float32BufferAttribute(rgb, 3))
  geo.computeVertexNormals()
  const mesh = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }))
  mesh.receiveShadow = true
  root.add(mesh)
  return mesh
}

/** A small volume around the eye, wrapped on the GPU. Bright flecks of snow, fireflies over the lagoon, pollen elsewhere. */
export function atmosphere(kit: SceneryKit) {
  const { map, root, MATS } = kit
  const relief = { value: 0.0036 }
  const contact = surfaces(kit, relief)
  const plants = map.id === "maran" ? null : verge(kit)
  const r = rng(2026)
  const snow = map.id === "predil",
    marsh = map.id === "maran",
    ash = map.id === "trincee"
  const g = new THREE.BufferGeometry()
  g.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(
      Float32Array.from({ length: 3 * (snow ? 720 : 220) }, () => r() * 32),
      3
    )
  )
  const time = { value: 0 }
  const material = new THREE.ShaderMaterial({
    uniforms: {
      time,
      fall: { value: snow ? -1.5 : ash ? 0.6 : -0.18 },
      tint: { value: new THREE.Color(snow ? "#ebf9ff" : marsh ? "#ffdf63" : ash ? "#eec092" : "#ffd47d") }
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      uniform float time, fall;
      varying float opacity;
      void main() {
        vec3 p = position + vec3(time*.39 + sin(position.z+time)*.6, time*fall, cos(time*.73+position.x)*.42);
        vec3 local = mod(p - cameraPosition, 32.) - 16.;
        gl_Position = projectionMatrix * viewMatrix * vec4(cameraPosition+local,1.);
        gl_PointSize = clamp(${marsh ? "68." : "27."}/max(.5,gl_Position.w),1.,12.);
        opacity = (.6 + .4*sin(position.x*73. + time)) * (1.-smoothstep(8.,16.,length(local))) * smoothstep(.6,2.,length(local));
      }`,
    fragmentShader: `
      uniform vec3 tint;
      varying float opacity;
      void main() {
        float glow = 1.-smoothstep(.0,.5,length(gl_PointCoord-.5));
        gl_FragColor = vec4(tint,opacity*glow*${marsh || snow ? ".95" : ".54"});
        #include <colorspace_fragment>
      }`
  })
  const motes = new THREE.Points(g, material)
  motes.frustumCulled = false
  root.add(motes)
  // Two travelling ripples catch the sky on the lagoon, lake and fountains.
  MATS.acqua.customProgramCacheKey = () => marsh ? "lagoon" : "ripples"
  MATS.acqua.onBeforeCompile = (sh) => {
    sh.uniforms.uT = time
    sh.vertexShader =
      "varying vec3 vWave;\n" + sh.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\n vWave = (modelMatrix * vec4(position,1.)).xyz;")
    sh.fragmentShader =
      "uniform float uT; varying vec3 vWave;\n" +
      sh.fragmentShader.replace(
        "#include <normal_fragment_maps>",
        `
      #include <normal_fragment_maps>
      vec2 w = vWave.xz;
      vec2 ripple = vec2(sin(w.x*5.7 + sin(w.y*4.) + uT*1.7), cos(w.y*9. - w.x*2.7 + uT*2.));
      normal = normalize(normal + mat3(viewMatrix)*vec3(ripple.x,0.,ripple.y)*.046);`
      )
    if (marsh) {
      // The visible disc and the reflected path share the same direction.
      // Break up that path with shorter capillary waves close to the eye.
      sh.fragmentShader = sh.fragmentShader.replace(
        "#include <opaque_fragment>",
        `
        vec3 toEye = cameraPosition - vWave;
        vec3 moon = normalize(vec3(.45,.5,.75));
        float nearWater = 1. - smoothstep(13.,52.,length(toEye));
        vec2 capillary = sin(w.yx * vec2(23., 18.) + ripple.yx * 3. + uT * 2.1);
        vec3 waveN = normalize(vec3(ripple.x*.106,1.,ripple.y*.164) + vec3(capillary.x,0.,capillary.y)*.055*nearWater);
        vec3 skyRay = reflect(-normalize(toEye), waveN);
        float spec = max(0.,dot(skyRay,moon));
        outgoingLight += vec3(.54,.75,1.) * (pow(spec,180.)*.74 + pow(spec,29.)*.114);
        #include <opaque_fragment>`
      )
    }
  }
  return {
    update(t: number) {
      time.value = t
    },
    setQuality(q: Quality) {
      relief.value = q === "bassa" ? 0 : q === "media" ? 0.0028 : 0.0042
      if (plants) plants.visible = q !== "bassa"
      motes.visible = q !== "bassa" && !matchMedia("(prefers-reduced-motion: reduce)").matches
    },
    dispose() {
      contact.dispose()
    }
  }
}
