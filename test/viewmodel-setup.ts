import * as THREE from "three"
import type { Viewmodel, ViewmodelFrame } from "../client/contracts.ts"

// Texture painting doesn't need a real canvas to exercise the first-person rig.
const paint: object = new Proxy(() => paint, { get: () => paint, set: () => true, apply: () => paint })
export async function withCanvas<T>(run: () => Promise<T>) {
  const prior = globalThis.document
  try {
    Object.assign(globalThis, { document: { createElement: () => ({ getContext: () => paint }) } })
    return await run()
  } finally {
    if (prior) globalThis.document = prior
    else Reflect.deleteProperty(globalThis, "document")
  }
}

export function setup() {
  return withCanvas(async () => {
    const { createViewmodel } = await import("../client/viewmodel.ts")
    return createViewmodel(new THREE.PerspectiveCamera())
  })
}

export const frame: ViewmodelFrame = {
  speed: 0, grounded: true, aiming: false, sprinting: false, crouch: false, lookDx: 0, lookDy: 0,
  sgnape: false, spin: 0, henAtMouth: false, reloadHens: 0, reload: null
}

export function hands(vm: Viewmodel) {
  const visible: THREE.Object3D[] = []
  vm.scene.traverseVisible(o => { if (o.userData.keep) visible.push(o) })
  return visible
}
