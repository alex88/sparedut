import * as THREE from "three"
import { FullScreenQuad } from "three/addons/postprocessing/Pass.js"

// Shared only within one scene. Alpha stores previous view-space depth
// in metres, so the road shader can reject rays through empty air.
const views = new WeakMap<THREE.Object3D, ReturnType<typeof history>>()
const history = () => ({
  lastFrame: { value: null as THREE.Texture | null },
  lastProjection: { value: new THREE.Matrix4() },
  hasFrame: { value: false }
})
export function reflections(scene: THREE.Object3D) {
  let view = views.get(scene)
  if (!view) views.set(scene, (view = history()))
  return view
}

export function sampleOffset(index: number, base: number) {
  let n = (index % 8) + 1,
    f = 1,
    v = 0
  while (n > 0) {
    f /= base
    v += (n % base) * f
    n = Math.floor(n / base)
  }
  return v - 0.5
}

export function canReuse(previous: THREE.Matrix4, current: THREE.Matrix4, elapsed: number) {
  if (elapsed > 0.25 || elapsed < 0) return false
  const p = previous.elements,
    q = current.elements
  return Math.hypot(p[12] - q[12], p[13] - q[13], p[14] - q[14]) < 2.4 && p[8] * q[8] + p[9] * q[9] + p[10] * q[10] > 0.9
}

const vertex = `varying vec2 vUv;
void main(){vUv=uv; gl_Position=vec4(position.xy,0.,1.);}`
const resolve = `
  uniform sampler2D hdr, lastFrame;
  uniform highp sampler2D depth;
  uniform mat4 unproject, lastProjection, viewToWorld;
  uniform bool hasFrame;
  uniform vec2 texel;
  varying vec2 vUv;
  void main(){
    vec3 current=texture2D(hdr,vUv).rgb;
    float z=texture2D(depth,vUv).x;
    vec4 pos=unproject*vec4(vUv*2.-1.,z*2.-1.,1.);
    vec3 view=pos.xyz/pos.w;
    vec4 projected=lastProjection*viewToWorld*vec4(view,1.);
    vec2 uv=projected.xy/max(.001,projected.w)*.5+.5;
    if(hasFrame && projected.w>.01 && all(greaterThan(uv,vec2(0.))) && all(lessThan(uv,vec2(1.)))){
      vec4 last=texture2D(lastFrame,uv);
      // Reject disocclusions. Clamp old colour to the new neighbourhood
      // so particles, players and sudden flashes cannot leave long trails.
      float gap=abs(projected.w-last.a)/max(1.,projected.w);
      if(gap<.035 || (z>.99998 && last.a>500.)){
        vec3 lo=current,hi=current;
        for(int i=0;i<4;i++){
          vec2 off=(i<2?vec2(texel.x,0.):vec2(0.,texel.y))*(i%2==0?1.:-1.);
          vec3 tap=texture2D(hdr,vUv+off).rgb;
          lo=min(lo,tap);hi=max(hi,tap);
        }
        vec3 bounded=clamp(last.rgb,lo,hi);
        float change=length(bounded-current)/(.21+length(current));
        float trust=(1.-smoothstep(.15,1.3,change)*.72)*(.83-.26*smoothstep(.002,.045,distance(vUv,uv)));
        current=mix(current,bounded,trust);
      }
    }
    gl_FragColor=vec4(current,clamp(-view.z,0.,60000.));
  }`
const measure = `
  uniform sampler2D colour, previousMeter;
  uniform float response;
  void main(){
    float sum=0.;
    for(int y=0;y<5;y++)for(int x=0;x<7;x++){
      vec3 rgb=texture2D(colour,vec2(.17,.18)+vec2(float(x)*.11,float(y)*.16)).rgb;
      sum+=log(clamp(dot(rgb,vec3(.2126,.7152,.0722)),.012,1.9));
    }
    float target=clamp(pow(.22/exp(sum/35.),.24),.83,1.45);
    float old=texture2D(previousMeter,vec2(.5)).r;
    gl_FragColor=vec4(vec3(mix(old,target,response)),1.);
  }`
const bright = `
  varying vec2 vUv;
  uniform sampler2D colour;
  uniform vec2 texel;
  void main(){
    vec3 glow=vec3(0.);
    for(int i=0;i<4;i++){
      vec2 off=texel*vec2(i<2?1.:-1.,i%2==0?1.:-1.);
      vec3 tap=min(texture2D(colour,vUv+off).rgb,vec3(7.));
      glow+=tap*smoothstep(.98,2.1,dot(tap,vec3(.24,.62,.14)));
    }
    gl_FragColor=vec4(glow*.25,1.);
  }`
const finish = `
  varying vec2 vUv;
  uniform sampler2D colour, glowMap, meter;
  uniform vec3 haze;
  uniform mat4 viewToWorld, unproject;
  void main(){
    vec4 scene=texture2D(colour,vUv);
    vec3 ray=mat3(viewToWorld)*(unproject*vec4(vUv*2.-1.,1.,1.)).xyz;
    float low=1.-smoothstep(2.,39.,viewToWorld[3].y+ray.y*min(scene.a,230.));
    float veil=.098*low*smoothstep(15.,140.,scene.a)*(1.-smoothstep(460.,1200.,scene.a));
    vec3 colourHere=mix(scene.rgb,haze,veil);
    vec3 glow=textureLod(glowMap,vUv,1.).rgb*.047+textureLod(glowMap,vUv,2.7).rgb*.036;
    gl_FragColor=vec4((colourHere+glow)*texture2D(meter,vec2(.5)).r,1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`

/** One jittered world pass per frame. Resolve before drawing the weapon
 * and UI, which use their own projection and must never enter history. */
export function optics(renderer: THREE.WebGLRenderer) {
  const target = (depthBuffer = false) => new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer })
  const source = target(true),
    frames = [target(), target()],
    meters = [target(), target()],
    bloom = target()
  source.texture.name = "world-hdr"
  source.depthTexture = new THREE.DepthTexture(1, 1, THREE.UnsignedIntType)
  bloom.texture.generateMipmaps = true
  bloom.texture.minFilter = THREE.LinearMipmapLinearFilter
  const common = {
    hdr: { value: source.texture },
    depth: { value: source.depthTexture },
    texel: { value: new THREE.Vector2() },
    unproject: { value: new THREE.Matrix4() },
    viewToWorld: { value: new THREE.Matrix4() },
    colour: { value: frames[0].texture },
    glowMap: { value: bloom.texture },
    meter: { value: meters[0].texture },
    previousMeter: { value: meters[1].texture },
    response: { value: 1 },
    haze: { value: new THREE.Color() }
  }
  const historyUniforms = history()
  const pass = (fragmentShader: string, toneMapped = false) =>
    new FullScreenQuad(
      new THREE.ShaderMaterial({
        vertexShader: vertex,
        fragmentShader,
        uniforms: { ...common, ...historyUniforms },
        toneMapped,
        depthTest: false,
        depthWrite: false,
        blending: THREE.NoBlending
      })
    )
  const temporal = pass(resolve),
    lightMeter = pass(measure),
    glare = pass(bright),
    present = pass(finish, true)
  const projection = new THREE.Matrix4(),
    lastPose = new THREE.Matrix4(),
    size = new THREE.Vector2()
  let index = 0,
    previousScene: THREE.Scene | null = null,
    previousTime = 0
  let previousFog: THREE.Scene["fog"] = null
  return {
    reset() {
      if (previousScene) reflections(previousScene).hasFrame.value = false
      previousScene = null
      for (const rt of [source, ...frames, ...meters, bloom]) rt.dispose()
    },
    draw(scene: THREE.Scene, camera: THREE.PerspectiveCamera, reflect = true, antialias = true) {
      const now = performance.now() / 1000
      const elapsed = now - previousTime
      const { x: w, y: h } = renderer.getDrawingBufferSize(size)
      const changed = source.width !== w || source.height !== h
      const view = reflections(scene)
      camera.updateMatrixWorld()
      const valid = !changed && previousScene === scene && previousFog === scene.fog && canReuse(lastPose, camera.matrixWorld, elapsed)
      const next = index % 2,
        prior = 1 - next
      if (changed) {
        for (const rt of [source, ...frames]) rt.setSize(w, h)
        bloom.setSize(Math.max(1, Math.ceil(w / 4)), Math.max(1, Math.ceil(h / 4)))
        common.texel.value.set(1 / w, 1 / h)
      }
      view.lastFrame.value = historyUniforms.lastFrame.value = frames[prior].texture
      view.hasFrame.value = valid && reflect
      historyUniforms.hasFrame.value = valid && antialias
      historyUniforms.lastProjection.value.copy(view.lastProjection.value)
      projection.copy(camera.projectionMatrix)
      if (antialias) camera.projectionMatrix.elements[8] += (2 * sampleOffset(index, 2)) / w
      if (antialias) camera.projectionMatrix.elements[9] += (2 * sampleOffset(index, 3)) / h
      camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert()
      common.unproject.value.copy(camera.projectionMatrixInverse)
      common.viewToWorld.value.copy(camera.matrixWorld)
      try {
        renderer.setRenderTarget(source)
        renderer.clear()
        renderer.render(scene, camera)
        view.lastProjection.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
        renderer.setRenderTarget(frames[next])
        temporal.render(renderer)
        common.colour.value = frames[next].texture
        common.previousMeter.value = meters[prior].texture
        common.response.value = valid ? 1 - Math.exp(-elapsed * 2.7) : 1
        renderer.setRenderTarget(meters[next])
        lightMeter.render(renderer)
        renderer.setRenderTarget(bloom)
        glare.render(renderer)
        common.meter.value = meters[next].texture
        common.haze.value.copy(scene.fog?.color ?? new THREE.Color(0))
        renderer.setRenderTarget(null)
        present.render(renderer)
      } finally {
        renderer.setRenderTarget(null)
        camera.projectionMatrix.copy(projection)
        camera.projectionMatrixInverse.copy(projection).invert()
      }
      previousScene = scene
      previousFog = scene.fog
      previousTime = now
      lastPose.copy(camera.matrixWorld)
      index++
    }
  }
}
