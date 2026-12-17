/**
 * The first-person weapon: its own scene and camera (fixed FOV), drawn over the world.
 * All weapons are built once; animations are functions of time
 * summed onto a single "rig": breathing, step, inertia, recoil, reload, switch.
 */
import * as THREE from "three"
import type { Viewmodel, ViewmodelFrame } from "./contracts.ts"
import { WEAPON_IDS, type WeaponId } from "../shared/weapons.ts"
import { HEN_IN, HEN_RELOAD, henDrop, stepDistance } from "./firstperson.ts"
import { hangingBell } from "./models/bell.ts"
import { bump, canvasTexture, rng, hideTex, clamp, damp, flashTex, put, ramp, std } from "./models/kit.ts"
import { subdivide } from "./models/cloth.ts"
import { handLighting } from "./models/lighting.ts"
import { sgnapeBottle } from "./models/props.ts"
import { buildWeapon, CHAIN_PERIOD, remodel, type WeaponModel } from "./models/weapons.ts"

interface Hold {
  readonly hip: readonly [number, number, number]
  readonly rot: readonly [number, number, number]
  /** Aim pose (null = centred on the line of sight). */
  readonly aim: readonly [number, number, number] | null
  readonly kickZ: number
  readonly kickR: number
  readonly flash: number
}

const HOLD: Record<WeaponId, Hold> = {
  mescul: { hip: [0.2, -0.2, -0.38], rot: [0.55, 0.3, 0.45], aim: [0.1, -0.17, -0.42], kickZ: 0, kickR: 0, flash: 0 },
  mandi: { hip: [0.13, -0.13, -0.36], rot: [0.02, 0.04, 0], aim: null, kickZ: 0.03, kickR: 0.14, flash: 0.12 },
  cramar: { hip: [0.14, -0.15, -0.36], rot: [0.02, 0.05, 0], aim: null, kickZ: 0.016, kickR: 0.045, flash: 0.16 },
  doplete: { hip: [0.14, -0.14, -0.34], rot: [0.02, 0.05, 0], aim: null, kickZ: 0.07, kickR: 0.26, flash: 0.26 },
  cjampanili: { hip: [0.14, -0.14, -0.34], rot: [0.02, 0.04, 0], aim: null, kickZ: 0.06, kickR: 0.18, flash: 0.22 },
  mulin: { hip: [0.19, -0.235, -0.49], rot: [0.03, 0.13, 0], aim: [0.075, -0.226, -0.44], kickZ: 0.006, kickR: 0.012, flash: 0.14 },
  miedi: { hip: [0.15, -0.194, -0.46], rot: [0.03, 0.09, 0], aim: [0.1, -0.179, -0.415], kickZ: 0, kickR: 0, flash: 0 },
  gjalinis: { hip: [0.149, -0.196, -0.48], rot: [0.03, 0.1, 0], aim: [0.09, -0.19, -0.44], kickZ: 0.07, kickR: 0.16, flash: 0.22 },
  lanciafrico: { hip: [0.17, -0.21, -0.4], rot: [0.03, 0.06, 0], aim: null, kickZ: 0.08, kickR: 0.2, flash: 0.3 },
  // the casot's panel: low and to the right, its top edge under the crosshair, turned a little inwards
  panel: { hip: [0.34, -0.555, -0.69], rot: [0.12, -0.3, 0.04], aim: null, kickZ: 0, kickR: 0, flash: 0 },
  // at the turret: the gun sits in front, centred, held with both hands
  mitraie: { hip: [0.09, -0.25, -0.34], rot: [0, 0, 0], aim: null, kickZ: 0.008, kickR: 0.01, flash: 0.18 },
  // held low with both hands, the bar forward; no aiming
  motosee: { hip: [0.29, -0.348, -0.56], rot: [0.28, 0.335, 0.19], aim: null, kickZ: 0.004, kickR: 0.01, flash: 0 }
}

const SWITCH_DOWN = 0.16
const SWITCH_UP = 0.22
const SWING = 0.42
/** The panel's strike: drawn back to the right, swept across in an arc, then back. */
const BASH = 0.5
const TOSS = 0.6
const PICK_UP = 0.13
const RELEASE = 0.52
/** How far the sight stays below the line of sight when aiming (m). */
const AIM_DROP = 0.035
const BOLT_CYCLE = 0.65
/** The hen cannon's hatch (weapon space): the top of its collar and its centre along the tube. */
const HATCH_TOP = 0.166
const HATCH_Z = -0.12
/** Within a hen's turn at the hatch, when the hand lets her go to drop in. */
const HEN_LET_GO = 0.5
/** A dropped hen's size against the one at the mouth, and where the hand holds her. */
const DROP_SCALE = 0.75
const HEN_IN_HAND = new THREE.Vector3(-0.05, -0.005, 0.01)
/** Where the hand brings each hen from, and the point over the hatch where it lets her go. */
const HEN_FROM = new THREE.Vector3(-0.12, -0.06, -0.1)
const HEN_OVER = new THREE.Vector3(0, HATCH_TOP + 0.08, HATCH_Z)
const Y = new THREE.Vector3(0, 1, 0)
const X = new THREE.Vector3(1, 0, 0)

/** Mottled loden and the double line of stitches on the pedlar's sleeve. */
function loden(){
  return canvasTexture("loden",512,512,(g,w,h)=>{
    const random=rng(387)
    const cloth=g.createImageData(w,h)
    for(let i=0;i<w*h;i++){
      const x=i%w,y=Math.floor(i/w)
      const n=(random()-.5)*62+13*Math.cos(x*2+y*1.6)+8*Math.sin(.31*y+Math.cos(x*.18))+7*Math.cos(y*.14+Math.sin(x*.027))
      cloth.data.set([71+n,69+n,56+n,255],i*4)
    }
    g.putImageData(cloth,0,0)
    for (const y of [451,458,491,498]){
      g.fillStyle="#231d17b0"
      g.fillRect(0,y,w,2)
      g.fillStyle="#d6b39999"
      for(let x=0;x<w;x+=9)g.fillRect(x,y+1,6,1.8)
    }
  })
}

/** A gloved hand and the rolled sleeve, authored in the rig's local frame. */
function arm(parent: THREE.Object3D, at: THREE.Vector3, dir: THREE.Vector3, hold: Euler3): THREE.Group {
  const g = new THREE.Group()
  g.userData.keep = true
  g.position.copy(at)
  parent.add(g)
  const side = Math.sign(dir.x)
  const hide = std("cr-hide",{color:0x49332b,map:hideTex(),bumpMap:hideTex(),bumpScale:.0011,roughness:.76})
  const edge = std("cr-seam",{color:0x694d39,map:hideTex(),roughness:.85})
  const dark = std("vm-tab", { color: 0x38231d, map: hideTex(), roughness: 0.55 })
  const pin = std("vm-pin", { color: 0xf6b754, metalness: 0.73, roughness: 0.31 })
  const linen = std("cr-loden",{map:loden(),roughness:.94,bumpMap:loden(),bumpScale:.00052})
  const pad = (w: number, h: number, d: number) => new THREE.SphereGeometry(1, 12, 8).scale(w, h, d)
  // Palm, back seam, fingers curling in from the outer edge, and an opposed thumb.
  put(g, pad(0.024, 0.043, 0.039), hide, side * 0.018, -0.003, 0.009, 0.32)
  put(g, pad(0.015, 0.033, 0.031), dark, side * 0.03, -0.001, 0.012, 0.34)
  for (let i = 0; i < 4; i++) {
    const y = 0.023 - i * 0.016
    const z = -0.024 + i * 0.003
    put(g, pad(0.017, 0.01, 0.022), hide, side * 0.025, y, z, 0.09, -side * 0.27)
    put(g, pad(0.024, 0.0095, 0.011), hide, side * 0.006, y, z - 0.015, 0, -side * 0.22)
    put(g, pad(0.009, 0.002, 0.013), edge, side * 0.035, y + 0.002, z, 0.13, -side * 0.27)
  }
  put(g, pad(0.014, 0.019, 0.036), hide, -side * 0.022, 0.011, 0.002, 0.53, -side * 0.07)
  put(g, pad(0.013, 0.014, 0.025), edge, -side * 0.024, 0.026, -0.019, 0.09, side * 0.16)
  // The thumb web joins the palm, with a folded welt running to the wrist.
  put(g,pad(.024,.024,.035),hide,-side*.006,.005,.021,.41)
  const seam = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-side*.028,.026,-.036),new THREE.Vector3(-side*.036,.017,-.008),
    new THREE.Vector3(-side*.029,-.004,.023),new THREE.Vector3(-side*.019,-.017,.041)
  ])
  put(g,new THREE.TubeGeometry(seam,18,.0012,5),edge)
  for(let i=1;i<17;i++){
    const v=seam.getPointAt(i/18)
    put(g,pad(.0016,.00055,.00094),dark,v.x-side*.0012,v.y,v.z,.44)
  }
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(...hold)).invert()
  const d = dir.clone().normalize().applyQuaternion(q)
  const sleeve = new THREE.Group()
  sleeve.quaternion.setFromUnitVectors(Y, d)
  g.add(sleeve)
  const profile = [[0.029, 0.056], [0.047, 0.082], [0.043, 0.093], [0.048, 0.106], [0.047, 0.127], [0.042, 0.133], [0.049, 0.14], [0.054, 0.185], [0.051, 0.2], [0.057, 0.23], [0.066, 0.35], [0.061, 0.47]]
  const fabric = new THREE.LatheGeometry(
    subdivide(profile, 1, 0.009).map(([r, y]) => new THREE.Vector2(r, y)),
    48
  )
  const pos = fabric.attributes.position
  for (let i = 0; i < pos.count; i++) {
    const a = Math.atan2(pos.getX(i), pos.getZ(i)),
      t = pos.getY(i)
    const fold = 1 + 0.048 * Math.sin(9 * a + 83 * t + Math.cos(7 * a)) + 0.067 * Math.sin(a * 7 + t * 16) + 0.04 * Math.sin(a * 4 - t * 31)
    const gathered = Math.exp(-(((t - 0.171) / 0.062) ** 2))
    const roll = 0.066 * gathered * Math.sin(142 * t + 2.2 * Math.cos(3 * a) + Math.sin(7 * a))
    pos.setXYZ(i, pos.getX(i) * (fold + roll), t + 0.005 * Math.cos(a * 3 + t * 12), pos.getZ(i) * (fold + roll))
    fabric.attributes.uv.setY(i, (t - 0.056) / 0.414)
  }
  fabric.computeVertexNormals()
  put(sleeve, fabric, linen)
  const roll = new THREE.LatheGeometry([[.041,.07],[.049,.078],[.052,.085],[.052,.094],[.05,.098],[.042,.098]].map(([r,y])=>new THREE.Vector2(r,y)),36)
  put(sleeve,roll,hide)
  for(const y of [.078,.094])put(sleeve,new THREE.TorusGeometry(.051,.001,5,32),edge,0,y,0,Math.PI/2)
  put(sleeve, new THREE.CylinderGeometry(0.036, 0.029, 0.068, 20), hide, 0, 0.044, 0)
  put(sleeve, new THREE.CylinderGeometry(0.038, 0.037, 0.023, 24), dark, 0, 0.062, 0)
  for (const t of [0.05, 0.075]) put(sleeve, new THREE.TorusGeometry(0.037, 0.0016, 5, 24), edge, 0, t, 0, Math.PI / 2)
  put(sleeve, pad(0.008, 0.008, 0.004), pin, -side * 0.017, 0.062, 0.032, 0, -side * 0.39)
  return g
}

type Euler3 = readonly [number, number, number]

interface Slot {
  readonly id: WeaponId
  readonly model: WeaponModel
  readonly hold: Hold
  readonly leftArm: THREE.Group
  readonly leftBase: THREE.Vector3
  /** Rest transforms of the moving parts. */
  readonly rest: { o: THREE.Object3D; p: THREE.Vector3; r: THREE.Euler; v: boolean }[]
}

function makeSlot(id: WeaponId): Slot {
  const model = buildWeapon(id)
  const hold = HOLD[id]
  arm(model.root, new THREE.Vector3(0, 0, 0), new THREE.Vector3(0.25, -0.55, 0.8), hold.rot)
  const leftBase = model.left ? model.left.clone() : new THREE.Vector3(-0.1, -0.22, 0.08)
  const leftArm = arm(model.root, leftBase, new THREE.Vector3(-0.35, -0.5, 0.8), hold.rot)
  leftArm.visible = model.left !== null
  const rest: Slot["rest"] = []
  const parts = model.parts
  for (const o of [parts.mag, parts.slide, parts.barrels, parts.bolt, parts.bell, parts.frico, parts.pouch, parts.spinner, parts.lid, ...(parts.shells ?? [])])
    if (o) rest.push({ o, p: o.position.clone(), r: o.rotation.clone(), v: o.visible })
  model.root.visible = false
  return { id, model, hold, leftArm, leftBase, rest }
}

export function createViewmodel(worldCamera: THREE.PerspectiveCamera): Viewmodel {
  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(60, worldCamera.aspect, 0.01, 10)

  const illuminate = handLighting(scene, worldCamera)
  const muzzleLight = new THREE.PointLight(0xffb060, 0, 3, 2)
  scene.add(muzzleLight)

  const rig = new THREE.Group()
  scene.add(rig)
  const slots = {} as Record<WeaponId, Slot>
  for (const id of WEAPON_IDS) {
    slots[id] = makeSlot(id)
    rig.add(slots[id].model.root)
  }

  const flashMat = new THREE.SpriteMaterial({ map: flashTex(), blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, transparent: true })
  const flash = new THREE.Sprite(flashMat)
  flash.visible = false
  flash.renderOrder = 10

  // The bottle travels with the active weapon's support hand.
  const bottle = sgnapeBottle()
  bottle.position.set(0, -0.04, -0.02)
  bottle.rotation.set(-0.3, 0, 0.24)
  bottle.scale.setScalar(0.8)
  bottle.visible = false
  const inverseRig = new THREE.Quaternion()
  const throwRotation = new THREE.Quaternion()
  const throwAngles = new THREE.Euler()

  let cur: Slot | null = null
  let swingBell: ReturnType<typeof hangingBell> | undefined
  let pending: WeaponId | null = null
  let switchT = -1 // <SWITCH_DOWN: lower; then raise
  let fireT = 9
  let spinA = 0
  let rec = 0
  let swingT = -1
  let bashT = -1
  let boltT = -1
  let tossT = TOSS
  let loaded = true
  let reloadHens = 0
  /** Whether a hen sat at the mouth when the cannon's reload began. */
  let mouthBefore = false
  /** The hens a cannon reload drops in: copies of the one at the mouth, made on the first reload. */
  let drops: THREE.Object3D[] = []
  let t = 0
  let bob = 0
  let aimB = 0
  let sprintB = 0
  let crouchB = 0
  let airB = 0
  let speedB = 0
  let swayX = 0
  let swayY = 0
  let land = 0
  let wasGrounded = true
  let pend = 0
  let pendV = 0
  let prevX = 0
  let prevV = 0

  const A = { px: 0, py: 0, pz: 0, rx: 0, ry: 0, rz: 0 }
  const hand = new THREE.Vector3()
  const tmp = new THREE.Vector3()

  function show(id: WeaponId) {
    if (cur) cur.model.root.visible = false
    cur = slots[id]
    const bell = cur.model.parts.bell
    swingBell = bell && hangingBell(bell, worldCamera)
    cur.model.root.visible = true
    cur.leftArm.add(bottle)
    cur.model.muzzle.add(flash)
    flash.scale.setScalar(cur.hold.flash)
    swingT = -1
    bashT = -1
    boltT = -1
  }

  /** Resets the moving parts to rest before animating them. */
  function rest(s: Slot) {
    for (const r of s.rest) {
      r.o.position.copy(r.p)
      r.o.rotation.copy(r.r)
      r.o.visible = r.v
    }
  }

  /** Reloads: move the parts and accumulate into A; return the left hand's weight on `hand`. */
  function animateReload(s: Slot, p: number): number {
    const P = s.model.parts
    switch (s.id) {
      case "mandi": {
        const env = ramp(p, 0, 0.15) - ramp(p, 0.85, 1)
        A.rx += 0.3 * env
        A.rz += 0.45 * env
        A.px -= 0.02 * env
        A.py += 0.02 * env
        const out = p < 0.38 ? ramp(p, 0.08, 0.28) : 1 - ramp(p, 0.45, 0.7)
        P.mag!.position.y -= 0.16 * out
        P.mag!.visible = !(p > 0.3 && p < 0.45)
        P.slide!.position.z += 0.035 * bump(p, 0.78, 0.9)
        const yy = -0.1 - 0.16 * out
        hand.set(-0.005, 0.961 * yy, -0.276 * yy)
        return ramp(p, 0.28, 0.42) - ramp(p, 0.7, 0.84)
      }
      case "cramar": {
        const env = ramp(p, 0, 0.12) - ramp(p, 0.88, 1)
        A.rz -= 0.45 * env
        A.rx += 0.12 * env
        A.px -= 0.015 * env
        A.py += 0.015 * env
        const out = p < 0.4 ? ramp(p, 0.1, 0.3) : 1 - ramp(p, 0.5, 0.72)
        P.mag!.position.y -= 0.18 * out
        P.mag!.position.x -= 0.06 * out
        P.mag!.rotation.z = 0.6 * out
        P.mag!.visible = !(p > 0.32 && p < 0.48)
        P.bolt!.position.z += 0.07 * bump(p, 0.8, 0.95)
        hand.set(-0.06 * out - 0.04, -0.06 - 0.18 * out, -0.13)
        return ramp(p, 0.06, 0.16) - ramp(p, 0.72, 0.84)
      }
      case "doplete": {
        const env = ramp(p, 0, 0.12) - ramp(p, 0.9, 1)
        A.rx += 0.2 * env
        A.rz += 0.25 * env
        A.py += 0.02 * env
        const open = ramp(p, 0.06, 0.18) - ramp(p, 0.8, 0.9)
        const b = P.barrels!
        b.rotation.x = -0.65 * open
        let ins = 0
        P.shells!.forEach((sh, i) => {
          const q = p - i * 0.05
          if (q < 0.36) {
            const e = ramp(q, 0.18, 0.34)
            sh.position.z += 0.25 * e
            sh.position.y += 0.14 * e - 0.25 * e * e
            sh.rotation.x = e * 7
            sh.visible = q > 0.1 && e < 0.98
          } else if (q < 0.8) {
            ins = ramp(q, 0.45, 0.72)
            sh.position.y += 0.08 * (1 - ins)
            sh.position.z += 0.14 * (1 - ins)
            sh.visible = q > 0.42
          }
        })
        hand.set(0, 0.07 + 0.08 * (1 - ins), -0.06 + 0.14 * (1 - ins))
        // the left hand follows the fore-end when the barrels open
        tmp.copy(s.leftBase).sub(b.position).applyAxisAngle(X, b.rotation.x).add(b.position)
        s.leftArm.position.copy(tmp)
        return ramp(p, 0.34, 0.45) - ramp(p, 0.74, 0.84)
      }
      case "cjampanili": {
        const env = ramp(p, 0, 0.1) - ramp(p, 0.9, 1)
        A.rz += 0.3 * env
        A.rx += 0.08 * env
        A.py += 0.02 * env
        A.px -= 0.02 * env
        P.bolt!.rotation.z = 1.1 * (ramp(p, 0.05, 0.12) - ramp(p, 0.9, 0.96))
        P.bolt!.position.z += 0.07 * (ramp(p, 0.12, 0.2) - ramp(p, 0.82, 0.9))
        if (p > 0.3 && p < 0.75) A.py -= 0.006 * Math.abs(Math.sin(((p - 0.3) / 0.45) * 5 * Math.PI))
        hand.set(0.005, 0.1, 0.02)
        return ramp(p, 0.22, 0.3) - ramp(p, 0.76, 0.84)
      }
      case "lanciafrico": {
        const env = ramp(p, 0, 0.12) - ramp(p, 0.88, 1)
        A.rx += 0.45 * env
        A.py -= 0.03 * env
        A.pz += 0.04 * env
        A.rz -= 0.1 * env
        const f = P.frico!
        const inn = ramp(p, 0.4, 0.72)
        f.visible = loaded || p > 0.15
        f.position.x += -0.06 * (1 - inn)
        f.position.y += 0.12 * (1 - inn)
        f.position.z += -0.16 * (1 - inn)
        f.rotation.x = 0.8 * (1 - inn)
        hand.copy(f.position).add(tmp.set(-0.03, -0.02, 0.03))
        return ramp(p, 0.1, 0.25) - ramp(p, 0.75, 0.88)
      }
      case "mulin": {
        // the box is lowered and the belt changed
        const env = ramp(p, 0, 0.12) - ramp(p, 0.86, 1)
        A.rz -= 0.25 * env
        A.rx += 0.12 * env
        A.py -= 0.03 * env
        const m = P.mag!
        const out = ramp(p, 0.15, 0.35) - ramp(p, 0.6, 0.8)
        m.position.y -= 0.12 * out
        m.position.x += 0.05 * out
        hand.copy(m.position).add(tmp.set(0, 0.02, 0.02))
        return ramp(p, 0.1, 0.2) - ramp(p, 0.8, 0.9)
      }
      case "gjalinis": {
        // brought a little to the centre and tipped forward, so the hatch on top faces the eye
        // (a long tube: rolling it would swing its back end into the view). The lid opens, the left hand drops the hens in one at a time,
        // the lid closes and the next hen comes up to the mouth
        const env = ramp(p, 0, 0.1) - ramp(p, 0.9, 1)
        A.rz += 0.1 * env
        A.rx -= 0.12 * env
        A.px -= 0.05 * env
        A.py -= 0.01 * env
        const [o0, o1] = HEN_RELOAD.lidOpen
        const [c0, c1] = HEN_RELOAD.lidClose
        // the lid swings right back onto the tube, towards the shooter, out of the way of the hatch
        P.lid!.rotation.x += 2.7 * (ramp(p, o0, o1) - ramp(p, c0, c1))
        // the hand comes from low on the left, lifts each hen over the hatch and lets go
        const from = HEN_FROM
        const over = HEN_OVER
        if (drops.length < reloadHens) makeDrops(s, reloadHens)
        hand.copy(from)
        drops.forEach((hen, i) => {
          const d = i < reloadHens ? henDrop(p, reloadHens, i) : 0
          hen.visible = d > 0 && d < HEN_IN
          if (d <= 0 || d >= 1) return
          const lift = clamp(d / HEN_LET_GO, 0, 1)
          const fall = clamp((d - HEN_LET_GO) / (HEN_IN - HEN_LET_GO), 0, 1)
          const e = lift * lift * (3 - 2 * lift)
          hen.position.lerpVectors(from, over, e)
          hen.position.y -= (over.y - HATCH_TOP + 0.02) * fall * fall
          hen.rotation.set(-1.2 * fall, 0, Math.sin(d * 40) * 0.25 * (1 - fall))
          hen.scale.setScalar(DROP_SCALE * (1 - 0.55 * fall))
          if (d < HEN_LET_GO) hand.copy(hen.position).add(HEN_IN_HAND)
          else hand.lerpVectors(over, from, ramp(d, HEN_LET_GO, 1)).add(HEN_IN_HAND)
        })
        // an empty cannon: the hen comes up to the mouth from inside the tube
        if (!mouthBefore) P.frico!.position.z += 0.06 * (1 - ramp(p, HEN_RELOAD.mouth, 0.98))
        return ramp(p, 0.12, 0.2) - ramp(p, 0.78, 0.88)
      }
      case "miedi": {
        // the tank is filled and pumped
        const env = ramp(p, 0, 0.12) - ramp(p, 0.88, 1)
        A.rx += 0.3 * env
        A.rz += 0.15 * env
        const pump = P.pouch!
        pump.position.y += 0.03 * Math.abs(Math.sin(ramp(p, 0.3, 0.85) * 4 * Math.PI))
        hand.copy(pump.position).add(tmp.set(0, 0.02, 0.07))
        return ramp(p, 0.2, 0.3) - ramp(p, 0.82, 0.9)
      }
      default:
        return 0
    }
  }

  /** Copies of the hen at the mouth, for the cannon's reload (the detailed hen too, once it is in). */
  function makeDrops(s: Slot, n: number) {
    while (drops.length < n) {
      const hen = s.model.parts.frico!.clone(true)
      hen.visible = false
      s.model.root.add(hen)
      drops.push(hen)
    }
  }

  function update(dt: number, f: ViewmodelFrame) {
    dt = Math.min(dt, 0.1)
    t += dt
    if (camera.aspect !== worldCamera.aspect) {
      camera.aspect = worldCamera.aspect
      camera.updateProjectionMatrix()
    }

    // weapon switch: down, swap, up
    let sw = 0
    if (switchT >= 0) {
      switchT += dt
      if (pending && switchT >= SWITCH_DOWN) {
        show(pending)
        pending = null
      }
      sw = switchT < SWITCH_DOWN ? ramp(switchT, 0, SWITCH_DOWN) : 1 - ramp(switchT, SWITCH_DOWN, SWITCH_DOWN + SWITCH_UP)
      if (switchT > SWITCH_DOWN + SWITCH_UP) switchT = -1
    }
    if (!cur) return
    const s = cur
    const h = s.hold
    rest(s)
    s.leftArm.position.copy(s.leftBase)
    A.px = A.py = A.pz = A.rx = A.ry = A.rz = 0

    const reload = f.reload !== null && f.reload < 1 ? f.reload : null
    const reloading = reload !== null
    if (reloading) boltT = -1
    aimB = damp(aimB, f.aiming && !reloading && sw === 0 ? 1 : 0, 16, dt)
    sprintB = damp(sprintB, f.sprinting && !f.aiming && !reloading && swingT < 0 ? 1 : 0, 8, dt)
    crouchB = damp(crouchB, f.crouch ? 1 : 0, 10, dt)
    airB = damp(airB, f.grounded ? 0 : 1, 8, dt)
    if (f.grounded && !wasGrounded) land = 1
    wasGrounded = f.grounded
    land = damp(land, 0, 7, dt)
    speedB = damp(speedB, f.grounded ? clamp(f.speed / 6, 0, 1.4) : 0, 10, dt)
    // One side-to-side cycle per pair of footfalls, with a smooth dip on each.
    if (f.grounded) bob += dt * f.speed * Math.PI / stepDistance(f.crouch)

    // step and breathing
    const still = 1 - aimB * 0.85
    const bAmp = speedB * (1 + sprintB * 0.45) * still
    A.px += Math.sin(bob) * 0.012 * bAmp
    A.py += -(1 + Math.cos(2 * bob)) * 0.007 * bAmp + Math.sin(t * 1.7) * 0.003 * (1 - aimB * 0.7)
    A.rz += Math.sin(bob) * 0.02 * bAmp
    A.rx += Math.sin(t * 1.7 + 0.5) * 0.006 * (1 - aimB * 0.7)

    // look inertia (lookDx/lookDy like the mouse: + right, + down): the weapon lags behind
    swayX = damp(swayX, clamp(-f.lookDx * 1.2, -0.05, 0.05), 9, dt)
    swayY = damp(swayY, clamp(f.lookDy * 1.2, -0.05, 0.05), 9, dt)
    const sk = 1 - aimB * 0.6
    A.px += swayX * sk
    A.py += swayY * sk
    A.ry -= swayX * 1.4 * sk
    A.rx += swayY * 1.2 * sk

    // jump, landing, sprint, crouch
    A.py += airB * 0.012 - land * 0.035
    A.rx += airB * 0.06 - land * 0.08
    A.px -= sprintB * 0.04
    A.py -= sprintB * 0.04
    A.pz += sprintB * 0.03
    A.rx -= sprintB * 0.32
    A.ry += sprintB * 0.65
    A.rz += sprintB * 0.25
    A.py -= crouchB * 0.012
    A.rz += crouchB * 0.06

    // sgnape: everything sways, gently
    if (f.sgnape) {
      A.px += Math.sin(t * 1.3) * 0.016
      A.py += Math.sin(t * 1.9) * 0.009
      A.rz += Math.sin(t * 1.1) * 0.09
      A.ry += Math.sin(t * 0.8) * 0.05
    }

    // recoil
    rec = damp(rec, 0, 13, dt)
    fireT += dt
    A.pz += rec * h.kickZ
    A.rx += rec * h.kickR
    A.py += rec * h.kickZ * 0.3
    if (s.id === "mandi") s.model.parts.slide!.position.z += 0.03 * Math.max(0, 1 - fireT / 0.07)
    if (s.id === "cramar") s.model.parts.bolt!.position.z += 0.04 * Math.max(0, 1 - fireT / 0.05)
    if (s.id === "lanciafrico" && !reloading) s.model.parts.frico!.visible = loaded
    // the hen at the cannon's mouth, and the hens a reload drops in, as the first-person presentation says
    if (s.id === "gjalinis") {
      s.model.parts.frico!.visible = f.henAtMouth
      reloadHens = f.reloadHens
      if (!reloading) mouthBefore = f.henAtMouth
      for (const hen of drops) hen.visible = false
    }
    // the Mulin's barrels turn with the spin; the miedi pumps while spraying
    if (s.id === "mulin") {
      spinA += f.spin * dt * 38
      s.model.parts.spinner!.rotation.z = spinA
      A.px += f.spin * Math.sin(t * 70) * 0.0015
    }
    // the Motosee shakes as it revs and cuts
    if (s.id === "motosee") {
      A.px += (0.15 + f.spin) * Math.sin(t * 90) * 0.002
      A.py += (0.15 + f.spin) * Math.sin(t * 77) * 0.0015
      // the chain runs as the engine takes up speed: a whole cutter's length makes the loop seamless
      spinA += f.spin * dt * 30
      s.model.parts.chain!.position.z = -(spinA % CHAIN_PERIOD)
    }
    if (s.id === "miedi" && fireT < 0.12) s.model.parts.pouch!.position.y += 0.012 * Math.sin(fireT * 50)

    // mescul slash: wind up to the right, sweep to the left
    if (swingT >= 0) {
      swingT += dt
      const p = swingT / SWING
      const k = p < 0.2 ? -0.5 * ramp(p, 0, 0.2) : p < 0.5 ? -0.5 + 1.8 * ramp(p, 0.2, 0.5) : 1.3 * (1 - ramp(p, 0.5, 1))
      A.ry += k * 0.9
      A.rz -= k * 0.5
      A.rx -= k * 0.2
      A.px -= k * 0.12
      A.pz -= bump(p, 0.2, 0.65) * 0.12
      if (p >= 1) swingT = -1
    }
    // panel strike: drawn back to the right, then swept across to the left, edge first, in a rising arc
    if (bashT >= 0) {
      bashT += dt
      const p = bashT / BASH
      const k = p < 0.22 ? -0.4 * ramp(p, 0, 0.22) : p < 0.55 ? -0.4 + 1.4 * ramp(p, 0.22, 0.55) : 1 - ramp(p, 0.55, 1)
      const arc = bump(p, 0.2, 0.7)
      A.px -= k * 0.42
      A.ry += k * 0.75
      A.rz -= k * 0.4
      A.py += arc * 0.16
      A.pz -= arc * 0.14
      A.rx -= arc * 0.15
      if (p >= 1) bashT = -1
    }

    // cjampanili bolt after the shot
    if (boltT >= 0 && !reloading) {
      boltT += dt
      const q = (boltT - 0.2) / BOLT_CYCLE
      if (q > 0) {
        const b = s.model.parts.bolt!
        b.rotation.z = 1.1 * (ramp(q, 0, 0.15) - ramp(q, 0.7, 0.85))
        b.position.z += 0.07 * (ramp(q, 0.15, 0.35) - ramp(q, 0.5, 0.7))
        A.rz += 0.08 * bump(q, 0, 1)
      }
      if (q >= 1) boltT = -1
    }

    // reload
    let handW = 0
    if (reload !== null) handW = clamp(animateReload(s, reload), 0, 1)
    else if (f.reload !== null && s.id === "lanciafrico") loaded = true
    if (handW > 0.001) s.leftArm.position.lerp(hand, handW)
    const supporting = s.model.left !== null || handW > 0.01
    tossT = Math.min(tossT + dt, TOSS)
    const toss = tossT / TOSS
    A.py -= 0.04 * bump(toss, 0, 1)
    A.rz -= 0.12 * bump(toss, 0, 1)

    // pendulum of the cramâr's pouch (the medic's `pouch` is a pump rod: it does not swing)
    if (s.id === "cramar" && s.model.parts.pouch) {
      const x = rig.position.x
      const v = (x - prevX) / Math.max(dt, 1e-3)
      const acc = (v - prevV) / Math.max(dt, 1e-3)
      prevX = x
      prevV = v
      pendV += (-60 * pend - 4 * pendV + clamp(acc, -30, 30) * 0.6 - A.rz * 30) * dt
      pend = clamp(pend + pendV * dt, -0.9, 0.9)
      s.model.parts.pouch.rotation.z = pend
      s.model.parts.pouch.rotation.x = Math.sin(t * 2.1) * 0.05 + swayY * 3
    }

    // final composition: hip ↔ aim, plus all the additions
    const [hx, hy, hz] = h.hip
    // When aiming the weapon rises to the centre but stays a hair below the line of sight: the top of the
    // sight ~3.5 cm below the eye, so the target in the centre stays uncovered.
    const aim = h.aim ?? [0, -s.model.sightH - AIM_DROP, hz - 0.04]
    rig.position.set(
      hx + (aim[0] - hx) * aimB + A.px,
      hy + (aim[1] - hy) * aimB + A.py - sw * 0.28,
      hz + (aim[2] - hz) * aimB + A.pz
    )
    const ka = 1 - aimB
    rig.rotation.set(h.rot[0] * ka + A.rx - sw * 0.9, h.rot[1] * ka + A.ry, h.rot[2] * ka + A.rz)
    swingBell?.(dt)

    // Blend from the current grip or reload pose into a camera-space throw.
    // The wrist stays above the elbow through release, keeping the cuff below the eye.
    s.leftArm.visible = supporting || toss < 1
    s.leftArm.quaternion.identity()
    bottle.visible = toss >= PICK_UP && toss < RELEASE
    if (toss < 1) {
      const up = ramp(toss, PICK_UP, 0.35)
      const forward = ramp(toss, 0.35, RELEASE)
      const back = ramp(toss, 0.55, 0.86)
      const weight = supporting ? ramp(toss, 0, PICK_UP) - ramp(toss, 0.72, 1) : 1
      inverseRig.copy(rig.quaternion).invert()
      tmp.set(-0.26 + 0.08 * up + 0.1 * forward - 0.1 * back, -0.38 + 0.26 * up + 0.12 * forward - 0.38 * back, -0.34 - 0.06 * up - 0.3 * forward + 0.3 * back)
      s.leftArm.position.lerp(tmp.sub(rig.position).applyQuaternion(inverseRig), weight)
      throwAngles.set(h.rot[0] + 0.24 * up - 0.19 * forward, h.rot[1], h.rot[2] + 0.18 * up)
      throwRotation.setFromEuler(throwAngles).premultiply(inverseRig)
      s.leftArm.quaternion.slerp(throwRotation, weight)
    }

    // flash
    flash.visible = fireT < 0.05 && h.flash > 0
    if (flash.visible) flashMat.rotation = (t * 37) % 6.28
    muzzleLight.intensity = Math.max(0, 1 - fireT / 0.07) * 4 * (h.flash > 0 ? 1 : 0)
    if (muzzleLight.intensity > 0) {
      scene.updateMatrixWorld()
      s.model.muzzle.getWorldPosition(muzzleLight.position)
    }
  }

  return {
    scene,
    camera,
    illuminate,
    remodel(id, detailed) {
      // The file may arrive in the middle of a reload: the parts go on their pivots at rest.
      const s = slots[id]
      // the reload's hens are copies of the hen at the mouth: made again from the new one
      if (id === "gjalinis") {
        for (const hen of drops) hen.removeFromParent()
        drops = []
      }
      const now = s.rest.map(({ o }) => ({ p: o.position.clone(), r: o.rotation.clone() }))
      for (const { o, p, r } of s.rest) {
        o.position.copy(p)
        o.rotation.copy(r)
      }
      remodel(s.model, detailed)
      s.rest.forEach(({ o }, i) => {
        o.position.copy(now[i].p)
        o.rotation.copy(now[i].r)
      })
    },
    setWeapon(id) {
      if (cur?.id === id && !pending) return
      if (!cur) {
        show(id)
        switchT = SWITCH_DOWN
        return
      }
      pending = id
      // if it was being raised, lower it again from the same height
      if (switchT < 0) switchT = 0
      else if (switchT >= SWITCH_DOWN) switchT = SWITCH_DOWN * (1 - ramp(switchT, SWITCH_DOWN, SWITCH_DOWN + SWITCH_UP))
    },
    fire() {
      if (!cur) return
      if (cur.id === "mescul") {
        swingT = 0
        return
      }
      if (cur.id === "panel") {
        bashT = 0
        return
      }
      rec = 1
      fireT = 0
      if (cur.id === "cjampanili") boltT = 0
      if (cur.id === "lanciafrico") loaded = false
    },
    throwBomb() {
      tossT = 0
    },
    update,
    setVisible(v) {
      rig.visible = v
    },
    muzzleWorld(target) {
      if (!cur) return target.setFromMatrixPosition(worldCamera.matrixWorld)
      scene.updateMatrixWorld()
      cur.model.muzzle.getWorldPosition(target)
      // same point on screen with the world's FOV
      const k = Math.tan(THREE.MathUtils.degToRad(worldCamera.fov) / 2) / worldCamera.zoom / Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2)
      target.x *= k
      target.y *= k
      return target.applyMatrix4(worldCamera.matrixWorld)
    }
  }
}
