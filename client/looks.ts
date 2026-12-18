/**
 * Graphic looks over the same world. A look restyles the materials it finds in the scene
 * and owns the way a frame reaches the screen. `?look=ver` picks one (remembered in
 * localStorage).
 *
 *  - cumo: painted surfaces and lightweight models
 *  - ver:  realistic: photographed surfaces with relief, smooth models that reflect the
 *          sky, soft sunlight, haze, a film grade and ambient occlusion
 *
 * Medium and low draw directly to the canvas. High quality resolves a jittered
 * HDR frame before drawing the weapon, with occlusion at half resolution.
 */
import * as THREE from "three"
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js"
import { GTAOPass } from "three/addons/postprocessing/GTAOPass.js"
import { FullScreenQuad } from "three/addons/postprocessing/Pass.js"
import { finishFacade, finishJoinery } from "./world/facades.ts"
import { optics } from "./world/optics.ts"
import { daylight } from "./world/daylight.ts"
import { stoneTextures } from "./world/compressed.ts"
import { scans } from "./world/ground.ts"
import { graphics, type GraphicsOptions } from "./graphics.ts"
import type { Quality } from "./contracts.ts"

import type { LookId } from "./look-choice.ts"
export * from "./look-choice.ts"

/** A scene drawn on top of the world with its own depth: the weapon in first person. */
export interface Overlay {
  readonly scene: THREE.Scene
  readonly camera: THREE.PerspectiveCamera
}
export interface Look {
  readonly id: LookId
  /** Start all material replacements and wait for their final GPU inputs. */
  prepare?(scene: THREE.Scene, overlay: Overlay): Promise<void>
  render(scene: THREE.Scene, camera: THREE.PerspectiveCamera, overlay?: Overlay | null): void
  setQuality(q: Quality, options?: GraphicsOptions): void
}

// --- restyling ----------------------------------------------------------------------------

type Restyle = (m: THREE.Material) => THREE.Material | void

/** Runs `fn` once on every material under `root`; a returned material takes its place. */
function restyle(root: THREE.Object3D, seen: WeakSet<THREE.Material>, fn: Restyle) {
  root.traverse((o) => {
    const holder = o as THREE.Mesh
    const m = holder.material
    if (!m) return
    if (Array.isArray(m)) {
      for (let i = 0; i < m.length; i++) m[i] = once(m[i], seen, fn)
    } else holder.material = once(m, seen, fn)
  })
}
function once(m: THREE.Material, seen: WeakSet<THREE.Material>, fn: Restyle): THREE.Material {
  if (seen.has(m)) return m
  seen.add(m)
  const next = fn(m) ?? m
  seen.add(next)
  return next
}

/** A tangent-space normal map from the brightness of a canvas texture (darker = deeper). */
const reliefs = new WeakMap<THREE.Texture, THREE.Texture | null>()
function reliefOf(map: THREE.Texture, strength: number): THREE.Texture | null {
  const hit = reliefs.get(map)
  if (hit !== undefined) return hit
  const src = map.image as unknown
  let out: THREE.Texture | null = null
  if (src instanceof HTMLCanvasElement && src.width * src.height <= 2048 * 2048) {
    const { width: w, height: h } = src
    const data = src.getContext("2d")!.getImageData(0, 0, w, h).data
    const height = new Float32Array(w * h)
    for (let i = 0; i < w * h; i++) height[i] = (data[i * 4] * 0.3 + data[i * 4 + 1] * 0.59 + data[i * 4 + 2] * 0.11) / 255
    const c = document.createElement("canvas")
    c.width = w
    c.height = h
    const g = c.getContext("2d")!
    const img = g.createImageData(w, h)
    const at = (x: number, y: number) => height[((y + h) % h) * w + ((x + w) % w)]
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const dx = (at(x + 1, y) - at(x - 1, y) + (at(x + 2, y) - at(x - 2, y)) * 0.5) * strength
      const dy = (at(x, y + 1) - at(x, y - 1) + (at(x, y + 2) - at(x, y - 2)) * 0.5) * strength
      const l = 1 / Math.hypot(dx, dy, 1)
      const i = (y * w + x) * 4
      img.data[i] = (-dx * l * 0.5 + 0.5) * 255
      img.data[i + 1] = (dy * l * 0.5 + 0.5) * 255
      img.data[i + 2] = (l * 0.5 + 0.5) * 255
      img.data[i + 3] = 255
    }
    g.putImageData(img, 0, 0)
    out = new THREE.CanvasTexture(c)
    out.wrapS = map.wrapS
    out.wrapT = map.wrapT
    out.repeat.copy(map.repeat)
    out.anisotropy = map.anisotropy
  }
  if (out) map.addEventListener("dispose", () => out.dispose())
  reliefs.set(map, out)
  return out
}

/** How deep the relief of a world surface is (by the material's name: the map's `K`). */
const RELIEF: Record<string, number> = {
  pietra: 3,
  pietraChiara: 2,
  intonaco: 1.2,
  porfido: 3.5,
  legno: 2,
  cassa: 2,
  fen: 2.5,
  coppi: 3.5,
  erba: 2,
  terra: 3,
  roccia: 4,
  sacs: 3
}

/**
 * Relief on the textured surfaces, smooth facets on the models. The world keeps its
 * Lambert materials: a physical one pays for every light on every pixel, and a map with
 * lanterns (plus the flashes of a firefight) has many.
 */
const relieved: Restyle = (m) => {
  if (m instanceof THREE.MeshStandardMaterial && m.flatShading) {
    m.flatShading = false
    m.needsUpdate = true
  }
  if (!(m instanceof THREE.MeshLambertMaterial || m.name === "porfido" && m instanceof THREE.MeshStandardMaterial) || !m.map || m.alphaTest > 0) return
  const relief = reliefOf(m.map, RELIEF[m.name] ?? 2)
  if (!relief) return
  m.bumpMap = null
  m.normalMap = relief
  m.needsUpdate = true
}

/**
 * Photographed surfaces that take the place of the drawn ones (CC0, from Poly Haven: see
 * `client/public/tex/README.md`), by the material's name. The number is how many times
 * the photograph repeats over one tile of the texture it replaces.
 */
const PHOTOS: Record<string, number> = {
  sacs: 1,
  mattoni: 1,
  canne: 1,
  lamiera: 1,
  ruderi: 1,
  pietra: 1,
  pietraChiara: 1,
  intonaco: 1,
  porfido: 1,
  coppi: 1,
  legno: 1,
  erba: 1,
  terra: 1,
  roccia: 1
}

/** The average colour of an image, in linear light. */
function meanOf(image: CanvasImageSource): THREE.Color {
  const c = document.createElement("canvas")
  c.width = c.height = 16
  const g = c.getContext("2d", { willReadFrequently: true })!
  g.drawImage(image, 0, 0, 16, 16)
  const d = g.getImageData(0, 0, 16, 16).data
  const sum = new THREE.Color(0, 0, 0)
  const px = new THREE.Color()
  for (let i = 0; i < d.length; i += 4) sum.add(px.setRGB(d[i] / 255, d[i + 1] / 255, d[i + 2] / 255, THREE.SRGBColorSpace))
  return sum.multiplyScalar(4 / d.length)
}

interface Photo {
  readonly map: THREE.Texture
  readonly normal: THREE.Texture
  readonly height?: THREE.Texture
  readonly mean: THREE.Color
}

/**
 * The mountains get their ground from two aerial photographs, laid out in world metres:
 * alpine meadow where the slope is gentle and green, limestone cliff where it is steep or
 * bare. The blended vertex colour stays as the tint (woods darker, fields paler), each
 * photograph is repeated at a second, much larger scale so that no tile shows from afar.
 */
const MOUNTAIN_VERTEX = /* glsl */ `
  #include <begin_vertex>
  vHfPos = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;
  vHfNormal = normal;
`
const MOUNTAIN_FRAGMENT = /* glsl */ `
  #include <color_fragment>
  {
    vec3 hn = normalize( vHfNormal );
    vec3 tint = diffuseColor.rgb;
    float hi = max( tint.r, max( tint.g, tint.b ) ), lo = min( tint.r, min( tint.g, tint.b ) );
    float bare = 1.0 - smoothstep( 0.18, 0.4, ( hi - lo ) / max( hi, 1e-3 ) );
    float rocky = max( smoothstep( 0.3, 0.52, 1.0 - hn.y ), bare );
    tint = mix( tint, dot(tint, vec3(0.25, 0.62, 0.13)) * vec3(0.89, 0.97, 1.0), 0.42 );
    // the cliff is projected along the three axes: on a wall a top-down photograph would smear
    vec3 w = pow( abs( hn ), vec3( 4.0 ) );
    w /= w.x + w.y + w.z;
    vec3 rock = texture2D( hfRock, vHfPos.zy / 85.0 ).rgb * w.x + texture2D( hfRock, vHfPos.xz / 85.0 ).rgb * w.y + texture2D( hfRock, vHfPos.xy / 85.0 ).rgb * w.z;
    // one large-scale sample breaks the tiling of both grounds
    float macro = texture2D( hfMeadow, vHfPos.xz / 530.0 ).g / hfMeadowMean.g;
    rock *= 0.5 + 0.5 * macro;
    // strata and cracks read from far away only with more contrast than the photograph has
    rock = hfRockMean * pow( rock / hfRockMean, vec3( 1.5 ) );
    vec3 meadow = texture2D( hfMeadow, vHfPos.xz / 70.0 ).rgb;
    meadow *= 0.5 + 0.5 * macro;
    // bare rock is limestone grey whatever the zone was painted: half its own colour
    vec3 stone = mix( tint, vec3( dot( tint, vec3( 0.3333 ) ) ) * vec3( 1.02, 1.0, 0.96 ), 0.55 ) * rock / hfRockMean;
    diffuseColor.rgb = mix( tint * meadow / hfMeadowMean, stone, rocky );
  }
`
/** Distance cools a mountain: its haze leans to the blue of the air instead of the warm horizon. */
const MOUNTAIN_FOG = /* glsl */ `
  #ifdef USE_FOG
    float hfFog = 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth * hfDensity );
    gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor * hfHaze, hfFog );
  #endif
`
function mountain(m: THREE.MeshLambertMaterial, meadow: Photo, rock: Photo) {
  // seen from below and from far: more filtering only costs
  meadow.map.anisotropy = rock.map.anisotropy = 2
  m.onBeforeCompile = (shader) => {
    shader.uniforms.hfDensity = { value: m.userData.hazeDensity ?? 0.67 }
    shader.uniforms.hfHaze = { value: m.userData.haze ?? new THREE.Vector3(0.75, 1, 1.26) }
    shader.uniforms.hfMeadow = { value: meadow.map }
    shader.uniforms.hfRock = { value: rock.map }
    shader.uniforms.hfMeadowMean = { value: meadow.mean }
    shader.uniforms.hfRockMean = { value: rock.mean }
    shader.vertexShader = "varying vec3 vHfPos;\nvarying vec3 vHfNormal;\n" + shader.vertexShader.replace("#include <begin_vertex>", MOUNTAIN_VERTEX)
    shader.fragmentShader = "uniform float hfDensity;\nuniform vec3 hfHaze;\nuniform sampler2D hfMeadow;\nuniform sampler2D hfRock;\nuniform vec3 hfMeadowMean;\nuniform vec3 hfRockMean;\nvarying vec3 vHfPos;\nvarying vec3 vHfNormal;\n" + shader.fragmentShader.replace("#include <color_fragment>", MOUNTAIN_FRAGMENT).replace("#include <fog_fragment>", MOUNTAIN_FOG)
  }
  m.customProgramCacheKey = () => "mountain"
  m.needsUpdate = true
}

/** 0 by day, 1 at night: read off the horizon colour the world paints as its background. */
const hsl = { h: 0, s: 0, l: 0 }
function nightOf(scene: THREE.Scene): number {
  if (!(scene.background instanceof THREE.Color)) return 0
  return 1 - THREE.MathUtils.smoothstep(scene.background.getHSL(hsl).l, 0.12, 0.35)
}

// --- realistic look -----------------------------------------------------------------------

/**
 * Blend the ACES midtones with AgX highlight roll-off, with a cooler shadow tint. This runs
 * as the renderer's custom tone mapping, inside every material's own shader.
 */
const FILM = /* glsl */ `
vec3 CustomToneMapping( vec3 color ) {
  vec3 c = mix( ACESFilmicToneMapping( color ), AgXToneMapping( color ), 0.32 );
  float l = dot( c, vec3( 0.2126, 0.7152, 0.0722 ) );
  c = mix( vec3( l ), c, 1.025 );
  c = mix( c, c * c * ( 3.0 - 2.0 * c ), 0.16 );
  // the cold goes in the half-shadows only: black stays black, and dark grass stays green
  c += vec3( -0.002, 0.007, 0.014 ) * smoothstep( 0.0, 0.1, l ) * ( 1.0 - smoothstep( 0.12, 0.45, l ) );
  c *= mix( vec3( 1.0 ), vec3( 1.022, 1.0, 0.975 ), smoothstep( 0.4, 1.0, l ) );
  return saturate( c );
}
`

/** GTAO handles larger recesses. A shorter second radius uses the same
 * depth and normals to recover the contacts lost in the denoiser. */
const SHADE_FRAGMENT = /* glsl */ `
uniform sampler2D tAo, tFaces;
uniform highp sampler2D tDepth;
uniform mat4 inverseProjection;
uniform float uAo;
varying vec2 vUv;

vec3 viewPoint(vec2 uv) {
  vec4 p=inverseProjection*vec4(uv*2.-1.,texture2D(tDepth,uv).r*2.-1.,1.);
  return p.xyz/p.w;
}

float contacts() {
  vec2 resolution=vec2(textureSize(tDepth,0));
  vec2 centre=(floor(vUv*resolution)+.5)/resolution;
  vec3 p=viewPoint(centre);
  if(p.z < -23.)return 0.;
  vec3 normal=texture2D(tFaces,centre).xyz*2.-1.;
  float occ=0.;
  // Sample a 24 cm hemisphere. Ignore surfaces across a depth gap and
  // reject the receiver's tangent plane so ramps do not shadow themselves.
  float span=clamp(.055*resolution.y/(-p.z*inverseProjection[1][1]),1.,10.);
  for(int i=0;i<8;i++){
    float a=float(i)*.78539816;
    vec2 delta=round(vec2(cos(a),sin(a))*span*(i%2==0?.56:1.));
    vec3 dp=viewPoint(centre+delta/resolution)-p;
    float dist=length(dp);
    float facing=max(0.,(dot(dp,normal)-.004)/max(.001,dist)-.075);
    occ+=facing*(1.-smoothstep(.08,.24,dist));
  }
  return occ*.125*(1.-smoothstep(14.,23.,-p.z));
}
void main() {
  vec2 d=vUv-.5;
  float shade=1.;
  if(uAo>0.){
    shade=mix(1.,texture2D(tAo,vUv).r,uAo);
    shade*=1.-.73*contacts();
  }
  gl_FragColor=vec4(vec3(shade*(1.-dot(d,d)*.29)),1.);
}
`
const QUAD_VERTEX = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4( position.xy, 0.0, 1.0 );
}
`
/** The occlusion pass draws into its own targets: with its output off it never touches these. */
const NO_TARGET = null as unknown as THREE.WebGLRenderTarget
/** The occlusion is soft: half the canvas in each direction is enough, and four times cheaper. */
const AO_SCALE = 0.5

function createRealLook(renderer: THREE.WebGLRenderer, textureLimit: number): Look {
  THREE.ShaderChunk.tonemapping_pars_fragment = THREE.ShaderChunk.tonemapping_pars_fragment.replace("vec3 CustomToneMapping( vec3 color ) { return color; }", FILM)
  renderer.toneMapping = THREE.CustomToneMapping
  const exposure = renderer.toneMappingExposure

  const ao = new GTAOPass(new THREE.Scene(), new THREE.PerspectiveCamera(), 4, 4)
  ao.output = GTAOPass.OUTPUT.Off
  ao.updateGtaoMaterial({ radius: 1.26, distanceExponent: 1.53, thickness: 0.37, scale: 1, samples: 16, screenSpaceRadius: false })
  ao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 5, rings: 2, samples: 8 })
  // The lagoon's terrain strips narrow and widen between the banks.
  // Replicate their vertex transform in the occlusion buffer.
  ao.normalMaterial.onBeforeCompile = shader => {
    shader.vertexShader = "attribute vec2 widths;\n" + shader.vertexShader.replace("#include <begin_vertex>", `
      #include <begin_vertex>
      if (widths.x+widths.y>0.) transformed.x*=mix(widths.x,widths.y,position.z);
    `)
  }
  // Only solid surfaces occlude: smoke, glows, sprites and cut-outs would leave dark boxes.
  const hidden: THREE.Object3D[] = []
  const gbuffer = ao as unknown as { _overrideVisibility(): void; _restoreVisibility(): void }
  gbuffer._overrideVisibility = () => {
    ao.scene.traverseVisible((o) => {
      if (!o.visible) return
      const m = (o as THREE.Mesh).material
      const one = Array.isArray(m) ? m[0] : m
      const solid = (o as THREE.Mesh).isMesh ? !!one && !one.transparent && one.depthWrite && one.alphaTest === 0 && !(one instanceof THREE.ShaderMaterial) : !one
      if (solid) return
      o.visible = false
      hidden.push(o)
    })
  }
  gbuffer._restoreVisibility = () => {
    for (const o of hidden) o.visible = true
    hidden.length = 0
  }
  const shade = new THREE.ShaderMaterial({
    vertexShader: QUAD_VERTEX,
    fragmentShader: SHADE_FRAGMENT,
    uniforms: {
      tAo: { value: ao.pdRenderTarget.texture }, uAo: { value: 1 },
      tFaces: { value: ao.normalTexture }, tDepth: { value: ao.depthTexture },
      inverseProjection: { value: new THREE.Matrix4() }
    },
    toneMapped: false,
    depthTest: false,
    depthWrite: false,
    transparent: true,
    blending: THREE.CustomBlending,
    blendSrc: THREE.DstColorFactor,
    blendDst: THREE.ZeroFactor,
    blendSrcAlpha: THREE.ZeroFactor,
    blendDstAlpha: THREE.OneFactor
  })
  const quad = new FullScreenQuad(shade)

  // Photographs load once per page and are shared by every map's materials.
  const loader = new THREE.TextureLoader()
  const compress = stoneTextures(renderer)
  const photos = new Map<string, Promise<Photo>>()
  let collecting: Promise<void>[] | null = null
  const finishMaterial = (task: Promise<void>) => {
    if (collecting) collecting.push(task)
    else void task.catch(console.warn)
  }
  /** `relief: false` for a photograph that comes without a normal map (the mountains). */
  const photoOf = (name: string, relief = true): Promise<Photo> => {
    let p = photos.get(name)
    if (!p) {
      const load = async (file: string, srgb: boolean) => {
        const t: THREE.Texture<HTMLImageElement | HTMLCanvasElement> = await loader.loadAsync(`/tex/${file}.webp`)
        const scale = textureLimit / Math.max(t.image.width, t.image.height)
        if (scale < 1) {
          const canvas = document.createElement("canvas")
          canvas.width = Math.max(1, Math.round(t.image.width * scale))
          canvas.height = Math.max(1, Math.round(t.image.height * scale))
          const ctx = canvas.getContext("2d", { willReadFrequently: true })!
          ctx.imageSmoothingQuality = "high"
          ctx.drawImage(t.image, 0, 0, canvas.width, canvas.height)
          t.image = canvas
        }
        t.wrapS = t.wrapT = THREE.RepeatWrapping
        t.repeat.setScalar(PHOTOS[name] ?? 1)
        t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy())
        if (srgb) t.colorSpace = THREE.SRGBColorSpace
        return t
      }
      const desktop = textureLimit >= 4096 && renderer.capabilities.maxTextureSize >= 4096 && !matchMedia("(pointer: coarse)").matches
      const colour = name === "calce" && desktop ? "calce4" : name
      const height = name in scans ? load(`${name}_h`, false) : undefined
      p = Promise.all([load(`${colour}_d`, true), relief ? load(`${name}_n`, false) : null, height]).then(async ([original, normal, height]) => {
        const mean = meanOf(original.image as CanvasImageSource)
        const map = await compress(colour, original)
        return { map, normal: normal ?? map, height, mean }
      })
      photos.set(name, p)
      void p.catch(() => photos.delete(name))
    }
    return p
  }
  const sunlight = daylight()
  /**
   * Relief first, from the drawn texture; then, where there is one, the photograph. Its
   * colour is brought to the average of the texture it replaces: the palette of every
   * wall, roof and street stays the one the maps were painted with.
   */
  const surfaced: Restyle = (m) => {
    sunlight.apply(m)
    if (m instanceof THREE.MeshStandardMaterial) {
      const wall = m.name === "duomo" || m.name === "facciata"
      if (wall || m.name === "limestone" || m.name === "timber") {
        const surface = m.name === "facciata" ? "calce" : m.name === "timber" ? "assi" : "pietraViva"
        const finish = wall ? finishFacade : finishJoinery
        finishMaterial(photoOf(surface).then(({ map, normal, mean }) => {
          finish(m, map, normal, mean)
          sunlight.apply(m)
        }))
        return
      }
    }
    if (!(m instanceof THREE.MeshLambertMaterial || m instanceof THREE.MeshStandardMaterial) || !m.map || !(m.name in PHOTOS)) return relieved(m)
    // These maps are replaced before play. Skip the expensive temporary
    // normal map derived from the procedural canvas.
    if (!collecting) relieved(m)
    const drawn = meanOf(m.map.image as CanvasImageSource)
    const file = m.userData.finish ?? (m.name === "pietraChiara" ? "pietraViva" : m.name)
    const layer = m.userData.overlay
    finishMaterial(Promise.all([photoOf(file), layer ? photoOf(layer) : null]).then(([photo, overlay]) => {
      const k = (a: number, b: number) => THREE.MathUtils.clamp(a / Math.max(b, 1e-3), 0.3, 3)
      m.color.setRGB(m.color.r * k(drawn.r, photo.mean.r), m.color.g * k(drawn.g, photo.mean.g), m.color.b * k(drawn.b, photo.mean.b))
      m.map = photo.map
      m.bumpMap = null
      m.normalScale.setScalar(m.name === "porfido" ? 0.82 : 0.92)
      if (m.userData.ground && photo.height && m instanceof THREE.MeshStandardMaterial) {
        m.displacementMap = photo.height
        m.userData.layer = overlay
      }
      m.normalMap = photo.normal
      m.needsUpdate = true
    }))
  }

  const seen = new WeakSet<THREE.Material>()
  const blended = new WeakSet<THREE.Object3D>()
  const hazed = new WeakSet<THREE.FogExp2>()
  let fallback: THREE.Texture | undefined
  const size = new THREE.Vector2()
  let aoW = 0, aoH = 0
  let occlusion = true, hdr = true, reflect = true, aa = true
  const cameraEffects = renderer.extensions.has("EXT_color_buffer_float") ? optics(renderer) : null

  // The world is assembled before its first draw. A map switch replaces
  // its fog. Dynamic siblings (avatars, projectiles) still arrive later.
  let prepared: THREE.FogExp2 | null = null
  let overlayDone: THREE.Scene | undefined
  /** Relief, the sky reflected on models and metals, colour grading and haze. */
  const prepare = (scene: THREE.Scene, overlay?: Overlay | null) => {
    // The sky reflects on models and metals (a plain room where there is no sky).
    const scan = collecting || !prepared || prepared !== scene.fog
    let env = scan ? undefined : scene.environment
    if (scan) scene.traverse((o) => {
      const m = (o as THREE.Mesh).material
      if (m instanceof THREE.MeshStandardMaterial && m.envMap) env = m.envMap
    })
    const night = nightOf(scene)
    if (scene.fog instanceof THREE.FogExp2 && !hazed.has(scene.fog)) {
      scene.fog.density *= night > 0.5 ? 1.24 : 1.85
      hazed.add(scene.fog)
    }
    sunlight.prepare(scene)
    if (scan) {
      restyle(scene, seen, surfaced)
      prepared = scene.fog instanceof THREE.FogExp2 && scene.children.some(o => o.userData.mapRoot) ? scene.fog : null
    } else {
      for (const child of scene.children) if (!child.userData.mapRoot) restyle(child, seen, surfaced)
    }
    if (scan) scene.traverse((o) => {
      if (!o.userData.heightfield || blended.has(o)) return
      blended.add(o)
      const m = (o as THREE.Mesh).material
      if (m instanceof THREE.MeshLambertMaterial) finishMaterial(Promise.all([photoOf("montePrato", false), photoOf("monteRoccia", false)]).then(([meadow, rock]) => mountain(m, meadow, rock)))
    })
    if (!env && !fallback) {
      const pmrem = new THREE.PMREMGenerator(renderer)
      const room = new RoomEnvironment()
      fallback = pmrem.fromScene(room, 0.04).texture
      room.dispose()
      pmrem.dispose()
    }
    env ??= fallback!
    scene.environment = env
    scene.environmentIntensity = env === fallback ? 0.21 : 0.39 * (1 - .86 * (scene.userData.night ?? 0))
    if (overlay) {
      if (scan || overlayDone !== overlay.scene) {
        restyle(overlay.scene, seen, relieved)
        overlayDone = overlay.scene
      }
      // A replacement world owns a new environment render target.
      if (!overlay.scene.environment || prepared && overlay.scene.environment !== env) {
        overlay.scene.environment = env
        overlay.scene.environmentIntensity = 0.42
      }
    }
    // the night is exposed longer, or the grade leaves it black
    renderer.toneMappingExposure = exposure * (1.04 + 0.89 * night - .61 * (scene.userData.night ?? 0))
  }

  return {
    id: "ver",
    async prepare(scene, overlay) {
      const jobs: Promise<void>[] = []
      collecting = jobs
      try {
        prepare(scene, overlay)
      } finally {
        collecting = null
      }
      await Promise.all(jobs)
    },
    setQuality(q, options = graphics(q)) {
      const next = q === "alta" || options.reflections
      if (hdr && !next) cameraEffects?.reset()
      hdr = next
      occlusion = options.occlusion
      reflect = options.reflections
      aa = options.antialias
      sunlight.setQuality(q)
    },
    render(scene, camera, overlay) {
      prepare(scene, overlay)
      renderer.autoClear = false
      renderer.clear()
      if (hdr && cameraEffects && scene.fog) cameraEffects.draw(scene, camera, reflect, aa)
      else renderer.render(scene, camera)

      if (occlusion) {
        renderer.getDrawingBufferSize(size)
        const w = Math.ceil(size.x * AO_SCALE), h = Math.ceil(size.y * AO_SCALE)
        if (w !== aoW || h !== aoH) ao.setSize((aoW = w), (aoH = h))
        ao.scene = scene
        ao.camera = camera
        shade.uniforms.inverseProjection.value = camera.projectionMatrixInverse
        // the shadows are already drawn for this frame: the depth pass must not redo them
        const shadows = renderer.shadowMap.autoUpdate
        renderer.shadowMap.autoUpdate = false
        ao.render(renderer, NO_TARGET, NO_TARGET, 0, false)
        renderer.shadowMap.autoUpdate = shadows
        renderer.setRenderTarget(null)
      }
      // over an image already mapped for display the occlusion bites harder: it goes on at part strength
      shade.uniforms.uAo.value = occlusion ? 0.57 : 0
      quad.render(renderer)

      if (!overlay) return
      renderer.clearDepth()
      renderer.render(overlay.scene, overlay.camera)
    }
  }
}

export function createLook(id: LookId, renderer: THREE.WebGLRenderer, textureLimit = 4096): Look {
  if (id === "ver") return createRealLook(renderer, textureLimit)
  return {
    id,
    setQuality() {},
    render(scene, camera, overlay) {
      renderer.autoClear = false
      renderer.clear()
      renderer.render(scene, camera)
      if (!overlay) return
      renderer.clearDepth()
      renderer.render(overlay.scene, overlay.camera)
    }
  }
}
