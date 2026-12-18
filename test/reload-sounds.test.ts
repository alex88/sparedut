import { expect, test } from "bun:test"
import { reloadSounds } from "../client/audio/reload.ts"
import { spatialEffect } from "../client/audio/acoustics.ts"
import { renderSound, SFX } from "../client/audio/sfx.ts"
import type { SoundName } from "../client/contracts.ts"
import { WEAPONS, WEAPON_IDS, type WeaponId } from "../shared/weapons.ts"

function listen(id: WeaponId, mag = 0, reserve = 100, fps = 60) {
  const events: SoundName[] = []
  const step = reloadSounds(id, { play: name => events.push(name) }, { mag, reserve })
  const frames = WEAPONS[id].reloadTicks * fps / 60
  for (let i = 0; i < frames; i++) step(i / frames)
  return events
}

test("every reloadable weapon has a distinct sequence independent of frame rate", () => {
  const patterns = new Set<string>()
  for (const id of WEAPON_IDS) {
    const sounds = listen(id)
    if (!WEAPONS[id].reloadTicks) {
      expect(sounds).toEqual([])
      continue
    }
    expect(sounds.length).toBeGreaterThan(1)
    expect(listen(id, 0, 100, 15)).toEqual(sounds)
    expect(listen(id, 0, 100, 120)).toEqual(sounds)
    patterns.add(sounds.join("/"))
  }
  expect(patterns.size).toBe(WEAPON_IDS.filter(id => WEAPONS[id].reloadTicks).length)
})

test("slide lock, ejected shells, partial magazines and limited reserves follow the visible ammunition", () => {
  expect(listen("mandi")).not.toContain("reload_pull")
  expect(listen("mandi", 0)).toContain("reload_close")
  expect(listen("mandi", 1)).not.toContain("reload_close")
  expect(listen("cramar", 0)).toContain("reload_pull")
  expect(listen("cramar", 1)).not.toContain("reload_pull")
  const count = (id: WeaponId, mag: number, reserve: number, sound: SoundName) =>
    listen(id, mag, reserve).filter(name => name === sound).length
  expect(count("cjampanili", 0, 10, "reload_round")).toBe(5)
  expect(count("cjampanili", 3, 10, "reload_round")).toBe(2)
  expect(count("cjampanili", 2, 1, "reload_round")).toBe(1)
  expect(count("doplete", 0, 1, "reload_eject")).toBe(2)
  expect(count("doplete", 0, 1, "reload_round")).toBe(1)
  expect(count("doplete", 1, 3, "reload_eject")).toBe(1)
  expect(count("doplete", 0, 2, "reload_round")).toBe(2)
  expect(count("miedi", 45, 10, "reload_pump")).toBe(3)
})

test("a paused drum reload stays silent and a returning tab skips obsolete cues", () => {
  const played: SoundName[] = []
  const step = reloadSounds("cramar", { play: name => played.push(name) }, { mag: 0, reserve: 30 })
  for (let i = 0; i < 80; i++) step(.2)
  expect(played).toEqual(["reload_release"])
  step(.79)
  step(.855)
  step(1)
  expect(played).toEqual(["reload_release", "reload_pull", "reload_close"])
})

test("each nearby reload cue follows the moving avatar", () => {
  const xs: number[] = []
  const step = reloadSounds("gjalinis", { play: (_, options) => xs.push(options!.at![0]) })
  step(.07, { x: 2, y: 1, z: 0 })
  step(.87, { x: 4, y: 1, z: 0 })
  expect(xs).toEqual([2, 4])
})

test("mechanical cues have distinct, bounded spatial samples", () => {
  for (const name of Object.keys(SFX) as SoundName[]) {
    if (!name.startsWith("reload_")) continue
    expect(spatialEffect(name)).toBe(true)
    const variants = renderSound(name)
    const energy = variants.map(b => {
      expect(b.every(v => Number.isFinite(v) && Math.abs(v) <= 1)).toBe(true)
      return b.reduce((sum, v) => sum + v * v, 0)
    })
    expect(Math.min(...energy)).toBeGreaterThan(1)
    expect(new Set(energy).size).toBeGreaterThan(1)
  }
})
