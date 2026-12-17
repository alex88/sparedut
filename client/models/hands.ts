import * as THREE from "three"
import { canvasTexture, hideTex, put, ramp, rng, std } from "./kit.ts"
import { subdivide } from "./cloth.ts"

const Y = new THREE.Vector3(0, 1, 0)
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


/** One continuous leather surface per digit. The two rings on either
 * side of a crease share weights so a bent joint never opens a gap. */
function fingers(palm: THREE.Group, side: number) {
  const pos: number[] = [], uv: number[] = [], faces: number[] = []
  const tint: number[] = [], joints: number[] = [], weights: number[] = []
  const bones: THREE.Bone[] = []
  const lengths = [.077, .081, .074, .059, .062]
  const around = 14
  for (let i = 0; i < 5; i++) {
    const thumb = i === 4
    const l = lengths[i]
    const x = side * (thumb ? -.016 : .026)
    const y = thumb ? -.004 : .027 - .018 * i
    const z = thumb ? .034 : -.004 + .002 * i
    const r = thumb ? .013 : i === 3 ? .0089 : .0102
    const root = bones.length
    const joint = [0, .435, .743]
    for (let j = 0; j < 3; j++) {
      const bone = new THREE.Bone()
      bone.name = (side > 0 ? "right" : "left") + "-" + ["index", "middle", "ring", "little", "thumb"][i] + "-" + j
      if (j === 0) bone.position.set(x, y, z)
      else {
        bone.position.z = -l * (joint[j] - joint[j - 1])
        bones[bones.length - 1].add(bone)
      }
      bones.push(bone)
    }
    const start = pos.length / 3
    const profile = [[-.13,.03],[-.103,.76],[-.054,1.04],[.06,1.09],[.29,.94],[.384,1],[.435,.91],
      [.48,.99],[.61,.91],[.69,.94],[.743,.85],[.79,.9],[.891,.86],[.956,.68],[.99,.39],[1,.03]]
    for (const [t, radius] of profile) {
      const k = t < .58 ? 1 : 2
      const w = ramp(t, joint[k] - .15, joint[k] + .15)
      for (let n = 0; n <= around; n++) {
        const a = n * 2 * Math.PI / around
        const seam = n === 3 || n === 11
        const h = radius * r * (seam ? 1.045 : 1)
        pos.push(x + Math.cos(a) * h, y + Math.sin(a) * h * .91, z - t * l)
        uv.push(n / around, t)
        const v = seam ? 1.24 : t === .435 || t === .743 ? .66 : .95 + Math.cos(a) * side * .11
        tint.push(v, v, v)
        joints.push(root + k - 1, root + k, 0, 0)
        weights.push(1 - w, w, 0, 0)
        const b = pos.length / 3 - 1
        if (n > 0 && b > start + around) {
          const prev = b - around - 1
          faces.push(prev - 1, b - 1, b, prev - 1, b, prev)
        }
      }
    }
  }
  const geo = new THREE.BufferGeometry()
  geo.setIndex(faces)
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3))
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2))
  geo.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(joints, 4))
  geo.setAttribute("skinWeight", new THREE.Float32BufferAttribute(weights, 4))
  geo.setAttribute("color", new THREE.Float32BufferAttribute(tint, 3))
  geo.computeVertexNormals()
  const glove = new THREE.SkinnedMesh(geo, std("vm-digits", {
    color: 0x684636, vertexColors: true, map: hideTex(), roughness: .74, bumpMap: hideTex(), bumpScale: .00054
  }))
  for (let i = 0; i < bones.length; i += 3) glove.add(bones[i])
  glove.bind(new THREE.Skeleton(bones))
  glove.frustumCulled = false
  palm.add(glove)
  return (curl: number, index: number, oppose: number) => {
    for (let i = 0; i < 4; i++) {
      // The little finger closes first. Opening fans the fingers apart.
      const bend = i === 0 ? index : curl + (i - 1) * .17 * curl * (1 - curl)
      const j = i * 3
      bones[j].rotation.set((1.45 - i) * .12 * (1 - bend), side * (.03 + .38 * bend), 0)
      bones[j + 1].rotation.y = side * (.06 + 1.32 * bend)
      bones[j + 2].rotation.y = side * (.09 + .84 * bend)
    }
    bones[12].rotation.set(.97 - .39 * oppose, side * (.94 - .54 * oppose), 0)
    bones[13].rotation.set(.18 - .44 * oppose, -side * .14 * oppose, 0)
    bones[14].rotation.set(-.42 * oppose, -side * .52 * oppose, 0)
  }
}

/** A single pair of gloves travels between weapons. The palm turns
 * around its grip and the forearm reaches back towards the player's elbow. */
export function arm(side: 1 | -1) {
  const root = new THREE.Group()
  root.name = side === 1 ? "right-hand" : "left-hand"
  root.userData.keep = true
  const g = new THREE.Group()
  root.add(g)
  const hide = std("cr-hide",{color:0x49332b,map:hideTex(),bumpMap:hideTex(),bumpScale:.0011,roughness:.76})
  const edge = std("cr-seam",{color:0x694d39,map:hideTex(),roughness:.85})
  const dark = std("vm-tab", { color: 0x38231d, map: hideTex(), roughness: 0.55 })
  const pin = std("vm-pin", { color: 0xf6b754, metalness: 0.73, roughness: 0.31 })
  const linen = std("cr-loden",{map:loden(),roughness:.94,bumpMap:loden(),bumpScale:.00052})
  const pad = (w: number, h: number, d: number) => new THREE.SphereGeometry(1, 12, 8).scale(w, h, d)

  const bend = fingers(g, side)
  put(g, pad(.021, .042, .039), hide, side * .019, -.002, .015, .18)
  put(g, pad(.012, .034, .031), dark, side * .031, 0, .014, .21)
  put(g, pad(.026, .031, .031), hide, 0, -.005, .029, .4)
  for (let i = 0; i < 4; i++) {
    const y = .027 - i * .018
    put(g, pad(.008, .0084, .016), edge, side * (.032 - (i === 3 ? .004 : 0)), y, .002 + i * .002, .1, side * .24)
  }
  // The reinforced saddle and the welt across the back of the glove.
  put(g, pad(.016, .023, .026), hide, -side * .013, -.004, .028, .52)
  const seam = new THREE.CatmullRomCurve3([
    new THREE.Vector3(side * .033, .027, .011), new THREE.Vector3(side * .043, .011, .018),
    new THREE.Vector3(side * .042, -.012, .021), new THREE.Vector3(side * .033, -.026, .025)
  ])
  put(g, new THREE.TubeGeometry(seam, 14, .00125, 5), edge)
  const sleeve = new THREE.Group()
  root.add(sleeve)
  const profile = [[0.029, 0.056], [0.047, 0.082], [0.043, 0.093], [0.048, 0.106], [0.047, 0.127], [0.042, 0.133], [0.049, 0.14], [0.054, 0.185], [0.051, 0.2], [0.057, 0.23], [0.066, 0.35], [.061, .47], [.072, .591], [.074, .742], [.069, .91], [.08, 1.14]]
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
    fabric.attributes.uv.setY(i, t < .47 ? (t - .056) / .414 : (t - .47) * 1.2)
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

  const elbow = new THREE.Vector3()
  const wrist = new THREE.Quaternion()
  const angles = new THREE.Euler()
  return {
    root,
    curl: 1, index: 1, thumb: 1,
    pose(x: number, y: number, z: number, weight: number, curl: number, index = curl, thumb = curl) {
      wrist.setFromEuler(angles.set(x, y, z))
      g.quaternion.slerp(wrist, weight)
      this.curl += (curl - this.curl) * weight
      this.index += (index - this.index) * weight
      this.thumb += (thumb - this.thumb) * weight
    },
    finish(inverseRig: THREE.Quaternion, origin: THREE.Vector3) {
      bend(this.curl, this.index, this.thumb)
      // Elbow targets are in eye space. Cancel both the weapon's rotation
      // and the independent throw rotation before steering the cuff.
      elbow.set(side * .325, -.44, .012).sub(origin).applyQuaternion(inverseRig).sub(root.position)
      elbow.applyQuaternion(wrist.copy(root.quaternion).invert()).normalize()
      sleeve.quaternion.setFromUnitVectors(Y, elbow)
    }
  }
}

export type Arm = ReturnType<typeof arm>
