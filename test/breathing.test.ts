import { expect, test } from "bun:test"
import * as THREE from "three"
import { frame, setup } from "./viewmodel-setup.ts"

test("resting shoulders breathe at the hip, steady in aim and stay put on pause", async () => {
  const vm = await setup()
  vm.setWeapon("cramar")
  const grip = vm.scene.getObjectByName("right-hand")!
  const point = new THREE.Vector3()
  function travel(aiming: boolean, crouch: boolean) {
    const input = { ...frame, aiming, crouch }
    // Wait for the draw, stance and aim blends to settle.
    for (let i = 0; i < 120; i++) vm.update(1 / 60, input)
    const range = new THREE.Box3()
    let last = grip.getWorldPosition(point).clone()
    for (let i = 0; i < 300; i++) {
      vm.update(1 / 60, input)
      grip.getWorldPosition(point)
      expect(point.distanceTo(last)).toBeLessThan(.0007)
      range.expandByPoint(point)
      last.copy(point)
    }
    vm.update(0, input)
    expect(grip.getWorldPosition(point).distanceTo(last)).toBeLessThan(.000001)
    return range.getSize(point).clone()
  }
  const standing = travel(false, false)
  expect(standing.y).toBeCloseTo(.017, 4)
  expect(standing.x).toBeGreaterThan(.005)
  expect(standing.z).toBeLessThan(standing.y)
  expect(travel(true, false).y).toBeLessThan(.002)
  expect(travel(false, true).y).toBeLessThan(standing.y * .6)
})

test("a stationary grip recovers smoothly after running and agrees across frame rates", async () => {
  async function pose(hz: number) {
    const vm = await setup()
    vm.setWeapon("mandi")
    const run = { ...frame, speed: 6, sprinting: true }
    for (let i = 0; i < hz * 2; i++) vm.update(1 / hz, run)
    for (let i = 0; i < hz * 3; i++) vm.update(1 / hz, frame)
    return vm.muzzleWorld(new THREE.Vector3())
  }
  expect((await pose(30)).distanceTo(await pose(120))).toBeLessThan(.00001)
})
