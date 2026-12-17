import * as THREE from "three"
import { turbulence } from "./turbulence.ts"

// Back faces supply a ray even when the eye passes inside the volume.
// March in local space, including on a sloped or nonuniformly scaled box.
const vertexShader = /* glsl */ `
varying vec3 vEye, vExit;
varying vec3 vDepth;
void main(){
  vEye = (inverse(modelMatrix) * vec4(cameraPosition,1.)).xyz;
  vExit = position;
  vec4 view = modelViewMatrix * vec4(position,1.);
  vDepth = vec3(-view.z,projectionMatrix[2].z,projectionMatrix[3].z);
  gl_Position = projectionMatrix * view;
}`

const common = /* glsl */ `
uniform highp sampler3D field;
uniform float age, seed, blue, ash, ivory, steps, fade, extent, rise;
uniform vec4 floorPlane;
varying vec3 vEye, vExit;
varying vec3 vDepth;
vec4 noiseAt(vec3 p) { return texture(field, p + vec3(.13, .47, .83) * seed); }
float sq(vec3 p) { return dot(p,p); }

// Radiance in linear space. A hot filament keeps a white core under
// the game's tone mapping, with a much darker, saturated cooling edge.
vec3 emission(float t) {
  t = clamp(t,0.,1.4);
  vec3 edge = mix(vec3(1.,.049,.002), vec3(.028,.16,1.),blue);
  vec3 body = mix(vec3(1.,.34,.016), vec3(.055,.56,1.),blue);
  vec3 hot = mix(vec3(1.,.82,.38), vec3(.61,.95,1.),blue);
  return t*t * (2.3*edge + 4.*smoothstep(.38,.85,t)*body + 8.*smoothstep(.86,1.3,t)*hot);
}
`

// A rolling cap and off-axis lobes, sheared by a slowly circulating
// velocity field. Heat retreats between the lobes before the soot lifts.
const plume = /* glsl */ `
vec4 sampleMedium(vec3 p) {
  if (dot(vec4(p,1.),floorPlane) < 0.) return vec4(0.);
  float r = length(p);
  if (r > 1.) return vec4(0.);
  float t = age * (1. + .44 * ash);
  vec3 q = p;
  q.y -= .09 * (1. - 2.*dot(p.xz,p.xz)) * min(2., t);
  q.xz -= p.xz * (.32 * p.y + .05) * min(1., t);
  vec3 flow = q * .39 - vec3(.024,.185,.018) * t;
  vec4 eddy = noiseAt(flow);
  vec3 warp = eddy.bra - .5;
  q += warp * .57;
  vec3 st = flow + warp * .135;
  vec4 cell = noiseAt(st * 2.3 + vec3(.23,.05*t,.17));
  vec4 curl = noiseAt(st.zxy * 5.9 + cell.bra * .25 - vec3(0.,0.,.39*t));
  float detail = (cell.r - .5) * 1.65 + (curl.r - .5) * 1.15;
  float billows = .54 * (eddy.g - .5) + .19 * (cell.g - .5) + .11 * (curl.g - .5);
  float d = .35 - sq(q);
  d = max(d, .156 - sq(q - vec3(.47,.22,.08)));
  d = max(d, .195 - sq(q - vec3(-.46,.01,-.13)));
  d = max(d, .155 - sq(q - vec3(-.15,.49,.12)));
  d = max(d, .128 - sq(q - vec3(.05,-.18,.54)));
  d = max(d, .117 - sq(q - vec3(.19,.12,-.54)));
  float erosion = smoothstep(.5,3.8,t);
  float mass = d + billows + .23*detail + .25*(eddy.r-.5) - erosion * .25;
  float density = smoothstep(-.105,.18,mass) * (1. - smoothstep(.77,1.,r));
  if (density < .002) return vec4(0.);
  vec3 sun = vec3(-.034,.052,.025);
  vec4 shade = noiseAt(flow + sun);
  float light = clamp(.4 + .44*q.y - .25*q.x + .49*(eddy.g-shade.g)
      + .39 * (cell.g-.5) + .23 * detail - .42*mass, .03, 1.);
  vec3 soot = mix(vec3(.012,.009,.009),vec3(.245,.211,.185),light*light);
  soot = mix(soot, vec3(.125,.152,.19) * (light+.42), blue * .8);
  soot = mix(soot, vec3(.88,.81,.72) * (light+.53), ivory);
  float first = 1. - smoothstep(.015,.16,t);
  float heat = 1.06 - 1.16*t - .29*ash - .23*q.y - .51*r
      + detail*.84 + 1.59*(eddy.r-.5) + .62*(cell.g-.5) + .69*first;
  heat = max(0.,heat) * (1.-smoothstep(.49,1.33,t)) * (1.-ivory);
  float scatter = (1.-smoothstep(.02,.84,t)) * (1.-ivory) * (.33 + mass);
  vec3 glow = mix(vec3(.54,.075,.006), vec3(.01,.13,.69),blue) * scatter;
  vec3 colour = soot + glow + emission(heat);
  return vec4(colour, density * mix(9.,3.7,ivory));
}
`

// The floor layer expands outwards, throwing up a broken front of grit.
// After the front clears, pockets of flame curl up through the ash.
const ground = /* glsl */ `
vec4 sampleMedium(vec3 p) {
  p.xz *= extent;
  float h = (p.y+1.)*.5 * rise;
  p.y = 2.*h - 1.;
  float r = length(p.xz);
  if (r > 1.) return vec4(0.);
  if (h > 1. && r > .5) return vec4(0.);
  float wind = age * .19;
  vec3 uvw = p * vec3(1.13,.28,1.13);
  vec4 a = noiseAt(uvw * .57 - vec3(.015,wind,.0));
  vec4 b = noiseAt(uvw * 1.63 + a.bra * .23 - vec3(.05,wind * 3.,.0));
  float grit = (a.r - .5)*.51 + (a.g - .5)*.24 + (b.r-.5)*.34;
  float rim = .74 + grit*.54;
  float crest = 1. - smoothstep(.0,.32,abs(r-rim));
  float top = .18 + .24*crest + .27*min(age,1.) + grit*1.35;
  float dust = (1.-smoothstep(.21,1.42,age)) * (1.-smoothstep(.73,1.,r))
      * (.11 + .89*crest) * (1.-smoothstep(top-.32,top+.09,h));
  vec3 sand = mix(vec3(.124,.084,.052), vec3(.55,.45,.34),clamp(h+.27+grit,0.,1.));
  sand += mix(vec3(1.,.26,.04),vec3(.17,.48,1.),blue) * (1.-smoothstep(.06,.63,age));
  float strength = (1.-smoothstep(2.3,6.65,age)) * (1.-ash*.67);
  float fire = 0.;
  float smoke = 0.;
  vec3 colour = vec3(0.);
  if (r < .54 && strength > 0.) {
    vec3 base = vec3(p.x,0.,p.z) * 1.72;
    float fuel = noiseAt(base).r;
    vec3 w = vec3(p.x - .062*h, h*.25 - age*.60,p.z) * 1.53;
    vec4 g = noiseAt(w + .14*a.bra);
    vec4 tips = noiseAt(w*2.25 + .16*g.bra);
    float tongue = (g.r-.5) + (tips.r-.5)*.47 + .44*(g.g-.5);
    float shape = max(0.,1.-r*2.08) * (.2 + 1.32*fuel + grit);
    float temp = shape * strength - h + tongue * .68 - .085;
    fire = smoothstep(-.068,.17,temp) * smoothstep(.29,.82,age) * strength * (1.-smoothstep(.22,.51,r));
    vec2 lean = vec2(.037,-.021)*h + .13*(a.ba-.5);
    float strand = .35 - length(p.xz-lean) + grit*.9 + .17*tongue;
    smoke = .41 * smoothstep(.01,.37,strand) * (1.-smoothstep(.24,2.1,h)) * strength;
    smoke *= (1.-smoothstep(.32,.45,r)) * smoothstep(.34,.83,age);
    colour = emission(temp*1.18 + .16) * fire + vec3(.079,.067,.057)*smoke;
  }
  float mass = .41*dust + smoke + fire;
  vec3 rgb = (colour + .41*dust*sand) / max(mass,.0001);
  return vec4(rgb,mass*8.8*extent*(1.-smoothstep(.72,1.,h/rise)));
}
`

const integrate = /* glsl */ `
void main(){
  vec3 beam = vExit - vEye;
  float far = length(beam);
  vec3 dir = beam / far;
  vec3 entry = (-sign(dir) - vEye) / (dir + vec3(.000001));
  float start = max(max(entry.x,entry.y),max(entry.z,0.));
  float ds = (far-start) / steps;
  if (ds <= 0.) discard;
  // Interleaved spatial samples keep thin streams visible between steps.
  float jitter = fract(52.982 * fract(dot(gl_FragCoord.xy, vec2(.06711056,.00583715))));
  float ray = start + .5*ds;
  float front = far;
  float through = 1.;
  vec3 colour = vec3(0.);
  for (int i=0; i<36; i++) {
    if (float(i) >= steps || through < .012) break;
    float sampleAt = ray + .92*ds*(fract(float(i)*.618 + jitter)-.5);
    vec4 medium = sampleMedium(vEye + dir * sampleAt);
    float absorb = 1.-exp(-medium.a * ds * fade);
    if (absorb > .003) front = min(front,sampleAt);
    colour += through * absorb * medium.rgb;
    through *= 1.-absorb;
    ray += ds;
  }
  float alpha = 1.-through;
  if (alpha < .008) discard;
  // Test at the first occupied sample, never at the rear wall of the
  // bounding box. Keep real scene geometry and the floor in front.
  float z = max(.001,vDepth.x * front / far);
  gl_FragDepth = clamp(.5*(1.-vDepth.y + vDepth.z/z),0.,1.);
  gl_FragColor = vec4(colour/alpha, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`

export function volume(box: THREE.BoxGeometry, base: boolean) {
  const uniforms = {
    field: { value: turbulence() },
    extent: { value: 1 },
    rise: { value: 1 },
    age: { value: 0 },
    seed: { value: 0 },
    fade: { value: 1 },
    steps: { value: 20 },
    blue: { value: 0 },
    ash: { value: 0 },
    ivory: { value: 0 },
    floorPlane: { value: new THREE.Vector4(0, 0, 0, 1) }
  }
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader,
    fragmentShader: common + (base ? ground : plume) + integrate,
    side: THREE.BackSide,
    transparent: true,
    depthWrite: false
  })
  const mesh = new THREE.Mesh(box, material)
  mesh.visible = false
  mesh.name = base ? "blast:ground" : "blast:plume"
  mesh.renderOrder = base ? 3 : 2
  return { mesh, uniforms }
}
