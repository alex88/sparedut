/**
 * Joins, leaves, team and primary weapon changes.
 */
import { IDLE_INPUT } from "../../input.ts"
import { MAPS } from "../../maps/index.ts"
import { everyoneAlone, freshArsenal, hpFor, kitOf, NO_STATS, primaryOf } from "../rules.ts"
import {
  Arsenal,
  Attackers,
  ChangePrimary,
  ChangeTeam,
  Controls,
  Game,
  Join,
  Leave,
  Life,
  Match,
  Motion,
  Player,
  Post,
  Rules,
  Stats,
  TeamOf
} from "../schema.ts"

const Members = Game.Query({
  selection: {
    player: Game.Query.read(Player),
    team: Game.Query.write(TeamOf),
    life: Game.Query.write(Life),
    arsenal: Game.Query.write(Arsenal)
  }
})

export const HandleJoin = Game.System(
  "Sparedut/HandleJoin",
  {
    queries: { members: Members },
    resources: { rules: Game.System.readResource(Rules) },
    events: { join: Game.System.readEvent(Join) },
    commands: Game.System.commands(Game.System.spawns(Player, TeamOf, Post, Motion, Controls, Life, Arsenal, Stats, Attackers))
  },
  ({ queries, resources, events, commands }) => {
    const { data } = queries.members
    const spawns = MAPS[resources.rules.get().map].spawns
    const present = new Set(queries.members.each().map((m) => data.player.get(m).session))
    for (const j of events.join.all()) {
      if (present.has(j.session)) continue
      present.add(j.session)
      const spot = j.post ?? spawns[j.team][0]
      const rules = resources.rules.get()
      const components = [
        [Player, { session: j.session, name: j.name, bot: j.bot }],
        [TeamOf, j.team],
        [Motion, { body: { x: spot.at[0], y: spot.at[1], z: spot.at[2], vx: 0, vy: 0, vz: 0, grounded: true, crouch: false }, yaw: spot.yaw, pitch: 0 }],
        [Controls, { input: { ...IDLE_INPUT, yaw: spot.yaw }, previous: 0, pressed: 0, steps: [], switchTo: null, starved: 0 }],
        [Life, { _tag: "Dead", respawn: 30, killer: null }],
        // The player's own primary stays as the next one, for when single weapon is off.
        [Arsenal, { ...freshArsenal(primaryOf(rules, j.primary), kitOf(rules)), nextPrimary: j.primary }],
        [Stats, NO_STATS],
        [Attackers, []]
      ] as const
      commands.spawn(j.post ? Game.Command.spawn(...components, [Post, j.post]) : Game.Command.spawn(...components))
    }
  }
)

export const HandleLeave = Game.System(
  "Sparedut/HandleLeave",
  {
    queries: { members: Members },
    events: { leave: Game.System.readEvent(Leave) },
    commands: Game.System.commands(Game.System.despawns(Player))
  },
  ({ queries, events, commands }) => {
    const { data } = queries.members
    const gone = new Set(events.leave.all().map((l) => l.session))
    if (gone.size === 0) return
    for (const m of queries.members.each()) {
      if (gone.has(data.player.get(m).session)) commands.despawn(m)
    }
  }
)

export const HandleTeamChanges = Game.System(
  "Sparedut/HandleTeamChanges",
  {
    queries: { members: Members },
    resources: { rules: Game.System.readResource(Rules) },
    events: { team: Game.System.readEvent(ChangeTeam), primary: Game.System.readEvent(ChangePrimary) },
    machines: { match: Game.System.machine(Match) }
  },
  ({ queries, resources, events, machines }) => {
    const { data } = queries.members
    const teams = new Map(events.team.all().map((e) => [e.session, e.team]))
    const rules = resources.rules.get()
    // Under single weapon nobody changes primary. A next primary is taken only while the match is
    // live, and never in a mode with one life (nobody respawns to take it).
    const takesNext = machines.match.get()._tag === "Live" && !everyoneAlone(rules)
    const asked = rules.single ? [] : events.primary.all().filter((e) => !e.next || takesNext)
    const primaries = new Map(asked.map((e) => [e.session, e]))
    if (teams.size === 0 && primaries.size === 0) return
    for (const m of queries.members.each()) {
      const session = data.player.get(m).session
      const team = teams.get(session)
      if (team && team !== data.team.get(m)) {
        data.team.set(m, team)
        const life = data.life.get(m)
        // Switching team while alive costs your life (no points to anyone).
        if (life._tag === "Alive") data.life.transition(m, { from: "Alive", to: "Dead", data: { respawn: 60, killer: null } })
      }
      const change = primaries.get(session)
      if (!change) continue
      const { primary } = change
      // A next primary changes nothing in this life: the respawn takes it. Asking again replaces it;
      // asking for the primary in hand cancels it.
      if (change.next) {
        data.arsenal.update(m, (a) => ({ ...a, nextPrimary: primary }))
        continue
      }
      // The new primary arrives immediately; if you were holding the old one, you switch to the new one.
      // Each weapon keeps its own ammo: switching back and forth reloads nothing.
      // A new class: health above its maximum comes down to it.
      const life = data.life.get(m)
      if (life._tag === "Alive") data.life.update(m, { state: "Alive", data: (l) => ({ hp: hpFor(primary, l.hp), armor: l.armor, shield: l.shield }) })
      data.arsenal.update(m, (a) =>
          a.primary === primary
            ? { ...a, nextPrimary: primary }
            : {
                ...a,
                primary,
                nextPrimary: primary,
                ...(a.current === a.primary ? { current: primary, action: { _tag: "switch" as const, ticks: 20 } } : {})
              }
        )
    }
  }
)
