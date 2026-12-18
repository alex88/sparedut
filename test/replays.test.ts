import { expect, test } from "bun:test"
import * as THREE from "three"
import { Game } from "../client/game.ts"
import {
  boom,
  clipOf,
  deathCamera,
  followThrough,
  killcamCue,
  KILLCAM_LEAD,
  KILLCAM_SECONDS,
  Playback,
  sampleClip,
  shortlist,
  type Frame
} from "../client/replays.ts"
import { EYE_CROUCH, EYE_STAND, TICK_RATE } from "../shared/movement.ts"
import { RESPAWN_TICKS, SHIELD_TICKS } from "../shared/sim/rules.ts"
import { setup, hands, frame as standing } from "./viewmodel-setup.ts"
import type { SnapOther } from "../shared/protocol.ts"
import type { Team } from "../shared/map.ts"
const teams = new Map<string, Team>([
  ["A", "benandanti"],
  ["B", "malandanti"]
])
const names = new Map([
  ["A", "Ana"],
  ["B", "Bepi"]
])
const event = { t: "kill", k: "A", v: "B", h: false, n: 1, w: "cramar" } as const
function sample(tick: number): Frame {
  const a: SnapOther = {
    id: "A",
    x: tick * 0.08,
    y: 0,
    z: 13,
    yaw: tick < 12 ? 3.12 : -3.12,
    pitch: 0,
    vx: 4,
    vy: 0,
    vz: 0,
    f: 5,
    hp: 100,
    w: "cramar"
  }
  const v: SnapOther = { ...a, id: "B", x: 5, z: 0, f: tick === 30 ? 4 : 5 }
  return {
    tick,
    players: new Map([
      ["A", a],
      ["B", v]
    ]),
    shots: tick === 15 ? [{ t: "shot", s: "A", w: "cramar", o: [0, 1.6, 0], e: [], hw: [] }] : []
  }
}
const history = Array.from({ length: 11 }, (_, i) => sample(i * 3))
const clip = clipOf(history, event, teams, names)!

test("replay draws keep the live light count, mute flashes and restore the scene even after a failed draw", () => {
  const scene = new THREE.Scene()
  const root = new THREE.Group()
  const sun = new THREE.DirectionalLight(0xffffff, 3)
  root.add(sun)
  const actor = new THREE.Group()
  const lights = Array.from({ length: 4 }, (_, i) => new THREE.PointLight(0xffffff, i + 1))
  scene.add(root, actor, ...lights)
  const group = new THREE.Group()
  for (const count of [0, 2, 4]) {
    lights.forEach((light, i) => { light.visible = i < count })
    for (const film of ["kill", "tour", "best"]) {
      const render = () => {
        expect(group.parent).toBe(film === "tour" ? null : scene)
        expect(actor.visible).toBeFalse()
        expect(root.visible && sun.visible).toBeTrue()
        expect(sun.intensity).toBe(3)
        expect(lights.filter(l => l.visible)).toHaveLength(count)
        expect(lights.every((l, i) => l.intensity === (i < count ? 0 : i + 1))).toBeTrue()
        if (film === "best") throw new Error("interrupted draw")
      }
      const stage = { scene, look: { render }, renderer: { info: { reset() {} } } }
      const draw = () => Game.prototype.render.call({ stage, world: { root }, playback: { group }, film } as unknown as Game)
      if (film === "best") expect(draw).toThrow("interrupted draw")
      else draw()
      expect(group.parent).toBeNull()
      expect(actor.visible).toBeTrue()
      expect(lights.every((l, i) => l.visible === (i < count) && l.intensity === i + 1)).toBeTrue()
    }
  }
})

test("The last pose dies on its own tick, flashes play once and yaw crosses the short arc", () => {
  expect(clip.names).toEqual(["Ana", "Bepi"])
  const halfway = sampleClip(clip, 10.5, 9)
  expect(halfway.attacker.x).toBeCloseTo(0.84)
  expect(Math.abs(halfway.attacker.yaw)).toBeCloseTo(Math.PI)
  expect(sampleClip(clip, 16, 12).shot?.t).toBe("shot")
  expect(sampleClip(clip, 17, 16).shot).toBeUndefined()
  expect(sampleClip(clip, 29.9, 17).victim.f & 1).toBe(1)
  expect(sampleClip(clip, 30, 29.9).victim.f & 1).toBe(0)
  expect(sampleClip(clip, 55, 30).victim.f & 1).toBe(0)
})
test("No kill view for absent players, respawn jumps, self damage or broken history", () => {
  const record = (f: Frame[]) => clipOf(f, event, teams, names)
  expect(record(history.slice(6))).toBeNull()
  expect(clipOf(history, { ...event, k: null }, teams, names)).toBeNull()
  expect(clipOf(history, { ...event, k: "B" }, teams, names)).toBeNull()
  const frame = sample(21)
  const a = frame.players.get("A")!
  const frames = [...history.slice(0, 7), frame, ...history.slice(8)]
  frame.players.delete("A")
  expect(record(frames)).toBeNull()
  frame.players.set("A", { ...a, x: 24 })
  expect(record(frames)).toBeNull()
  frame.players.set("A", { ...a, f: 0 })
  expect(record(frames)).toBeNull()
  expect(record([sample(0), sample(3), sample(30)])).toBeNull()
})
test("Only three separate highlights survive, in score order", () => {
  let clips = shortlist([], clip)
  for (const i of [1, 2, 3, 4]) clips = shortlist(clips, { ...clip, end: clip.end + 150 * i, rank: 10 * i })
  expect(shortlist(clips, { ...clip, end: clip.end + 451, rank: 31 }).map((c) => c.rank)).toEqual([40, 31, 20])
})
test("A low ceiling shortens the full boom and reduced motion keeps the camera still", () => {
  const pivot = new THREE.Vector3(5, 2, 2)
  const offset = new THREE.Vector3(2, 3, 0)
  const goal = boom(new THREE.Vector3(), pivot, offset, () => ({ dist: 0.68, normal: { x: 0, y: -1, z: 0 }, door: null }))
  expect(goal.distanceTo(pivot)).toBeCloseTo(0.5)
  const camera = new THREE.PerspectiveCamera()
  deathCamera(camera, pivot, null, 0, 0.2, () => null, true)
  const pos = camera.position.clone()
  deathCamera(camera, pivot, new THREE.Vector3(13, 2, 8), 0, 1.9, () => null, true)
  expect(camera.position.equals(pos)).toBe(true)
})

test("only start a fresh killcam after a full second on the death screen", () => {
  expect(killcamCue(0, 0)).toBe("wait")
  expect(killcamCue(0.999, TICK_RATE + 2)).toBe("wait")
  expect(killcamCue(1, TICK_RATE)).toBe("play")
  expect(killcamCue(1.05, TICK_RATE + 3)).toBe("play")
  expect(killcamCue(2, 2 * TICK_RATE)).toBe("discard")
  // The hit precedes the respawn. The full film leaves time on the shield.
  expect(TICK_RATE + KILLCAM_LEAD).toBeLessThan(RESPAWN_TICKS)
  expect(KILLCAM_SECONDS).toBeGreaterThanOrEqual(3)
  expect((1 + KILLCAM_SECONDS) * TICK_RATE).toBeLessThan(RESPAWN_TICKS + SHIELD_TICKS - 20)
})

test("the killcam retains a longer lead than highlights and only follows the recorded shooter after impact", () => {
  const frames = Array.from({ length: 71 }, (_, i) => sample(3 * i))
  const pov = clipOf(frames, event, teams, names, KILLCAM_LEAD)!
  const best = clipOf(frames, event, teams, names)!
  expect(pov.end - pov.samples[0].tick).toBe(KILLCAM_LEAD)
  expect(best.end - best.samples[0].tick).toBe(90)
  const last = pov.samples.at(-1)!
  for (let i = 1; i <= 30; i++) followThrough(pov, sample(pov.end + i * 3))
  expect(pov.samples.at(-1)!.tick - pov.samples[0].tick).toBe(KILLCAM_SECONDS * TICK_RATE)
  expect(pov.samples.at(-1)!.victim).toBe(last.victim)
  expect(pov.samples.at(-1)!.attacker.x).toBeGreaterThan(last.attacker.x)
  expect(best.samples.at(-1)!.tick).toBe(best.end)
})

test("first person uses recorded eyes, aim, shots and hands through the fall, with no shooter body", async () => {
  const rig = await setup()
  const camera = new THREE.PerspectiveCamera()
  const teamsDrawn: Team[] = []
  const deaths: boolean[] = []
  const playback = new Playback((team) => {
    teamsDrawn.push(team)
    return {
      object: new THREE.Group(),
      setLabelVisible() {},
      setTeam() {},
      hit() {},
      flash() {},
      reload() {},
      deploy() {},
      shock() {},
      release: null,
      muzzleWorld: () => null,
      soles() {},
      dispose() {},
      update(_dt, pose) {
        deaths.push(!pose.alive)
      }
    }
  })
  const pov = clipOf(history, event, teams, names, KILLCAM_LEAD)!
  const render = (time: number) => playback.killcam(pov, time, camera, () => null, rig, 80, [])
  const impact = KILLCAM_LEAD / TICK_RATE
  const crouch = sample(33)
  const a = crouch.players.get("A")!
  crouch.players.set("A", { ...a, f: 7, pitch: -0.28, yaw: 0.14 })
  followThrough(pov, { ...crouch, shots: [{ t: "launch", k: "mine", s: "A" }] })
  render(0)
  expect(camera.position.y).toBeCloseTo(EYE_STAND)
  expect(camera.rotation.y).toBeCloseTo(3.12)
  expect(hands(rig)).toHaveLength(2)
  expect(render(impact / 2 + 0.01).shot?.t).toBe("shot")
  expect(render(impact / 2 + 0.02).shot).toBeUndefined()
  render(impact)
  expect(deaths.at(-1)).toBe(true)
  for (let i = 1; i <= 60; i++) {
    render(impact + i / TICK_RATE)
    if (i === 6) expect(rig.release?.kind).toBe("mine")
  }
  expect(rig.release).toBeNull()
  expect(camera.position.y).toBeCloseTo(EYE_CROUCH)
  expect(camera.rotation.x).toBeCloseTo(-0.28)
  expect(camera.rotation.y).toBeCloseTo(0.14)
  expect(camera.position.x).toBeCloseTo(a.x)
  expect(teamsDrawn).toEqual(["malandanti"])
  expect(hands(rig)).toHaveLength(2)
  playback.reset()
  expect(playback.group.children).toHaveLength(0)
  rig.setWeapon("mulin")
  rig.deploy("sgnape")
  rig.resetWeapon("mandi")
  rig.update(1 / 60, standing)
  expect(hands(rig)).toHaveLength(1)
})
