import { expect, test } from "bun:test"
import { afterEscape, botButtons, botMessage, endFocus, focusOnOpen, menuPrimary, musterCountdown, musterFocus, musterScreen, nextFocus, NextPrimary, primaryAsked, primaryPicker, singleOf, singleValue, startsAtOnce } from "../client/match-menus.ts"
import type { RoomInfo } from "../shared/protocol.ts"

test("Esc closes the in-match menus one step at a time", () => {
  expect(afterEscape("pause", "none")).toBe("none")
  expect(afterEscape("settings", "none")).toBe("pause")
  // The loadout goes back where it was opened from: the match menu, or straight to the match.
  expect(afterEscape("loadout", "pause")).toBe("pause")
  expect(afterEscape("loadout", "none")).toBe("none")
  expect(afterEscape("none", "none")).toBe("none")
})

test("opening the match menu puts focus on resume; coming back from a menu puts it on that menu's button", () => {
  expect(focusOnOpen("pause", "none")).toBe("p-resume")
  expect(focusOnOpen("pause", "settings")).toBe("p-settings")
  expect(focusOnOpen("pause", "loadout")).toBe("p-loadout")
  // Reopened while already open (a roster change): resume, as a fresh open.
  expect(focusOnOpen("pause", "pause")).toBe("p-resume")
})

test("the loadout and the settings start on their first control", () => {
  expect(focusOnOpen("loadout", "pause")).toBeNull()
  expect(focusOnOpen("settings", "pause")).toBeNull()
})

test("the end screen starts on another match for the host, on leaving for everyone else", () => {
  expect(endFocus(true)).toBe("e-again")
  expect(endFocus(false)).toBe("e-leave")
})

const room = (over: Partial<Pick<RoomInfo, "hostId" | "roster">> = {}): Pick<RoomInfo, "hostId" | "roster"> => ({
  hostId: "p1",
  roster: [
    { id: "p1", name: "Toni", team: "benandanti", primary: "mulin", ready: false, bot: false, away: false, place: "inMatch" },
    { id: "bot-1", name: "Bepi", team: "malandanti", primary: "cramar", ready: true, bot: true, away: false, place: "inMatch" },
    { id: "p2", name: "Mariute", team: "malandanti", primary: "miedi", ready: false, bot: false, away: false, place: "inMatch" }
  ],
  ...over
})

test("an Offline room's Muster opens with start focused: one press begins the match", () => {
  expect(musterFocus({ host: true, reach: "offline" })).toBe("m-start")
})

test("in a LAN or Online room the Muster opens on its first control, for the host too, so a stray press does not start", () => {
  expect(musterFocus({ host: true, reach: "lan" })).toBeNull()
  expect(musterFocus({ host: true, reach: "online" })).toBeNull()
  expect(musterFocus({ host: false, reach: "online" })).toBeNull()
})

test("the host's single-weapon control in the Muster goes from the room's setting to its value and back", () => {
  expect(singleOf(singleValue(null))).toBeNull()
  expect(singleValue("cjampanili")).toBe("cjampanili")
  expect(singleOf(singleValue("mulin"))).toBe("mulin")
  // Anything that is not a primary is off: never a weapon every class carries.
  expect(singleOf("mescul")).toBeNull()
})

test("the Muster's primary picker is free on the player's own primary, and locked on the host's choice under single weapon", () => {
  expect(primaryPicker({ single: null }, "mulin")).toEqual({ _tag: "free", chosen: "mulin" })
  expect(primaryPicker({ single: "cjampanili" }, "mulin")).toEqual({ _tag: "locked", chosen: "cjampanili" })
})

const waiting = (mode: "bataie" | "tampieste" = "bataie") => ({
  ...room({ roster: room().roster.map((r) => (r.id === "p2" ? { ...r, place: "waiting" } : r)) }),
  mode
})

test("in the Muster everybody sees the Muster screen", () => {
  expect(musterScreen({ ...room(), mode: "bataie" }, "p1", "Muster")).toEqual({ tag: "muster" })
  expect(musterScreen(waiting(), "p2", "Muster")).toEqual({ tag: "muster" })
})

test("a member who joined a match already on sees the Muster screen with confirm until they enter; the others see the match", () => {
  expect(musterScreen(waiting(), "p2", "Live")).toEqual({ tag: "joining", nextMatch: false })
  expect(musterScreen(waiting(), "p1", "Live")).toEqual({ tag: "closed" })
  // Entered: the roster puts them on the map, and the screen closes.
  expect(musterScreen({ ...room(), mode: "bataie" }, "p2", "Live")).toEqual({ tag: "closed" })
})

test("joining a Tampieste already on, the screen says they play from the next match", () => {
  expect(musterScreen(waiting("tampieste"), "p2", "Live")).toEqual({ tag: "joining", nextMatch: true })
})

test("during the results the end screen shows, for a member who has not entered too", () => {
  expect(musterScreen(waiting(), "p2", "Over")).toEqual({ tag: "closed" })
})

test("the Muster's countdown in whole seconds left, and none while no countdown runs", () => {
  expect(musterCountdown({ tag: "Muster", starts: null }, 100)).toBeNull()
  expect(musterCountdown({ tag: "Muster", starts: 700 }, 100)).toBe(10)
  // A second just begun still shows: 9.5 s left read as 10, never 0 before the start.
  expect(musterCountdown({ tag: "Muster", starts: 700 }, 130)).toBe(10)
  expect(musterCountdown({ tag: "Muster", starts: 700 }, 699)).toBe(1)
  expect(musterCountdown({ tag: "Live", ends: 9000 }, 100)).toBeNull()
})

test("the host's start goes live at once when every other human member is ready, bots counting as ready", () => {
  expect(startsAtOnce(room(), "p1")).toBe(false)
  const ready = room({ roster: room().roster.map((r) => (r.id === "p2" ? { ...r, ready: true } : r)) })
  expect(startsAtOnce(ready, "p1")).toBe(true)
  // Alone with the bots, as in an Offline room: always at once.
  expect(startsAtOnce(room({ roster: room().roster.filter((r) => r.id !== "p2") }), "p1")).toBe(true)
})

test("the match menu offers the armoury only in a training, and never to somebody not in the roster", () => {
  expect(menuPrimary({ ...room(), mode: "dutrine", single: null }, "p1")).toEqual({ tag: "armoury" })
  expect(menuPrimary({ ...room(), mode: "bataie", single: null }, "p9", { phase: "Live" })).toEqual({ tag: "none" })
})

test("in a live match a player on the map, alive or dead, chooses their next primary; the one in hand is the snapshot's", () => {
  const live = { ...room(), mode: "bataie" as const, single: null }
  expect(menuPrimary(live, "p1", { phase: "Live" })).toEqual({ tag: "choose", primary: "mulin", next: null })
  expect(menuPrimary(live, "p1", { phase: "Live", primary: "doplete", next: "miedi" })).toEqual({ tag: "choose", primary: "doplete", next: "miedi" })
  // Asking for the one in hand is no change waiting.
  expect(menuPrimary(live, "p1", { phase: "Live", primary: "doplete", next: "doplete" })).toEqual({ tag: "choose", primary: "doplete", next: null })
})

test("the Tampieste, a match not live, and a member not yet entered show the primary read-only", () => {
  expect(menuPrimary({ ...room(), mode: "tampieste", single: null }, "p2", { phase: "Live" })).toEqual({ tag: "fixed", primary: "miedi" })
  expect(menuPrimary({ ...room(), mode: "bataie", single: null }, "p1", { phase: "Over", next: "miedi" })).toEqual({ tag: "fixed", primary: "mulin" })
  expect(menuPrimary({ ...waiting(), single: null }, "p2", { phase: "Live" })).toEqual({ tag: "fixed", primary: "miedi" })
})

test("under single weapon the tiles are locked on the room's primary", () => {
  expect(menuPrimary({ ...room(), mode: "bataie", single: "cjampanili" }, "p1", { phase: "Live", next: "miedi" })).toEqual({ tag: "locked", primary: "cjampanili" })
})

test("a tile pressed asks for another primary, the one in hand cancels, and the same choice again sends nothing", () => {
  const none = { tag: "choose", primary: "mulin", next: null } as const
  const asked = { tag: "choose", primary: "mulin", next: "miedi" } as const
  expect(primaryAsked(none, "miedi")).toEqual({ t: "primary", p: "miedi" })
  expect(primaryAsked(asked, "doplete")).toEqual({ t: "primary", p: "doplete" })
  expect(primaryAsked(asked, "mulin")).toEqual({ t: "primary", p: "mulin" })
  expect(primaryAsked(asked, "miedi")).toBeNull()
  expect(primaryAsked(none, "mulin")).toBeNull()
  // Nothing to ask where the menu offers no choice.
  expect(primaryAsked({ tag: "locked", primary: "cjampanili" }, "miedi")).toBeNull()
  expect(primaryAsked({ tag: "fixed", primary: "mulin" }, "miedi")).toBeNull()
})

const snap = (tick: number, primary: "mulin" | "miedi" | "doplete", nextPrimary: "mulin" | "miedi" | "doplete" | null, phase: "Live" | "Over" | "Muster" = "Live") => ({
  phase: { tag: phase },
  tick,
  you: { arsenal: { primary }, nextPrimary }
})

test("the next primary asked for shows at once, before the room answers, and while a paused match's snapshots stand still", () => {
  const next = new NextPrimary()
  next.snapshot(snap(100, "mulin", null))
  expect(next.choose({ tag: "choose", primary: "mulin", next: null }, "miedi")).toEqual({ t: "primary", p: "miedi" })
  expect(next.shown).toBe("miedi")
  // Snapshots from before the room took it, and a pause that holds the tick: still shown.
  for (let i = 0; i < 50; i++) next.snapshot(snap(100, "mulin", null))
  expect(next.shown).toBe("miedi")
  next.snapshot(snap(102, "mulin", "miedi"))
  expect(next.shown).toBe("miedi")
})

test("cancelling with the one in hand shows no change at once", () => {
  const next = new NextPrimary()
  next.snapshot(snap(100, "mulin", "miedi"))
  expect(next.shown).toBe("miedi")
  expect(next.choose({ tag: "choose", primary: "mulin", next: "miedi" }, "mulin")).toEqual({ t: "primary", p: "mulin" })
  expect(next.shown).toBeNull()
  // The room still says miedi in a snapshot already on its way: the cancel holds.
  next.snapshot(snap(101, "mulin", "miedi"))
  expect(next.shown).toBeNull()
  next.snapshot(snap(103, "mulin", null))
  expect(next.shown).toBeNull()
})

test("an ask the room never takes is dropped once the match has moved on", () => {
  const next = new NextPrimary(60)
  next.snapshot(snap(100, "mulin", null))
  next.choose({ tag: "choose", primary: "mulin", next: null }, "miedi")
  next.snapshot(snap(150, "mulin", null))
  expect(next.shown).toBe("miedi")
  next.snapshot(snap(161, "mulin", null))
  expect(next.shown).toBeNull()
})

test("the respawn that brings the primary asked for is the moment the browser remembers it", () => {
  const next = new NextPrimary()
  expect(next.snapshot(snap(100, "mulin", null))).toBeNull()
  next.choose({ tag: "choose", primary: "mulin", next: null }, "miedi")
  expect(next.snapshot(snap(102, "mulin", "miedi"))).toBeNull()
  expect(next.snapshot(snap(400, "miedi", null))).toBe("miedi")
  expect(next.shown).toBeNull()
  // Nothing more to remember afterwards.
  expect(next.snapshot(snap(402, "miedi", null))).toBeNull()
})

test("a match over before the respawn drops the next primary, and nothing is remembered", () => {
  const next = new NextPrimary()
  next.snapshot(snap(100, "mulin", null))
  next.choose({ tag: "choose", primary: "mulin", next: null }, "miedi")
  next.snapshot(snap(102, "mulin", "miedi"))
  expect(next.snapshot(snap(200, "mulin", null, "Over"))).toBeNull()
  expect(next.shown).toBeNull()
  // The next match starts from the primary it had: entering it remembers nothing either.
  expect(next.snapshot(snap(10, "mulin", null))).toBeNull()
})

// A field of controls: start and ready side by side under three tiles in a row.
const box = (x: number, y: number, w = 100, h = 40) => ({ x, y, width: w, height: h })
const field = [box(0, 0), box(110, 0), box(220, 0), box(0, 60, 200), box(210, 60)]

test("the pad's d-pad moves focus to the nearest control in its direction", () => {
  expect(nextFocus(field[0], field, "right")).toBe(1)
  expect(nextFocus(field[1], field, "left")).toBe(0)
  // Down from the middle tile: the control under it, not the one nearest by distance alone.
  expect(nextFocus(field[2], field, "down")).toBe(4)
  expect(nextFocus(field[3], field, "up")).toBe(0)
})

test("at the edge of the screen the d-pad leaves focus where it is", () => {
  expect(nextFocus(field[2], field, "right")).toBe(-1)
  expect(nextFocus(field[0], field, "up")).toBe(-1)
})

test("the host's bot buttons: a + and a − for each team, and in a mode with no teams one of each, naming no team", () => {
  expect(botButtons({ mode: "bataie" })).toEqual([
    { delta: 1, team: "benandanti" },
    { delta: -1, team: "benandanti" },
    { delta: 1, team: "malandanti" },
    { delta: -1, team: "malandanti" }
  ])
  expect(botButtons({ mode: "tampieste" })).toEqual([
    { delta: 1, team: null },
    { delta: -1, team: null }
  ])
})

test("a bot button sends its team; one naming no team adds a bot to the side with fewer members and removes the last bot added", () => {
  expect(botMessage(room(), { delta: 1, team: "malandanti" })).toEqual({ t: "bot", team: "malandanti", delta: 1 })
  // One Benandant against two Malandants, the bot among them.
  expect(botMessage(room(), { delta: 1, team: null })).toEqual({ t: "bot", team: "benandanti", delta: 1 })
  expect(botMessage(room(), { delta: -1, team: null })).toEqual({ t: "bot", team: "malandanti", delta: -1 })
  const more = room({ roster: [...room().roster, { id: "bot-2", name: "Nart", team: "benandanti", primary: "cramar", ready: true, bot: true, away: false, place: "inMatch" }] })
  expect(botMessage(more, { delta: -1, team: null })).toEqual({ t: "bot", team: "benandanti", delta: -1 })
})

test("rapid picks retry only the last choice until the room confirms it, including cancellation", () => {
  const next = new NextPrimary()
  next.snapshot(snap(100, "mulin", null))
  next.choose({ tag: "choose", primary: "mulin", next: null }, "miedi")
  next.choose({ tag: "choose", primary: "mulin", next: "miedi" }, "doplete")
  next.snapshot(snap(129, "mulin", "miedi"))
  expect(next.retry()).toBeNull()
  next.snapshot(snap(130, "mulin", "miedi"))
  expect(next.retry()).toEqual({ t: "primary", p: "doplete" })
  expect(next.retry()).toBeNull()
  next.snapshot(snap(160, "mulin", "doplete"))
  expect(next.retry()).toBeNull()
  next.choose({ tag: "choose", primary: "mulin", next: "doplete" }, "mulin")
  next.snapshot(snap(190, "mulin", "doplete"))
  expect(next.retry()).toEqual({ t: "primary", p: "mulin" })
  next.snapshot(snap(220, "mulin", null))
  expect(next.retry()).toBeNull()
})

test("a respawn between two requests saves the applied choice and keeps the later one pending", () => {
  const next = new NextPrimary()
  next.snapshot(snap(100, "mulin", "miedi"))
  next.choose({ tag: "choose", primary: "mulin", next: "miedi" }, "doplete")
  expect(next.snapshot(snap(102, "miedi", null))).toBe("miedi")
  expect(next.shown).toBe("doplete")
  next.snapshot(snap(104, "miedi", "doplete"))
  expect(next.snapshot(snap(300, "doplete", null))).toBe("doplete")
})
