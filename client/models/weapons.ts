/**
 * The armoury in three dimensions. Each weapon is built from primitives in metres, with
 * the origin at the right-hand grip and the barrel towards -z. The viewmodel uses
 * the group with the moving parts; avatars use a copy baked with vertex colours.
 */
import * as THREE from "three"
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js"
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js"
import type { WeaponId } from "../../shared/weapons.ts"
import { Baker, canvasTexture, rng, burlapTex, hideTex, copperTex, engravedTex, fricoTex, put, std, towerTex, woodTex } from "./kit.ts"
import { gjaline } from "./props.ts"

export interface WeaponModel {
  readonly root: THREE.Group
  /** Muzzle point (direct child of root). */
  readonly muzzle: THREE.Object3D
  /** Moving parts, each with its own pivot. */
  readonly parts: {
    readonly mag?: THREE.Object3D
    readonly slide?: THREE.Object3D
    readonly barrels?: THREE.Object3D
    readonly shells?: readonly THREE.Object3D[]
    readonly bolt?: THREE.Object3D
    readonly bell?: THREE.Object3D
    readonly frico?: THREE.Object3D
    readonly pouch?: THREE.Object3D
    /** The Mulin's barrel cluster, which spins around z. */
    readonly spinner?: THREE.Object3D
    /** The Cjanon des Gjalinis' loading lid, hinged towards the shooter: it opens around x. */
    readonly lid?: THREE.Object3D
    /** The Motosee's chain, which runs along its bar. */
    readonly chain?: THREE.Object3D
  }
  /** Where the left hand goes (weapon space), null for one-handed weapons. */
  readonly left: THREE.Vector3 | null
  /** Height of the line of sight above the grip. */
  readonly sightH: number
}

// shared materials (cached in the kit)
const M = {
  wood: () => std("w-wood", { color: 0x804529, map: woodTex(), roughness: 0.7 }),
  darkWood: () => std("w-dwood", { color: 0x482c20, map: woodTex(), roughness: 0.7 }),
  beech: () => std("w-beech", { color: 0xc9a26b, map: woodTex(), roughness: 0.8 }),
  engraved: () => std("w-engr", { color: 0x8b5530, map: engravedTex(), roughness: 0.6 }),
  steel: () => std("w-steel", { color: 0x575553, metalness: 0.56, roughness: 0.42 }),
  darkSteel: () => std("w-dsteel", { color: 0x333236, metalness: 0.3, roughness: 0.5 }),
  silver: () => std("w-silver", { color: 0xa8a8a2, map: engravedTex(), metalness: 0.5, roughness: 0.35 }),
  brass: () => std("w-brass", { color: 0xbb8544, metalness: 0.5, roughness: 0.35 }),
  gold: () => std("w-gold", { color: 0xcf9752, metalness: 0.6, roughness: 0.25, emissive: 0x3a2800 }),
  copper: () => std("w-copper", { color: 0xad633d, map: copperTex(), metalness: 0.45, roughness: 0.38 }),
  copperPot: () => std("w-cpot", { color: 0xad633d, map: copperTex(), metalness: 0.45, roughness: 0.38, side: THREE.DoubleSide }),
  darkCopper: () => std("w-dcopper", { color: 0x7a3c1e, metalness: 0.4, roughness: 0.4 }),
  leather: () => std("w-leather", { color: 0x5b3727, map: hideTex(), roughness: 0.72 }),
  burlap: () => std("w-burlap", { color: 0xa88f5f, map: burlapTex(), roughness: 1 }),
  polenta: () => std("w-polenta", { color: 0xf2c54a, roughness: 0.95, emissive: 0x2a1a00 }),
  frico: () => std("w-frico", { color: 0xf0b850, map: fricoTex(), roughness: 0.7, emissive: 0x3a1800 }),
  stone: () => std("w-stone", { color: 0xe6dccb, map: towerTex(), roughness: 0.9 }),
  plainStone: () => std("w-pstone", { color: 0xd8cfbf, roughness: 0.9 }),
  roof: () => std("w-roof", { color: 0xa8482f, roughness: 0.8 }),
  glass: () => std("w-glass", { color: 0x9fd0ff, emissive: 0x1a3a5a, metalness: 0.3, roughness: 0.08 }),
  black: () => std("w-black", { color: 0x0b0b0c, roughness: 1 }),
  shell: () => std("w-shell", { color: 0xb02a2a, roughness: 0.6 }),
  cinnamon: () => std("w-cinn", { color: 0x7a3f1d, roughness: 0.9 }),
  rope: () => std("w-rope", { color: 0xb59a6a, roughness: 1 }),
  orange: () => std("w-orange", { color: 0xa33721, roughness: 0.5 })
}

const B = (w: number, h: number, d: number) => new RoundedBoxGeometry(w, h, d, 1, Math.min(0.004, w * 0.18, h * 0.18, d * 0.18))
const C = (rt: number, rb: number, h: number, s = 18) => new THREE.CylinderGeometry(rt, rb, h, s)

/** Cylinder lying along z ("top" radius towards +z). */
const Z = (parent: THREE.Object3D, rt: number, rb: number, h: number, mat: THREE.Material, x: number, y: number, z: number, s = 18) =>
  put(parent, C(rt, rb, h, s), mat, x, y, z, Math.PI / 2)
const T = (r: number, tube: number, arc = Math.PI * 2, seg = 24) => new THREE.TorusGeometry(r, tube, 6, seg, arc)

function group(parent: THREE.Object3D, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  const g = new THREE.Group()
  g.position.set(x, y, z)
  g.rotation.set(rx, ry, rz)
  parent.add(g)
  return g
}

function marker(root: THREE.Object3D, x: number, y: number, z: number) {
  const o = new THREE.Object3D()
  o.position.set(x, y, z)
  root.add(o)
  return o
}

/** Arched trigger guard under the receiver. */
function guard(root: THREE.Object3D, y: number, z: number, r = 0.018) {
  put(root, T(r, 0.003, Math.PI, 10), M.steel(), 0, y, z, 0, Math.PI / 2, Math.PI)
  put(root, B(0.004, 0.016, 0.004), M.steel(), 0, y + 0.004, z + 0.004, 0.3)
}

function pistolGrip(root: THREE.Object3D, mat: THREE.Material, rake: number) {
  const g = group(root, 0, 0, 0, -rake)
  put(g, B(0.03, 0.09, 0.04), mat, 0, -0.02, 0)
  return g
}

// --- the weapons ----------------------------------------------------------------------
function mescul(): WeaponModel {
  const root = new THREE.Group()
  Z(root, 0.016, 0.014, 0.95, M.beech(), 0, 0, -0.32, 10)
  put(root, B(0.05, 0.016, 0.2), M.beech(), 0, 0, -0.74)
  Z(root, 0.019, 0.019, 0.14, M.leather(), 0, 0, 0, 10)
  put(root, T(0.022, 0.003, Math.PI * 2, 12), M.rope(), 0, 0, 0.19, 0, Math.PI / 2)
  for (const z of [-0.5, -0.54, -0.6]) put(root, T(0.0158, 0.0022, Math.PI * 2, 12), M.darkWood(), 0, 0, z)
  // polenta still stuck to it (grandma never washes it)
  const lumps: [number, number, number, number][] = [
    [0.014, 0.012, -0.72, 0.022],
    [-0.02, -0.01, -0.78, 0.018],
    [0.01, -0.012, -0.66, 0.016],
    [0.0, 0.014, -0.81, 0.013],
    [-0.012, 0.012, -0.69, 0.012],
    [0.018, -0.006, -0.6, 0.009]
  ]
  for (const [x, y, z, r] of lumps) put(root, new THREE.IcosahedronGeometry(r, 0), M.polenta(), x, y, z, x * 40, z * 20, y * 30).scale.set(1.2, 0.75, 1)
  const muzzle = marker(root, 0, 0, -0.84)
  return { root, muzzle, parts: {}, left: new THREE.Vector3(0, 0, -0.24), sightH: 0 }
}

function mandi(): WeaponModel {
  const root = new THREE.Group()
  const grip = group(root, 0, 0, 0, -0.28)
  put(grip, B(0.026, 0.1, 0.04), M.steel(), 0, -0.02, 0)
  put(grip, B(0.034, 0.088, 0.034), M.darkWood(), 0, -0.022, 0.002)
  put(grip, C(0.005, 0.005, 0.036, 8), M.brass(), 0, -0.02, 0.002, 0, 0, Math.PI / 2)
  put(grip, B(0.036, 0.008, 0.044), M.brass(), 0, -0.068, 0.002)
  const mag = group(grip, 0, -0.072, 0.002)
  put(mag, B(0.022, 0.085, 0.03), M.darkSteel(), 0, 0.044, 0)
  put(mag, B(0.03, 0.008, 0.038), M.brass(), 0, -0.004, 0)
  put(root, B(0.03, 0.03, 0.16), M.steel(), 0, 0.045, -0.055)
  const slide = group(root, 0, 0.075, -0.06)
  put(slide, B(0.028, 0.028, 0.19), M.steel(), 0, 0, 0)
  for (let i = 0; i < 4; i++) put(slide, B(0.03, 0.02, 0.003), M.darkSteel(), 0, 0, 0.065 + i * 0.008)
  put(slide, B(0.004, 0.008, 0.01), M.brass(), 0, 0.018, -0.088)
  put(slide, B(0.014, 0.006, 0.006), M.darkSteel(), 0, 0.016, 0.088)
  Z(root, 0.009, 0.009, 0.03, M.darkSteel(), 0, 0.075, -0.165)
  put(root, T(0.0125, 0.003, Math.PI * 2, 14), M.brass(), 0, 0.075, -0.152)
  guard(root, 0.022, -0.035)
  put(root, B(0.008, 0.02, 0.01), M.steel(), 0, 0.09, 0.04, -0.4)
  const muzzle = marker(root, 0, 0.075, -0.185)
  return { root, muzzle, parts: { mag, slide }, left: null, sightH: 0.097 }
}

/** Oxidised iron shared by the low-detail silhouette and the close-up artwork. */
export function patinatedIron() {
  const patina=canvasTexture("iron-cramar",512,512,(g,w,h)=>{
    const random=rng(495)
    const sheet=g.createImageData(w,h)
    for(let i=0;i<w*h;i++){
      const x=i%w,y=Math.floor(i/w)
      const pits=random()<.024 ? -86*random() : 0
      const value=183+pits+54*random()+14*Math.cos(y*2.7)+9*Math.sin(x*.035+Math.cos(y*.11)*2)
      sheet.data.set([value,value,value,255],i*4)
    }
    g.putImageData(sheet,0,0)
    for(let i=0;i<960;i++){
      const x=random()*w,y=random()*h
      const r=random()*24+3
      if(i%5===0){
        const bloom=g.createRadialGradient(x,y,0,x,y,r)
        bloom.addColorStop(0,i%3?"#47251a5c":"#11182247")
        bloom.addColorStop(1,"#61301100")
        g.fillStyle=bloom
        g.fillRect(x-r,y-r,2*r,2*r)
      }
      g.strokeStyle=i%3?"#ffffffa6":"#18130f92"
      g.lineWidth=.2+random()*.72
      g.beginPath()
      g.moveTo(x,y)
      g.lineTo(x+r,y+(random()-.5)*(i%4?4:24))
      g.stroke()
    }
  })
  patina.repeat.set(3.5, 3.5)
  return patina
}

/** Cumò and the brief loading silhouette share the keepsake's profile and animation anchors. */
function cramar(): WeaponModel {
  const root = new THREE.Group()
  const iron=std("pewter",{color:0x626568,roughness:.48,metalness:.71,map:patinatedIron()})
  const coal=std("charcoal",{color:0x282728,roughness:.54,metalness:.52})
  const hide=std("hide-band",{color:0x4f3026,map:hideTex(),roughness:.67})
  const wood=std("cramar-walnut",{color:0x713925,map:woodTex(),roughness:.56})
  const profile=(points:[number,number][],w:number,m:THREE.Material)=>{
    const outline=new THREE.Shape(points.map(([u,v])=>new THREE.Vector2(u,v)))
    const g=new THREE.ExtrudeGeometry(outline,{depth:w,bevelSegments:2,bevelSize:.003,bevelThickness:.003})
    put(root,g.translate(0,0,-w/2).rotateY(Math.PI/2),m)
  }
  profile([[-.288,-.031],[-.284,.046],[-.26,.051],[-.134,.064],[-.07,.049],[.308,.042],[.319,.016],[.3,.011],[.302,-.047],[.27,-.052],[.258,.006],[.02,.011],[-.004,-.05],[-.041,-.06],[-.054,-.057],[-.03,.007],[-.089,.018],[-.166,-.007]],.035,wood)
  profile([[-.062,.037],[-.066,.062],[-.048,.077],[.165,.077],[.2,.067],[.205,.038]],.041,iron)
  put(root,B(.034,.009,.222),coal,0,.079,-.067)
  for(const s of [-1,1]){
    put(root,B(.002,.013,.149),coal,s*.024,.058,-.068)
    put(root,B(.005,.016,.034),iron,s*.013,.089,.02)
    for(const z of [-.135,-.012,.045])put(root,C(.004,.004,.004,8),M.silver(),s*.025,.058,z,0,0,Math.PI/2)
  }
  for(const z of [.208,.225,.242])put(root,B(.044,.088,.016),hide,0,.017,z,.19)
  Z(root,.017,.013,.31,iron,0,.06,-.33)
  for(let i=0;i<6;i++)Z(root,.02,.02,.013,hide,0,.06,-.229-i*.0134)
  for(const z of [-.208,-.315,-.46])Z(root,.021,.021,.011,coal,0,.06,z)
  put(root,B(.008,.025,.02),iron,0,.079,-.442)
  const mag=group(root,0,0,-.13)
  put(mag,C(.064,.064,.05,30),iron,0,-.04,0,0,0,Math.PI/2)
  for(const s of [-1,1]){
    put(mag,C(.046,.046,.006,24),coal,s*.024,-.04,0,0,0,Math.PI/2)
    put(mag,T(.058,.0023),M.silver(),s*.025,-.04,0,0,Math.PI/2)
    for(let i=0;i<8;i++)put(mag,B(.001,.075,.002),M.engraved(),s*.027,-.04,0,i*Math.PI/8)
  }
  const bolt=group(root,0,.092,-.02)
  put(bolt,C(.007,.005,.021,12),iron)
  const pouch=group(root,0,.032,-.21)
  put(pouch,C(.0015,.0015,.071,5),hide,0,-.035,0)
  put(pouch,new THREE.SphereGeometry(.027,12,10),M.burlap(),0,-.104,0).scale.set(.8,1.22,1)
  put(pouch,T(.012,.002),hide,0,-.075,0,Math.PI/2)
  return {root,muzzle:marker(root,0,.06,-.485),parts:{mag,bolt,pouch},left:new THREE.Vector3(0,-.012,-.28),sightH:.096}
}

function doplete(): WeaponModel {
  const root = new THREE.Group()
  put(root, B(0.032, 0.045, 0.12), M.engraved(), 0, 0, 0.05, 0.15)
  put(root, B(0.04, 0.1, 0.22), M.engraved(), 0, -0.03, 0.2, 0.18)
  put(root, B(0.042, 0.105, 0.012), M.darkWood(), 0, -0.052, 0.312, 0.18)
  // the plevan's little brass cross, on both sides of the stock
  for (const s of [1, -1]) {
    put(root, B(0.002, 0.04, 0.008), M.gold(), s * 0.021, -0.025, 0.2, 0.18)
    put(root, B(0.002, 0.008, 0.028), M.gold(), s * 0.021, -0.014, 0.198, 0.18)
  }
  put(root, B(0.05, 0.045, 0.08), M.silver(), 0, 0.045, -0.04)
  for (const s of [1, -1]) put(root, B(0.006, 0.022, 0.012), M.steel(), s * 0.012, 0.075, -0.004, -0.5)
  guard(root, 0.018, -0.02, 0.02)
  put(root, B(0.004, 0.016, 0.004), M.steel(), 0, 0.026, -0.03, 0.3)
  const barrels = group(root, 0, 0.035, -0.08)
  const shells: THREE.Object3D[] = []
  for (const s of [1, -1]) {
    Z(barrels, 0.012, 0.012, 0.6, M.steel(), s * 0.0125, 0.012, -0.26, 14)
    Z(barrels, 0.009, 0.009, 0.002, M.black(), s * 0.0125, 0.012, -0.561, 10)
    const sh = group(barrels, s * 0.0125, 0.012, 0.0)
    Z(sh, 0.0095, 0.0095, 0.06, M.shell(), 0, 0, -0.025, 10)
    Z(sh, 0.0105, 0.0105, 0.012, M.brass(), 0, 0, 0.004, 10)
    sh.visible = false
    shells.push(sh)
  }
  put(barrels, B(0.008, 0.006, 0.6), M.darkSteel(), 0, 0.026, -0.26)
  put(barrels, new THREE.SphereGeometry(0.003, 6, 4), M.brass(), 0, 0.031, -0.555)
  put(barrels, B(0.04, 0.03, 0.2), M.engraved(), 0, -0.008, -0.15)
  const muzzle = marker(root, 0, 0.047, -0.645)
  return { root, muzzle, parts: { barrels, shells }, left: new THREE.Vector3(0, 0.005, -0.25), sightH: 0.066 }
}

function cjampanili(): WeaponModel {
  const root = new THREE.Group()
  pistolGrip(root, M.darkWood(), 0.3)
  put(root, B(0.04, 0.06, 0.3), M.darkWood(), 0, 0.035, 0.17, 0.06)
  put(root, B(0.035, 0.025, 0.14), M.darkWood(), 0, 0.075, 0.17)
  put(root, B(0.044, 0.085, 0.015), M.black(), 0, 0.024, 0.325, 0.06)
  Z(root, 0.018, 0.018, 0.22, M.steel(), 0, 0.06, -0.05, 16)
  const bolt = group(root, 0, 0.06, 0.03)
  Z(bolt, 0.012, 0.012, 0.06, M.darkSteel(), 0, 0, 0)
  put(bolt, C(0.004, 0.004, 0.05, 6), M.steel(), 0.028, -0.006, 0.02, 0, 0, Math.PI / 2 + 0.25)
  put(bolt, new THREE.SphereGeometry(0.009, 8, 6), M.darkSteel(), 0.052, -0.013, 0.02)
  Z(root, 0.009, 0.011, 0.72, M.darkSteel(), 0, 0.06, -0.52, 12)
  Z(root, 0.015, 0.015, 0.04, M.steel(), 0, 0.06, -0.9)
  for (const z of [-0.89, -0.905]) put(root, B(0.032, 0.004, 0.006), M.black(), 0, 0.06, z)
  put(root, B(0.042, 0.04, 0.36), M.darkWood(), 0, 0.035, -0.3)
  guard(root, 0.025, -0.03)
  // scope
  for (const z of [0.0, -0.16]) {
    put(root, B(0.012, 0.025, 0.012), M.darkSteel(), 0, 0.09, z)
    put(root, T(0.02, 0.004, Math.PI * 2, 14), M.darkSteel(), 0, 0.125, z)
  }
  Z(root, 0.018, 0.018, 0.26, M.darkSteel(), 0, 0.125, -0.08, 16)
  Z(root, 0.019, 0.028, 0.07, M.darkSteel(), 0, 0.125, -0.245, 16)
  Z(root, 0.024, 0.024, 0.002, M.glass(), 0, 0.125, -0.281, 16)
  Z(root, 0.022, 0.019, 0.05, M.darkSteel(), 0, 0.125, 0.07, 16)
  Z(root, 0.019, 0.019, 0.002, M.glass(), 0, 0.125, 0.096, 14)
  // the miniature bell tower, rebuilt stone by stone
  const tw = group(root, 0, 0.0085, -0.021)
  put(tw, B(0.032, 0.008, 0.032), M.plainStone(), 0, 0.146, 0)
  put(tw, B(0.026, 0.06, 0.026), M.stone(), 0, 0.18, 0)
  put(tw, B(0.032, 0.004, 0.032), M.plainStone(), 0, 0.211, 0)
  for (const [x, z] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) put(tw, B(0.005, 0.018, 0.005), M.plainStone(), x * 0.011, 0.222, z * 0.011)
  const bell = group(root, 0, 0.236, -0.021)
  put(bell, C(0.002, 0.0065, 0.011, 14), M.brass(), 0, -0.0055, 0)
  put(bell, new THREE.SphereGeometry(0.0015, 8, 6), M.gold(), 0, -0.011, 0)
  put(tw, B(0.032, 0.004, 0.032), M.plainStone(), 0, 0.233, 0)
  put(tw, new THREE.ConeGeometry(0.024, 0.04, 4), M.roof(), 0, 0.255, 0, 0, Math.PI / 4)
  put(tw, new THREE.SphereGeometry(0.003, 6, 4), M.gold(), 0, 0.277, 0)
  put(tw, B(0.0018, 0.013, 0.0018), M.gold(), 0, 0.284, 0)
  put(tw, B(0.008, 0.0018, 0.0018), M.gold(), 0, 0.286, 0)
  const muzzle = marker(root, 0, 0.06, -0.925)
  return { root, muzzle, parts: { bolt, bell }, left: new THREE.Vector3(0, 0.012, -0.3), sightH: 0.125 }
}

function lanciafrico(): WeaponModel {
  const root = new THREE.Group()
  const y = 0.1
  Z(root, 0.05, 0.05, 0.5, M.copper(), 0, y, -0.07, 20)
  Z(root, 0.052, 0.052, 0.01, M.darkCopper(), 0, y, 0.18, 20)
  for (const z of [0.15, -0.05, -0.25]) put(root, T(0.051, 0.005, Math.PI * 2, 20), M.darkCopper(), 0, y, z)
  for (let z = 0.13; z > -0.3; z -= 0.04) put(root, new THREE.SphereGeometry(0.004, 5, 4), M.darkCopper(), 0, y + 0.05, z)
  // the cjaldîr: the copper pot becomes the launcher's mouth
  const prof = [
    [0.05, 0],
    [0.075, 0.02],
    [0.094, 0.06],
    [0.098, 0.1],
    [0.088, 0.14],
    [0.092, 0.15]
  ].map(([r, h]) => new THREE.Vector2(r, h))
  put(root, new THREE.LatheGeometry(prof, 22), M.copperPot(), 0, y, -0.32, -Math.PI / 2)
  put(root, T(0.092, 0.007, Math.PI * 2, 24), M.darkCopper(), 0, y, -0.47)
  put(root, T(0.104, 0.004, Math.PI, 20), M.darkSteel(), 0, y, -0.4)
  for (const s of [1, -1]) put(root, B(0.012, 0.02, 0.02), M.darkCopper(), s * 0.098, y, -0.4)
  const frico = group(root, 0, y, -0.43)
  put(frico, C(0.075, 0.075, 0.022, 24), M.frico(), 0, 0, 0, Math.PI / 2)
  put(frico, T(0.072, 0.008, Math.PI * 2, 24), M.frico(), 0, 0, 0)
  pistolGrip(root, M.wood(), 0.2)
  put(root, B(0.02, 0.04, 0.05), M.darkSteel(), 0, 0.045, 0)
  guard(root, 0.02, -0.03)
  put(root, C(0.014, 0.014, 0.09, 10), M.wood(), 0, 0.01, -0.2)
  put(root, C(0.016, 0.016, 0.01, 10), M.brass(), 0, -0.035, -0.2)
  put(root, B(0.07, 0.08, 0.03), M.leather(), 0, y, 0.2)
  for (const s of [1, -1]) put(root, B(0.004, 0.03, 0.004), M.brass(), s * 0.012, y + 0.065, 0.08)
  put(root, B(0.004, 0.022, 0.004), M.brass(), 0, y + 0.062, -0.28)
  // the wooden spoon tied to the side, just in case
  put(root, B(0.006, 0.004, 0.12), M.beech(), 0.056, y, -0.04)
  put(root, new THREE.SphereGeometry(0.015, 8, 6), M.beech(), 0.056, y, -0.11).scale.set(1, 0.4, 1.3)
  put(root, T(0.054, 0.0025, Math.PI * 2, 20), M.rope(), 0, y, -0.03)
  const muzzle = marker(root, 0, y, -0.48)
  return { root, muzzle, parts: { frico }, left: new THREE.Vector3(0, 0.0, -0.2), sightH: 0.165 }
}

/** The panel's width and height (m). */
const PANEL_SIZE = { w: 1, h: 1 } as const

/**
 * The casot's panel, torn off its wall: four weathered planks on two battens and a brace, the nails
 * still in, splinters where it gave. Held by its right edge (the grip is the origin), the left
 * hand on the far edge, its face towards -z: a board carried in front like a shield.
 */
function panel(): WeaponModel {
  const root = new THREE.Group()
  const { w, h } = PANEL_SIZE
  const x0 = 0.08 - w
  const n = 4
  const pw = w / n
  const y0 = -0.55
  for (let i = 0; i < n; i++) {
    // the planks are not all as long: they broke off the sill and lintel where they would
    const cut = [0.02, 0.06, 0.0, 0.04][i]
    put(root, B(pw - 0.012, h - cut, 0.028), i % 2 ? M.darkWood() : M.wood(), x0 + pw * (i + 0.5), y0 + (h - cut) / 2 + (i % 2) * cut, 0)
  }
  // battens and brace behind, towards whoever holds it
  for (const y of [0.25, -0.33]) put(root, B(w - 0.06, 0.08, 0.026), M.darkWood(), x0 + w / 2, y, 0.027)
  put(root, B(0.07, Math.hypot(w - 0.16, 0.5), 0.024), M.darkWood(), x0 + w / 2, -0.04, 0.03, 0, 0, Math.atan2(w - 0.16, 0.5))
  // the nails through the planks into the battens
  for (const y of [0.25, -0.33]) for (const x of [0.12, 0.62]) put(root, C(0.007, 0.007, 0.01, 6), M.darkSteel(), x0 + x + (y > 0 ? 0 : 0.25), y, -0.018, Math.PI / 2)
  // splinters where it was torn from the wall
  for (const [x, a] of [[0.2, 0.3], [0.55, -0.25], [0.8, 0.15]] as const) put(root, B(0.02, 0.07, 0.008), M.beech(), x0 + x, y0 - 0.02, 0, 0, 0, a)
  // a strap of rope to hold it by
  put(root, T(0.045, 0.008, Math.PI, 10), M.rope(), 0.02, 0, 0.05, 0, Math.PI / 2, 0)
  const muzzle = marker(root, x0 + w / 2, 0, -0.04)
  return { root, muzzle, parts: {}, left: new THREE.Vector3(x0 + 0.08, -0.05, 0.05), sightH: 0.1 }
}

/** The Mulin: six barrels around an axis, behind them the mill's millstone and the crank. */
function mulin(): WeaponModel {
  const root = new THREE.Group()
  const y = 0.07
  // the millstone: a grooved stone disc, the heart that makes everything turn
  put(root, C(0.085, 0.085, 0.06, 20), M.plainStone(), 0, y, 0.05, Math.PI / 2)
  for (let i = 0; i < 8; i++) put(root, B(0.004, 0.08, 0.062), M.stone(), 0, y, 0.05, 0, 0, (i / 8) * Math.PI)
  put(root, T(0.086, 0.006, Math.PI * 2, 24), M.darkSteel(), 0, y, 0.02)
  put(root, T(0.086, 0.006, Math.PI * 2, 24), M.darkSteel(), 0, y, 0.08)
  // the barrel cluster
  const spinner = group(root, 0, y, -0.1)
  Z(spinner, 0.022, 0.022, 0.06, M.darkSteel(), 0, 0, 0.1, 10)
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2
    Z(spinner, 0.011, 0.011, 0.55, M.steel(), Math.cos(a) * 0.034, Math.sin(a) * 0.034, -0.17, 8)
  }
  for (const z of [0.03, -0.2, -0.42]) put(spinner, C(0.05, 0.05, 0.014, 14), M.brass(), 0, 0, z, Math.PI / 2)
  Z(spinner, 0.008, 0.008, 0.6, M.darkSteel(), 0, 0, -0.17, 6)
  // wooden box underneath, with the ammo belt
  put(root, B(0.07, 0.06, 0.2), M.wood(), 0, y - 0.075, 0.0)
  const mag = group(root, 0.06, y - 0.07, 0.0)
  put(mag, B(0.05, 0.08, 0.12), M.darkWood(), 0, 0, 0)
  for (let i = 0; i < 5; i++) put(mag, C(0.006, 0.006, 0.03, 6), M.brass(), -0.03, 0.03 - i * 0.012, -0.02, 0, 0, Math.PI / 2)
  // mill crank on the side, and grips
  put(root, B(0.06, 0.008, 0.008), M.darkSteel(), 0.09, y, 0.05)
  put(root, C(0.008, 0.008, 0.04, 8), M.beech(), 0.12, y - 0.02, 0.05)
  pistolGrip(root, M.wood(), 0.15)
  guard(root, 0.02, -0.03)
  put(root, C(0.016, 0.014, 0.1, 10), M.beech(), 0, y - 0.09, -0.26)
  put(root, B(0.1, 0.012, 0.012), M.darkSteel(), 0, y + 0.1, 0.05)
  put(root, B(0.004, 0.02, 0.004), M.brass(), 0, y + 0.115, -0.05)
  const muzzle = marker(root, 0, y, -0.545)
  return { root, muzzle, parts: { spinner, mag }, left: new THREE.Vector3(0, y - 0.13, -0.26), sightH: 0.18 }
}

/**
 * The Cassele dal Miedi: the vineyard sulphate sprayer turned field hospital. A
 * copper tank with a cross, the hand pump and the lance with its nozzle.
 */
function miedi(): WeaponModel {
  const root = new THREE.Group()
  const y = 0.06
  // tank
  put(root, C(0.06, 0.06, 0.2, 18), M.copper(), 0, y + 0.02, 0.06, Math.PI / 2)
  for (const z of [-0.04, 0.16]) put(root, new THREE.SphereGeometry(0.06, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), M.copper(), 0, y + 0.02, z, z < 0 ? -Math.PI / 2 : Math.PI / 2)
  put(root, T(0.061, 0.004, Math.PI * 2, 20), M.darkCopper(), 0, y + 0.02, 0.02)
  put(root, T(0.061, 0.004, Math.PI * 2, 20), M.darkCopper(), 0, y + 0.02, 0.12)
  // red cross on the side, painted on a white panel
  for (const s of [1, -1]) {
    put(root, B(0.002, 0.05, 0.05), M.plainStone(), s * 0.061, y + 0.02, 0.07)
    put(root, B(0.003, 0.036, 0.01), M.shell(), s * 0.062, y + 0.02, 0.07)
    put(root, B(0.003, 0.01, 0.036), M.shell(), s * 0.062, y + 0.02, 0.07)
  }
  // the pump: a cylinder on top with a handle that goes up and down
  const pouch = group(root, 0, y + 0.09, 0.06)
  Z(pouch, 0.004, 0.004, 0.12, M.darkSteel(), 0, 0.02, 0, 6)
  put(pouch, B(0.06, 0.01, 0.01), M.beech(), 0, 0.02, 0.07)
  put(root, C(0.014, 0.014, 0.05, 10), M.brass(), 0, y + 0.08, 0.06)
  // the lance with its nozzle and a little bunch of chamomile tied on
  Z(root, 0.007, 0.007, 0.36, M.brass(), 0, y - 0.01, -0.22, 8)
  Z(root, 0.012, 0.006, 0.04, M.darkCopper(), 0, y - 0.01, -0.42, 10)
  put(root, T(0.012, 0.004, Math.PI * 2, 10), M.rope(), 0, y - 0.01, -0.3)
  for (let i = 0; i < 4; i++) {
    const a = i * 1.6
    put(root, new THREE.SphereGeometry(0.008, 6, 4), M.polenta(), Math.cos(a) * 0.016, y + 0.008 + Math.sin(a) * 0.006, -0.3)
    put(root, C(0.011, 0.011, 0.002, 8), M.plainStone(), Math.cos(a) * 0.016, y + 0.008 + Math.sin(a) * 0.006, -0.302, Math.PI / 2)
  }
  // grip and leather strap
  pistolGrip(root, M.wood(), 0.2)
  guard(root, 0.02, -0.03)
  put(root, B(0.02, 0.03, 0.06), M.leather(), 0, y - 0.035, 0.06)
  put(root, T(0.064, 0.004, Math.PI, 16), M.leather(), 0, y + 0.02, 0.17, 0, 0, Math.PI / 2)
  const muzzle = marker(root, 0, y - 0.01, -0.44)
  return { root, muzzle, parts: { pouch }, left: new THREE.Vector3(0, y - 0.03, -0.18), sightH: 0.12 }
}

/**
 * The Cjanon des Gjalinis: a brass tube strapped to the forearm,
 * the loading chamber with its lid and, in the mouth, the next hen peeking out.
 */
function gjalinis(): WeaponModel {
  const root = new THREE.Group()
  const y = 0.075
  // the tube: from the forearm (z+) to the flared mouth
  Z(root, 0.062, 0.062, 0.62, M.brass(), 0, y, -0.05, 22)
  Z(root, 0.064, 0.078, 0.07, M.brass(), 0, y, -0.39, 22)
  put(root, T(0.078, 0.008, Math.PI * 2, 24), M.darkCopper(), 0, y, -0.425)
  for (const z of [-0.28, -0.12, 0.04]) put(root, T(0.063, 0.005, Math.PI * 2, 22), M.darkCopper(), 0, y, z)
  // loading chamber, dark inside, with the lid and its pressure knob on a hinge towards the shooter
  put(root, C(0.034, 0.034, 0.04, 14), M.copper(), 0, y + 0.07, -0.12)
  put(root, C(0.029, 0.029, 0.002, 14), M.black(), 0, y + 0.0905, -0.12)
  const lid = group(root, 0, 0.1655, -0.0795)
  put(lid, C(0.037, 0.037, 0.01, 14), M.darkCopper(), 0, y + 0.092 - 0.1655, -0.12 + 0.0795)
  put(lid, C(0.008, 0.008, 0.02, 8), M.black(), 0.02, y + 0.1 - 0.1655, -0.12 + 0.0795)
  put(root, C(0.022, 0.022, 0.008, 14), M.plainStone(), -0.065, y + 0.02, -0.06, 0, 0, Math.PI / 2)
  put(root, B(0.002, 0.016, 0.002), M.shell(), -0.07, y + 0.025, -0.06, 0, 0, -0.6)
  // leather straps around the arm and the handle underneath, for the hand
  for (const z of [0.12, 0.24]) put(root, T(0.068, 0.012, Math.PI * 2, 18), M.leather(), 0, y, z)
  put(root, B(0.02, 0.07, 0.03), M.darkSteel(), 0, y - 0.07, -0.02)
  put(root, C(0.014, 0.014, 0.08, 10), M.wood(), 0, y - 0.11, -0.02)
  guard(root, 0.0, -0.05)
  // a feather left stuck in it, as a keepsake
  put(root, B(0.004, 0.05, 0.016), M.plainStone(), 0.05, y + 0.06, -0.38, 0.3, 0, -0.5)
  // the hen ready in the mouth, looking ahead
  const frico = group(root, 0, y + 0.01, -0.36)
  const { g: hen, wings } = gjaline()
  // inside the tube the wings stay folded
  for (const w of wings) w.visible = false
  hen.scale.setScalar(0.42)
  hen.rotation.y = Math.PI
  frico.add(hen)
  const muzzle = marker(root, 0, y, -0.45)
  return { root, muzzle, parts: { frico, lid }, left: null, sightH: 0.17 }
}

/** The Motosee's bar: from behind the clutch cover to the nose, and the chain's pitch along it. */
const SAW = { x: 0.035, y: 0.025, z0: -0.27, z1: -0.7, h: 0.064, pitch: 0.024 }
/** How far the Motosee's chain runs before it looks the same again: a cutter every other link. */
export const CHAIN_PERIOD = SAW.pitch * 2

/**
 * The Motosee, a chainsaw borrowed from a woodshed in Cjargne: the orange engine housing with its
 * cooling fins and pull cord, the black wrap handle over the top for the left hand and the
 * chain brake in front of it, the rear handle under the right hand, and the bar forward with
 * the chain around it. A few wood chips are still caught in it. The origin is the rear grip.
 * The chain's teeth are a part of their own (`chain`): they run along the bar while it cuts.
 */
function motosee(): WeaponModel {
  const root = new THREE.Group()
  const orange = M.orange()
  // the rear handle under the right hand, the throttle and the loop up to the engine
  put(root, B(0.032, 0.036, 0.13), M.black(), 0, 0, 0.0)
  put(root, B(0.012, 0.02, 0.03), M.darkSteel(), 0, -0.024, -0.02)
  put(root, B(0.03, 0.026, 0.1), M.black(), 0, 0.11, 0.02)
  put(root, B(0.03, 0.12, 0.024), M.black(), 0, 0.055, 0.075)
  // the engine housing: crankcase, cylinder cover with its fins, the fuel tank under the rear
  put(root, B(0.12, 0.12, 0.2), orange, 0, 0.05, -0.16)
  put(root, B(0.1, 0.05, 0.14), orange, 0, 0.13, -0.15)
  put(root, mergeGeometries(Array.from({ length: 5 }, (_, i) => B(0.104, 0.006, 0.12).translate(0, 0.112 + i * 0.012, 0)))!, M.darkSteel(), 0, 0, -0.15)
  put(root, B(0.11, 0.04, 0.08), M.darkSteel(), 0, 0.0, -0.05)
  put(root, C(0.014, 0.014, 0.016, 10), M.black(), -0.03, 0.03, -0.03, 0, 0, Math.PI / 2)
  // the starter cover on the left, its pull cord and handle
  put(root, C(0.05, 0.05, 0.02, 18), M.darkSteel(), -0.068, 0.06, -0.15, 0, 0, Math.PI / 2)
  put(root, B(0.012, 0.018, 0.05), M.black(), -0.082, 0.1, -0.12)
  // the exhaust and the clutch cover on the right, where the bar comes out
  put(root, B(0.03, 0.04, 0.05), M.steel(), 0.045, 0.02, -0.255)
  put(root, B(0.03, 0.08, 0.1), orange, 0.06, 0.03, -0.2)
  put(root, C(0.008, 0.008, 0.012, 8), M.steel(), 0.078, 0.03, -0.22, 0, 0, Math.PI / 2)
  // the wrap handle for the left hand, over the top and down the left side, and the chain brake
  put(root, B(0.016, 0.016, 0.03), M.black(), 0.05, 0.2, -0.2)
  put(root, B(0.12, 0.016, 0.016), M.black(), -0.01, 0.21, -0.2)
  put(root, B(0.016, 0.2, 0.016), M.black(), -0.07, 0.11, -0.2)
  put(root, B(0.13, 0.11, 0.008), M.black(), 0, 0.17, -0.245, -0.25)
  // the bar, its rivets, and the nose sprocket
  const { x, y, z0, z1, h, pitch } = SAW
  put(root, B(0.008, h, z0 - z1), M.steel(), x, y, (z0 + z1) / 2)
  put(root, C(h / 2, h / 2, 0.008, 16), M.steel(), x, y, z1, 0, 0, Math.PI / 2)
  for (const z of [-0.33, -0.36]) put(root, C(0.006, 0.006, 0.01, 8), M.darkSteel(), x, y, z, 0, 0, Math.PI / 2)
  // the chain: links and cutting teeth along both edges, one mesh, pulled along by `chain` while it cuts
  const chain = group(root, x, y, 0)
  const links: THREE.BufferGeometry[] = []
  const teeth: THREE.BufferGeometry[] = []
  const n = Math.floor((z0 - z1) / pitch)
  for (let i = 0; i <= n; i++) {
    const z = z0 - i * pitch
    for (const side of [1, -1]) {
      links.push(B(0.012, 0.008, pitch * 0.8).translate(0, side * (h / 2 + 0.003), z))
      // a cutter every other link, raised and sharp
      if (i % 2 === 0) teeth.push(B(0.014, 0.008, 0.01).translate(0, side * (h / 2 + 0.009), z + 0.004))
    }
  }
  put(chain, mergeGeometries(links)!, M.darkSteel())
  put(chain, mergeGeometries(teeth)!, M.silver())
  put(root, T(h / 2 + 0.004, 0.005, Math.PI, 12), M.darkSteel(), x, y, z1, 0, Math.PI / 2, Math.PI / 2)
  // wood chips from the woodshed still stuck in the guard
  for (const [cx, cy, cz, a] of [[0.05, 0.065, -0.27, 0.4], [0.03, 0.075, -0.29, -0.6], [0.055, -0.01, -0.28, 1.2]])
    put(root, B(0.016, 0.004, 0.01), M.beech(), cx, cy, cz, a, a * 2, 0)
  const muzzle = marker(root, x, y, z1 - h / 2)
  return { root, muzzle, parts: { chain }, left: new THREE.Vector3(-0.01, 0.21, -0.2), sightH: 0 }
}

/**
 * The turret's mitraie in first person: perforated water jacket, receiver and the two
 * spade grips with a thumb trigger. The origin is the right-hand grip.
 */
function mitraie(): WeaponModel {
  const root = new THREE.Group()
  const x = -0.09
  const y = 0.05
  put(root, B(0.11, 0.1, 0.24), M.darkSteel(), x, y, -0.08)
  Z(root, 0.055, 0.055, 0.55, M.steel(), x, y + 0.01, -0.47, 20)
  for (let i = 0; i < 6; i++) for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2
    put(root, new THREE.SphereGeometry(0.007, 5, 4), M.black(), x + Math.cos(a) * 0.054, y + 0.01 + Math.sin(a) * 0.054, -0.28 - i * 0.07)
  }
  Z(root, 0.02, 0.026, 0.1, M.darkSteel(), x, y + 0.01, -0.79, 12)
  put(root, T(0.056, 0.006, Math.PI * 2, 20), M.brass(), x, y + 0.01, -0.21)
  // spade grips and trigger plate
  for (const gx of [0, -0.18]) {
    put(root, C(0.016, 0.016, 0.1, 10), M.wood(), gx, 0, 0.06)
    put(root, B(0.02, 0.012, 0.06), M.darkSteel(), gx, 0.05, 0.03)
    put(root, B(0.02, 0.012, 0.06), M.darkSteel(), gx, -0.05, 0.03)
  }
  put(root, B(0.16, 0.012, 0.012), M.darkSteel(), x, 0.05, 0.06)
  put(root, B(0.04, 0.03, 0.01), M.brass(), x, 0.02, 0.07)
  // ammo belt hanging to the right, and notch sight
  for (let i = 0; i < 6; i++) put(root, C(0.006, 0.006, 0.045, 6), M.brass(), x + 0.07, y - 0.02 - i * 0.018, -0.1, 0, 0, Math.PI / 2)
  put(root, B(0.004, 0.03, 0.004), M.darkSteel(), x, y + 0.075, -0.7)
  put(root, B(0.03, 0.02, 0.004), M.darkSteel(), x, y + 0.065, -0.02)
  const muzzle = marker(root, x, y + 0.01, -0.85)
  return { root, muzzle, parts: {}, left: new THREE.Vector3(-0.18, 0, 0.06), sightH: 0.14 }
}

const BUILDERS: Record<WeaponId, () => WeaponModel> = { mescul, mandi, cramar, doplete, cjampanili, mulin, miedi, gjalinis, lanciafrico, panel, mitraie, motosee }

export const buildWeapon = (id: WeaponId): WeaponModel => BUILDERS[id]()

/**
 * Swaps a weapon's meshes for a detailed model (see `detailed.ts`), authored in weapon
 * space at rest. Its `body` node goes under the root; each node named after a moving part
 * (`mag`, `bolt`…; `shells0`, `shells1`… for a list) goes under that part's pivot, keeping
 * its place, so it moves as the part does. What hangs from the weapon marked
 * `userData.keep` (the hands) stays.
 */
export function remodel(model: WeaponModel, detailed: THREE.Object3D) {
  const old: THREE.Mesh[] = []
  const visit = (o: THREE.Object3D) => {
    if (o.userData.keep) return
    if (o instanceof THREE.Mesh) old.push(o)
    for (const c of o.children) visit(c)
  }
  visit(model.root)
  for (const m of old) {
    m.removeFromParent()
    m.geometry.dispose()
  }
  const pivots = new Map<string, THREE.Object3D>()
  for (const [name, part] of Object.entries(model.parts)) {
    if (part instanceof THREE.Object3D) pivots.set(name, part)
    else part.forEach((p, i) => pivots.set(`${name}${i}`, p))
  }
  for (const node of [...detailed.children]) {
    if (node.name === "muzzle") model.muzzle.position.copy(node.position)
    const pivot = pivots.get(node.name)
    if (!pivot && node.name !== "body") continue
    model.root.add(node)
    pivot?.attach(node)
  }
}

export interface BakedWeapon {
  readonly geometry: THREE.BufferGeometry
  readonly muzzle: THREE.Vector3
  readonly left: THREE.Vector3 | null
}

const baked = new Map<WeaponId, BakedWeapon>()

/** Baked third-person version: a single geometry, shared by all avatars. */
export function bakedWeapon(id: WeaponId, source?: WeaponModel): BakedWeapon {
  let b = baked.get(id)
  if (!b) {
    const m = source ?? buildWeapon(id)
    b = { geometry: new Baker().addGroup(m.root).build(), muzzle: m.muzzle.position.clone(), left: m.left }
    if (!source) m.root.traverse(o => o instanceof THREE.Mesh && o.geometry.dispose())
    baked.set(id, b)
  }
  return b
}
