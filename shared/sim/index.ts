/**
 * A room's simulation, ready for the host: intents in, view and events out.
 */
import { Random, type HostClock } from "@typeonce/ritmo"
import { MODE_OBJECTIVE, MODES, type ModeId } from "../folklore.ts"
import type { PlayerInput } from "../input.ts"
import type { Team } from "../map.ts"
import type { PhysicsWorld } from "../physics.ts"
import type { PrimaryId } from "../weapons.ts"
import type { GameEvent } from "./events.ts"
import { freshDoors, freshPanels, freshPickups, freshTurrets, FRESH_CART, FRESH_FLAGS, FRESH_HILL } from "./rules.ts"
import { simulate } from "./schedule.ts"
import type { Device } from "../devices.ts"
import { CancelCountdown, SetSingle, ChangePrimary, ChangeTeam, Game, InputArrived, Join, Leave, Match, Physics, ReportInterface, GoToStation, StartMatch, StepUnavailable, Training, type PostValue, type RulesValue } from "./schema.ts"
import type { InterfaceAction } from "../training/interface.ts"
import { isTraining, STATION_IDS, type StationId, type StepId } from "../training/index.ts"
import { arrival, FIRST_START, type TrainingStart } from "../training/start.ts"
import { ReadOutbox, ViewWorld, type WorldView } from "./view.ts"

export interface SimOptions {
  readonly mode: ModeId
  readonly minutes: number
  readonly scoreLimit?: number
  readonly friendlyFire?: boolean
  /** Single weapon: the one primary everybody carries; absent or null, off. A training never has it. */
  readonly single?: PrimaryId | null
  readonly seed: number
  /** The map's physics world: the match map is its map. */
  readonly physics: PhysicsWorld
  /** A training's start, from its request; a training without one starts at station 1. */
  readonly training?: TrainingStart
}

export type Sim = ReturnType<typeof createSim>

/** The room's Ritmo runtime; `debug` is used by the devtools (lint, sessions). */
export function makeRuntime(options: SimOptions, debug?: { readonly hostClock: HostClock.HostClock }) {
  // The training has no Muster and no clock: it is live from the start, at its first station.
  const training = isTraining(options.mode)
  const first = arrival(options.training ?? FIRST_START)
  const rules: RulesValue = {
    mode: options.mode,
    map: options.physics.map.id,
    scoreLimit: options.scoreLimit ?? MODES[options.mode].scoreLimit,
    timeLimitTicks: Math.round(options.minutes * 60 * 60),
    friendlyFire: options.friendlyFire ?? false,
    single: training ? null : (options.single ?? null)
  }
  const made = Game.Runtime.make({
    services: Game.Runtime.services(Game.Runtime.service(Physics, options.physics)),
    resources: {
      Rules: rules,
      Objective: MODE_OBJECTIVE[options.mode],
      Tick: 0,
      Score: { benandanti: 0, malandanti: 0 },
      Flags: FRESH_FLAGS,
      Hill: FRESH_HILL,
      Cart: FRESH_CART,
      StormCourse: null,
      Pickups: freshPickups(options.physics.map, rules),
      Turrets: freshTurrets(options.physics.map),
      Doors: freshDoors(options.physics.map),
      Panels: freshPanels(options.physics.map),
      History: [],
      Rng: Random.seed(options.seed)
    },
    machines: Game.Runtime.machines(
      Game.Runtime.machine(Match, training ? { _tag: "Live", ends: 0 } : { _tag: "Muster", starts: null }),
      Game.Runtime.machine(Training, training ? { _tag: "Arriving", station: first.station, unlocked: first.unlocked, completed: first.completed, place: "facingStart" } : { _tag: "Off" })
    ),
    ...(debug ? { debug } : {})
  })
  if (!made.ok) throw new Error(`Invalid simulation: ${JSON.stringify(made.error)}`)
  return made.value
}

export function createSim(options: SimOptions) {
  const runtime = makeRuntime(options)

  return {
    /** A player arrives; with a `post`, it always spawns there, with the post's health. */
    join: (session: string, name: string, team: Team, bot: boolean, primary: PrimaryId, post: PostValue | null = null) =>
      runtime.send(Join, { session, name, team, bot, primary, post }),
    leave: (session: string) => runtime.send(Leave, { session }),
    input: (session: string, input: PlayerInput) => runtime.send(InputArrived, { session, input }),
    team: (session: string, team: Team) => runtime.send(ChangeTeam, { session, team }),
    /** A change of primary: at once, or (`next`) at the player's next respawn, only while the match is live. */
    primary: (session: string, primary: PrimaryId, next = false) => runtime.send(ChangePrimary, { session, primary, next }),
    /** The host's start: in the Muster the countdown (restarted if running) or, `now`, the match at once; in a match, back to the Muster. */
    start: (now: boolean) => runtime.send(StartMatch, { now }),
    /** The host cancels the Muster's countdown. */
    cancelCountdown: () => runtime.send(CancelCountdown, {}),
    /** The host sets single weapon (null: off): taken only in the Muster, and never in a training. */
    single: (single: PrimaryId | null) => runtime.send(SetSingle, { single }),
    /** The client's report of an interface step: only a training's current step that declares this action takes it. */
    report: (session: string, action: InterfaceAction) => runtime.send(ReportInterface, { session, action }),
    /** The client's word that its active device has no control for a step: only a training takes it, for its current step, when the step table agrees. */
    unavailable: (session: string, station: StationId, step: StepId, device: Device) => runtime.send(StepUnavailable, { session, station, step, device }),
    /** The trainee goes to a station: only an unlocked one is reached (the current one restarts). */
    goTo: (session: string, station: StationId) => runtime.send(GoToStation, { session, to: { _tag: "station", station: STATION_IDS.indexOf(station) } }),
    /** The trainee starts the training over: station 1, the others locked again. */
    startOver: (session: string) => runtime.send(GoToStation, { session, to: { _tag: "startOver" } }),
    /** Advances one tick and returns the game events it produced. */
    step(): GameEvent[] {
      const ticked = runtime.tick(simulate)
      if (!ticked.ok) throw new Error(`Tick failed: ${JSON.stringify(ticked.error)}`)
      return runtime.inspect(ReadOutbox)
    },
    view: (): WorldView => runtime.inspect(ViewWorld)
  }
}

export { simulate }
export type { WorldView, PlayerView, PhaseView, PanelView } from "./view.ts"
export type { GameEvent } from "./events.ts"
export type { PostValue } from "./schema.ts"
