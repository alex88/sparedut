import type { BufferAttribute, InstancedMesh } from "three"

/** A pool rewrites its entire live prefix. A second simulation update
 * before a render supersedes, rather than appends to, the previous range. */
export function uploadPrefix(attr: BufferAttribute, count: number) {
  attr.clearUpdateRanges()
  if (!count) return
  attr.addUpdateRange(0, count * attr.itemSize)
  attr.needsUpdate = true
}

export function instances(mesh: InstancedMesh, count: number) {
  mesh.count = count
  mesh.visible = count > 0
  uploadPrefix(mesh.instanceMatrix, count)
  if (mesh.instanceColor) uploadPrefix(mesh.instanceColor, count)
}
