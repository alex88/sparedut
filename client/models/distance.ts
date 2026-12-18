import * as THREE from "three"
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js"
import type { Quality } from "../contracts.ts"
import type { partsOf } from "./people.ts"

/** At long range the 19 mm cells project to about half a pixel. Collapse
 * the corners in each cell together but retain each side's own UVs,
 * normals and tints. This also removes the need to sample morph textures. */
export function compactPart(source: THREE.BufferGeometry) {
  const pos = source.getAttribute("position")
  const reps = new Map<number, number>()
  const cells = new Uint32Array(pos.count)
  const cell = (v: number) => Math.round(v / .019)
  for (let i = 0; i < pos.count; i++) {
    const key = cell(pos.getX(i)) * 1048576 + cell(pos.getY(i)) * 1024 + cell(pos.getZ(i))
    let rep = reps.get(key)
    if (rep === undefined) reps.set(key, rep = i)
    cells[i] = rep
  }
  const faces: number[] = []
  const index = source.index?.array
  for (let i = 0; i < (index?.length ?? pos.count); i += 3) {
    const a = index?.[i] ?? i, b = index?.[i+1] ?? i+1, c = index?.[i+2] ?? i+2
    if (cells[a] !== cells[b] && cells[b] !== cells[c] && cells[a] !== cells[c]) faces.push(a, b, c)
  }
  const result = new THREE.BufferGeometry()
  for (const [name, attr] of Object.entries(source.attributes)) {
    const n = attr.itemSize
    const values = new Float32Array(faces.length * n)
    for (let i = 0; i < faces.length; i++) {
      const offset = (name === "position" ? cells[faces[i]] : faces[i]) * n
      for (let k = 0; k < n; k++) values[i*n+k] = attr.array[offset+k]
    }
    result.setAttribute(name, new THREE.BufferAttribute(values, n))
  }
  return result
}

type Outfit = ReturnType<typeof partsOf>
function simplify(p: Outfit) {
  const jacket = [
    compactPart(p.torso),
    compactPart(p.gear).translate(0, .455, 0),
    ...p.pockets.map((pocket, i) => compactPart(pocket).translate(i ? .134 : -.134, .067, -.094))
  ]
  return {
    torso: mergeGeometries(jacket)!, head: compactPart(p.head), pelvis: compactPart(p.pelvis),
    thigh: compactPart(p.thigh), shin: compactPart(p.shin), boot: compactPart(p.boot),
    arm: compactPart(p.arm), forearm: compactPart(p.forearm), hand: compactPart(p.hand)
  }
}

const outfits = new WeakMap<Outfit, ReturnType<typeof simplify>>()
export function compactOutfit(p: Outfit) {
  let small = outfits.get(p)
  if (!small) outfits.set(p, small = simplify(p))
  return small
}

/** Use the actual field of view, including the scope. Hysteresis keeps
 * the same outfit when walking along the edge of a distance band. */
export function distant(distance: number, fov: number, quality: Quality, wasFar: boolean) {
  const threshold = quality === "alta" ? 42 : quality === "media" ? 32 : 23
  return distance * Math.tan(fov * Math.PI / 360) > threshold * .767 * (wasFar ? .88 : 1)
}

export const actors = new WeakMap<THREE.Object3D, (camera: THREE.PerspectiveCamera, q: Quality) => void>()
