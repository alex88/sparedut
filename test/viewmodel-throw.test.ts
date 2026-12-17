import { expect, test } from "bun:test"
import * as THREE from "three"
import type { Viewmodel, ViewmodelFrame } from "../client/contracts.ts"
import { WEAPON_IDS } from "../shared/weapons.ts"

// Texture painting doesn't need a real canvas to exercise the first-person rig.
const paint: object = new Proxy(() => paint, { get: () => paint, set: () => true, apply: () => paint })
async function setup() {
  const prior = globalThis.document
  try {
    Object.assign(globalThis, { document: { createElement: () => ({ getContext: () => paint }) } })
    const { createViewmodel } = await import("../client/viewmodel.ts")
    return createViewmodel(new THREE.PerspectiveCamera())
  } finally {
    if (prior) globalThis.document = prior
    else Reflect.deleteProperty(globalThis, "document")
  }
}

const frame: ViewmodelFrame = {
  speed: 0, grounded: true, aiming: false, sprinting: false, crouch: false, lookDx: 0, lookDy: 0,
  sgnape: false, spin: 0, henAtMouth: false, reloadHens: 0, reload: null
}

function hands(vm: Viewmodel) {
  const visible: THREE.Object3D[] = []
  vm.scene.traverseVisible(o => { if (o.userData.keep) visible.push(o) })
  return visible
}

test("a throw moves the support hand off the weapon and back without adding an arm", async () => {
  const vm = await setup()
  for (const id of WEAPON_IDS) {
    vm.setWeapon(id)
    for (let i = 0; i < 5; i++) vm.update(.1, frame)
    const rest = hands(vm)
    const positions = rest.map(o => o.position.clone())
    vm.throwBomb()
    for (let i = 1; i <= 38; i++) {
      vm.update(1 / 60, frame)
      const visible = hands(vm)
      expect(visible.length).toBeLessThanOrEqual(2)
      if (i === 15) {
        expect(visible).toHaveLength(2)
        expect(rest.every(o => visible.includes(o))).toBe(true)
        if (rest.length === 2) expect(rest.some((o, j) => o.position.distanceTo(positions[j]) > .1)).toBe(true)
      }
    }
    expect(hands(vm)).toHaveLength(rest.length)
    for (const [j, o] of rest.entries()) {
      expect(o.position.equals(positions[j])).toBe(true)
      expect(o.quaternion.angleTo(new THREE.Quaternion())).toBeCloseTo(0)
    }
  }
})

test("a throw respects a hidden viewmodel and a weapon change into a reload", async () => {
  const vm = await setup()
  vm.setWeapon("cramar")
  vm.throwBomb()
  vm.setVisible(false)
  vm.update(.1, frame)
  expect(hands(vm)).toHaveLength(0)
  vm.setVisible(true)
  vm.setWeapon("mandi")
  const reloading = { ...frame, reload: .5 }
  for (let i = 0; i < 7; i++) {
    vm.update(.1, reloading)
    expect(hands(vm)).toHaveLength(2)
  }
  vm.update(.1, frame)
  expect(hands(vm)).toHaveLength(1)
})
