/**
 * Match flow: Muster → live → over → Muster again. In the Muster the host's start begins a
 * countdown, at whose end the match goes live, or the match at once when the room says everybody
 * is ready; the host can cancel the countdown. During a live match the start ends it and sends
 * the room back to the Muster. Single weapon, part of the rules, is changed by the host only in the
 * Muster.
 * Each mode decides when it ends and who wins.
 */
import { TEAMS } from "../../map.ts"
import { MAPS } from "../../maps/index.ts"
import type { Winner } from "../events.ts"
import { isTraining } from "../../training/index.ts"
import { COUNTDOWN_TICKS, freshDoors, freshPanels, freshPickups, freshTurrets, FRESH_CART, FRESH_FLAGS, FRESH_HILL, NO_STATS, OVER_TICKS, RESPAWN_TICKS, START_GRACE_TICKS } from "../rules.ts"
import { Arsenal, Attackers, CancelCountdown, Cart, Doors, Flags, Game, Hill, Life, Match, Out, Panels, Pickups, Player, Rules, Score, SetSingle, StartMatch, Stats, Tick, Turrets } from "../schema.ts"

export const AdvanceTick = Game.System(
  "Sparedut/AdvanceTick",
  { resources: { tick: Game.System.writeResource(Tick) } },
  ({ resources }) => {
    resources.tick.update((t) => t + 1)
  }
)

export const MatchFlow = Game.System(
  "Sparedut/MatchFlow",
  {
    queries: {
      players: Game.Query({
        selection: {
          player: Game.Query.read(Player),
          life: Game.Query.write(Life),
          arsenal: Game.Query.write(Arsenal),
          stats: Game.Query.write(Stats),
          attackers: Game.Query.write(Attackers)
        }
      })
    },
    resources: {
      tick: Game.System.readResource(Tick),
      rules: Game.System.writeResource(Rules),
      score: Game.System.writeResource(Score),
      flags: Game.System.writeResource(Flags),
      hill: Game.System.writeResource(Hill),
      cart: Game.System.writeResource(Cart),
      pickups: Game.System.writeResource(Pickups),
      turrets: Game.System.writeResource(Turrets),
      doors: Game.System.writeResource(Doors),
      panels: Game.System.writeResource(Panels)
    },
    events: { start: Game.System.readEvent(StartMatch), cancel: Game.System.readEvent(CancelCountdown), single: Game.System.readEvent(SetSingle), out: Game.System.writeEvent(Out) },
    machines: { match: Game.System.updateMachine(Match) },
    nextMachines: { match: Game.System.nextState(Match) }
  },
  ({ queries, resources, events, machines, nextMachines }) => {
    const { data } = queries.players
    const tick = resources.tick.get()
    let rules = resources.rules.get()
    const match = machines.match.get()
    const starts = events.start.all()
    const startRequested = starts.length > 0

    const begin = () => {
      resources.score.set({ benandanti: 0, malandanti: 0 })
      resources.flags.set(FRESH_FLAGS)
      resources.hill.set(FRESH_HILL)
      resources.cart.set(FRESH_CART)
      resources.pickups.set(freshPickups(MAPS[rules.map], rules))
      resources.turrets.set(freshTurrets(MAPS[rules.map]))
      resources.doors.set(freshDoors(MAPS[rules.map]))
      resources.panels.set(freshPanels(MAPS[rules.map]))
      for (const m of queries.players.each()) {
        data.stats.set(m, NO_STATS)
        data.attackers.set(m, [])
        const life = data.life.get(m)
        if (life._tag === "Alive") data.life.transition(m, { from: "Alive", to: "Dead", data: { respawn: 1, killer: null } })
        else data.life.update(m, { state: "Dead", data: () => ({ respawn: 1, killer: null }) })
      }
      nextMachines.match.transition({ from: "Muster", to: "Live", data: { ends: tick + rules.timeLimitTicks } })
      events.out.emit({ t: "match", a: "start", winner: null })
    }

    /**
     * The live match ends: a next primary nobody respawned with is dropped, and the player's primary
     * stays what it was, for the following Muster. Not under single weapon, where the next primary
     * is the player's own kept for when it is off, nor in a training, where a station lends one.
     */
    const dropNextPrimaries = () => {
      if (rules.single || isTraining(rules.mode)) return
      for (const m of queries.players.each()) {
        const a = data.arsenal.get(m)
        if (a.nextPrimary !== a.primary) data.arsenal.set(m, { ...a, nextPrimary: a.primary })
      }
    }

    /**
     * Back to the Muster: everybody leaves the map, nobody credited with it. The wait is a whole
     * respawn's, so that nobody comes back in this tick, while the match is still live; the
     * Muster then holds everybody until the start.
     */
    const muster = (from: "Live" | "Over") => {
      const off = { respawn: RESPAWN_TICKS, killer: null }
      for (const m of queries.players.each()) {
        if (data.life.get(m)._tag === "Alive") data.life.transition(m, { from: "Alive", to: "Dead", data: off })
        else data.life.update(m, { state: "Dead", data: () => off })
      }
      nextMachines.match.transition({ from, to: "Muster", data: { starts: null } })
    }

    /** The winner if the match ended this tick, otherwise null. */
    const verdict = (ends: number): Winner | null => {
      const timeUp = tick >= ends
      const score = resources.score.get()
      switch (rules.mode) {
        case "tampieste": {
          // Last one standing; at least two participants are needed, otherwise play goes on.
          const all = queries.players.each()
          const alive = all.filter((m) => data.life.get(m)._tag === "Alive")
          const last = (): Winner => {
            let best: { player: string; name: string; hp: number } | null = null
            for (const m of alive) {
              const life = data.life.get(m)
              const hp = life._tag === "Alive" ? life.hp + life.armor : 0
              if (!best || hp > best.hp) best = { player: data.player.get(m).session, name: data.player.get(m).name, hp }
            }
            return best ? { player: best.player, name: best.name } : "pari"
          }
          if (tick - (ends - rules.timeLimitTicks) <= START_GRACE_TICKS) return null
          if (all.length >= 2 && alive.length <= 1) return last()
          return timeUp ? last() : null
        }
        case "dutrine":
          // The training ends when its last step completes, never by time or score.
          return null
        case "cjar":
          // The Benandanti win by reaching the end; when time runs out, the Malandanti have held.
          if (score.benandanti >= rules.scoreLimit) return "benandanti"
          return timeUp ? "malandanti" : null
        default: {
          const reached = TEAMS.find((t) => score[t] >= rules.scoreLimit)
          if (!reached && !timeUp) return null
          return score.benandanti === score.malandanti ? "pari" : score.benandanti > score.malandanti ? "benandanti" : "malandanti"
        }
      }
    }

    switch (match._tag) {
      case "Muster": {
        // Single weapon changes here and nowhere else; the map shows the Lanciafrico by the new rule.
        const set = events.single.all().at(-1)
        if (set && set.single !== rules.single && !isTraining(rules.mode)) {
          rules = { ...rules, single: set.single }
          resources.rules.set(rules)
          resources.pickups.set(freshPickups(MAPS[rules.map], rules))
        }
        // Only the host's start begins a match: the Muster never ends by itself.
        if (starts.some((s) => s.now)) return begin()
        // A start while a countdown runs restarts it; a cancel in the same tick wins.
        const countdown = events.cancel.all().length > 0 ? null : startRequested ? tick + COUNTDOWN_TICKS : match.starts
        if (countdown !== null && tick >= countdown) return begin()
        if (countdown !== match.starts) machines.match.update({ state: "Muster", data: () => ({ starts: countdown }) })
        return
      }
      case "Live": {
        const winner = verdict(match.ends)
        if (winner) {
          dropNextPrimaries()
          nextMachines.match.transition({ from: "Live", to: "Over", data: { winner, restarts: tick + OVER_TICKS } })
          events.out.emit({ t: "match", a: "end", winner })
        } else if (startRequested) {
          dropNextPrimaries()
          muster("Live")
        }
        return
      }
      case "Over":
        // The results are shown, then the Muster; the host's start goes there at once.
        if (startRequested || tick >= match.restarts) muster("Over")
        return
    }
  }
)
