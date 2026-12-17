/**
 * The next primary (#93): a change of primary by a player on the map while a match is live waits
 * for their next respawn. Against both hosts, as a client sees it: the change-primary intent, the
 * player's own snapshot (`you.nextPrimary`, private), the roster and the players on the map.
 */
import { beforeAll, describe, expect, test } from "bun:test"
import { createBrowserHost } from "../client/host.ts"
import { Hub, type Clock } from "../server/hub.ts"
import { initPhysics } from "../shared/physics.ts"
import { maxHp } from "../shared/sim/rules.ts"
import { PRIMARIES, type PrimaryId } from "../shared/weapons.ts"
import { harness, type Client, type Harness } from "./harness.ts"

beforeAll(() => initPhysics())

const HOSTS = [
  { name: "the game server", reach: "online", access: { access: { kind: "open" } }, make: (clock: Clock) => new Hub(clock) },
  { name: "the in-browser host", reach: "offline", access: {}, make: (clock: Clock) => createBrowserHost(clock) }
] as const

/** The player's own next primary, as their snapshot carries it: null when none waits. */
const nextOf = (me: Client) => me.last("snap")?.you?.nextPrimary ?? null

for (const host of HOSTS) {
  describe(`the next primary on ${host.name}`, () => {
    // No bots: nothing hurts the player, and a team switch is always taken.
    const create = { t: "create", mode: "bataie", map: "glemone", minutes: 10, reach: host.reach, ...host.access, bots: 0, level: "pari", ff: false, primary: "doplete" }

    /** A room with its creator alone on the map, the match live. */
    const onTheMap = (extra: object = {}) => {
      const h = harness(host.make)
      const me = h.connect()
      me.say({ ...create, ...extra })
      const { you } = me.last("joined")!
      me.say({ t: "start" })
      h.play(120)
      expect(me.last("snap")!.phase.tag).toBe("Live")
      expect(me.last("snap")!.you?.alive).toBe(true)
      const mine = () => me.last("room")!.room.roster.find((r) => r.id === you)!
      const onMap = () => me.last("snap")!.players.find((p) => p.id === you)!
      return { ...h, me, you, mine, onMap }
    }

    /** Ends the player's life: a team switch while alive costs it, with no points to anyone. */
    const die = (h: Harness, me: Client) => {
      const team = me.last("room")!.room.roster.find((r) => r.id === me.last("joined")!.you)!.team
      me.say({ t: "team", team: team === "benandanti" ? "malandanti" : "benandanti" })
      h.play(2)
      expect(me.last("snap")!.you?.alive).toBe(false)
    }

    /** Waits for the player to be back on the map. */
    const respawn = (h: Harness, me: Client) => {
      for (let i = 0; i < 600 && !me.last("snap")!.you?.alive; i++) h.play(1)
      expect(me.last("snap")!.you?.alive).toBe(true)
      h.play(2)
    }

    test("a change by a player alive on the map is accepted as the next primary: primary, weapon in hand, ammunition, health and roster stay", () => {
      const h = onTheMap()
      const { me, mine, onMap } = h
      const before = me.last("snap")!.you!
      expect(before.arsenal.primary).toBe("doplete")
      expect(nextOf(me)).toBeNull()
      // The Mulin's class has more health than the Dopiete's: none of it arrives now.
      me.say({ t: "primary", p: "mulin" })
      h.play(60)
      const after = me.last("snap")!.you!
      expect(nextOf(me)).toBe("mulin")
      // The arsenal's own record of the player's choice aside, the weapons are as they were.
      expect({ ...after.arsenal, nextPrimary: null }).toEqual({ ...before.arsenal, nextPrimary: null })
      expect(after.hp).toBe(before.hp)
      expect(after.hp).toBe(maxHp("doplete"))
      expect(onMap().w).toBe("doplete")
      expect(mine().primary).toBe("doplete")
    })

    test("at the next respawn the player comes back with the next primary and its class, and nothing waits any more", () => {
      const h = onTheMap()
      const { me, mine, onMap } = h
      me.say({ t: "primary", p: "mulin" })
      h.play(2)
      die(h, me)
      // Dead and waiting: still the old primary until the respawn.
      expect(nextOf(me)).toBe("mulin")
      expect(me.last("snap")!.you?.arsenal.primary).toBe("doplete")
      respawn(h, me)
      const you = me.last("snap")!.you!
      expect(you.arsenal.primary).toBe("mulin")
      expect(you.arsenal.current).toBe("mulin")
      expect(you.hp).toBe(maxHp("mulin"))
      expect(onMap().w).toBe("mulin")
      expect(nextOf(me)).toBeNull()
      // Once in hand it is the player's primary: the roster shows it.
      expect(mine().primary).toBe("mulin")
    })

    test("a player who is dead while the match is live can choose too, and comes back with it", () => {
      const h = onTheMap()
      const { me, onMap } = h
      die(h, me)
      me.say({ t: "primary", p: "cjampanili" })
      h.play(2)
      expect(me.last("snap")!.you?.alive).toBe(false)
      expect(nextOf(me)).toBe("cjampanili")
      expect(me.last("snap")!.you?.arsenal.primary).toBe("doplete")
      respawn(h, me)
      expect(me.last("snap")!.you?.arsenal.primary).toBe("cjampanili")
      expect(me.last("snap")!.you?.hp).toBe(maxHp("cjampanili"))
      expect(onMap().w).toBe("cjampanili")
      expect(nextOf(me)).toBeNull()
    })

    test("asking again replaces the next primary", () => {
      const h = onTheMap()
      const { me } = h
      me.say({ t: "primary", p: "mulin" })
      h.play(2)
      me.say({ t: "primary", p: "gjalinis" })
      h.play(2)
      expect(nextOf(me)).toBe("gjalinis")
      die(h, me)
      respawn(h, me)
      expect(me.last("snap")!.you?.arsenal.primary).toBe("gjalinis")
      expect(nextOf(me)).toBeNull()
    })

    test("choosing the current primary cancels the next one: the player comes back with what they had", () => {
      const h = onTheMap()
      const { me, mine } = h
      me.say({ t: "primary", p: "mulin" })
      h.play(2)
      me.say({ t: "primary", p: "doplete" })
      h.play(2)
      expect(nextOf(me)).toBeNull()
      die(h, me)
      respawn(h, me)
      expect(me.last("snap")!.you?.arsenal.primary).toBe("doplete")
      expect(nextOf(me)).toBeNull()
      expect(mine().primary).toBe("doplete")
    })

    test("choosing the current primary with nothing waiting changes nothing", () => {
      const h = onTheMap()
      const { me } = h
      const before = me.last("snap")!.you!.arsenal
      me.say({ t: "primary", p: "doplete" })
      h.play(30)
      expect(nextOf(me)).toBeNull()
      expect(me.last("snap")!.you!.arsenal).toEqual(before)
    })

    test("a match that ends before the player dies drops the next primary: the following Muster and match start from the old one", () => {
      const h = onTheMap({ minutes: 2 })
      const { me, mine } = h
      me.say({ t: "primary", p: "mulin" })
      h.play(2)
      expect(nextOf(me)).toBe("mulin")
      for (let s = 0; s < 130 && me.last("snap")?.phase.tag !== "Over"; s++) h.play(60)
      expect(me.last("snap")!.phase.tag).toBe("Over")
      expect(nextOf(me)).toBeNull()
      expect(mine().primary).toBe("doplete")
      for (let s = 0; s < 20 && me.last("snap")?.phase.tag !== "Muster"; s++) h.play(60)
      expect(me.last("snap")!.phase.tag).toBe("Muster")
      expect(nextOf(me)).toBeNull()
      expect(mine().primary).toBe("doplete")
      me.say({ t: "start" })
      h.play(10)
      expect(me.last("snap")!.you?.arsenal.primary).toBe("doplete")
      expect(nextOf(me)).toBeNull()
    }, 30_000)

    test("the host's restart drops the next primary too", () => {
      const h = onTheMap()
      const { me, mine } = h
      me.say({ t: "primary", p: "mulin" })
      h.play(2)
      me.say({ t: "start" })
      h.play(2)
      expect(me.last("snap")!.phase.tag).toBe("Muster")
      expect(nextOf(me)).toBeNull()
      expect(mine().primary).toBe("doplete")
      me.say({ t: "start" })
      h.play(10)
      expect(me.last("snap")!.you?.arsenal.primary).toBe("doplete")
    })

    test("a primary taken at a respawn is the one the following Muster starts from", () => {
      const h = onTheMap()
      const { me, mine } = h
      me.say({ t: "primary", p: "mulin" })
      h.play(2)
      die(h, me)
      respawn(h, me)
      // The host's restart: back to the Muster, and the next match.
      me.say({ t: "start" })
      h.play(2)
      expect(me.last("snap")!.phase.tag).toBe("Muster")
      expect(mine().primary).toBe("mulin")
      me.say({ t: "start" })
      h.play(10)
      expect(me.last("snap")!.you?.arsenal.primary).toBe("mulin")
    })

    test("in the Muster the change still arrives at once, with nothing waiting", () => {
      const h = harness(host.make)
      const me = h.connect()
      me.say(create)
      const { you } = me.last("joined")!
      h.play(2)
      me.say({ t: "primary", p: "mulin" })
      h.play(2)
      expect(me.last("room")!.room.roster.find((r) => r.id === you)!.primary).toBe("mulin")
      expect(nextOf(me)).toBeNull()
      me.say({ t: "start" })
      h.play(10)
      expect(me.last("snap")!.you?.arsenal.primary).toBe("mulin")
      expect(nextOf(me)).toBeNull()
    })

    test("with single weapon on there is nothing to change during a live match: no next primary, the same primary after a respawn", () => {
      const h = onTheMap({ single: "doplete" })
      const { me, mine } = h
      me.say({ t: "primary", p: "mulin" })
      h.play(2)
      expect(nextOf(me)).toBeNull()
      die(h, me)
      respawn(h, me)
      expect(me.last("snap")!.you?.arsenal.primary).toBe("doplete")
      expect(nextOf(me)).toBeNull()
      expect(mine().primary).toBe("doplete")
    })

    test("in a live Tampieste, with one life, a change is refused as today: nothing waits and nothing changes", () => {
      const h = harness(host.make)
      const me = h.connect()
      me.say({ ...create, mode: "tampieste", bots: 3 })
      const { you } = me.last("joined")!
      me.say({ t: "start" })
      h.play(120)
      expect(me.last("snap")!.phase.tag).toBe("Live")
      const before = me.last("snap")!.you!.arsenal
      me.say({ t: "primary", p: "mulin" })
      h.play(2)
      expect(nextOf(me)).toBeNull()
      expect(me.last("snap")!.you!.arsenal.primary).toBe(before.primary)
      expect(me.last("room")!.room.roster.find((r) => r.id === you)!.primary).toBe("doplete")
    })

    test("the bots never change primary during a match", () => {
      const h = harness(host.make)
      const me = h.connect()
      me.say({ ...create, bots: 4 })
      me.say({ t: "start" })
      h.play(60)
      const primaries = new Map(me.last("room")!.room.roster.filter((r) => r.bot).map((r) => [r.id, r.primary as PrimaryId]))
      expect(primaries.size).toBeGreaterThan(0)
      // A minute of play: the bots fight, die and come back. A bot may hold its pistol or a power, never another primary.
      for (let s = 0; s < 60; s++) {
        h.play(60)
        for (const p of me.last("snap")!.players) {
          const own = primaries.get(p.id)
          if (own && (PRIMARIES as readonly string[]).includes(p.w)) expect(p.w).toBe(own)
        }
      }
      for (const r of me.last("room")!.room.roster.filter((r) => r.bot)) expect(r.primary).toBe(primaries.get(r.id)!)
    }, 30_000)
  })
}

describe("the next primary is the player's own", () => {
  test("another member sees neither the next primary nor any change: not in their snapshot, the players on the map or the roster", () => {
    const h = harness((clock: Clock) => new Hub(clock))
    const host = h.connect()
    host.say({ t: "create", mode: "bataie", map: "glemone", minutes: 10, reach: "online", access: { kind: "open" }, bots: 0, level: "pari", ff: false, primary: "doplete" })
    const hostId = host.last("joined")!.you
    const friend = h.connect("10.0.0.1")
    friend.say({ t: "join", code: host.last("joined")!.room.code, primary: "miedi" })
    friend.say({ t: "ready", ready: true })
    host.say({ t: "start" })
    h.play(120)
    expect(host.last("snap")!.phase.tag).toBe("Live")
    const roster = friend.last("room")
    host.say({ t: "primary", p: "mulin" })
    h.play(10)
    expect(friend.last("room")).toBe(roster)
    expect(nextOf(host)).toBe("mulin")
    // The friend's own snapshot is about the friend.
    expect(nextOf(friend)).toBeNull()
    const seen = friend.last("snap")!.players.find((p) => p.id === hostId)!
    expect(seen.w).toBe("doplete")
    expect(Object.values(seen)).not.toContain("mulin")
    expect(JSON.stringify(friend.last("snap")!.players)).not.toContain("nextPrimary")
    const row = friend.last("room")!.room.roster.find((r) => r.id === hostId)!
    expect(row.primary).toBe("doplete")
    expect(JSON.stringify(friend.last("room")!.room)).not.toContain("mulin")
    expect(JSON.stringify(friend.last("board")?.rows ?? [])).not.toContain("mulin")
  })

  test("a member who joined a match already on changes at once before entering, and on the map the change waits for the next respawn", () => {
    const h = harness((clock: Clock) => new Hub(clock))
    const host = h.connect()
    host.say({ t: "create", mode: "bataie", map: "glemone", minutes: 10, reach: "online", access: { kind: "open" }, bots: 2, level: "pari", ff: false, primary: "cramar" })
    host.say({ t: "start" })
    h.play(120)
    const late = h.connect()
    late.say({ t: "join", code: host.last("joined")!.room.code, primary: "miedi" })
    const { you } = late.last("joined")!
    const entry = () => late.last("room")!.room.roster.find((r) => r.id === you)!
    late.say({ t: "primary", p: "cjampanili" })
    expect(entry().primary).toBe("cjampanili")
    expect(nextOf(late)).toBeNull()
    late.say({ t: "enter" })
    h.play(120)
    expect(late.last("snap")!.you?.arsenal.primary).toBe("cjampanili")
    expect(nextOf(late)).toBeNull()
    late.say({ t: "primary", p: "mulin" })
    h.play(30)
    expect(nextOf(late)).toBe("mulin")
    expect(entry().primary).toBe("cjampanili")
    expect(late.last("snap")!.you?.arsenal.primary).toBe("cjampanili")
    expect(late.last("snap")!.players.find((p) => p.id === you)?.w).toBe("cjampanili")
  })
})
