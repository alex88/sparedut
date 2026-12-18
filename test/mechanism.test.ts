import { expect, test } from "bun:test"
import type { GameAudio } from "../client/contracts.ts"
import { frame, setup } from "./viewmodel-setup.ts"

test("Bolt action ejects and feeds once, even across slow frames, and cancels on reload", async () => {
  const vm = await setup()
  vm.resetWeapon("cjampanili")
  const cues: string[] = []
  const audio = { play: (name: string) => cues.push(name) } satisfies Pick<GameAudio, "play">
  vm.fire(audio)
  for (let i = 0; i < 5; i++) vm.update(0.1, frame)
  expect(vm.scene.getObjectByName("ammunition")!.visible).toBe(true)
  for (let i = 0; i < 6; i++) vm.update(0.1, frame)
  expect(cues).toEqual(["reload_pull", "reload_eject", "reload_close"])
  vm.fire(audio)
  for (let i = 0; i < 9; i++) vm.update(0.1, { ...frame, reload: 0.2 })
  expect(cues.length).toBe(3)
})

test("Trigger, feeding, residue and heat follow shots and clear on respawn", async () => {
  const vm = await setup()
  const part = (name: string) => vm.scene.getObjectByName(name)!
  vm.resetWeapon("cramar")
  vm.update(0.05, frame)
  const rest = part("trigger").rotation.x
  vm.fire()
  vm.update(0.05, frame)
  expect(part("trigger").rotation.x).toBeLessThan(rest)
  expect(part("ammunition").visible).toBe(true)
  vm.update(0.1, frame)
  expect(part("residual-smoke").visible).toBe(true)
  expect(part("hot-barrel").visible).toBe(false)
  for (let i = 0; i < 12; i++) {
    vm.fire()
    vm.update(0.08, frame)
  }
  expect(part("hot-barrel").visible).toBe(true)
  vm.setWeapon("mandi")
  for (let i = 0; i < 10; i++) vm.update(0.05, frame)
  expect(part("hot-barrel").visible).toBe(false)
  vm.setWeapon("cramar")
  for (let i = 0; i < 10; i++) vm.update(0.05, frame)
  expect(part("hot-barrel").visible).toBe(true)
  vm.resetWeapon("cramar")
  vm.update(0.05, frame)
  expect(part("hot-barrel").visible).toBe(false)
  expect(part("residual-smoke").visible).toBe(false)
})
