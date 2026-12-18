import { expect, test } from "bun:test"
import * as THREE from "three"
import { clearance, drawWeapon, recoil } from "../client/models/handling.ts"
import { WEAPONS, WEAPON_IDS, type WeaponId } from "../shared/weapons.ts"
import { frame, hands, setup } from "./viewmodel-setup.ts"

test("a switch can reverse without a jump and a replacement selection draws only the last choice", () => {
  const draw = drawWeapon(0)
  const changes: WeaponId[] = []
  let current: WeaponId = "cramar"
  const step = (dt: number) => draw.step(dt, current, id => {
    changes.push(id)
    current = id
  })
  draw.select("mandi")
  const midway = step(.076)
  draw.select("cramar")
  expect(step(0)).toBeCloseTo(midway, 8)
  expect(step(.18)).toBe(0)
  draw.select("mandi")
  step(.062)
  draw.select("mulin")
  step(.058)
  expect(step(.18)).toBeCloseTo(0, 7)
  expect(changes).toEqual(["mulin"])
  draw.select("doplete")
  const raising = step(.205)
  draw.select("cjampanili")
  expect(step(0)).toBeCloseTo(raising, 8)
  expect(step(.3)).toBeCloseTo(0, 7)
  expect(changes).toEqual(["mulin", "doplete", "cjampanili"])
})

test("recoil accumulates without snapping, is braced in aim and returns at the same rate at 30 and 120 fps", () => {
  const slow = recoil(), fast = recoil(), aimed = recoil()
  for (let shot = 0; shot < 8; shot++) {
    const before = slow.pitch
    slow.fire("cramar")
    fast.fire("cramar")
    aimed.fire("cramar", 1)
    expect(slow.pitch).toBe(before)
    for (let i = 0; i < 3; i++) {
      slow.step(1 / 30)
      aimed.step(1 / 30)
      for (let j = 0; j < 4; j++) fast.step(1 / 120)
      expect(slow.back).toBeCloseTo(fast.back, 6)
      expect(slow.pitch).toBeCloseTo(fast.pitch, 6)
      expect(slow.roll).toBeCloseTo(fast.roll, 6)
      if (!i) expect(aimed.pitch).toBeLessThan(slow.pitch)
    }
  }
  slow.step(1)
  expect(slow.pitch).toBe(0)
  expect(slow.back).toBe(0)
  expect(slow.roll).toBe(0)
})

test("each reload retains one pair of hands and recovers its grip after a throw or a switch", async () => {
  const vm = await setup()
  const wrists = new Set<THREE.Object3D>()
  for (const id of WEAPON_IDS) {
    vm.setWeapon(id)
    for (let k = 0; k < 5; k++) vm.update(.1, frame)
    const normal = hands(vm)
    normal.forEach(hand => wrists.add(hand))
    const poses = normal.map(hand => hand.position.clone())
    const n = WEAPONS[id].magazine
    if (!WEAPONS[id].reloadTicks) continue
    for (let k = 0; k < 120; k++) {
      if (k === 33) vm.deploy("sgnape")
      vm.update(1 / 60, { ...frame, mag: 0, reloadRounds: n, reload: k / 120, reloadHens: id === "gjalinis" ? n : 0 })
      const active = hands(vm)
      expect(active.length).toBeLessThanOrEqual(2)
      active.forEach(hand => wrists.add(hand))
      const marker = vm.muzzleWorld(new THREE.Vector3())
      expect(marker.toArray().every(Number.isFinite)).toBe(true)
    }
    vm.update(1 / 60, frame)
    expect(hands(vm)).toHaveLength(normal.length)
    normal.forEach((hand, i) => expect(hand.position.equals(poses[i])).toBe(true))
  }
  expect(wrists.size).toBe(2)
})

test("one free barrel only ejects one shell and a short reserve only fills one", async () => {
  const vm = await setup()
  vm.setWeapon("doplete")
  // The detailed shell nodes arrive while the barrels are already open.
  const part = new THREE.Group()
  const shells = ["shells0", "shells1"].map(name => Object.assign(new THREE.Group(), { name }))
  part.add(...shells)
  const pose = (mag: number, reload: number) => vm.update(.1, { ...frame, mag, reload, reloadRounds: 1 })
  pose(1, .19)
  vm.remodel("doplete", part)
  pose(1, .32)
  expect(shells[0].parent!.position.z).toBeGreaterThan(.01)
  expect(shells[1].parent!.position.z).toBe(0)
  pose(1, .59)
  expect(shells[0].parent!.visible).toBe(true)
  expect(shells[1].parent!.visible).toBe(true)
  pose(0, .59)
  expect(shells[1].parent!.visible).toBe(false)
})

test("the rifle advances only the available rounds, the shooting hand works the bolt and released fingers extend", async () => {
  const vm = await setup()
  vm.setWeapon("cjampanili")
  for (let i = 0; i < 5; i++) vm.update(.1, frame)
  const right = vm.scene.getObjectByName("right-hand")!
  const finger = vm.scene.getObjectByName("left-index-1")!
  const grip = Math.abs(finger.rotation.y)
  vm.fire()
  for (let i = 0; i < 4; i++) vm.update(.1, frame)
  expect(right.position.z).toBeGreaterThan(.075)
  const tray = vm.scene.getObjectByName("charger")!
  const rounds = (p: number) => {
    vm.update(.016, { ...frame, mag: 1, reload: p, reloadRounds: 2 })
    return tray.children.filter(o => o.visible && tray.visible).length
  }
  expect(rounds(.34)).toBe(2)
  expect(rounds(.55)).toBe(1)
  expect(rounds(.79)).toBe(0)
  vm.update(.1, frame)
  vm.deploy("sgnape")
  for (let i = 0; i < 4; i++) vm.update(.1, frame)
  expect(Math.abs(finger.rotation.y)).toBeLessThan(grip * .25)
})


test("the barrel tucks at a right jamb, clears short guns and returns smoothly", () => {
  const eye = new THREE.PerspectiveCamera()
  const motion = clearance(eye)
  const jamb = (_: THREE.Vector3Like, dir: THREE.Vector3Like, range: number) =>
    dir.z < 0 && dir.x > .05 && range > .72 ? { dist: .72, normal: { x: 0, y: 0, z: 1 }, door: 0 } : null
  const probe = (length: number) => motion.step(.1, jamb, length, 0, -.12, 1)
  expect(probe(.46).tucked).toBe(0)
  const near = probe(1.13)
  expect(near.sideways).toBeGreaterThan(.8)
  expect(probe(.46).tucked).toBeLessThan(near.tucked)
  for (let i = 0; i < 10; i++) probe(.46)
  expect(probe(.46).tucked).toBeCloseTo(0, 4)
  eye.rotateY(Math.PI)
  expect(probe(1.13).tucked).toBeCloseTo(0, 4)
})

test("inspection shows a loaded magazine only when it holds rounds and is interrupted by combat", async () => {
  const vm = await setup()
  const cues: string[] = []
  const round = vm.scene.getObjectByName("inspection-round")!
  for (const id of WEAPON_IDS) {
    if (!WEAPONS[id].reloadTicks) continue
    for (const mag of [0, 1]) {
      vm.resetWeapon(id)
      vm.inspect({ play: name => cues.push(name) })
      for (let i = 0; i < 114; i++) {
        vm.update(1 / 60, { ...frame, mag })
        if (i === 43) expect(round.visible).toBe(!!mag && (id === "mandi" || id === "cramar"))
        expect(hands(vm).length).toBeLessThanOrEqual(2)
      }
      expect(round.visible).toBeFalse()
    }
  }
  vm.resetWeapon("cramar")
  cues.length = 0
  vm.inspect({ play: name => cues.push(name) })
  for (let i = 0; i < 43; i++) vm.update(1 / 60, { ...frame, mag: 4 })
  expect(round.visible).toBeTrue()
  vm.fire()
  for (let i = 0; i < 70; i++) vm.update(1 / 60, { ...frame, mag: 3 })
  expect(round.visible).toBeFalse()
  expect(cues).toEqual(["reload_release"])
})
