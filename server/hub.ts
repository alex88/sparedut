/**
 * The game server, transport-agnostic: sessions, rooms, the fixed-tick loop.
 */
import { ClientMessage, PROTOCOL_VERSION, SERVER_REACHES, type Reach, type ServerMessage } from "../shared/protocol.ts"
import { TICK_RATE } from "../shared/movement.ts"
import type { NetworkId } from "./network.ts"
import { newCode, Room, TRAINING_ROOM } from "./room.ts"
import { FIRST_START, type TrainingStart } from "../shared/training/start.ts"

export interface Peer {
  readonly network: NetworkId
  readonly send: (data: string) => void
  id: string | null
  name: string
  room: Room | null
}

const STEP_MS = 1000 / TICK_RATE
let sessionCounter = 0

/** The client's longest message (a `create`) fits well below this: anything longer is garbage or an attack. */
const MESSAGE_MAX = 2048
/** Messages per second per connection: 60 Hz input plus ping, with headroom. */
const MESSAGES = { perSecond: 90, burst: 180 }
/** Commands (create, join, chat, team, bots…): a human needs few; someone guessing codes needs many. */
const COMMANDS = { perSecond: 2, burst: 8 }
/** Each room has its own physics world and up to 14 bots: a cap, overall and per network. */
const MAX_ROOMS = 40
const MAX_ROOMS_PER_NETWORK = 6
/** Wrong passwords a connection may send in a row before it has to wait. */
export const PASSWORD_ATTEMPTS = 5
/** How long a connection waits after too many wrong passwords. */
export const PASSWORD_WAIT_MS = 10_000

/** Milliseconds from an arbitrary origin; tests pass their own. */
export type Clock = () => number

/** A token bucket: refills at `perSecond`, up to `burst`. */
class Bucket {
  private tokens: number
  private last: number
  constructor(private readonly rate: { perSecond: number; burst: number }, private readonly clock: Clock) {
    this.tokens = rate.burst
    this.last = clock()
  }
  take() {
    const now = this.clock()
    this.tokens = Math.min(this.rate.burst, this.tokens + ((now - this.last) / 1000) * this.rate.perSecond)
    this.last = now
    if (this.tokens < 1) return false
    this.tokens -= 1
    return true
  }
}

interface Limits {
  readonly messages: Bucket
  readonly commands: Bucket
  /** Wrong passwords since the last right one or the last wait. */
  wrong: number
  /** Until when password attempts are refused. */
  waitUntil: number
}

export class Hub {
  readonly rooms = new Map<string, Room>()
  private readonly peers = new Set<Peer>()
  private readonly limits = new Map<Peer, Limits>()
  /** Public address for invite links: from PUBLIC_URL or from the first client that came from outside. */
  private publicUrl: string | null = null

  setPublicUrl(url: string) {
    if (url === this.publicUrl) return
    this.publicUrl = url
    console.log(`🌍 Public address: ${url}`)
    for (const peer of this.peers) this.send(peer, { t: "public", url })
  }
  private readonly reaches: readonly Reach[]
  private last: number
  private acc = 0

  /** `reaches`: the reaches this host creates rooms with, LAN and Online on the game server, Offline in a browser. */
  constructor(private readonly clock: Clock = () => performance.now(), reaches: readonly Reach[] = SERVER_REACHES) {
    this.reaches = reaches
    this.last = clock()
  }

  open(peer: Peer) {
    this.peers.add(peer)
    this.limits.set(peer, { messages: new Bucket(MESSAGES, this.clock), commands: new Bucket(COMMANDS, this.clock), wrong: 0, waitUntil: 0 })
    peer.id = `p${++sessionCounter}-${Math.random().toString(36).slice(2, 7)}`
  }

  private send(peer: Peer, msg: ServerMessage) {
    peer.send(JSON.stringify(msg))
  }

  message(peer: Peer, raw: string) {
    // Whoever overdoes it loses the extra messages, before we spend CPU reading them.
    const limits = this.limits.get(peer)
    if (!limits || raw.length > MESSAGE_MAX || !limits.messages.take()) return
    let parsed: ReturnType<typeof ClientMessage.safeParse>
    try {
      parsed = ClientMessage.safeParse(JSON.parse(raw))
    } catch {
      return
    }
    if (!parsed.success) {
      this.send(peer, { t: "error", code: "invalid" })
      return
    }
    const msg = parsed.data
    // Pausing is not a command: opening and closing the menu quickly must never leave a match paused.
    if (msg.t !== "input" && msg.t !== "ping" && msg.t !== "pause" && !limits.commands.take()) return
    const id = peer.id!
    const room = peer.room
    switch (msg.t) {
      case "hello":
        peer.name = msg.name
        if (msg.version !== PROTOCOL_VERSION) this.send(peer, { t: "error", code: "version" })
        this.send(peer, { t: "welcome", id, version: PROTOCOL_VERSION, publicUrl: this.publicUrl })
        return
      case "list":
        this.send(peer, { t: "rooms", rooms: this.reachableBy(peer) })
        return
      case "create": {
        if (!this.reaches.includes(msg.reach)) return this.send(peer, { t: "error", code: "invalid" })
        const created = this.openRoom(peer, msg.primary, {
          mode: msg.mode,
          map: msg.map,
          minutes: msg.minutes,
          ...(msg.timeOfDay && { timeOfDay: msg.timeOfDay }),
          ...(msg.reach === "offline" ? { reach: msg.reach } : { reach: msg.reach, access: msg.access }),
          level: msg.level,
          ff: msg.ff,
          single: msg.single
        })
        if (!created) return
        created.fillBots(msg.bots)
        this.roomChanged(created)
        console.log(`🏰 Room ${created.code} (${msg.mode} on ${msg.map}, ${msg.reach === "offline" ? msg.reach : `${msg.reach}, ${msg.access.kind}`}) by ${peer.name}`)
        return
      }
      case "training": {
        // Always an Offline room: only a host that makes those (the player's browser) makes a training.
        if (!this.reaches.includes(TRAINING_ROOM.reach)) return this.send(peer, { t: "error", code: "invalid" })
        const start = { unlocked: msg.unlocked ?? FIRST_START.unlocked, from: msg.from ?? FIRST_START.from, completed: msg.completed ?? FIRST_START.completed }
        if (this.openRoom(peer, msg.primary, TRAINING_ROOM, start)) console.log(`🎓 Training for ${peer.name}`)
        return
      }
      case "join": {
        const target = this.rooms.get(msg.code)
        // An Offline room has no code to share: only its creator is ever in it.
        if (!target || target.settings.reach === "offline") return this.send(peer, { t: "error", code: "notFound" })
        if (target.settings.reach === "lan" && target.networkKey !== peer.network.key) {
          return this.send(peer, { t: "error", code: "lanOnly" })
        }
        if (target.settings.access.kind === "password") {
          if (msg.password === undefined) return this.send(peer, { t: "error", code: "passwordRequired" })
          const now = this.clock()
          if (now < limits.waitUntil) return this.send(peer, { t: "error", code: "tooManyAttempts" })
          if (!target.admits(msg.password)) {
            if (++limits.wrong >= PASSWORD_ATTEMPTS) {
              limits.wrong = 0
              limits.waitUntil = now + PASSWORD_WAIT_MS
            }
            return this.send(peer, { t: "error", code: "wrongPassword" })
          }
          limits.wrong = 0
        }
        if (!target.admitsAnother) return this.send(peer, { t: "error", code: "full" })
        this.leave(peer)
        this.enter(peer, target, msg.primary)
        this.roomChanged(target)
        return
      }
      case "leave":
        this.leave(peer)
        this.send(peer, { t: "left" })
        return
      case "ping":
        if (room) {
          const m = room.members.get(id)
          if (m && msg.rtt !== undefined) m.ping = Math.round(msg.rtt)
        }
        this.send(peer, { t: "pong", c: msg.c, tick: room?.tick ?? 0 })
        return
    }
    // A training's own intents: only a training takes them.
    if (msg.t === "report" || msg.t === "unavailable" || msg.t === "goTo" || msg.t === "startOver") {
      if (!room?.training) return this.send(peer, { t: "error", code: "invalid" })
      switch (msg.t) {
        // An interface step's report.
        case "report":
          return room.sim.report(id, msg.a)
        // A step the player's device cannot perform.
        case "unavailable":
          return room.sim.unavailable(id, msg.station, msg.step, msg.device)
        // Going to a station (the current one: restarting it), or starting over.
        case "goTo":
          return room.sim.goTo(id, msg.station)
        case "startOver":
          return room.sim.startOver(id)
      }
    }
    if (!room) return
    // A training has no host tools, and its player stays a Benandante.
    if (room.training && (msg.t === "team" || msg.t === "start" || msg.t === "ready" || msg.t === "cancel" || msg.t === "single" || msg.t === "bot" || msg.t === "level")) return
    switch (msg.t) {
      case "input":
        room.queueInput(id, msg.i)
        return
      case "pause":
        this.pause(room, msg.paused)
        return
      case "team":
        room.setTeam(id, msg.team)
        this.roomChanged(room)
        return
      case "primary":
        if (room.setPrimary(id, msg.p)) this.roomChanged(room)
        return
      case "chat":
        room.chat(id, msg.text)
        return
      case "start":
        if (room.hostId !== id) return
        room.start()
        // The host's start is the host's ready mark too.
        this.roomChanged(room)
        return
      case "ready":
        room.setReady(id, msg.ready)
        this.roomChanged(room)
        return
      case "cancel":
        if (room.hostId === id) room.cancelCountdown()
        return
      case "single":
        if (room.setSingle(id, msg.p)) this.roomChanged(room)
        return
      case "enter":
        if (room.enter(id)) this.roomChanged(room)
        return
      case "bot":
        if (room.hostId !== id) return
        if (msg.delta > 0) room.addBot(msg.team)
        else room.removeBot(msg.team)
        this.roomChanged(room)
        return
      case "level":
        if (room.hostId !== id) return
        room.setLevel(msg.level)
        this.roomChanged(room)
        return
    }
  }

  /** Makes a room with `peer` in it as its host; null, with an error sent, when the host is too busy. */
  private openRoom(peer: Peer, primary: Parameters<Room["addHuman"]>[2], settings: Room["settings"], start?: TrainingStart): Room | null {
    const mine = [...this.rooms.values()].filter((r) => r.networkKey === peer.network.key).length
    if (this.rooms.size >= MAX_ROOMS || mine >= MAX_ROOMS_PER_NETWORK) {
      this.send(peer, { t: "error", code: "busy" })
      return null
    }
    this.leave(peer)
    const code = newCode((c) => this.rooms.has(c))
    const room = new Room(code, peer.id!, peer.name || "Furlan", peer.network.key, settings, start)
    this.rooms.set(code, room)
    this.enter(peer, room, primary)
    return room
  }

  close(peer: Peer) {
    this.peers.delete(peer)
    this.limits.delete(peer)
    this.leave(peer)
  }

  private enter(peer: Peer, room: Room, primary: Parameters<Room["addHuman"]>[2]) {
    const ok = room.addHuman(peer.id!, peer.name || "Furlan", primary, (m) => this.send(peer, m))
    if (!ok) return this.send(peer, { t: "error", code: "full" })
    peer.room = room
    this.send(peer, { t: "joined", room: room.info(), you: peer.id!, tick: room.tick })
  }

  private leave(peer: Peer) {
    const room = peer.room
    if (!room) return
    peer.room = null
    room.removeMember(peer.id!)
    if (room.humans.length === 0) {
      this.rooms.delete(room.code)
      console.log(`🕯️  Room ${room.code} closed`)
    } else this.roomChanged(room)
  }

  private roomChanged(room: Room) {
    room.broadcast({ t: "room", room: room.info() })
  }

  /** The rooms a peer can reach: the LAN rooms of its own network, then every Online room. */
  private reachableBy(peer: Peer) {
    const all = [...this.rooms.values()]
    const lan = all.filter((r) => r.settings.reach === "lan" && r.networkKey === peer.network.key)
    const online = all.filter((r) => r.settings.reach === "online")
    return [...lan, ...online].map((r) => r.summary())
  }

  /** A room on the game server never pauses: other players are in it, and nobody may stop their match. */
  protected pause(_room: Room, _paused: boolean) {}

  /** Nobody connected and no rooms: the loop can stop (on Cloudflare the object goes to sleep). */
  get idle() {
    return this.peers.size === 0 && this.rooms.size === 0
  }

  /**
   * Call often: advances the rooms by as many ticks as have elapsed. `now` is the match's time,
   * the hub's clock unless a host stops it (an Offline room's pause); limits keep the hub's clock.
   */
  update(now = this.clock()) {
    this.acc += Math.min(250, now - this.last)
    this.last = now
    let steps = 0
    while (this.acc >= STEP_MS && steps < 5) {
      this.acc -= STEP_MS
      steps++
      for (const room of this.rooms.values()) {
        try {
          room.step()
        } catch (error) {
          console.error(`Room ${room.code}:`, error)
        }
      }
    }
  }
}
