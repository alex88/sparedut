import { expect, test } from "bun:test"
import * as THREE from "three"
import { createFx } from "../client/fx.ts"
import { setup, frame, hands } from "./viewmodel-setup.ts"
import { WEAPON_IDS } from "../shared/weapons.ts"

test.each(["sgnape", "mine"] as const)("%s moves the support hand off every weapon and back without adding an arm", async kind => {
  const vm = await setup()
  for (const id of WEAPON_IDS) {
    vm.setWeapon(id)
    for (let i = 0; i < 5; i++) vm.update(.1, frame)
    const rest = hands(vm)
    const positions = rest.map(o => o.position.clone())
    vm.deploy(kind)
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
  vm.deploy("sgnape")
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

test("one visible item until release, with a rising throw and a low mine placement", async () => {
  const vm = await setup()
  vm.resetWeapon("cramar")
  const wrist = vm.scene.getObjectByName("left-hand")!
  const position = new THREE.Vector3()
  for (const kind of ["sgnape", "mine"] as const) {
    vm.deploy(kind)
    const held: string[] = []
    let y = 0
    for (let i = 1; i <= 40; i++) {
      vm.update(1 / 60, frame)
      const props: string[] = []
      vm.scene.traverseVisible(o => {
        if (o.name === "sgnape-bottle" || o.name === "raibl-mine") props.push(o.name)
      })
      expect(props.length).toBeLessThanOrEqual(1)
      const prop = props[0] ?? "empty"
      if (held.at(-1) !== prop) held.push(prop)
      if (i === 10) {
        expect(vm.release?.kind).toBe(kind)
        expect(vm.release!.fraction).toBeLessThan(0)
        y = wrist.getWorldPosition(position).y
      }
      if (i === 15) {
        const rise = wrist.getWorldPosition(position).y - y
        expect(kind === "mine" ? -rise : rise).toBeGreaterThan(.04)
      }
      if (i === 18) {
        expect(prop).toBe("empty")
        expect(vm.release!.fraction).toBeGreaterThan(0)
        expect(vm.release!.fraction).toBeLessThan(1)
      }
      if (i >= 24) expect(vm.release).toBeNull()
    }
    expect(held).toEqual(["empty", kind === "mine" ? "raibl-mine" : "sgnape-bottle", "empty"])
  }
})

test("the handoff hides only my mine, then restores full-size world models when the pool is reused", async () => {
  const vm = await setup()
  const scene = new THREE.Scene()
  const fx = createFx(scene)
  const mines = () => scene.children.filter(o => o.visible && o.name === "raibl-mine")
  const list = [["mine", 0, 0, -3], ["mine", 4, 0, -6]] as const
  vm.resetWeapon("cramar")
  vm.deploy("mine")
  vm.update(.1, frame)
  fx.projectiles(list, new Map([[0, vm.release!]]))
  expect(mines().map(o => o.position.x)).toEqual([4])
  vm.update(.1, frame)
  vm.update(.08, frame)
  fx.projectiles(list, new Map([[0, vm.release!]]))
  expect(mines()).toHaveLength(2)
  expect(mines()[0].position.z).toBeGreaterThan(-3)
  expect(mines()[0].scale.x).toBeLessThan(1)
  expect(mines()[1].position.x).toBe(4)
  fx.projectiles([list[1]])
  expect(mines()).toHaveLength(1)
  expect(mines()[0].scale.x).toBe(1)
  expect(mines()[0].quaternion.angleTo(new THREE.Quaternion())).toBeCloseTo(0)
  vm.resetWeapon("cramar")
  expect(vm.release).toBeNull()
})

test("remote hands release from shoulder height for throws and below the belt for mines", async () => {
  await setup()
  const { throwing } = await import("../client/models/throw.ts")
  const spine = new THREE.Group()
  spine.position.set(1, 1, 2)
  const arm = throwing(spine)
  for (const kind of ["mine", "sgnape"] as const) {
    arm.start(kind)
    const target = new THREE.Vector3()
    for (let i = 0; i < 10; i++) {
      arm.step(1 / 60)
      arm.pose(target.set(0, .35, -.38))
    }
    expect(spine.children.filter(c => c.visible)).toHaveLength(1)
    expect(arm.release?.fraction).toBe(-1)
    arm.step(.07)
    arm.pose(target)
    expect(spine.children.some(c => c.visible)).toBeFalse()
    expect(arm.release?.kind).toBe(kind)
    expect(arm.release!.origin.y > 1.4).toBe(kind === "sgnape")
    const point = arm.release!.origin.clone()
    spine.position.x += 3
    arm.step(.02)
    arm.pose(target)
    expect(arm.release!.origin.equals(point)).toBeTrue()
    arm.reset()
    expect(arm.release).toBeNull()
  }
  arm.dispose()
})
