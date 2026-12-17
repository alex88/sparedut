import { expect, test } from "bun:test"
import * as THREE from "three"
import { boom, clipOf, deathCamera, sampleClip, shortlist, type Frame } from "../client/replays.ts"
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
    shots: tick === 15 ? ["A"] : []
  }
}
const history = Array.from({ length: 11 }, (_, i) => sample(i * 3))
const clip = clipOf(history, event, teams, names)!

test("The last pose dies on its own tick, flashes play once and yaw crosses the short arc", () => {
  expect(clip.names).toEqual(["Ana", "Bepi"])
  const halfway = sampleClip(clip, 10.5, 9)
  expect(halfway.attacker.x).toBeCloseTo(0.84)
  expect(Math.abs(halfway.attacker.yaw)).toBeCloseTo(Math.PI)
  expect(sampleClip(clip, 16, 12).shot).toBe(true)
  expect(sampleClip(clip, 17, 16).shot).toBe(false)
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
