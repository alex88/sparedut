import * as THREE from "three"
import { pressureWaves } from "../effects/pressure.ts"
import type { MapId } from "../../shared/map.ts"

// Horizontal flow in metres per second. The mountain pass channels the
// wind along the valley, while the exposed ridge gets much stronger gusts.
export const WIND: Record<MapId, [number, number]> = {
  glemone: [1.32, -0.67],
  osoppo: [2.4, -1.35],
  venzone: [-0.69, 1.65],
  predil: [0.46, 2.3],
  maran: [-1.87, -0.89],
  trincee: [3.8, 1.27],
  sagre: [0.87, -0.53]
}

const bend = {
  grass: "0.025 * pow(clamp(position.y,0.,1.),2.)",
  reed: "0.094 * pow(clamp(position.y,0.,1.),2.)",
  crown: "0.093 * smoothstep(1.,11.,position.y)",
  leaves: "0.036 + 0.041 * length(position.xy)"
}

/** Transform the same world-space gust into each plant's local basis.
 * The instances have independent rotation and non-uniform scale. */
export function windShader(source: string, plant: keyof typeof bend) {
  return (
    `uniform vec2 uFlow; uniform float uBreezeTime; uniform vec3 uWalkers[4];
      uniform vec4 uShock[3]; uniform vec3 uAge;
` +
    source.replace(
      "#include <begin_vertex>",
      `
    #include <begin_vertex>
    #ifdef USE_INSTANCING
      vec3 origin = instanceMatrix[3].xyz;
      float phase = dot(origin.xz - uFlow*uBreezeTime, vec2(.52,.33)) + origin.y*.14;
      float gust = .44 + .34*sin(phase) + .21*sin(phase*1.72 - uBreezeTime*2.7);
      float flutter = sin(phase*4. + dot(position,vec3(3.,4.,5.)) + uBreezeTime*5.);
      vec2 sway = (uFlow*gust + vec2(-uFlow.y,uFlow.x)*flutter*.16) * (${bend[plant]});
      ${plant === "reed" || plant === "grass" ? `
      for (int j=0;j<4;j++) {
        vec3 away=origin-uWalkers[j];
        float f=max(0.,1.-1.65*dot(away,away));
        sway+=away.xz*f*f*smoothstep(0.,.21,position.y)*.86;
      }` : ""}
      // A sharp outward front followed by a smaller elastic return.
      for(int j=0;j<3;j++){
        if(uShock[j].w<=0.)continue;
        vec3 displacement=origin-uShock[j].xyz;
        float range=length(displacement);
        float age=uAge[j]-range/28.;
        if(age<0. || range>=uShock[j].w)continue;
        float force=(1.-range/uShock[j].w)*sin(age*22.)*exp(-age*7.);
        sway+=displacement.xz/max(.38,range)*force*min(.79,20.*(${bend[plant]}));
      }
      vec3 offset = vec3(sway.x, -dot(sway,sway)*.21, sway.y);
      for (int i=0;i<3;i++) {
        vec3 axis = instanceMatrix[i].xyz;
        transformed[i] += dot(axis,offset)/max(.00001,dot(axis,axis));
      }
    #endif
  `
    )
  )
}

export function animatePlants(root: THREE.Group, flow: THREE.Vector2, time: { value: number }, feet = Array.from({ length: 4 }, () => new THREE.Vector3(0, -1000, 0)), waves = pressureWaves()) {
  const seen = new Set<THREE.Material>()
  const patch = (m: THREE.Material, kind: keyof typeof bend) => {
    if (seen.has(m)) return
    seen.add(m)
    const previous = m.onBeforeCompile
    const key = m.customProgramCacheKey()
    m.customProgramCacheKey = () => key + "-wind-" + kind
    m.onBeforeCompile = (sh, renderer) => {
      previous.call(m, sh, renderer)
      sh.uniforms.uShock = { value: waves.centres }
      sh.uniforms.uAge = { value: waves.ages }
      sh.uniforms.uWalkers = { value: feet }
      sh.uniforms.uFlow = { value: flow }
      sh.uniforms.uBreezeTime = time
      sh.vertexShader = windShader(sh.vertexShader, kind)
    }
  }
  root.traverse((o) => {
    if (!(o instanceof THREE.InstancedMesh)) return
    const mat = o.material as THREE.MeshLambertMaterial
    const kind = mat.userData.wind ?? mat.map?.userData.wind
    if (!kind) return
    patch(mat, kind)
    // The sun caches static shadows. Give it a matching silhouette on each refresh.
    if (!o.castShadow) return
    const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: mat.map, alphaTest: mat.alphaTest, side: mat.side })
    patch(depth, kind)
    o.customDepthMaterial = depth
    o.addEventListener("dispose", () => depth.dispose())
  })
}
