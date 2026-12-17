/**
 * The in-match menus' steps, with no DOM: which menu Esc goes back to, and where focus lands
 * when one opens, and what the Muster shows. The game draws the menus; this decides the order
 * between them and their content.
 */
import { TEAMS, type Team } from "../shared/map.ts"
import type { ClientMessage, Reach, RoomInfo } from "../shared/protocol.ts"
import { everyoneAlone } from "../shared/sim/rules.ts"
import { TICK_RATE } from "../shared/movement.ts"
import type { PhaseView } from "../shared/sim/view.ts"
import { isTraining } from "../shared/training/index.ts"
import { PRIMARIES, type PrimaryId } from "../shared/weapons.ts"

/** The menus a player opens over the match: the match menu, the loadout, the settings. */
export const MATCH_MENUS = ["pause", "loadout", "settings"] as const

/** The menu open over the match, or none. */
export type MatchMenu = "none" | (typeof MATCH_MENUS)[number]

/** Esc closes one step: the settings go back to the match menu, the loadout to where it was opened from. */
export function afterEscape(open: MatchMenu, loadoutFrom: "none" | "pause"): MatchMenu {
  if (open === "loadout") return loadoutFrom
  if (open === "settings") return "pause"
  return "none"
}

/**
 * The id of the control that takes focus when `which` opens after `previous`, or null for the
 * menu's first control. Back in the match menu, focus returns to the button that left it.
 */
export function focusOnOpen(which: MatchMenu, previous: MatchMenu): string | null {
  if (which !== "pause") return null
  if (previous === "settings") return "p-settings"
  if (previous === "loadout") return "p-loadout"
  return "p-resume"
}

/**
 * What the match menu offers for the primary.
 * - `armoury`: a training, where the armoury changes it on the spot.
 * - `choose`: a live match the player is on the map in, alive or dead: the primaries as the
 *   Muster's tiles, the one in hand (`primary`) and the one asked for the next life (`next`, null
 *   when none waits). Another one pressed waits for the next respawn; the one in hand cancels.
 * - `locked`: single weapon, nothing to change: the room's primary, the tiles locked.
 * - `fixed`: the Tampieste (one life: nothing to come back with), or a match not live: read-only.
 * - `none`: somebody not in the roster; never the armoury outside a training.
 */
export type MenuPrimary =
  | { readonly tag: "armoury" }
  | { readonly tag: "choose"; readonly primary: PrimaryId; readonly next: PrimaryId | null }
  | { readonly tag: "locked"; readonly primary: PrimaryId }
  | { readonly tag: "fixed"; readonly primary: PrimaryId }
  | { readonly tag: "none" }

/**
 * `shown`: what the match has for the player now, if anything: the primary in hand (the snapshot's,
 * else the roster's) and the phase; and the next primary as the menu shows it (`NextPrimary.shown`).
 */
export function menuPrimary(
  room: Pick<RoomInfo, "mode" | "roster" | "single">,
  me: string,
  shown: { readonly phase?: PhaseView["tag"]; readonly primary?: PrimaryId; readonly next?: PrimaryId | null } = {}
): MenuPrimary {
  if (isTraining(room.mode)) return { tag: "armoury" }
  const entry = room.roster.find((r) => r.id === me)
  if (!entry) return { tag: "none" }
  const primary = shown.primary ?? entry.primary
  if (room.single) return { tag: "locked", primary: room.single }
  if (shown.phase === "Live" && entry.place === "inMatch" && room.mode !== "tampieste") {
    const next = shown.next ?? null
    return { tag: "choose", primary, next: next === primary ? null : next }
  }
  return { tag: "fixed", primary }
}

/** What a press on a tile of the match menu sends, if anything: another primary asks for it, the one in hand cancels. */
export function primaryAsked(shown: MenuPrimary, pressed: PrimaryId): ClientMessage | null {
  if (shown.tag !== "choose") return null
  const next = pressed === shown.primary ? null : pressed
  return next === shown.next ? null : { t: "primary", p: pressed }
}

/** What the player's own snapshot tells about the next primary: the phase, the tick, and the player in it. */
export interface NextPrimarySnapshot {
  readonly phase: { readonly tag: PhaseView["tag"] }
  readonly tick: number
  readonly you: { readonly arsenal: { readonly primary: PrimaryId }; readonly nextPrimary?: PrimaryId | null } | null
}

/**
 * The next primary on this side: the one the snapshots carry, and the one just asked for, shown at
 * once while the room has not answered (in a paused Offline match the snapshots stand still, so
 * it waits as long as the pause). An ask the room has not taken within `patience` ticks of the
 * match is dropped. The match over (or back in the Muster) drops it all: the room has dropped it too.
 */
export class NextPrimary {
  private confirmed: PrimaryId | null = null
  private asked: { readonly next: PrimaryId | null; readonly tick: number; sent: number } | null = null
  private inHand: PrimaryId | null = null
  private tick = 0

  constructor(private readonly patience = TICK_RATE * 2) {}

  /** The next primary to show: the one just asked for, else the room's; null when none waits. */
  get shown(): PrimaryId | null {
    return this.asked ? this.asked.next : this.confirmed
  }

  /** A tile pressed in the match menu: what to send, if anything, and the next primary shown at once. */
  choose(shown: MenuPrimary, pressed: PrimaryId): ClientMessage | null {
    const send = primaryAsked(shown, pressed)
    if (send && shown.tag === "choose") this.asked = { next: pressed === shown.primary ? null : pressed, tick: this.tick, sent: this.tick }
    return send
  }

  /** A fast run through the tiles can exhaust the host's command allowance. Retry only the last
   * choice, including a cancellation, at most twice a second while the match advances. */
  retry(): ClientMessage | null {
    if (!this.asked || !this.inHand || this.tick - this.asked.sent < TICK_RATE / 2) return null
    this.asked.sent = this.tick
    return { t: "primary", p: this.asked.next ?? this.inHand }
  }

  /**
   * Reads a snapshot. Returns the primary a respawn has just brought, when it is the one asked
   * for: the browser remembers it then, and not before (a match over first leaves it as it was).
   */
  snapshot(s: NextPrimarySnapshot): PrimaryId | null {
    this.tick = s.tick
    if (s.phase.tag !== "Live" || !s.you) {
      this.reset()
      return null
    }
    const now = s.you.arsenal.primary
    const changed = this.inHand !== null && now !== this.inHand
    const arrived = changed && (now === this.asked?.next || now === this.confirmed) ? now : null
    const room = s.you.nextPrimary ?? null
    if (this.asked && (this.asked.next === room || (changed && (this.asked.next === now || this.asked.next === null)) || s.tick - this.asked.tick > this.patience)) this.asked = null
    this.confirmed = room
    this.inHand = now
    return arrived
  }

  reset() {
    this.confirmed = null
    this.asked = null
    this.inHand = null
  }
}

/** The end screen's first focus: another match for the host, who alone can start one; leaving for the rest. */
export const endFocus = (host: boolean): string => (host ? "e-again" : "e-leave")

/** A member as the Muster lists them in their team. */
export interface MusterMember {
  readonly id: string
  readonly name: string
  readonly primary: PrimaryId
  /** Marked ready (a bot always is). */
  readonly ready: boolean
  readonly bot: boolean
  readonly host: boolean
}

/**
 * The primary picker of the Muster and the match's armoury: free, on the player's own primary, or
 * locked on the host's choice under single weapon, when nothing picked there is sent or remembered.
 */
export type PrimaryPicker = { readonly _tag: "free"; readonly chosen: PrimaryId } | { readonly _tag: "locked"; readonly chosen: PrimaryId }

export const primaryPicker = (room: Pick<RoomInfo, "single">, own: PrimaryId): PrimaryPicker =>
  room.single ? { _tag: "locked", chosen: room.single } : { _tag: "free", chosen: own }

/** The host's single-weapon control in the Muster: off, then every primary. */
export const SINGLE_OFF = "off"

/** The control's value for the room's setting. */
export const singleValue = (single: PrimaryId | null): string => single ?? SINGLE_OFF

/** The setting a value of the control asks for: a primary, or off for anything else. */
export const singleOf = (value: string): PrimaryId | null => PRIMARIES.find((p) => p === value) ?? null

/**
 * The Muster's first focus: start, in an Offline room, whose one player is its host, so that one
 * press begins the match; elsewhere the screen's first control, so that a host's stray press
 * does not start a match others are still choosing for.
 */
export const musterFocus = (who: { readonly host: boolean; readonly reach: Reach }): string | null => (who.host && who.reach === "offline" ? "m-start" : null)

/**
 * The Muster screen a member sees, if any. `muster`: the room is in its Muster. `joining`: they
 * joined a live match and have not entered it, so they choose, see the score and the time, and
 * confirm; `nextMatch` when entering now plays from the next match (the Tampieste has one life).
 * During the results the end screen shows instead, for everybody.
 */
export type MusterScreen = { readonly tag: "closed" } | { readonly tag: "muster" } | { readonly tag: "joining"; readonly nextMatch: boolean }

export function musterScreen(room: Pick<RoomInfo, "roster" | "mode">, me: string, phase: RoomInfo["phase"]): MusterScreen {
  if (phase === "Muster") return { tag: "muster" }
  if (phase === "Live" && room.roster.find((r) => r.id === me)?.place === "waiting") return { tag: "joining", nextMatch: room.mode === "tampieste" }
  return { tag: "closed" }
}

/** The Muster's countdown in whole seconds left, rounded up so that it never reads 0 before the start; null while none runs. */
export function musterCountdown(phase: PhaseView, tick: number): number | null {
  if (phase.tag !== "Muster" || phase.starts === null) return null
  return Math.max(1, Math.ceil((phase.starts - tick) / TICK_RATE))
}

/**
 * Whether the host's start, which counts as the host's ready mark, goes live at once: every other
 * human member is ready. Then the press that starts is the one that takes the pointer for the match.
 */
export const startsAtOnce = (room: Pick<RoomInfo, "roster">, me: string): boolean => room.roster.every((r) => r.bot || r.id === me || r.ready)

/** A control's box on the screen, as `getBoundingClientRect` gives it. */
export interface Box {
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
}

/** A direction of the pad's d-pad. */
export type PadDirection = "up" | "down" | "left" | "right"

/**
 * Where the d-pad moves focus in a menu the pad drives (the Muster): the index of the control
 * nearest in that direction, the distance across it counting double so that a control in line is
 * chosen over a nearer one off to the side; -1 when there is none.
 */
export function nextFocus(from: Box, boxes: readonly Box[], dir: PadDirection): number {
  const centre = (b: Box) => ({ x: b.x + b.width / 2, y: b.y + b.height / 2 })
  const at = centre(from)
  const [along, sign] = dir === "up" ? (["y", -1] as const) : dir === "down" ? (["y", 1] as const) : dir === "left" ? (["x", -1] as const) : (["x", 1] as const)
  const across = along === "x" ? "y" : "x"
  let best = -1
  let bestScore = Infinity
  boxes.forEach((b, i) => {
    const c = centre(b)
    const ahead = (c[along] - at[along]) * sign
    if (b === from || ahead <= 1) return
    const score = ahead + 2 * Math.abs(c[across] - at[across])
    if (score < bestScore) {
      best = i
      bestScore = score
    }
  })
  return best
}

/** A host's bot button: one bot more or less, on a team, or on no team named in a mode with none. */
export interface BotButton {
  readonly delta: 1 | -1
  readonly team: Team | null
}

/** The host's bot buttons, in the Muster and in the match menu: a + and a − for each team, or one of each in a mode with no teams. */
export const botButtons = (room: Pick<RoomInfo, "mode">): readonly BotButton[] =>
  everyoneAlone(room)
    ? [
        { delta: 1, team: null },
        { delta: -1, team: null }
      ]
    : TEAMS.flatMap((team) => [
        { delta: 1, team },
        { delta: -1, team }
      ])

/**
 * What a bot button sends. With no team named, the room still seats each bot on a team: a bot is
 * added to the side with fewer members, and the last bot added is the one removed.
 */
export function botMessage(room: Pick<RoomInfo, "roster">, button: BotButton): ClientMessage {
  const count = (team: Team) => room.roster.filter((r) => r.team === team).length
  const team = button.team ?? (button.delta > 0 ? (count("benandanti") <= count("malandanti") ? "benandanti" : "malandanti") : (room.roster.findLast((r) => r.bot)?.team ?? "benandanti"))
  return { t: "bot", team, delta: button.delta }
}
