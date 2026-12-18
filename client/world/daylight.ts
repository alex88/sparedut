/** Daylight in the realistic look. Lighting stays in linear space before the film grade. */
import * as THREE from "three"
import type { MapDef } from "../../shared/map.ts"
import type { Quality } from "../contracts.ts"
import { beamUniforms, roomLight, shafts, suspendedDust } from "./shafts.ts"
import { irradianceGrid, lightVolume, sampleLight } from "./irradiance.ts"

interface Field {
  room: ReturnType<typeof roomLight>
  map: MapDef
  sun: THREE.DirectionalLight
  direction: THREE.Vector3
  bake?: { volume: THREE.Data3DTexture; grid: ReturnType<typeof irradianceGrid> }
  enabled?: boolean
}
const fields = new WeakMap<THREE.Scene, Field>()

export function registerSun(scene: THREE.Scene, map: MapDef, sun: THREE.DirectionalLight, direction: THREE.Vector3) {
  const room = roomLight(map)
  const { dust, time } = suspendedDust(room)
  scene.add(dust)
  const field: Field = { map, sun, direction, room }
  fields.set(scene, field)
  return {
    update(eye: THREE.Vector3, seconds: number) {
      room.update(eye, sun, direction)
      time.value = seconds
      dust.visible = !!field.enabled && room.uniforms.beamPower.value > .005
    },
    sample(point: THREE.Vector3, result: THREE.Vector2) {
      if (!field.enabled || !field.bake) return false
      sampleLight(field.bake.grid, point, result)
      return true
    },
    dispose() {
      dust.removeFromParent()
      dust.geometry.dispose()
      dust.material.dispose()
      field.bake?.volume.dispose()
      field.bake = undefined
      if (fields.get(scene) === field) fields.delete(scene)
    }
  }
}

const DECLARE = /* glsl */ `
#if defined(USE_SHADOWMAP) && defined(SHADOWMAP_TYPE_PCF) && NUM_DIR_LIGHT_SHADOWS > 0
  #define LOCAL_LIGHT
  uniform highp sampler3D tIrradiance;
  uniform vec3 lightOrigin,lightScale,sunVector,sunMist;
  uniform mat4 worldToSun;
  uniform float lightSteps;
  uniform bool lancets;
  ${shafts}
  // Project the western lancets into the nave along the same ray as the
  // sun. The collision wall behind the glazing remains solid.
  vec2 pane(vec3 p){
    vec3 glass=p+sunVector*((-12.8-p.x)/sunVector.x);
    float bay=clamp(floor((glass.z+97.)/6.),0.,5.);
    return vec2(glass.z+94.-bay*6.,glass.y-17.8);
  }
  float aperture(vec2 q,float feather){
    vec2 h=abs(q)-vec2(.45,1.4);
    return 1.-smoothstep(-feather,feather,max(max(h.x,h.y),q.y+abs(q.x)*1.5-1.98));
  }
  // Project the whole view segment into window space. Integrating a soft
  // ellipse analytically keeps even a narrow beam continuous as we move.
  float shafts(vec3 ray){
    vec2 aspect=vec2(1.48,.57);
    vec3 start=cameraPosition+sunVector*((-12.8-cameraPosition.x)/sunVector.x);
    vec2 segment=(ray.zy-sunVector.zy*ray.x/sunVector.x)*aspect;
    float den=max(.0001,dot(segment,segment));
    float result=0.;
    for(int i=0;i<6;i++){
      vec2 q=(start.zy-vec2(-94.+float(i)*6.,17.8))*aspect;
      float t=clamp(-dot(q,segment)/den,0.,1.);
      vec3 point=cameraPosition+ray*t;
      if(abs(point.x)>12.81 || point.z< -98.89 || point.z> -63.17 || point.y<5.96)continue;
      vec2 nearAxis=q+segment*t;
      float falloff=exp(-dot(nearAxis,nearAxis)*1.8);
      float extent=min(t, .7*inversesqrt(den))+min(1.-t,.7*inversesqrt(den));
      result+=falloff * extent * (1.-smoothstep(-12.9,13.,point.x));
    }
    return result*length(ray);
  }
  bool nave(vec3 p){
    return p.y>5.95 && p.y<24. && abs(p.x)<12.91 && p.z< -63.1 && p.z> -98.93;
  }
#endif
`

const BOUNCE = /* glsl */ `
#include <lights_fragment_end>
#ifdef LOCAL_LIGHT
  vec3 fromEye=-vViewPosition*mat3(viewMatrix);
  if(lightSteps>0.){
    vec3 litPoint=cameraPosition+fromEye;
    vec3 faceNormal=normal*mat3(viewMatrix);
    // Sample just in front of the receiver. Smooth out the normal-map grain
    // in the offset so the irradiance does not sparkle with camera movement.
    #ifdef FLAT_SHADED
    vec3 offsetNormal=faceNormal;
    #else
    vec3 offsetNormal=normalize(vNormal)*mat3(viewMatrix);
    #ifdef DOUBLE_SIDED
      offsetNormal*=faceDirection;
    #endif
    #endif
    vec3 probe=(litPoint+offsetNormal*.86-lightOrigin)*lightScale;
    vec3 field=texture(tIrradiance,probe.xzy).rgb;
    vec3 margin=min(probe,1.-probe)/lightScale;
    float inField=smoothstep(.35,2.7,min(margin.x,min(margin.z,margin.y)));
    field=mix(vec3(1.,0.,1.),field,inField);
    float occlusion=smoothstep(.04,.98,field.b);
    vec3 sky=mix(vec3(.43,.47,.56),vec3(.93,.99,1.08),field.r);
    vec3 reflectedSun=vec3(1.,.693,.421)*field.g*(.16+.48*(1.-max(0.,faceNormal.y)));
    reflectedLight.indirectDiffuse*= (sky+reflectedSun)*(.56+.44*occlusion);
    reflectedLight.indirectSpecular*=mix(.24,1.,field.r)*(.6+.4*occlusion);
    if(beamPower>0. && beamBounds.w==0.){
      float beam=paneLight(litPoint)*max(0.,dot(faceNormal,sunVector))*beamPower;
      reflectedLight.directDiffuse+=diffuseColor.rgb*beamTint*beam*1.25;
    }
    if(lancets && nave(litPoint)){
      vec2 q=pane(litPoint);
      float visible=aperture(q,.09+.015*(litPoint.x+12.8));
      float bars=smoothstep(.02,.095,abs(q.x))*smoothstep(.02,.11,abs(fract(q.y*1.52)-.5));
      vec3 tint=mix(vec3(1.,.58,.22),vec3(.47,.68,.94),smoothstep(.23,.36,abs(q.x)));
      reflectedLight.directDiffuse+=diffuseColor.rgb*tint*visible*(.22+.78*bars)*max(0.,dot(faceNormal,sunVector))*.98;
    }
  }
#endif
`

// Integrate sunlight through the directional shadow map up to the visible
// surface. A stable per-pixel phase avoids bands and temporal shimmer.
const SCATTER = /* glsl */ `
#ifdef LOCAL_LIGHT
  float reach=min(length(fromEye),56.);
  vec3 direction=normalize(fromEye);
  float angle=max(0.,dot(direction,sunVector));
  float phase=.22+.79*angle*angle+2.42*pow(angle,12.);
  if(reach>1. && lightSteps>0.){
    vec3 delta=direction*(reach/lightSteps);
    vec3 stepUV=(worldToSun*vec4(delta,0.)).xyz;
    float jitter=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
    vec3 uvw=(worldToSun*vec4(cameraPosition,1.)).xyz+stepUV*jitter;
    float scatter=0.;
    for(int i=0;i<16;++i){
      if(float(i)>=lightSteps)break;
      if(all(greaterThan(uvw,vec3(0.))) && all(lessThan(uvw,vec3(1.)))){
        scatter+=texture(directionalShadowMap[0],uvw);
      }
      uvw+=stepUV;
    }
    if(lancets && (nave(cameraPosition)||nave(cameraPosition+fromEye))){
      outgoingLight+=vec3(1.,.736,.434)*shafts(fromEye)*(.032+.052*angle);
    }
    if(beamPower>0.){
      outgoingLight+=beamTint*beamPower*litAir(cameraPosition+fromEye)*(.047+.085*angle*angle);
    }
    float d=reach*.0024;
    outgoingLight=outgoingLight*(1.-d*.59)+sunMist*(phase*d*scatter/lightSteps);
  }
#endif
#include <opaque_fragment>
`

/** The uniform holders live with the renderer. Shared player materials pick
 * up the next room's lighting without retaining the previous map's field. */
export function daylight() {
  const uniforms = {
    ...beamUniforms(),
    tIrradiance: { value: null as THREE.Data3DTexture | null },
    lightOrigin: { value: new THREE.Vector3() },
    lightScale: { value: new THREE.Vector3() },
    sunVector: { value: new THREE.Vector3() },
    sunMist: { value: new THREE.Color() },
    worldToSun: { value: new THREE.Matrix4() },
    lightSteps: { value: 0 },
    lancets: { value: false }
  }
  let current: Field | undefined
  let quality: Quality = "alta"
  return {
    setQuality(q: Quality) {
      quality = q
    },
    prepare(scene: THREE.Scene) {
      const field = fields.get(scene)
      uniforms.lightSteps.value = field && quality !== "bassa" ? (quality === "alta" ? 16 : 7) : 0
      if (field) field.enabled = quality !== "bassa"
      if (!field?.enabled) return
      const beams = field.room.uniforms
      uniforms.beamOrigin.value.copy(beams.beamOrigin.value)
      uniforms.beamIn.value.copy(beams.beamIn.value)
      uniforms.beamSlope.value.copy(beams.beamSlope.value)
      uniforms.beamBounds.value.copy(beams.beamBounds.value)
      uniforms.beamTint.value.copy(beams.beamTint.value)
      uniforms.beamPower.value = beams.beamPower.value
      uniforms.sunVector.value.copy(field.direction)
      uniforms.lancets.value = field.map.id === "glemone" && field.direction.x < -.04
      const mist = { glemone: .84, venzone: 1.04, sagre: .63, osoppo: 1.13, predil: .69, trincee: .36, maran: .104 }
      uniforms.sunMist.value.copy(field.sun.color).multiplyScalar(mist[field.map.id] * (1 - .86 * (field.sun.userData.night ?? 0)))
      if (current !== field) {
        current = field
        const { map, sun, direction } = field
        if (!field.bake) {
          const grid = irradianceGrid(map, direction)
          field.bake = { grid, volume: lightVolume(grid) }
        }
        uniforms.tIrradiance.value = field.bake.volume
        const { width, depth, levels, origin } = field.bake.grid
        uniforms.lightScale.value.set(1 / width, 1 / levels, 1 / depth)
        uniforms.lightOrigin.value.copy(origin)
        uniforms.worldToSun.value = sun.shadow.matrix
      }
    },
    apply(m: THREE.Material) {
      if (!(m instanceof THREE.MeshLambertMaterial || m instanceof THREE.MeshStandardMaterial) || m.transparent) return
      const compile = m.onBeforeCompile
      const key =
        m.customProgramCacheKey === THREE.Material.prototype.customProgramCacheKey ? () => compile.toString() : m.customProgramCacheKey.bind(m)
      m.customProgramCacheKey = () => key() + "-daylight"
      m.onBeforeCompile = (sh, renderer) => {
        compile.call(m, sh, renderer)
        Object.assign(sh.uniforms, uniforms)
        sh.fragmentShader =
          DECLARE + sh.fragmentShader.replace("#include <lights_fragment_end>", BOUNCE).replace("#include <opaque_fragment>", SCATTER)
      }
    }
  }
}
