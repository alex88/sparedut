/** Both looks share the Blender silhouettes and pivots. Cumò gets vertex colour and no image maps. */
import * as THREE from "three"
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js"
import { WEAPON_IDS, type WeaponId } from "../../shared/weapons.ts"
import { patinatedIron } from "./weapons.ts"
import { satinTex } from "./kit.ts"

const loader = new GLTFLoader()
const distant = new Map<WeaponId, THREE.Object3D>()

/** The same at-rest mesh appears in other players' hands and on the level. */
export function distantWeapon(id: WeaponId) {
  return distant.get(id) ?? null
}

/** Keep the procedural stand-ins until each file arrives, including on an interrupted download. */
export async function loadDetailed(
  realistic: boolean,
  use: (id: WeaponId, model: THREE.Object3D) => void
) {
  const folder = realistic ? "models" : "carvings"
  // Leave network slots for the menu, physics and the offline host.
  const queue = [...WEAPON_IDS]
  const worker = async () => {
    for (let id = queue.shift(); id; id = queue.shift()) {
      if (distant.has(id)) continue
      const { scene } = await loader.loadAsync("/" + folder + "/" + id + ".glb")
      if (realistic) scene.traverse((part) => {
        if (!(part instanceof THREE.Mesh)) return
        const m = part.material
        if (!(m instanceof THREE.MeshStandardMaterial) || m.metalness < 0.3 || m.roughnessMap) return
        m.map ??= patinatedIron()
        m.roughnessMap = satinTex()
        m.roughness = Math.min(1, m.roughness * 1.28)
        if (!m.bumpMap && !m.normalMap) {
          m.bumpMap = patinatedIron()
          m.bumpScale = 0.00035
        }
      })
      // Compact meshes can be shared directly. Clone before the rig adopts the animated nodes.
      const far = scene.getObjectByName("far")
      far?.removeFromParent()
      // Keep the artist's effect marker and articulated bell on the distant copy.
      if (far) for (const name of ["muzzle", "bell"]) {
        const node = scene.getObjectByName(name)
        if (node) far.add(node.clone())
      }
      distant.set(id, far ?? scene.clone())
      use(id, scene)
    }
  }
  const results = await Promise.allSettled(Array.from({ length: 3 }, worker))
  for (const result of results) if (result.status === "rejected") throw result.reason
}
