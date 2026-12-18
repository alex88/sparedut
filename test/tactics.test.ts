import { beforeAll, expect, test } from "bun:test"
import { BotBrain } from "../server/bot.ts"
import type { NavGraph } from "../server/nav.ts"
import { Room } from "../server/room.ts"
import { manoeuvre, Squad } from "../server/tactics.ts"
import { BUTTON } from "../shared/input.ts"
import { initPhysics } from "../shared/physics.ts"
import type { WorldView } from "../shared/sim/view.ts"

const graph: NavGraph = {
  points: [[0, 0, 0], [-6, 0, -2], [6, 0, -2], [0, 0, 5], [0, 0, 3]],
  edges: [[1, 2, 3], [0], [0], [0], []]
}

let room: Room
let world: WorldView
beforeAll(async () => {
  await initPhysics()
  room = new Room("TEST", "nessuno", "Test", "lan", {
    mode: "bataie", map: "glemone", minutes: 10, reach: "online", access: { kind: "open" }, level: "pari", ff: false, single: "cramar"
  })
  room.fillBots(3)
  room.start()
  room.step()
  const view = room.sim.view()
  const players = view.players.map((p, i) => ({
    ...p, team: i === 1 ? "malandanti" as const : "benandanti" as const,
    alive: true, hp: 100, body: { ...p.body, x: 0, y: 0, z: i === 1 ? -12 : 0 }
  }))
  world = { ...view, players, tick: 20, phase: { tag: "Live", ends: 500 } }
})

test("a report sends nearby allies to different flanks and expires without tracking the target", () => {
  const squad = new Squad()
  const [me, enemy, ally, other] = world.players
  squad.spot(me, enemy, world.tick)
  expect(squad.call(world, me)).toBeUndefined()
  expect(squad.call(world, enemy)).toBeUndefined()
  expect(squad.call(world, { ...ally, body: { ...ally.body, x: 50 } })).toBeUndefined()
  const call = squad.call(world, ally)!
  expect(call.at).toEqual([0, 0, -12])
  expect(squad.flank(call, ally)).toBe("left")
  expect(squad.flank(call, other)).toBe("right")
  expect(squad.flank(call, ally)).toBe("left")
  expect(squad.call({ ...world, rules: { ...world.rules, mode: "tampieste" } }, ally)).toBeUndefined()
  expect(squad.call({ ...world, tick: 121 }, ally)).toBeUndefined()
})

test("gunfire gives an approximate location, filtered by team, distance and time", () => {
  const [me, enemy, ally] = world.players
  const squad = new Squad()
  squad.gunshot(ally, [1, 0, 1], 20)
  squad.gunshot(enemy, [0, 0, 50], 20)
  expect(squad.heard(world, me)).toBeUndefined()
  squad.gunshot(enemy, [5.1, 1.4, -11.9], 20)
  expect(squad.heard(world, me)?.at).toEqual([4, 1.4, -12])
  expect(squad.heard({ ...world, tick: 155 }, me)).toBeUndefined()
  squad.clear()
  expect(squad.heard(world, me)).toBeUndefined()
})

test("cover is reachable and hides the crouching bot, flanks offer an exposed angle", () => {
  const { body } = world.players[0]
  const move = (side: "cover" | "left" | "right") =>
    manoeuvre(graph, (_, p) => p.z < 0 || p.y > 1, body, [0, 0, -12], side)
  expect(move("left")).toBe(graph.points[1])
  expect(move("right")).toBe(graph.points[2])
  expect(move("cover")).toBe(graph.points[3])
  expect(manoeuvre(graph, () => true, body, [0, 0, -12], "cover")).toBeNull()
})

test("a wounded bot backs into cover, crouches and stops shooting when sight is lost", () => {
  const [me, enemy] = world.players
  const wounded = { ...me, hp: 25 }
  const physics = { ...room.physics, lineOfSight: (a: {z: number}, b: {z: number}) => a.z < 1 && b.z < 1 }
  const brain = new BotBrain(me.session, "plevan", graph, physics, 3, new Squad())
  for (let tick = 20; tick < 72; tick++) brain.think({ ...world, tick, players: [wounded, enemy] })
  expect(brain.think({ ...world, tick: 72, players: [wounded, enemy] }).mz).toBeLessThan(-.8)
  const hidden = { ...wounded, body: { ...wounded.body, z: 5 } }
  const idle = brain.think({ ...world, tick: 73, players: [hidden, enemy] })
  expect(idle.buttons & BUTTON.crouch).toBeTruthy()
  expect(idle.buttons & BUTTON.fire).toBeFalsy()
  expect(idle.mz).toBe(0)
})
