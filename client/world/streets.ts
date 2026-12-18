/** Camera-local displaced terrain. The lower quality uses the same layout on a flat mesh. */
import * as THREE from "three"
import { groundTiles, scans, type Scan } from "./ground.ts"
import { streetMap } from "./ground-weather.ts"
import type { Quality } from "../contracts.ts"
import { reflections } from "./optics.ts"
import { localWeather } from "./weather.ts"
import { wayside } from "./wayside.ts"
import { plate } from "./maps/glemone.ts"
import type { SceneryKit } from "./scenery.ts"

// The same projected coordinates drive the colour, normals and physical displacement.
// Fade to zero before exchanging grids and where different scans meet.
const STONE_VERTEX = /* glsl */ `
  #ifdef TIDAL
    transformed.x *= mix(widths.x,widths.y,position.z);
  #endif
  vRoad = (instanceMatrix * vec4(transformed,1.)).xyz;
  vec2 paving = vRoad.xz / uRepeat;
  vMapUv = paving;
  #ifdef USE_NORMALMAP
    vNormalMapUv = paving;
  #endif
  #ifdef USE_BUMPMAP
    vBumpMapUv = paving;
  #endif
  #ifdef USE_DISPLACEMENTMAP
    float relief = 1. - smoothstep(uRadius - 2.5, uRadius, distance(cameraPosition,vRoad));
    vec2 local=position.xz;
    vec4 rim=smoothstep(vec4(0.), vec4(.06), vec4(local,1.-local));
    relief *= 1.-min(1.,dot(1.-rim,edges));
    if (relief > 0.) {
      float height = textureLod(displacementMap, paving, 1.5).r;
      float dy=(height-.48)*.026;
      #if defined(LAYER) || defined(TRENCH)
        vec3 region=textureLod(uStreet,(vRoad.xz-uRect.xy)*uRect.zw,0.).rgb;
        #ifdef LAYER
          float h2=textureLod(uLayerHeight,vRoad.xz/uLayerScale,1.5).r;
          #ifdef SNOW
            float amount=smoothstep(.45,.72,textureLod(uWeather,vRoad.xz*.098,1.).r-region.g*.25+.22*uClimate.z)*(1.-region.b);
          #else
            float amount=smoothstep(.22,.74,region.g);
          #endif
          dy=mix(dy,(h2-.48)*.029,amount);
          #ifdef SNOW
            dy+=.045*uClimate.z*amount*(1.-region.g);
          #endif
        #endif
        #ifdef TRENCH
          dy+=.038*exp(-pow(abs(region.g-.32)*8.,2.))-.054*smoothstep(.44,.9,region.g);
        #endif
      #endif
      transformed.y += dy * relief;
    }
  #endif
`

const STONE_FRAGMENT = /* glsl */ `
  varying vec3 vRoad;
  uniform sampler2D uWeather, uContact, uStreet;
  #ifdef URBAN
    uniform sampler2D uHouse, uSky;
  #endif
  #ifdef LAYER
    uniform sampler2D uLayer, uLayerNormal, uLayerHeight;
    uniform float uLayerScale;
    uniform vec3 uLayerTint;
  #endif
  uniform vec4 uRect;
  uniform float uTime, uRadius, uFall;
  uniform vec4 uClimate, uCatchment;
  uniform sampler2D uRoof;
  #ifdef SCANNED_STONE
    uniform sampler2D uHeight;
  #endif

  uniform bool hasFrame;
  uniform sampler2D lastFrame;
  uniform mat4 lastProjection;
  // Trace just the puddle pixels against the previous HDR view. The ray
  // must hit a surface at nearly the expected depth. At a screen edge,
  // blend back into the static roofline and sky.
  vec3 reflectedObjects(vec3 origin, vec3 ray, vec3 fallback) {
    if(!hasFrame || distance(origin,cameraPosition)>26.) return fallback;
    vec4 start=lastProjection*vec4(origin,1.);
    vec4 stepRay=lastProjection*vec4(ray,0.);
    for(int i=1;i<=16;i++) {
      float n=float(i);
      vec4 clip=start+stepRay*(.19*n+.048*n*n);
      vec2 uv=clip.xy/max(.01,clip.w)*.5+.5;
      vec2 edge=min(uv,1.-uv);
      if(clip.w<=0.||min(edge.x,edge.y)<.002)break;
      vec4 hit=textureLod(lastFrame,uv,0.);
      float gap=clip.w-hit.a;
      if(gap>0.) {
        float confidence=(1.-smoothstep(.07,.22+.08*n,gap))*smoothstep(.01,.13,min(edge.x,edge.y));
        return mix(fallback,hit.rgb,confidence*.78);
      }
    }
    return fallback;
  }

  // Trace only wet pixels against a small map of actual roof heights. Reuse the
  // elevation sheet and sky, so reflections never need a second world render.
  vec3 reflectedTown(vec3 dir) {
    #ifdef URBAN
    vec2 uv=vec2(.5+atan(dir.x,-dir.z)/3.14159265, .562+asin(dir.y)*.45+.13*max(dir.z,0.));
    vec3 sky=textureLod(uSky,uv,2.4).rgb;
    if(uRadius > 0. && dir.y < .98){
      for(int i=1;i<=13;i++) {
        float s = float(i);
        vec3 p=vRoad+dir*(.53*s+.18*s*s);
        vec2 at=(p.xz-uRect.xy)*uRect.zw;
        if(any(lessThan(at,vec2(0.))) || any(greaterThan(at,vec2(1.)))) break;
        float roof=textureLod(uStreet,at,0.).b*32.;
        if(roof>p.y){
          vec2 wall=vec2(fract((p.x+p.z)/9.),1.-clamp((roof-p.y)/11.,.01,.99));
          vec3 house=textureLod(uHouse,wall*.49+vec2(.005,.505),3.).rgb;
          return house*vec3(.69,.75,.9)+vec3(.035,.05,.077);
        }
      }
    }
    #ifdef VENZONE
      return sky*vec3(1.,.52,.38)+vec3(.53,.235,.19);
    #else
      return sky*1.35+vec3(.085,.135,.205);
    #endif
    #elif defined(TIDAL)
      vec3 moon=normalize(vec3(.45,.5,.75));
      return vec3(.043,.106,.166)+vec3(.73,.88,1.)*pow(max(0.,dot(dir,moon)),140.);
    #elif defined(TRENCH)
      return vec3(.24,.31,.36);
    #else
      return mix(vec3(.72,.76,.81),vec3(.18,.37,.69),clamp(dir.y,0.,1.));
    #endif
  }
`
const WEATHER = /* glsl */ `
  #include <color_fragment>
  vec2 p = vRoad.xz;
  vec2 at = (p-uRect.xy)*uRect.zw;
  vec3 street = texture2D(uStreet,at).rgb;
  vec3 patina = texture2D(uWeather,p*.098).rgb;
  vec3 chips = texture2D(uWeather,p*.54).rgb;
  float contact = texture2D(uContact,at).a;
  #ifdef GLEMONE
    contact=max(street.g,contact);
  #endif
  float roof = texture2D(uRoof,(p-uCatchment.xy)*uCatchment.zw).r;
  float exposed=1.-smoothstep(.38,1.1,roof-vRoad.y);
  float moisture=uClimate.y*exposed;
  float crown = .56;
  #ifdef SCANNED_STONE
    crown = texture2D(uHeight,vMapUv).r;
  #endif
  #ifdef SNOW
    // Broken drifts accumulate at walls and thin out between the rails.
    float cover=smoothstep(.405,.695,patina.r+.29*(chips.r-.5)+.22*contact-.32*street.g-.18*street.r);
    cover=mix(cover,1.,.88*uClimate.z*(1.-.8*street.g)*(1.-.54*street.r));
    cover*=exposed*(1.-street.b);
    diffuseColor.rgb*=vec3(.54,.65,.76);
  #elif defined(MEADOW)
    float cover=smoothstep(.18,.73,street.g+.28*(chips.r-.5)+.17*(patina.r-.5));
    diffuseColor.rgb*=mix(vec3(.55,.65,.52),vec3(1.75,1.01,.71),patina.r);
  #endif
  #ifdef LAYER
    vec2 layerUV=p/uLayerScale;
    crown=mix(crown,texture2D(uLayerHeight,layerUV).r,cover);
    diffuseColor.rgb=mix(diffuseColor.rgb,texture2D(uLayer,layerUV).rgb*uLayerTint,cover);
  #elif defined(SNOW)
    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.64,.71,.79),cover);
  #elif defined(MEADOW)
    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.26,.17,.085),cover);
  #endif
  #ifdef TRENCH
    #ifdef TURF
      // Thin, wind-dried grass above the trench lip.
      float straw=dot(diffuseColor.rgb,vec3(.27,.58,.15));
      diffuseColor.rgb=mix(vec3(straw)*vec3(1.19,.92,.62),diffuseColor.rgb,.2+.31*patina.r);
    #endif
    diffuseColor.rgb*=mix(vec3(.79,.74,.66),vec3(.22,.18,.13),street.g);
  #elif defined(TIDAL)
    diffuseColor.rgb*=vec3(1.18,1.08,.96);
  #elif defined(SAGRE)
    diffuseColor.rgb*=vec3(1.36,1.18,1.06);
  #elif defined(VENZONE)
    diffuseColor.rgb*=vec3(1.14,1.18,1.18);
  #endif
  float depth = street.r + .112*moisture + (patina.r-.5)*.49 + (chips.r-.5)*.25 - .32*crown;
  float damp = smoothstep(.08,.51,depth)*smoothstep(.06,.21,street.r);
  damp=mix(damp,1.,moisture*(.48+.38*patina.r));
  float water = smoothstep(.51,.59,depth)*smoothstep(.25,.55,street.r);
  #ifdef SNOW
    water*=.45*(1.-cover);
  #elif defined(TRENCH)
    damp=max(damp,.16+.41*patina.r+.38*street.g);
  #elif defined(TIDAL)
    damp=max(damp,.15+.36*patina.r);
  #endif
  // Cool slate on the worn through routes and warmer flecks in the porphyry.
  vec3 stone = mix(vec3(.64,.74,.87),vec3(1.06,1.01,.91),patina.r);
  stone *= .76 + .31*chips.r + .15*chips.b;
  stone *= mix(.5,1.07,smoothstep(.15,.64,crown)) * (1.-.77*contact);
  stone = mix(stone,stone*vec3(.5,.71,.31),smoothstep(.51,.86,patina.g+contact*.58)*(1.-crown));
  diffuseColor.rgb *= stone * (1.-.46*damp);
`

const WATER = /* glsl */ `
  if(water>.001){
    vec3 eye = normalize(cameraPosition-vRoad);
    vec2 ripple = vec2(sin(p.x*11.+sin(p.y*6.)+uTime*1.8),cos(p.y*17.-p.x*3.+uTime*1.5));
    #ifndef SNOW
      vec2 cell=floor(p*2.7), d=fract(p*2.7)-.5;
      float age=fract(uTime*1.73+fract(dot(cell,vec2(.7142,.451))));
      float ring=length(d)-age*.45;
      ripple+=d*48.*exp(-ring*ring*540.)*(1.-age)*uFall*exposed;
    #endif
    vec3 wave = normalize(vec3(.007*ripple.x,1.,.007*ripple.y));
    vec3 ray = reflect(-eye,wave);
    float fresnel = .12+.86*pow(1.-clamp(dot(eye,wave),0.,1.),3.);
    vec3 reflection = reflectedObjects(vRoad+vec3(0.,.04,0.),ray,reflectedTown(ray));
    outgoingLight = mix(outgoingLight, reflection, water*fresnel);
  }
  #include <opaque_fragment>
`

function materialFor(
  kit: SceneryKit,
  stone: Scan,
  weather: { mapTex: THREE.Texture; bounds: THREE.Vector4; detail: THREE.Texture },
  time: { value: number },
  radius: { value: number },
  street: THREE.Texture
) {
  const { id } = kit.map
  const { base, repeat } = scans[stone]
  const urban = id === "glemone" || id === "venzone"
  const skyline = urban ? { uHouse: { value: plate("cjasis") }, uSky: { value: plate("prealpi") } } : null
  const wetland = id === "maran"
  const layer: Scan | undefined =
    id === "predil" ? "neve" : stone === "prato" && wetland ? "limo" : stone === "prato" && id === "osoppo" ? "sentiero" : undefined
  const surface = new THREE.MeshStandardMaterial({ map: kit.tex[base], bumpMap: kit.tex[base], bumpScale: 0.033, roughness: 0.82 })
  surface.name = base
  surface.userData = { ground: true, finish: stone, overlay: layer }
  surface.customProgramCacheKey = () => [id, stone, !!surface.displacementMap].join("-")
  surface.onBeforeCompile = (sh) => {
    const overlay = surface.userData.layer
    const options = [
      stone === "prato" && "TURF",
      id.toUpperCase(),
      urban && "URBAN",
      wetland && "TIDAL",
      id === "trincee" && "TRENCH",
      id === "predil" && "SNOW",
      layer && id !== "predil" && "MEADOW",
      surface.displacementMap && "SCANNED_STONE",
      overlay && "LAYER"
    ]
      .filter(Boolean)
      .map((k) => "#define " + k + "\n")
      .join("")
    Object.assign(sh.uniforms, localWeather(kit.root, kit.map), reflections(kit.root.parent ?? kit.root), {
      uRadius: radius,
      uTime: time,
      uStreet: { value: street },
      uRepeat: { value: repeat },
      uContact: { value: weather.mapTex },
      uWeather: { value: weather.detail },
      uRect: { value: weather.bounds },
      uHeight: { value: surface.displacementMap }
    })
    if (skyline) Object.assign(sh.uniforms, skyline)
    if (layer && overlay)
      Object.assign(sh.uniforms, {
        uLayer: { value: overlay.map },
        uLayerHeight: { value: overlay.height },
        uLayerNormal: { value: overlay.normal },
        uLayerScale: { value: scans[layer].repeat },
        uLayerTint: { value: new THREE.Vector3(...(wetland ? [2.1, 1.8, 1.42] : id === "predil" ? [1.04, 1.16, 1.3] : [1.11, 1.06, 0.92])) }
      })
    sh.vertexShader =
      options +
      `
      attribute vec4 edges;
      #ifdef TIDAL
        attribute vec2 widths;
      #endif
      varying vec3 vRoad;
      uniform float uRepeat, uRadius, uLayerScale;
      uniform vec4 uClimate;
      uniform sampler2D uStreet, uLayerHeight, uWeather;
      uniform vec4 uRect;
    ` +
      sh.vertexShader
        .replace(
          "#include <defaultnormal_vertex>",
          "vec3 transformedNormal=normalMatrix * normalize(cross(instanceMatrix[2].xyz, instanceMatrix[0].xyz));"
        )
        .replace("#include <displacementmap_vertex>", STONE_VERTEX)
    const normals = THREE.ShaderChunk.normal_fragment_maps.replace(
      "mapN.xy *= normalScale;",
      `
      #ifdef LAYER
        mapN=mix(mapN,texture2D(uLayerNormal,layerUV).xyz*2.-1.,cover);
      #endif
      mapN.xy *= normalScale;`
    )
    sh.fragmentShader =
      options +
      STONE_FRAGMENT +
      sh.fragmentShader
        .replace("#include <color_fragment>", WEATHER)
        .replace(
          "#include <roughnessmap_fragment>",
          `
        #include <roughnessmap_fragment>
        roughnessFactor=mix(roughnessFactor+.1*(chips.r-.5),.31,damp);
        roughnessFactor=mix(roughnessFactor,.115,water);`
        )
        .replace("#include <normal_fragment_maps>", normals + "\nnormal=normalize(mix(normal,mat3(viewMatrix)*vec3(0.,1.,0.),water*.95));")
        .replace("#include <opaque_fragment>", WATER)
  }
  return surface
}

export function terrainSurface(
  kit: SceneryKit,
  weather: { mapTex: THREE.Texture; bounds: THREE.Vector4; detail: THREE.Texture },
  time: { value: number }
) {
  const tiles = groundTiles(kit.map)
  const detail = wayside(kit, tiles)
  const street = streetMap(kit.map)
  const radius = { value: 6 }
  const camera = new THREE.Vector3(Infinity, 0, 0)
  let loaded = 0
  const batches = Array.from(new Set(tiles.map((t) => t.stone)), (stone) => {
    const surface = materialFor(kit, stone, weather, time, radius, street)
    const cells = tiles
      .filter((t) => t.stone === stone)
      .map(({ x, y, z, width, length, rise, edges, shift = 0, endWidth = width }) => {
        const size = Math.max(width, endWidth)
        const reach = Math.hypot(size + Math.abs(shift), rise, length) / 2
        return {
          edges,
          a: width / size,
          b: endWidth / size,
          reach,
          centre: new THREE.Vector3(x + (shift + size) / 2, y + rise / 2, z + length / 2),
          matrix: new THREE.Matrix4().set(size, 0, shift, x, 0, 1, rise, y, 0, 0, length, z, 0, 0, 0, 1)
        }
      })
    const grid = (steps: number) => {
      const geo = new THREE.PlaneGeometry(1, 1, steps, steps).rotateX(-Math.PI / 2).translate(0.5, 0, 0.5)
      const mesh = new THREE.InstancedMesh(geo, surface, cells.length)
      const attr = (name: string, n: number) => {
        const data = new THREE.InstancedBufferAttribute(new Float32Array(cells.length * n), n).setUsage(THREE.DynamicDrawUsage)
        geo.setAttribute(name, data)
        return data
      }
      const edges = attr("edges", 4)
      const widths = kit.map.id === "maran" ? attr("widths", 2) : null
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
      mesh.frustumCulled = false
      mesh.receiveShadow = true
      mesh.count = 0
      kit.root.add(mesh)
      return { mesh, edges, widths }
    }
    return { surface, cells, near: grid(kit.map.id === "glemone" ? 48 : 36), middle: grid(24), far: grid(1) }
  })
  return {
    tiles,
    update(eye: THREE.Vector3) {
      // A dense tile must cover its entire diagonal plus the camera's travel
      // before the next rebuild. Repartition also when the scans finish loading.
      const ready = batches.filter((b) => b.surface.displacementMap).length
      if (ready === loaded && Number.isFinite(camera.x) && (!radius.value || !ready || camera.distanceToSquared(eye) < 0.36)) return
      loaded = ready
      camera.copy(eye)
      for (const { surface, cells, near, middle, far } of batches) {
        near.mesh.count = middle.mesh.count = far.mesh.count = 0
        const dense = radius.value > 0 && surface.displacementMap
        for (const cell of cells) {
          const distance = cell.centre.distanceTo(eye) - cell.reach - 0.65
          const { mesh, edges, widths } = !dense || distance >= radius.value ? far : radius.value > 6 ? near : middle
          const index = mesh.count++
          mesh.setMatrixAt(index, cell.matrix)
          edges.setXYZW(index, ...cell.edges)
          widths?.setXY(index, cell.a, cell.b)
        }
        for (const { mesh, edges, widths } of [near, middle, far])
          for (const attr of [mesh.instanceMatrix, edges, widths]) {
            if (!attr || !mesh.count) continue
            attr.clearUpdateRanges()
            attr.addUpdateRange(0, mesh.count * attr.itemSize)
            attr.needsUpdate = true
          }
      }
    },
    setQuality(q: Quality) {
      detail.visible = q !== "bassa"
      radius.value = q === "alta" ? 8 : q === "media" ? 5.5 : 0
      camera.x = Infinity
    },
    dispose() {
      street.dispose()
    }
  }
}
