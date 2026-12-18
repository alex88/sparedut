import * as THREE from "three"
import { roomPlan, storey } from "../../shared/interior.ts"
import { cabinPlan } from "../../shared/cabin.ts"
import type { MapDef } from "../../shared/map.ts"
import { rng } from "./geo.ts"

// Beam coordinates in metres: along the wall, above the floor, into the room.
// The sheared coordinates put both ends of a lit shaft on the same aperture.
export function apertures(map: MapDef) {
  const fronts: { origin: THREE.Vector3; inward: THREE.Vector3; size: THREE.Vector4 }[] = []
  for (const b of map.buildings) {
    if (b.room) {
      const { at } = roomPlan(b)
      const inward = new THREE.Vector3(...at(1, 0, 0)).sub(new THREE.Vector3(...at(0, 0, 0)))
      for (const y of [0, storey]) fronts.push({
        origin: new THREE.Vector3(...at(.52, y, 0)), inward, size: new THREE.Vector4(6, 3.36, 8.08, 0)
      })
    } else if (b.cabin) {
      const { at, normal, w, d, opening, lintel } = cabinPlan(b)
      for (const sign of [-1, 1]) fronts.push({
        origin: new THREE.Vector3(...at(0, 0, sign * (d - .36))),
        inward: new THREE.Vector3(...normal).multiplyScalar(-sign),
        size: new THREE.Vector4(w - .36, lintel, 2 * d - .72, opening)
      })
    }
  }
  return fronts
}

export const shafts = /* glsl */ `
  uniform vec3 beamOrigin, beamIn, beamTint;
  uniform vec4 beamBounds;
  uniform vec2 beamSlope;
  uniform float beamPower;
  vec3 roomSpace(vec3 p){
    vec3 d=p-beamOrigin;
    return vec3(dot(d.xz,vec2(beamIn.z,-beamIn.x)),d.y,dot(d,beamIn));
  }
  vec2 windowUV(vec3 p){return p.xy+beamSlope*p.z;}
  // Exact interval along the camera ray, clipped against each slab.
  vec2 clipRange(vec2 interval,float a,float b,float lo,float hi){
    float delta=b-a;
    if(abs(delta)<.00001)return a<lo||a>hi?vec2(1.,0.):interval;
    vec2 ends=(vec2(lo,hi)-a)/delta;
    return vec2(max(interval.x,min(ends.x,ends.y)),min(interval.y,max(ends.x,ends.y)));
  }
  float litAir(vec3 surface){
    vec3 a=roomSpace(cameraPosition),b=roomSpace(surface);
    vec2 span=clipRange(vec2(0.,1.),a.z,b.z,0.,beamBounds.z);
    span=clipRange(span,a.y,b.y,0.,beamBounds.y);
    span=clipRange(span,a.x,b.x,-beamBounds.x,beamBounds.x);
    if(span.x>=span.y)return 0.;
    vec2 u=windowUV(a),v=windowUV(b);
    bool hut=beamBounds.w>0.;
    span=clipRange(span,u.y,v.y,hut?0.:.91,hut?beamBounds.y:2.5);
    float amount=0.;
    for(int i=0;i<2;++i){
      float c=hut?0.:(i==0?-3.86:3.86);
      float w=hut?beamBounds.w:.67;
      vec2 s=clipRange(span,u.x,v.x,c-w,c+w);
      float t=.5*(s.x+s.y);
      vec2 q=mix(u,v,t)-vec2(c,hut?beamBounds.y*.5:1.71);
      float feather=1.-smoothstep(.77,1.,max(abs(q.x)/w,abs(q.y)/(hut?beamBounds.y*.5:.8)));
      float bars=hut?1.:.56+.44*smoothstep(.02,.13,min(abs(q.x),abs(q.y)));
      amount+=max(0.,s.y-s.x)*feather*bars*exp(-.19*max(0.,mix(a.z,b.z,t)));
      if(hut)break;
    }
    return amount*length(surface-cameraPosition);
  }
  float paneLight(vec3 surface){
    vec3 p=roomSpace(surface);
    if(p.z<-.05||p.z>beamBounds.z||p.y<-.05||p.y>beamBounds.y||abs(p.x)>beamBounds.x)return 0.;
    vec2 q=windowUV(p);
    q=abs(vec2(abs(q.x)-3.86,q.y-1.71));
    float edge=.03+.02*p.z;
    float bars=smoothstep(.014,.04+edge,min(q.x,q.y));
    return (1.-smoothstep(-edge,edge,max(q.x-.67,q.y-.79)))*(.12+.88*bars)*exp(-.09*p.z);
  }
`

export function beamUniforms() {
  return {
    beamOrigin: { value: new THREE.Vector3() }, beamIn: { value: new THREE.Vector3() },
    beamBounds: { value: new THREE.Vector4() }, beamSlope: { value: new THREE.Vector2() },
    beamTint: { value: new THREE.Color() }, beamPower: { value: 0 }
  }
}

export function roomLight(map: MapDef) {
  const fronts = apertures(map)
  const uniforms = beamUniforms()
  const rel = new THREE.Vector3()
  function update(eye: THREE.Vector3, sun: THREE.DirectionalLight, dir: THREE.Vector3) {
    uniforms.beamPower.value = 0
    const daylight = Math.max(0, 1 - (sun.userData.night ?? 0)) * Math.min(1, sun.intensity / 3)
    if (daylight < .015 || dir.y < .035) return
    for (const { origin, inward, size } of fronts) {
      const facing = -inward.dot(dir)
      if (facing < .1) continue
      rel.subVectors(eye, origin)
      const depth = rel.dot(inward), across = rel.x * inward.z - rel.z * inward.x
      if (depth < -1.5 || depth > size.z || Math.abs(across) > size.x || rel.y < 0 || rel.y > size.y) continue
      uniforms.beamOrigin.value.copy(origin)
      uniforms.beamIn.value.copy(inward)
      uniforms.beamBounds.value.copy(size)
      uniforms.beamSlope.value.set((dir.x * inward.z - dir.z * inward.x) / facing, dir.y / facing)
      uniforms.beamTint.value.copy(sun.color)
      uniforms.beamPower.value = daylight * THREE.MathUtils.smoothstep(facing, .1, .52) * THREE.MathUtils.smoothstep(depth, -1.5, 0)
      return
    }
  }
  return { uniforms, update }
}

// One seeded point cloud follows the active pair of windows. Animate in
// room space so motes drift into and out of the light as the sun moves.
export function suspendedDust(field: ReturnType<typeof roomLight>) {
  const r = rng(7312)
  const geo = new THREE.BufferGeometry()
  geo.setAttribute("position", new THREE.BufferAttribute(Float32Array.from({ length: 420 * 3 }, () => r()), 3))
  const time = { value: 0 }
  const mat = new THREE.ShaderMaterial({
    uniforms: { ...field.uniforms, dustTime: time }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `
      uniform vec3 beamOrigin,beamIn;
      uniform vec4 beamBounds;
      uniform vec2 beamSlope;
      uniform float dustTime,beamPower;
      varying float glint;
      void main(){
        float phase=position.x*93.+dustTime*(.27+position.y*.25);
        float z=position.z*min(5.,beamBounds.z);
        bool hut=beamBounds.w>0.;
        vec2 q=vec2(fract(position.x*2.)-.5,position.y-.5)+.08*vec2(sin(phase),cos(phase));
        vec2 p=q*vec2(hut?beamBounds.w*2.:1.38,hut?beamBounds.y:1.66)
          +vec2(hut?0.:sign(position.x-.5)*3.86,hut?beamBounds.y*.5:1.71)-beamSlope*z;
        vec3 world=beamOrigin+beamIn*z+vec3(beamIn.z*p.x,p.y,-beamIn.x*p.x);
        vec4 mv=viewMatrix*vec4(world,1.);
        gl_Position=projectionMatrix*mv;
        gl_PointSize=clamp(3./max(.1,-mv.z),1.,2.8);
        glint=beamPower*(.16+.13*sin(phase*2.7))*smoothstep(0.,.32,p.y)*smoothstep(0.,.24,beamBounds.x-abs(p.x))
          *(1.-smoothstep(.38,.51,max(abs(q.x),abs(q.y))))*smoothstep(.18,.65,-mv.z);
      }`,
    fragmentShader: `
      uniform vec3 beamTint;
      varying float glint;
      void main(){
        gl_FragColor=vec4(beamTint,glint*(1.-smoothstep(.04,.5,length(gl_PointCoord-.5))));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  })
  const dust = new THREE.Points(geo, mat)
  dust.frustumCulled = dust.visible = false
  dust.name = "suspended-dust"
  return { dust, time }
}
