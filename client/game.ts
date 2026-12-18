/**
 * The match in progress on the client: fixed-tick inputs, prediction of our own
 * body, interpolation of the others, events → sounds and effects, HUD and overlays.
 */
import * as THREE from "three"
import { reloadSounds } from "./audio/reload.ts"
import { roomProfile, footing } from "./audio/soundscape.ts"
import { footShadows, placeShadows } from "./world/contact.ts"
import { BOT_LEVEL_IDS, QUICK_CHAT, TEAM_INFO, type BotLevel } from "../shared/folklore.ts"
import { rayPose } from "../shared/hitbox.ts"
import { BUTTON, IDLE_INPUT, type PlayerInput } from "../shared/input.ts"
import { facesPanel, freeTurretInReach, turretAim, turretSeat, type MapId, type PickupKind, type Team } from "../shared/map.ts"
import { DISCO } from "../shared/maps/maran.ts"
import { DT, EYE_CROUCH, EYE_STAND, lookDir, MOVE, seatedBody, sprinting } from "../shared/movement.ts"
import type { PhysicsWorld } from "../shared/physics.ts"
import { FLAG_BIT, pickupsOf, type BoardRow, type ClientMessage, type RoomInfo, type ServerMessage, type SnapOther, type Snapshot } from "../shared/protocol.ts"
import type { GameEvent, Winner } from "../shared/sim/events.ts"
import { outsideStorm, owned, panelOnWall, RAISE_TICKS, speedScale, weaponInSlot } from "../shared/sim/rules.ts"
import { isTraining } from "../shared/training/index.ts"
import { closedGates, viewedStation } from "../shared/training/gates.ts"
import type { InterfaceAction } from "../shared/training/interface.ts"
import { UnavailableSteps } from "./training-unavailable.ts"
import type { StationId } from "../shared/training/index.ts"
import { FRESH_TRAINING, trainingProgressed } from "./settings.ts"
import { entryChoice, listOnEntry, stationButtonId, stationEntries, stationListHtml } from "./training-menu.ts"
import { PANEL_HP, PRIMARIES, usesAmmo, WEAPONS, type PrimaryId, type Slot, type WeaponId } from "../shared/weapons.ts"
import { firstPerson, stepDistance } from "./firstperson.ts"
import { drawShot, type ShotEffect } from "./shot-effects.ts"
import type { Avatar, Release, Fx, GameAudio, MotoseeEngine, P3, SoundName, TurretVisual, Viewmodel, WorldScene } from "./contracts.ts"
import { Controls, trackedIn } from "./controls.ts"
import { boardHtml, esc, fmtClock, Hud, rosterHtml } from "./hud.ts"
import { lang, t } from "./i18n.ts"
import { Playback, clipOf, deathCamera, followThrough, killcamCue, KILLCAM_LEAD, KILLCAM_SECONDS, poseOf, shortlist, type Frame, type Clip } from "./replays.ts"
import { daylightProgress } from "../shared/day.ts"
import type { LoadingStep } from "./loading.ts"
import type { Look } from "./looks.ts"
import type { Menu } from "./menu.ts"
import type { Connection } from "./connection.ts"
import { inviteLink } from "./invite.ts"
import { requestFullscreen } from "./fullscreen.ts"
import { MatchClock } from "./match-clock.ts"
import { ScreenWake, type WakeLocker } from "./screen-wake.ts"
import { Predictor } from "./predict.ts"
import type { Settings } from "./settings.ts"
// UI SDK's dialog holds each in-match menu: focus moved in and kept inside. The game's own Esc steps close them.
import "@ui-sdk/web/dialog"
// UI SDK's select, for the host's bot skill: opens on a tap or a key (never on hover), as a sheet on a small touch screen.
import "@ui-sdk/web/select"
import { takeAwayDeparted } from "./bodies.ts"
import { alwaysChosen } from "./choice.ts"
import { afterEscape, botButtons, botMessage, endFocus, focusOnOpen, MATCH_MENUS, menuPrimary, musterScreen, nextFocus, NextPrimary, primaryPicker, singleValue, SINGLE_OFF, type BotButton, type MatchMenu, type MenuPrimary, type MusterScreen, type PadDirection } from "./match-menus.ts"
import { classBarsHtml, drawMenuPrimary } from "./menu-primary.ts"
import { MusterModel, type MusterRow, type MusterView, type PrimaryTile } from "./muster-model.ts"
import { pickerEntries } from "./touch.ts"
import { onViewportChange } from "./viewport.ts"

type DialogElement = HTMLElementTagNameMap["ui-dialog"]
type SelectElement = HTMLElementTagNameMap["ui-select"]

/**
 * Each in-match menu's dialog and the content the game draws into it: the menus the player opens,
 * and the end screen and the Muster, which the match opens and no Esc step leads to.
 */
const MENU_PARTS = {
  pause: ["pause-dialog", "pause"],
  loadout: ["loadout-dialog", "loadout"],
  settings: ["settings-dialog", "settings-ingame"],
  end: ["end-dialog", "endscreen"],
  muster: ["muster-dialog", "muster"]
} as const satisfies Record<Exclude<MatchMenu, "none"> | "end" | "muster", readonly [string, string]>
/** The d-pad's buttons, as the pad sends them (`controls.ts`), and the way each moves focus on the Muster's screen. */
const PAD_DIRECTIONS: Readonly<Record<string, PadDirection>> = { Digit1: "up", KeyE: "down", Digit2: "left", Digit3: "right" }
/** Both teams, in the order the Muster draws them. */
const TEAMS = ["benandanti", "malandanti"] as const satisfies readonly Team[]
/** The Muster's screen while it is open. */
type OpenMuster = Exclude<MusterView, { tag: "closed" }>
/** The contents of the menus the player opens, for `closest`: built once. */
const OPENED_CONTENT = MATCH_MENUS.map((m) => `#${MENU_PARTS[m][1]}`).join(", ")

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
const INTERP_TICKS = 6
/** The Motosee's rev, the ticks from trigger to bite. */
const REV_TICKS = WEAPONS.motosee.spinTicks
/** The keys of the quick phrases, in order: the number row, then the key after 0. */
const PHRASE_KEYS = [..."1234567890".split("").map((d) => ({ code: `Digit${d}`, label: d })), { code: "Minus", label: "-" }]
const SHOT_SOUND: Partial<Record<WeaponId, SoundName>> = {
  mandi: "shot_mandi",
  cramar: "shot_cramar",
  doplete: "shot_doplete",
  cjampanili: "shot_cjampanili",
  mulin: "shot_mulin",
  miedi: "beam_miedi",
  mitraie: "shot_mitraie"
}
const PICK_SOUND = {
  frico: "pickup_frico",
  gubane: "pickup_gubane",
  sgnape: "pickup_sgnape",
  munizions: "pickup_munizions",
  lanciafrico: "pickup_lanciafrico"
} as const satisfies Record<PickupKind, SoundName>

export interface Stage {
  readonly renderer: THREE.WebGLRenderer
  /** How a frame reaches the screen: the graphic look (`looks.ts`). */
  readonly look: Look
  readonly scene: THREE.Scene
  readonly camera: THREE.PerspectiveCamera
  readonly world: WorldScene
  readonly physics: PhysicsWorld
  readonly fx: Fx
  readonly viewmodel: Viewmodel
  readonly createAvatar: (team: Team, name: string, firstPerson?: boolean) => Avatar
}

export interface GameDeps {
  readonly canvas: HTMLCanvasElement
  readonly loadMap: (id: MapId) => Promise<Stage | null>
  readonly loading: () => LoadingStep
  readonly audio: GameAudio
  readonly net: Connection
  readonly settings: Settings
  readonly menu: Menu
  readonly saveSettings: () => void
  readonly onLeave: () => void
  /** Leaves the room, and once the host has let go of it starts the home screen's one-tap match (the training's completion screen). */
  readonly leaveForOneTap: () => void
  /** Origin and path for invite links (the public address when playing from localhost). */
  readonly inviteBase: () => string
  /** The room's password, if this client knows it: it goes into the invite link's fragment. */
  readonly roomPassword: () => string | null
}

const cinemaWords = () => lang() === "it"
  ? { tour: "Panoramica", best: "Azioni salienti", back: "Indietro", skip: "Salta", kill: "Killcam", respawn: "Rientra ora", keys: "Invio / Spazio" }
  : { tour: "Viste de mape", best: "Lis miôr azions", back: "Indaûr", skip: "Salte", kill: "Killcam", respawn: "Torne in pîts", keys: "Invio / Spazi" }

const wrapAngle = (a: number) => {
  while (a > Math.PI) a -= 2 * Math.PI
  while (a < -Math.PI) a += 2 * Math.PI
  return a
}

export class Game {
  private hud = new Hud()
  private controls: Controls
  private predictor!: Predictor
  private stage: Stage | null = null
  private get world() { return this.stage!.world }
  private get physics() { return this.stage!.physics }
  /** The map's gates closed (true) or open, as the last snapshot's training says: what prediction collides with and the world draws. */
  private gates: readonly boolean[] = []
  private nextProbe = 0
  private inRoom = { enclosed: 0, reflection: 0 }
  /** The station the gates were last closed for (`viewedStation`). */
  private gatesAt: number | null = null
  private room: RoomInfo | null = null
  private me = ""
  private snap: Snapshot | null = null
  private frames: Frame[] = []
  private offset: number | null = null
  private acc = 0
  private seq = 0
  private wanted: WeaponId = "cramar"
  private lastWeapon: WeaponId = "mandi"
  /** First command carrying the chosen weapon: until the server has seen it, the switch is in flight. */
  private wantedSeq = 0
  private shownWeapon: WeaponId | null = null
  private localCooldown = 0
  private localMag: number | null = null
  private shots: number[] = []
  /**
   * This player's reload under way, as it began: weapon, start (frame time, s), length, and the
   * magazine and reserve it started from; `hensIn` counts the cannon's hens that have gone in, and clucked.
   */
  private ownReload: { weapon: WeaponId; at: number; seconds: number; mag: number; reserve: number; hensIn: number; sound: ReturnType<typeof reloadSounds> } | null = null
  private prevFire = false
  /** Predicted Mulin spin-up (ticks), counted as the server does. */
  private localSpin = 0
  /** Seconds since my last shot, for the first-person view (the mitraie's recoil on its tripod). */
  private sinceShot = Infinity
  /** Ticks until the next predicted mitraie shot, at the turret. */
  private turretCooldown = 0
  /** Last time (s) the heal sound played, so it doesn't turn into a barrage. */
  private healSoundAt = 0
  private ownBody: { avatar: Avatar; shadow: ReturnType<typeof footShadows> } | null = null
  private readonly releases = new Map<number, Release>()
  /** The others' avatars; `rev`: how far a Motosee in their hands has revved, in ticks, judged from its trigger as the server does. */
  private avatars = new Map<string, { avatar: Avatar; shadow: ReturnType<typeof footShadows>; team: Team; stepAcc: number; last: { x: number; z: number } | null; rev: number }>()
  /** High quality adds a dynamic sun shadow to the contact shadows. */
  private dynamicShadows = false
  // An explosion may precede the interpolated killing pose by several
  // ticks. Each victim should receive its impulse once, after collapse.
  private readonly shocks: { at: P3; radius: number; tick: number; victims: Set<string> }[] = []
  private readonly shotEffects: ShotEffect[] = []
  private snapArrivals: number[] = []
  private names = new Map<string, string>()
  private teams = new Map<string, Team>()
  private board: readonly BoardRow[] = []
  private boardOpen = false
  /** A training's steps the active device cannot perform: the host hears of them (#50). */
  private readonly unavailableSteps = new UnavailableSteps()
  /** The training's completion screen is open: like a match's end, no menu opens over it and no command goes out. */
  private trainingEnded = false
  /**
   * A training entered with saved progress: its station list opens before play, on the first
   * snapshot that shows the trainee there, and the pointer is not taken until a station is chosen.
   */
  private choosing = false
  /** The match menu is the station list opened on entry: it says which station continues. */
  private entering = false
  private chatting = false
  private quickOpen = false
  private overlay: MatchMenu = "none"
  /** The Esc being handled closes the bot-skill list: the list's, not the match menu's. */
  private escapeInPopup = false
  /** Whether the match menu was last drawn for the host (its host tools), null before it is drawn. */
  private pauseHost: boolean | null = null
  /** The Muster screen's state, fed the room's messages: what its screen draws, and what its presses send. */
  private muster = new MusterModel("", () => this.d.settings.primary)
  /** The Muster's frame last drawn (the Muster or joining, for the host or a guest), null while it is not drawn. */
  private musterFrame: string | null = null
  private loadingStep?: LoadingStep
  /** The single weapon the Muster's primary picker was last drawn for (null: off), undefined before it is drawn. */
  private musterSingle: PrimaryId | null | undefined = undefined
  /** The primary last drawn large in the Muster, null before it is drawn. */
  private musterChosen: PrimaryId | null = null
  /** The score and time last written on the joining screen. */
  private musterLive = ""
  /** The count of ready members last written. */
  private musterCount = ""
  /** The countdown's seconds last drawn in the Muster (null: none running), undefined before it is drawn. */
  private musterLeft: number | null | undefined = undefined
  /** The next primary asked for in a live match (#93): shown in the match menu at once, remembered by the browser when a respawn brings it. */
  private nextPrimary = new NextPrimary()
  /** Paused offline, only the last tile pressed needs to go to the room on resume. */
  private offlinePick: ClientMessage | null = null
  /** The match menu's primary section as last drawn, so that a snapshot draws it again only when it changed. */
  private primaryShown = ""
  /** Where the armoury was opened from: Esc goes back there. */
  private loadoutFrom: "none" | "pause" = "none"
  /** When the browser released the pointer lock: the same Esc must not also close the pause menu. */
  private unlockedAt = 0
  private eye = EYE_STAND
  private stepAcc = 0
  private wasGrounded = true
  private wasAlive = false
  /** The predictor holds me in a turret's seat (the last snapshot had me alive on one). */
  private seated = false
  /** Facing the casot's panel on its wall with slot 3 taken: holding "use" would tear nothing. */
  private panelSlotTaken = false
  private shake = 0
  private aimBlend = 0
  private kickPitch = 0
  private dayProgress = 0
  private seed = 1
  private lastPhase = ""
  /** Been on the map, alive, since the room was last in its Muster: somebody who has not is not shown a death. */
  private played = false
  private renderTick = 0
  /** Match time (s): reloads, prediction and the others' interpolation all read it. */
  private time = 0
  /** Stands still while an Offline match is paused: on resume, the pause never happened. */
  private clock = new MatchClock(() => performance.now())
  private running = false
  /** The screen held awake while the match is on (`screen-wake.ts`): on every device, where the browser lets it. */
  private readonly wake = new ScreenWake((navigator as { wakeLock?: WakeLocker }).wakeLock)
  private fallStart: number | null = null
  private readonly reduced = matchMedia("(prefers-reduced-motion: reduce)")
  private readonly playback: Playback
  private film: "tour" | "kill" | "best" | null = null
  private filmStart = 0
  private countdown: number | null = null
  private deathClip: Clip | null = null
  private highlights: readonly Clip[] = []

  constructor(private readonly d: GameDeps) {
    this.playback = new Playback((team, name) => this.stage!.createAvatar(team, name))
    $("film-skip").onclick = () => this.cut()
    $("stage-retry").onclick = () => this.loadStage()
    $("stage-leave").onclick = () => {
      this.d.net.send({ t: "leave" })
      this.d.onLeave()
    }
    this.controls = new Controls(d.canvas, {
      onSlot: (slot) => this.selectSlot(slot),
      onLastWeapon: () => this.selectWeapon(this.lastWeapon, "lastWeapon"),
      onWheel: (dir) => this.cycleWeapon(dir),
      onKey: (code, down) => this.key(code, down),
      onPause: () => this.padPause(),
      onTouch: (view) => this.hud.drawTouch(view)
    }, matchMedia("(pointer: coarse)").matches ? "touch" : "keyboard")
    // Rotating the device re-lays the touch controls; fingers already down keep their control.
    onViewportChange(() => this.running && this.placeTouch())
    // On touch, no context menu from a long press during a match (the canvas always refuses it), except
    // in the match's menus: there, as on a desktop, the room code can be selected and copied.
    document.addEventListener("contextmenu", (e) => {
      if (this.running && this.controls.device === "touch" && !(e.target as Element).closest?.(".overlay")) e.preventDefault()
    })
    // Pointer lock sends even a click over the button to the canvas. Use the
    // press, so lifting a finger or mouse button after the notice cannot skip.
    const skipPress = (event: MouseEvent) => {
      if (event.button !== 0 || !this.deathClip) return
      event.preventDefault()
      event.stopImmediatePropagation()
      if (this.film === "kill") this.cut()
    }
    // Intercept the same event that fires the weapon. A locked mouse can
    // still deliver mousedown after a cancelled pointerdown.
    d.canvas.addEventListener("mousedown", skipPress, { capture: true })
    d.canvas.addEventListener("pointerdown", (event) => {
      if (event.pointerType !== "mouse") skipPress(event)
    }, { capture: true })
    d.canvas.addEventListener("click", () => {
      if (this.running && this.overlay === "none" && !this.chatting && this.takesPointer) this.controls.lock()
    })
    document.addEventListener("pointerlockchange", () => {
      if (!this.running) return
      const locked = document.pointerLockElement === d.canvas
      if (!locked) this.unlockedAt = performance.now()
      // Touch taking over drops the lock: that is no reason to open the match menu.
      if (!locked && !this.controls.touchActive && this.overlay === "none" && !this.chatting && this.snap?.phase.tag === "Live" && !this.trainingEnded) this.openOverlay("pause")
      if (locked && this.overlay !== "none") this.openOverlay("none")
    })
    $("quickchat").addEventListener("click", (e) => {
      const n = (e.target as HTMLElement).closest<HTMLElement>("[data-n]")?.dataset.n
      if (n) this.key(PHRASE_KEYS[Number(n)].code, true)
    })
    const chat = $<HTMLInputElement>("chat-input")
    chat.addEventListener("keydown", (e) => {
      e.stopPropagation()
      if (e.key === "Enter") {
        const text = chat.value.trim()
        if (text) {
          d.net.send({ t: "chat", text })
          // Sending a typed message is a training's interface step; opening the chat is not.
          if (this.room !== null && isTraining(this.room.mode)) d.net.send({ t: "report", a: "chat" })
        }
        this.closeChat()
      }
      if (e.key === "Escape") this.closeChat()
    })
    d.net.on((msg) => this.running && this.message(msg))
    document.addEventListener("visibilitychange", () => {
      this.syncPause()
      this.syncWake()
    })
    // Before UI SDK's own listener closes the list: an Esc that finds the bot-skill list open is the list's.
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") this.escapeInPopup = document.querySelector("#hud ui-select-content[data-open]") !== null
    }, { capture: true })
    // Development only: automated tests drive the player without pointer lock.
    if (import.meta.env.DEV) Object.assign(window, { __sparedut: { controls: this.controls, game: this } })
  }

  // ---------------------------------------------------------------- lifecycle

  start(room: RoomInfo, me: string) {
    this.running = true
    this.room = room
    this.me = me
    this.snap = null
    this.clearCinema()
    this.offset = null
    this.stage = null
    $("stage-retry").textContent = t().loading.retry
    $("stage-leave").textContent = t().pause.leave
    // A map's physics may be reused from an earlier room: its gates are set again from the first snapshot.
    this.gates = []
    this.wanted = primaryPicker(room, this.d.settings.primary).chosen
    this.wantedSeq = 0
    this.shownWeapon = null
    this.ownReload = null
    this.sinceShot = Infinity
    this.trainingEnded = false
    this.choosing = isTraining(room.mode) && listOnEntry(this.d.settings.training)
    this.entering = false
    this.lastPhase = ""
    this.played = false
    this.wasAlive = this.seated = false
    this.muster = new MusterModel(me, () => this.d.settings.primary)
    this.muster.room(room)
    this.nextPrimary.reset()
    this.offlinePick = null
    this.musterFrame = null
    this.clock = new MatchClock(() => performance.now())
    this.applySettings()
    this.updateRoster(room)
    this.hud.show(true)
    this.openOverlay("none")
    this.controls.inMatch = true
    document.documentElement.classList.add("in-match")
    this.placeTouch()
    this.loadStage()
  }

  /** The lobby stays live while the selected map, equipment and shaders load.
   * Each visit has its own MusterModel, even when rejoining the same room. */
  private loadStage() {
    const visit = this.muster
    const room = this.room!
    const pending = this.d.loadMap(room.map)
    this.showLoading()
    void pending.then((stage) => {
      if (!stage || !this.running || this.muster !== visit) return
      this.stage = stage
      this.predictor = new Predictor(stage.physics)
      stage.world.resetDamage()
      stage.viewmodel.resetWeapon(this.wanted)
      stage.viewmodel.setVisible(true)
      this.showLoading()
      this.syncPause()
      // The newest snapshot is authoritative. Never replay a queue of events
      // or simulate all the time spent loading when a host is already live.
      const latest = this.snap
      if (latest) {
        this.onSnapshot({ ...latest, ev: [] })
        if (latest.phase.tag === "Over") return this.phaseChanged(latest)
        this.lastPhase = latest.phase.tag
      }
      if (musterScreen(this.room!, this.me, latest?.phase.tag ?? room.phase).tag !== "closed") return
      if (this.overlay === "none" && !this.choosing) this.controls.lock()
      this.hud.announce(t().modes[room.mode].name, t().modes[room.mode].rules)
    }, (error) => {
      if (!this.running || this.muster !== visit) return
      console.error("Could not prepare the match", error)
      this.showLoading()
    })
  }

  private showLoading() {
    const waiting = !this.stage
    const step = this.d.loading()
    this.loadingStep = step
    const strings = t().loading
    const inLobby = this.inMuster
    const outside = $("stage-loading")
    outside.hidden = !waiting || inLobby
    const label = $(inLobby ? "m-load" : "stage-label")
    if (waiting && label.textContent !== strings[step]) label.textContent = strings[step]
    const retry = $(inLobby ? "m-retry" : "stage-retry")
    retry.hidden = !waiting || step !== "failed"
    if (!inLobby) return
    label.hidden = !waiting
    for (const id of ["m-start", "m-enter", "m-ready", "m-tour"]) {
      const button = document.getElementById(id) as HTMLButtonElement | null
      if (button && button.disabled !== waiting) button.disabled = waiting
    }
    if (waiting) return
    const focus = this.muster.view
    if (focus.tag !== "closed" && focus.focus && document.activeElement?.id === "muster" && this.controls.device !== "touch")
      document.getElementById(focus.focus)?.focus()
  }

  stop() {
    this.running = false
    this.clearCinema()
    this.nextProbe = 0
    this.inRoom = { enclosed: 0, reflection: 0 }
    this.stage?.world.resetDamage()
    $("stage-loading").hidden = true
    this.d.audio.environment(null, 0)
    this.d.audio.disco(null, false)
    this.d.audio.motosees([])
    this.openOverlay("none")
    for (const a of this.avatars.values()) this.takeAwayBody(a)
    this.avatars.clear()
    this.shocks.length = 0
    if (this.ownBody) this.takeAwayBody(this.ownBody)
    this.ownBody = null
    this.shotEffects.length = 0
    this.hud.show(false)
    this.openOverlay("none")
    $<DialogElement>(MENU_PARTS.end[0]).open = false
    $<DialogElement>(MENU_PARTS.muster[0]).open = false
    document.documentElement.classList.remove("in-muster")
    this.stage?.viewmodel.setVisible(false)
    this.stage = null
    if (document.pointerLockElement) document.exitPointerLock()
    this.controls.track(null)
    this.controls.inMatch = false
    this.controls.releaseAll()
    document.documentElement.classList.remove("in-match")
  }

  /** Lays the touch controls and the HUD's free area for the canvas and the safe area: on start and on every resize, never per frame. */
  private placeTouch() {
    const canvas = this.d.canvas
    this.hud.placeTouch(this.controls.relayout({ width: canvas.clientWidth, height: canvas.clientHeight }, this.hud.safeInsets()))
  }

  /**
   * Called from the gesture that enters a match (a tap on the menu): on touch the match goes
   * fullscreen where the browser grants it to a page. A desktop player keeps the window as it is.
   */
  requestFullscreen() {
    if (this.controls.device === "touch") requestFullscreen()
  }

  get active() {
    return this.running
  }

  get inPlay() {
    return this.running && !!this.stage && !this.inMuster
  }

  setQuality(q: "bassa" | "media" | "alta") {
    this.dynamicShadows = q === "alta"
    if (this.ownBody) this.castShadows(this.ownBody.avatar)
    for (const a of this.avatars.values()) this.castShadows(a.avatar)
  }

  private castShadows(avatar: Avatar) {
    avatar.object.traverse((o) => {
      o.castShadow = this.dynamicShadows
    })
  }

  netStats() {
    const a = this.snapArrivals
    const gaps = a.slice(1).map((t, i) => t - a[i])
    const mean = gaps.length ? gaps.reduce((x, y) => x + y, 0) / gaps.length : 0
    const jitter = gaps.length ? Math.sqrt(gaps.reduce((x, y) => x + (y - mean) ** 2, 0) / gaps.length) : 0
    const corr = this.stage ? this.predictor.corrections : []
    return {
      ping: this.d.net.rtt,
      tick: this.snap?.tick ?? 0,
      snapEvery: mean,
      snapJitter: jitter,
      players: this.snap?.players.length ?? 0,
      corrections: corr.filter((c) => c > 0.01).length,
      worstCorrection: corr.length ? Math.max(...corr) : 0
    }
  }

  applySettings() {
    const s = this.d.settings
    this.controls.sensitivity = s.sensitivity
    this.controls.invertY = s.invertY
    this.controls.crouchMode = s.crouch
  }

  // ---------------------------------------------------------------- network

  private message(msg: ServerMessage) {
    switch (msg.t) {
      case "snap":
        this.onSnapshot(msg)
        return
      case "room":
        this.updateRoster(msg.room)
        return
      case "board":
        this.board = msg.rows
        if (this.boardOpen) this.hud.board(this.board, this.me, true)
        if (this.snap?.phase.tag === "Over") this.renderEnd()
        return
      case "chat":
        this.hud.chat(msg.name, msg.team, msg.text)
        this.muster.chat({ name: msg.name, team: msg.team, text: msg.text })
        if (this.inMuster) this.renderMusterChat()
        this.d.audio.play("chat", { volume: 0.5 })
        return
    }
  }

  private readonly takeAwayBody = (a: { avatar: Avatar; shadow: ReturnType<typeof footShadows> }) => {
    this.stage!.scene.remove(a.avatar.object, a.shadow)
    a.shadow.material.dispose()
    a.avatar.dispose()
  }

  private updateRoster(room: RoomInfo) {
    this.room = room
    this.muster.room(room)
    for (const r of room.roster) {
      this.names.set(r.id, r.name)
      this.teams.set(r.id, r.team)
      const a = this.avatars.get(r.id)
      if (a && a.team !== r.team) {
        a.avatar.setTeam(r.team)
        a.team = r.team
      }
    }
    if (this.overlay === "pause") this.renderPause()
    if (this.snap?.phase.tag === "Over") this.renderEnd()
    // Having entered a match already on closes the Muster screen; its roster changes redraw it.
    const was = this.musterFrame !== null
    this.syncMusterScreen()
    if (this.inMuster) this.renderMuster(!was)
  }

  /** The Muster screen this player sees: the room's Muster, joining a match already on, or none. */
  private get musterView(): MusterScreen {
    return this.snap && this.room ? musterScreen(this.room, this.me, this.snap.phase.tag) : { tag: "closed" }
  }

  /** The Muster screen is open: nobody on the map in the Muster, and not this player while they choose before entering. */
  private get inMuster() {
    return this.musterView.tag !== "closed"
  }

  /**
   * Whether the match takes the mouse: not on the Muster's screen nor on the results, which are
   * screens to click on. A click on the scene around them must leave the pointer free.
   */
  private get takesPointer() {
    return !!this.stage && !this.inMuster && this.snap?.phase.tag !== "Over"
  }

  /** The lobby covers the world except during its map tour. */
  private syncMusterScreen() {
    const open = this.inMuster
    document.documentElement.classList.toggle("in-muster", open)
    if (open) return
    $<DialogElement>(MENU_PARTS.muster[0]).open = false
    this.musterFrame = null
  }

  private onSnapshot(s: Snapshot) {
    if (!this.stage) {
      const changed = this.snap?.phase.tag !== s.phase.tag
      this.snap = s
      const pick = this.muster.snapshot(s)
      if (pick) this.d.net.send(pick)
      if (changed) {
        this.syncMusterScreen()
        if (this.inMuster) this.renderMuster(true)
        this.showLoading()
      } else if (this.inMuster) this.drawMusterTick()
      return
    }
    this.snapArrivals.push(this.clock.now())
    if (this.snapArrivals.length > 31) this.snapArrivals.shift()
    const now = this.clock.now() / 1000
    const target = s.tick - now * 60
    if (this.offset === null || Math.abs(target - this.offset) > 30) this.offset = target
    // The others' clock drifts slowly: an early or late snapshot
    // must not speed up or slow down every drawn player.
    else this.offset += (target - this.offset) * (target > this.offset ? 0.05 : 0.01)
    const players = new Map(s.players.map((p) => [p.id, p]))
    takeAwayDeparted(this.avatars, players, this.takeAwayBody)
    const shots = s.ev.filter(e => e.t === "shot" || e.t === "launch" || e.t === "melee")
    const frame = { tick: s.tick, players, shots }
    if (this.deathClip) followThrough(this.deathClip, frame)
    this.frames.push(frame)
    while (this.frames.length > KILLCAM_LEAD + 1 || s.tick - this.frames[0].tick > KILLCAM_LEAD) this.frames.shift()

    const prev = this.snap
    this.snap = s
    // The player's last pick, sent again while the room does not have it.
    const pick = this.muster.snapshot(s)
    if (pick) this.d.net.send(pick)
    this.followNextPrimary(s)
    // Broken-down doors no longer stop predicted movement or shots.
    this.physics.setDoors(s.doors.map((hp) => hp > 0))
    // A panel torn off leaves its gap: predicted shots pass through it (bodies still cannot).
    this.physics.setPanels(s.panels.map(panelOnWall))
    // The training's closed ways stop predicted movement as they stop it on the host.
    const gates = this.physics.map.gates?.length ?? 0
    const at = viewedStation(s.training)
    if (gates !== this.gates.length || at !== this.gatesAt) {
      this.gates = closedGates(gates, at)
      this.gatesAt = at
      this.physics.setGates(this.gates)
    }
    const you = s.you
    if (you) {
      const mine = players.get(this.me)
      if (you.alive && !this.wasAlive) {
        // The last second of an active replay may overlap the spawn shield.
        if (this.film !== "kill") this.deathClip = null
        this.fallStart = null
        // Respawn: body and view from the server.
        this.predictor.reset()
        this.predictor.body = you.body
        if (mine) {
          this.controls.yaw = mine.yaw
          this.controls.pitch = 0
        }
        this.wanted = you.arsenal.current
        this.localMag = null
      } else if (you.alive) {
        const turret = this.mounted()
        if (turret >= 0) {
          // On the turret the seat follows my own look, not the body the server sent: see `fixedStep`.
          this.predictor.ack(you.seq)
          if (!this.seated) this.predictor.sit(seatedBody(turretSeat(this.physics.map.turrets[turret], this.controls.yaw)))
        } else if (!this.predictor.body) this.predictor.body = you.body
        else this.predictor.reconcile(you.body, you.seq, true)
      }
      this.wasAlive = you.alive
      this.seated = you.alive && this.mounted() >= 0
      const mounted = this.mounted() >= 0
      const body = this.predictor.body
      const panel = you.alive && body !== null && this.facesPanel(s, body)
      const slotFree = you.arsenal.power === null
      this.panelSlotTaken = panel && !slotFree && !mounted
      this.controls.track(
        trackedIn(s, this.me, {
          mounted,
          freeTurret: body !== null && freeTurretInReach(this.physics.map.turrets, s.turrets, body) >= 0,
          panel: panel && slotFree
        })
      )
      // The server has already seen my last weapon switch and holds a different one: it
      // switched it itself (lanciafrico pickup, armoury, respawn) or rejected the switch. Follow it.
      const server = you.arsenal.current
      if (server !== this.wanted && you.seq >= this.wantedSeq) this.wanted = server
      this.shots = this.shots.filter((q) => q > you.seq)
      const mag = you.arsenal.ammo[you.arsenal.current].mag
      this.localMag = you.arsenal.current === this.wanted ? Math.max(0, mag - this.shots.length) : null
    }
    for (const e of s.ev) this.event(e)
    if (prev?.phase.tag !== s.phase.tag) this.phaseChanged(s)
    if (this.inMuster) this.drawMusterTick()
    // Entered with progress: the station list, as soon as the trainee is there. Opening it pauses the training.
    if (this.choosing && you?.alive && s.training?.tag === "station") {
      this.choosing = false
      if (this.overlay === "none") {
        this.entering = true
        this.openOverlay("pause", stationButtonId(entryChoice(s.training).focus))
      }
    }
  }

  private phaseChanged(s: Snapshot) {
    const tag = s.phase.tag
    if (tag === this.lastPhase) return
    this.cut()
    this.lastPhase = tag
    this.syncMusterScreen()
    if (tag === "Over") {
      if (document.pointerLockElement) document.exitPointerLock()
      this.renderEnd(true)
    } else {
      $<DialogElement>(MENU_PARTS.end[0]).open = false
      if (tag === "Live" && this.overlay === "none" && !this.choosing && !this.inMuster) this.controls.lock()
    }
    // Joined a match already on: the Muster screen, to choose before entering.
    if (tag === "Live" && this.inMuster) this.renderMuster(true)
    if (tag === "Muster") {
      this.clearCinema()
      this.world.resetDamage()
      this.played = false
      if (document.pointerLockElement) document.exitPointerLock()
      if (this.chatting) this.closeChat()
      this.toggleQuick(false)
      this.boardOpen = false
      this.hud.board(this.board, this.me, false)
      this.controls.releaseAll()
      this.openOverlay("none")
      this.renderMuster(true)
    }
    if (this.overlay === "pause") this.renderPause()
  }

  // ---------------------------------------------------------------- events

  private posOf(id: string): P3 | null {
    if (id === this.me && this.predictor.body) {
      const b = this.predictor.body
      return [b.x, b.y + 1, b.z]
    }
    const p = this.interpolated(id)
    return p ? [p.x, p.y + 1, p.z] : null
  }

  private event(e: GameEvent) {
    const { audio } = this.d
    const { fx } = this.stage!
    const me = this.me
    this.seed++
    switch (e.t) {
      case "shot": {
        for (let i = 0; i < e.e.length; i++) {
          if (!e.hw[i]) continue
          const hit = this.world.impact(e.o, e.e[i], e.w)
          if (hit) fx.impact(hit.point.toArray(), hit, this.physics.raycast)
        }
        if (e.s === me) return
        this.shotEffects.push(e)
        if (this.film === "kill") return
        const snd = SHOT_SOUND[e.w]
        if (snd) audio.play(snd, { at: e.o, trajectories: e.e })
        return
      }
      case "melee": {
        if (e.s === me) {
          if (e.hit) audio.play("melee_hit")
          return
        }
        const at = this.posOf(e.s)
        if (at) audio.play(e.hit ? "melee_hit" : "melee_swing", { at })
        return
      }
      case "launch": {
        // The host checks cooldowns, inventory and the active mine limit.
        // Taps that fail those checks must never animate or make a sound.
        if (e.k === "mine" || e.k === "sgnape") {
          const sound = e.k === "mine" ? "mine_plant" : "throw"
          if (e.s === me) {
            if (this.film !== "kill" && this.snap?.you?.alive) {
              this.stage!.viewmodel.deploy(e.k)
              audio.play(sound)
            }
          } else {
            const at = this.posOf(e.s)
            this.avatars.get(e.s)?.avatar.deploy(e.k)
            if (at) audio.play(sound, { at, volume: e.k === "mine" ? 0.6 : 1 })
          }
          return
        }
        if (e.s === me) return
        const at = this.posOf(e.s)
        if (at) audio.play(e.k === "frico" ? "launch_frico" : "launch_gjaline", { at })
        this.shotEffects.push({ s: e.s, w: e.k === "gjaline" ? "gjalinis" : "lanciafrico", e: [] })
        return
      }
      case "hit": {
        const at = this.posOf(e.v)
        const victim = this.avatars.get(e.v)?.avatar
        if (victim && at && !e.kill && e.v !== me) {
          const from = e.a ? this.posOf(e.a) : null
          const yaw = victim.object.rotation.y
          const side = from ? (from[0] - at[0]) * Math.cos(yaw) - (from[2] - at[2]) * Math.sin(yaw) : 0
          victim.hit(e.d, side, e.h)
        }
        if (at) fx.hitPuff([at[0], at[1] + (e.h ? 0.6 : 0.1), at[2]], e.h)
        if (e.a === me && e.v !== me) {
          this.hud.hitmarker(e.kill ? "kill" : e.h ? "head" : "hit")
          audio.play(e.h ? "headshot" : "hitmarker", { volume: 0.7 })
        }
        if (e.v === me) {
          let angle: number | null = null
          const from = e.a && e.a !== me ? this.posOf(e.a) : null
          const b = this.predictor.body
          if (from && b) {
            const dirYaw = Math.atan2(-(from[0] - b.x), -(from[2] - b.z))
            angle = -wrapAngle(dirYaw - this.controls.yaw)
          }
          this.hud.damage(angle)
          this.shake = Math.min(1, this.shake + e.d / 60)
          this.controls.rumble(e.d / 40, 0.4, 180)
        }
        return
      }
      case "kill":
        if (this.room && !isTraining(this.room.mode) && !this.inMuster && !this.reduced.matches) {
          const clip = clipOf(this.frames, e, this.teams, this.names)
          if (clip) this.highlights = shortlist(this.highlights, clip)
          if (e.v === me) this.deathClip = clipOf(this.frames, e, this.teams, this.names, KILLCAM_LEAD)
        }
        this.hud.killfeed(e.k, e.v, e.w, e.h, this.names, this.teams, me, this.seed)
        if (e.k === me) audio.play("kill")
        if (e.v === me) {
          audio.play("death")
          this.stage!.viewmodel.setVisible(false)
        }
        return
      case "boom": {
        const down = this.physics.raycast({ x: e.p[0], y: e.p[1] + 0.3, z: e.p[2] }, { x: 0, y: -1, z: 0 }, 4)
        const radius = e.k === "gjaline" ? 4 : 6
        this.world.blast(e.p, radius, this.physics.raycast)
        if (this.snap) {
          const victims = new Set(this.snap.players.filter(p => !(p.f & FLAG_BIT.alive) &&
            Math.hypot(p.x - e.p[0], p.y - e.p[1], p.z - e.p[2]) < radius + 3).map(p => p.id))
          if (victims.size) this.shocks.push({ at: e.p, radius, tick: this.snap.tick, victims })
        }
        fx.explosion(e.p, e.k, down ? e.p[1] + 0.3 - down.dist : null, down?.normal)
        const hen = e.k === "gjaline"
        audio.play(hen ? "boom_gjaline" : "boom", { at: e.p })
        const b = this.predictor.body
        if (b) {
          const d = Math.hypot(e.p[0] - b.x, e.p[1] - b.y, e.p[2] - b.z)
          this.shake = Math.min(1.6, this.shake + Math.max(0, (hen ? 0.5 : 1.4) - d / 22))
        }
        return
      }
      case "plumis":
        if (e.v === me) {
          this.hud.feathers(e.n / 60)
          this.hud.announce(t().game.plumis)
        }
        return
      case "turret": {
        const spot = this.physics.map.turrets[e.i]
        if (!spot) return
        const at: P3 = [spot.at[0], spot.at[1] + 1.2, spot.at[2]]
        if (e.a === "on" || e.a === "off") audio.play("turret_on", e.s === me ? {} : { at, volume: 0.7 })
        if (e.a === "hot") audio.play("turret_hot", e.s === me ? {} : { at })
        if (e.a === "on" && e.s === me) this.turretCooldown = 0
        return
      }
      case "door": {
        const door = this.physics.map.doors[e.i]
        if (!door) return
        const at: P3 = [(door.min[0] + door.max[0]) / 2, (door.min[1] + door.max[1]) / 2, (door.min[2] + door.max[2]) / 2]
        const broken = e.a === "broken"
        // Each pellet already threw material at its exact contact. Reserve
        // the wider shower for a breach or a blow with a hand tool.
        const weapon = this.snap?.players.find((p) => p.id === e.s)?.w
        if (broken || weapon === "mescul" || weapon === "motosee" || weapon === "panel") fx.splinters(at, broken, door.min[1])
        audio.play(broken ? "door_break" : "door_hit", { at })
        if (broken && !door.furniture) this.hud.announce(t().game.doorBroken(this.names.get(e.s) ?? "?"), t().game.doorSub)
        return
      }
      case "panel": {
        const panel = this.physics.map.panels?.[e.i]
        if (!panel) return
        if (e.a === "torn") {
          const at: P3 = [(panel.min[0] + panel.max[0]) / 2, (panel.min[1] + panel.max[1]) / 2, (panel.min[2] + panel.max[2]) / 2]
          fx.splinters(at, true)
          audio.play("door_break", { at })
          this.hud.announce(t().game.panelTorn(this.names.get(e.s) ?? "?"), t().game.panelSub)
          return
        }
        // Taken from the ground, a blow it took, broken: at its carrier.
        const at = this.posOf(e.s)
        const mine = e.s === me
        const where = mine || !at ? {} : { at }
        if (e.a === "taken") {
          audio.play("pickup_lanciafrico", where)
          if (mine) this.hud.announce(t().game.panelTaken)
        } else if (e.a === "blocked") audio.play("door_hit", where)
        else {
          if (at) fx.splinters(at, true)
          audio.play("door_break", where)
          if (mine) this.hud.announce(t().game.panelBroken, t().game.panelBrokenSub)
        }
        return
      }
      case "bounce":
        audio.play("bounce", { at: e.p, volume: 0.6 })
        return
      case "pick": {
        const at = this.posOf(e.s)
        if (at) fx.pickupBurst(at, e.k)
        if (e.s === me) audio.play(PICK_SOUND[e.k])
        else if (at) audio.play(PICK_SOUND[e.k], { at, volume: 0.6 })
        if (e.s === me && e.k === "sgnape") this.hud.announce(t().game.sgnape, t().game.sgnapeSub)
        return
      }
      case "flag": {
        const g = t().game
        const who = e.s ? this.names.get(e.s) ?? "?" : ""
        const mine = this.teams.get(me) === e.team
        const text = {
          taken: mine ? g.flag.takenMine : g.flag.taken,
          dropped: g.flag.dropped,
          returned: g.flag.returned,
          captured: mine ? g.flag.capturedMine : g.flag.captured
        }[e.a]
        this.hud.announce(text, g.flagSub(who, t().teams[e.team].name))
        audio.play(e.a === "captured" ? "flag_captured" : e.a === "returned" ? "flag_returned" : "flag_taken")
        return
      }
      case "hill":
        // Only the plaçute in force publishes it: a culine room, or the training's plaçute step.
        this.hud.announce(e.team ? t().game.hillTaken(t().teams[e.team].name) : t().hud.hillFree)
        return
      case "pad": {
        const at = this.posOf(e.s)
        if (at) {
          fx.padBurst([at[0], at[1] - 1, at[2]])
          audio.play("pad", e.s === me ? {} : { at })
        }
        return
      }
      case "spawn":
        if (e.s === me && this.film !== "kill") {
          audio.play("respawn")
          this.stage!.viewmodel.setVisible(true)
          this.stage!.viewmodel.resetWeapon(this.wanted)
        }
        return
      case "reload":
        if (e.s === me) {
          const seconds = WEAPONS[e.w].reloadTicks / 60
          const ammo = this.you()?.arsenal.ammo[e.w]
          this.ownReload = ammo ? {
            weapon: e.w, at: this.time, seconds, mag: ammo.mag, reserve: ammo.reserve, hensIn: 0,
            sound: reloadSounds(e.w, audio, ammo)
          } : null
        } else {
          this.avatars.get(e.s)?.avatar.reload(e.w, reloadSounds(e.w, audio))
        }
        return
      case "streak":
        this.hud.streak(this.names.get(e.s) ?? "?", e.n)
        audio.play("streak")
        return
      case "match":
        if (e.a === "start") {
          audio.play("bells")
          const mode = this.room?.mode
          if (mode === "tampieste") this.hud.announce(t().game.stormStart, t().game.stormStartSub)
          else if (mode === "cjar") this.hud.announce(t().game.start, t().game.cartSub(this.teams.get(me) === "benandanti"))
          else this.hud.announce(t().game.start, t().game.startSub)
        } else audio.play(e.winner && this.won(e.winner) ? "victory" : "defeat")
        return
      case "cart": {
        const g = t().game
        const ben = this.teams.get(me) === "benandanti"
        this.hud.announce(g.cart[e.a], g.cartSub(ben))
        const good = e.a === "push" || e.a === "arrived" ? ben : !ben
        audio.play(e.a === "arrived" ? (good ? "flag_captured" : "flag_taken") : good ? "flag_returned" : "flag_taken", { volume: 0.7 })
        return
      }
      case "heal": {
        const now = performance.now() / 1000
        if ((e.v === me || e.s === me) && now - this.healSoundAt > 0.45) {
          this.healSoundAt = now
          audio.play("heal")
        }
        return
      }
      case "training": {
        // Saved per completed station, with the other settings: the next training resumes from it.
        const progress = trainingProgressed(this.d.settings.training, e)
        if (progress !== this.d.settings.training) {
          this.d.settings.training = progress
          this.d.saveSettings()
        }
        const tr = t().training
        if (e.a === "step") {
          this.hud.trainingDone()
          audio.play("flag_returned", { volume: 0.6 })
        } else if (e.a === "station") {
          this.hud.announce(tr.stationDone, tr.stations[e.station])
          audio.play("bells", { volume: 0.7 })
        } else {
          audio.play("victory")
          this.showTrainingComplete()
        }
        return
      }
    }
  }

  // ---------------------------------------------------------------- weapons

  private you() {
    return this.snap?.you ?? null
  }

  /**
   * Whether I face a panel that is there to tear off, as the simulation decides it (`PlayPanels`):
   * on its wall or being torn by me, faced from inside. Holding "use" tears it with slot 3 free.
   */
  private facesPanel(s: Snapshot, body: { readonly x: number; readonly y: number; readonly z: number }): boolean {
    const defs = this.physics.map.panels ?? []
    return defs.some((def, i) => {
      const state = s.panels[i]
      return state !== undefined && (state.tag === "wall" || (state.tag === "tearing" && state.by === this.me)) && facesPanel(def, body, this.controls.yaw)
    })
  }

  /** The turret I'm using, or -1. */
  private mounted() {
    return this.snap?.turrets.findIndex((t) => t.gunner === this.me) ?? -1
  }

  /** Changes the weapon in hand; `how` the player chose it, which a training's current step may need to hear (an interface step). */
  private selectWeapon(id: WeaponId, how: InterfaceAction) {
    if (!this.stage) return
    const you = this.you()
    if (!you || !owned(you.arsenal, id) || id === this.wanted) return
    // Ahead of the input that carries the new weapon. Only a training takes it.
    if (this.room !== null && isTraining(this.room.mode)) this.d.net.send({ t: "report", a: how })
    this.lastWeapon = this.wanted
    this.wanted = id
    this.wantedSeq = this.seq + 1
    this.localCooldown = 18
    this.localMag = null
    this.d.audio.play("switch", { volume: 0.6 })
  }

  private selectSlot(slot: Slot) {
    if (this.quickOpen) return
    const you = this.you()
    const id = you && weaponInSlot(you.arsenal, slot)
    if (id) this.selectWeapon(id, "slot")
  }

  private cycleWeapon(dir: 1 | -1) {
    const you = this.you()
    if (!you) return
    const order = pickerEntries(you.arsenal).map((e) => e.id)
    const i = order.indexOf(this.wanted)
    this.selectWeapon(order[(i + dir + order.length) % order.length], "cycle")
  }

  // ---------------------------------------------------------------- keys and overlays

  /** A key pressed or released. Says whether the press was the game's own, not also the browser's: Tab when it shows the scoreboard. */
  private key(code: string, down: boolean): boolean {
    // Consume these presses during the notice too. Holding Return must
    // neither open chat nor dismiss the replay when it appears.
    if (down && !this.chatting && this.overlay === "none" && this.deathClip && (code === "Enter" || code === "NumpadEnter" || code === "Space")) {
      if (this.film === "kill") this.cut()
      return true
    }
    if (this.film && down && !this.chatting && code === "Escape") {
      this.cut()
      return true
    }
    if (!this.stage && !this.inMuster) return false
    if (this.running && this.inMuster && down && this.controls.device === "pad") this.musterPad(code)
    // The Muster's screen takes the keys: its own controls, its own chat.
    if (!this.running || this.chatting || this.inMuster) return false
    if (code === "Tab") {
      // With a menu open, Tab moves through it: the scoreboard stays shut.
      const open = down && this.overlay === "none"
      // Opening the scoreboard is a training's interface step: only a training takes the report.
      if (open && !this.boardOpen && this.room !== null && isTraining(this.room.mode)) this.d.net.send({ t: "report", a: "board" })
      this.boardOpen = open
      this.hud.board(this.board, this.me, open)
      return open
    }
    if (!down) return false
    if (code === "Escape") {
      this.escape()
      return false
    }
    if (this.quickOpen && PHRASE_KEYS.some((k) => k.code === code)) {
      const phrase = QUICK_CHAT[PHRASE_KEYS.findIndex((k) => k.code === code)]
      if (phrase) {
        this.d.net.send({ t: "chat", text: phrase })
        // Sending a quick phrase is a training's interface step.
        if (this.room !== null && isTraining(this.room.mode)) this.d.net.send({ t: "report", a: "phrases" })
      }
      this.toggleQuick(false)
      return false
    }
    // Enter presses a menu's button: chat and phrases open only over the match itself.
    const playing = this.controls.active && this.overlay === "none"
    if (code === "KeyI" && playing && this.you()?.alive && !this.film && !this.quickOpen && this.mounted() < 0) {
      this.stage!.viewmodel.inspect(this.d.audio)
      return true
    }
    if (code === "KeyV" && playing) this.toggleQuick(!this.quickOpen)
    if ((code === "Enter" || code === "KeyT") && playing) this.openChat()
    // The armoury opens only where the primary can change: in a training.
    if (code === "KeyB" && this.room !== null && menuPrimary(this.room, this.me).tag === "armoury") this.openOverlay(this.overlay === "loadout" ? "none" : "loadout")
    return false
  }

  /**
   * The pad on the Muster's screen, which the keyboard drives with Tab, the arrows and Enter: the
   * d-pad moves focus to the nearest control in its direction, ✕ presses it. In an open list (the
   * bot skill, single weapon) the d-pad moves through it, ✕ chooses and ◯ closes it, as their keys do.
   */
  private musterPad(code: string) {
    const active = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const list = active?.closest<HTMLElement>(".select-list")
    if (list) {
      const key = { Digit1: "ArrowUp", KeyE: "ArrowDown", Space: "Enter", KeyC: "Escape" }[code]
      if (key) active!.dispatchEvent(new KeyboardEvent("keydown", { key, code: key, bubbles: true, cancelable: true }))
      return
    }
    if (code === "Space") {
      active?.click()
      return
    }
    const dir = PAD_DIRECTIONS[code]
    if (!dir) return
    const screen = $(MENU_PARTS.muster[1])
    const controls = [...screen.querySelectorAll<HTMLElement>("button, input, ui-radio:not([disabled])")].filter((el) => !(el as HTMLButtonElement).disabled && el.getClientRects().length > 0)
    if (!active || !screen.contains(active) || active === screen) return controls[0]?.focus()
    const next = nextFocus(active.getBoundingClientRect(), controls.map((el) => el.getBoundingClientRect()), dir)
    if (next >= 0) controls[next].focus()
  }

  /** Options on the gamepad: opens the match menu, or closes it (one step at a time, like Esc). */
  private padPause() {
    if (!this.stage || !this.running || this.chatting || this.inMuster) return
    if (this.overlay === "none") {
      if (document.pointerLockElement) document.exitPointerLock()
      this.openOverlay("pause")
    } else if (this.overlay === "pause") this.openOverlay("none")
    else this.escape()
  }

  /** Esc closes whatever is open, one step at a time. Only a click gives back the pointer lock. */
  private escape() {
    if (this.escapeInPopup) {
      this.escapeInPopup = false
      return
    }
    if (this.quickOpen) return this.toggleQuick(false)
    // The Esc that released the pointer lock opened the match menu: it must not close it too.
    if (this.overlay === "pause" && performance.now() - this.unlockedAt <= 300) return
    const next = afterEscape(this.overlay, this.loadoutFrom)
    if (next !== this.overlay) this.openOverlay(next)
  }

  private toggleQuick(on: boolean) {
    this.quickOpen = on
    const q = $("quickchat")
    q.classList.toggle("hidden", !on)
    const gloss = t().game.quickGloss
    // On touch the list takes taps: each row says the phrase as its number key would.
    q.classList.toggle("tap", on && this.controls.touchActive)
    if (on) q.innerHTML = QUICK_CHAT.map((p, i) => `<div data-n="${i}"><kbd>${PHRASE_KEYS[i].label}</kbd>${esc(p)}${gloss ? ` <span class="muted">· ${gloss[i]}</span>` : ""}</div>`).join("")
  }

  private openChat() {
    this.chatting = true
    this.controls.enabled = false
    this.controls.releaseAll()
    const input = $<HTMLInputElement>("chat-input")
    input.classList.remove("hidden")
    input.value = ""
    setTimeout(() => input.focus(), 0)
  }

  private closeChat() {
    this.chatting = false
    this.controls.enabled = true
    const input = $<HTMLInputElement>("chat-input")
    input.blur()
    input.classList.add("hidden")
    if (!this.controls.active && this.takesPointer) this.controls.lock()
  }

  /** The settings form goes back into the main menu. */
  private restoreSettings() {
    const form = $("settings-form")
    if (form.parentElement?.id !== "settings-home") $("settings-home").append(form)
  }

  /** Opens a match menu (or none); `focus`, the control that takes the focus in place of the usual one. */
  private openOverlay(which: MatchMenu, focus?: string) {
    const previous = this.overlay
    // The list on entry is the match menu once: left, it comes back as the match menu.
    if (which !== "pause") this.entering = false
    if (which === "loadout" && previous !== "loadout") this.loadoutFrom = previous === "pause" ? "pause" : "none"
    this.overlay = which
    if (which === "settings" && previous !== "settings") {
      // Keep the same controls and any pending graphics reminder across both menus.
      this.drawMenu(MENU_PARTS.settings[1], t().static.settings, `<div id="settings-slot" class="overlay-body"></div><div class="row overlay-actions"><button id="st-back">${t().static.back}</button></div>`)
      $("settings-slot").append($("settings-form"))
      $("st-back").onclick = () => this.openOverlay("pause")
    } else if (which !== "settings") this.restoreSettings()
    if (which === "pause" && previous !== "pause") this.renderPause(true)
    if (which === "loadout") {
      if (document.pointerLockElement) document.exitPointerLock()
      if (previous !== "loadout") this.renderLoadout()
    }
    this.showMenus(previous, focus)
    this.syncPause()
    this.syncWake()
  }

  /**
   * Closes every menu but the open one, then opens it with focus where `focusOnOpen` says. With
   * none open, focus leaves the menus: keys go back to the game.
   */
  private showMenus(previous: MatchMenu, focus?: string) {
    const active = document.activeElement
    for (const menu of MATCH_MENUS) {
      if (menu !== this.overlay) $<DialogElement>(MENU_PARTS[menu][0]).open = false
    }
    if (this.overlay === "none") {
      if (active instanceof HTMLElement && active.closest(OPENED_CONTENT)) active.blur()
      return
    }
    const [id, content] = MENU_PARTS[this.overlay]
    const dialog = $<DialogElement>(id)
    if (dialog.open) return
    this.openMenu(id, content, focus ?? focusOnOpen(this.overlay, previous))
  }

  /**
   * Opens a menu's dialog with focus on `focus` (or its first control). UI SDK leaves focus on the
   * dialog itself when it opens right after a press; with a keyboard, a mouse or a pad it moves on
   * to the control, so Enter acts at once. On touch the dialog itself keeps it: no ring to show.
   */
  private openMenu(dialogId: string, contentId: string, focus: string | null) {
    const dialog = $<DialogElement>(dialogId)
    const content = $(contentId)
    content.setAttribute("initial-focus", focus ? `#${focus}` : "auto")
    dialog.addEventListener("openchangecomplete", () => {
      const active = document.activeElement
      // Opened by the match itself (the end screen), focus can still be outside: bring it in.
      if (active && content.contains(active) && (active !== content || !focus || this.controls.device === "touch")) return
      const target = (this.controls.device === "touch" ? null : focus && document.getElementById(focus)) || content
      target.focus()
    }, { once: true })
    dialog.open = true
  }

  /** A menu's title (the dialog's name, kept in place so UI SDK's labelling holds) and the rest of it. */
  private drawMenu(contentId: string, title: string, main: string, titleClass = "", color = "") {
    const content = $(contentId)
    const head = content.querySelector<HTMLElement>("ui-dialog-title")!
    head.innerHTML = title
    head.className = titleClass
    head.style.color = color
    content.querySelector(".overlay-main")!.innerHTML = main
  }

  private renderLoadout() {
    const lo = t().loadout
    this.drawMenu(MENU_PARTS.loadout[1], lo.title, `<div class="overlay-body"><p class="muted">${esc(lo.note)}</p><div class="weapons" id="loadout-list"></div></div><div class="row overlay-actions"><button id="lo-close" class="primary">${lo.resume}</button></div>`)
    this.d.menu.buildArmarie($("loadout-list"), (p) => {
      this.d.net.send({ t: "primary", p })
      // If I was holding the old primary, switch to the new one right away.
      const you = this.you()
      if (you?.alive && this.wanted === you.arsenal.primary && p !== this.wanted) {
        this.lastWeapon = this.wanted
        this.wanted = p
        this.wantedSeq = this.seq + 1
      }
    })
    $("lo-close").onclick = () => {
      this.openOverlay("none")
      this.controls.lock()
    }
  }

  /**
   * An Offline match stands still while a menu is open or the tab is hidden: the host stops
   * stepping and this client stops predicting. A room on the game server never pauses.
   */
  private syncPause() {
    const paused = this.running && this.room?.reach === "offline" && (this.overlay !== "none" || document.hidden || (!this.stage && isTraining(this.room.mode)))
    if (paused === this.clock.paused) return
    if (paused) this.clock.pause()
    else this.clock.resume()
    if (!paused && this.offlinePick) {
      if (this.running) this.d.net.send(this.offlinePick)
      this.offlinePick = null
    }
    // Leaving the match is no resume: the room is already gone.
    if (this.running) this.d.net.send({ t: "pause", paused })
  }

  /** Holds the screen awake during the match; the browser dropped the lock on hiding, so coming back takes it again. */
  private syncWake() {
    this.wake.sync({ inMatch: this.running, inMatchMenu: this.overlay !== "none", visible: !document.hidden })
  }

  /** The match menu: drawn whole when it opens (or the host changes), else only what a room or phase update changes, so focus and the open skill list stay. */
  private renderPause(full = false) {
    const room = this.room
    if (!room) return
    // A training has no host tools and no teams to switch: its player is the host of nothing.
    const training = isTraining(room.mode)
    const host = room.hostId === this.me && !training
    if (full || host !== this.pauseHost) this.buildPause(room, host)
    const s = t()
    const p = s.pause
    // A training's menu has its station list in place of the roster.
    if (training) return
    this.drawPrimary()
    $("p-roster").innerHTML = rosterHtml(room, this.me)
    $("p-team").textContent = p.switchTeam(s.teams[this.otherTeam()].name)
    if (host) this.syncLevel("p", room)
  }

  /** The match menu's primary for this player now: the snapshot's primary in hand and phase, and the next primary shown. */
  private menuPrimaryNow(): MenuPrimary {
    if (!this.room) return { tag: "none" }
    const s = this.snap
    return menuPrimary(this.room, this.me, { phase: s?.phase.tag, primary: s?.you?.arsenal.primary, next: this.nextPrimary.shown })
  }

  /**
   * The match menu's primary section (`menu-primary.ts`), drawn whole or in place. A tile pressed
   * asks the room for the next primary, or cancels it; the menu shows it at once, even while an
   * Offline match stands paused under the menu and its snapshots wait.
   */
  private drawPrimary() {
    const el = document.getElementById("p-primary")
    if (!el || !this.room) return
    const shown = this.menuPrimaryNow()
    this.primaryShown = JSON.stringify(shown)
    drawMenuPrimary(el, shown, (p) => {
      const send = this.nextPrimary.choose(this.menuPrimaryNow(), p)
      if (send) {
        if (this.clock.paused) this.offlinePick = send
        else this.d.net.send(send)
        this.d.audio.play("switch", { volume: 0.6 })
      }
      this.drawPrimary()
    })
  }

  /**
   * The next primary in the snapshot: in a training the armoury changes the primary at once, so
   * nothing waits. A respawn that brings the one asked for makes it the browser's preferred
   * primary, for the next room; a match over first leaves the preference as it was.
   */
  private followNextPrimary(s: Snapshot) {
    if (!this.room || isTraining(this.room.mode)) return this.nextPrimary.reset()
    const arrived = this.nextPrimary.snapshot(s)
    const retry = this.nextPrimary.retry()
    if (retry && !this.clock.paused) this.d.net.send(retry)
    if (arrived && this.d.settings.primary !== arrived) {
      this.d.settings.primary = arrived
      this.d.saveSettings()
    }
    if (this.overlay === "pause" && JSON.stringify(this.menuPrimaryNow()) !== this.primaryShown) this.drawPrimary()
  }

  /** The host's bot skill as the room has it: set back from code, so only the host's own choice is sent (`bindBotTools`). */
  private syncLevel(prefix: "p" | "m", room: RoomInfo) {
    const level = $<SelectElement>(`${prefix}-level`)
    if (level.value !== room.level) level.value = room.level
  }

  /** The room's code and invite link, or for an Offline room that nobody else can come in. */
  private roomCodeHtml(prefix: "p" | "m", room: RoomInfo) {
    const p = t().pause
    return room.reach === "offline"
      ? `<div class="muted pause-reach">${p.reach.offline}</div>`
      : `<div class="pause-code">
        <div><div class="muted">${p.code}</div><div class="invite">${room.code}</div></div>
        <div class="pause-share"><button id="${prefix}-copy">${p.copy}</button><div class="muted pause-reach">${p.reach[room.reach]} · ${p.access[room.access]}</div></div>
      </div>`
  }

  private bindCopy(prefix: "p" | "m", room: RoomInfo) {
    const copy = document.getElementById(`${prefix}-copy`)
    if (copy)
      copy.onclick = () => {
        void navigator.clipboard?.writeText(inviteLink(this.d.inviteBase(), room.code, this.d.roomPassword()))
        copy.textContent = t().pause.copied
      }
  }

  /** The host's bots, a side at a time, and their skill: the same in the match menu and in the Muster. */
  private botToolsHtml(prefix: "p" | "m", room: RoomInfo) {
    const s = t()
    const p = s.pause
    const button = (b: BotButton, i: number) => {
      const team = b.team && TEAM_INFO[b.team].short
      return `<button data-bot="${i}">${b.delta > 0 ? p.addBot(team) : p.removeBot(team)}</button>`
    }
    return `<div class="host-bots">${botButtons(room).map(button).join("")}</div>
        <ui-select id="${prefix}-level" class="host-level" presentation="auto" default-value="${room.level}">
          <ui-select-label>${p.level}</ui-select-label>
          <ui-select-trigger><button><ui-select-value></ui-select-value></button></ui-select-trigger>
          <ui-select-content class="select-list level-list">${BOT_LEVEL_IDS.map((l) => `<ui-select-item value="${l}">${s.levels[l].name}<ui-select-item-indicator aria-hidden="true">✓</ui-select-item-indicator></ui-select-item>`).join("")}</ui-select-content>
        </ui-select>`
  }

  private bindBotTools(el: HTMLElement, prefix: "p" | "m") {
    for (const b of el.querySelectorAll<HTMLButtonElement>("[data-bot]")) {
      b.onclick = () => {
        const room = this.room
        const button = room && botButtons(room)[Number(b.dataset.bot)]
        if (button) this.d.net.send(botMessage(room, button))
      }
    }
    // The room's update sets the value back from code ("imperative"): only the host's own choice is sent.
    $<SelectElement>(`${prefix}-level`).addEventListener("valuechange", alwaysChosen((level, reason) => {
      if (reason !== "imperative") this.d.net.send({ t: "level", level: level as BotLevel })
    }))
  }

  private otherTeam(): Team {
    return this.teams.get(this.me) === "benandanti" ? "malandanti" : "benandanti"
  }

  private buildPause(room: RoomInfo, host: boolean) {
    this.pauseHost = host
    const training = isTraining(room.mode)
    const el = $("pause")
    const s = t()
    const p = s.pause
    this.drawMenu(MENU_PARTS.pause[1], `${s.modes[room.mode].name} <small class="muted">· ${s.modes[room.mode].sub}</small>`, `
      <div class="overlay-body">
      ${
        // An Offline room (a training too) has no code and no invite link: nobody else can come in.
        training
          ? `<div class="muted pause-reach">${this.entering ? s.training.chooseStation : s.training.menuLine}</div>`
          : // In a match the primary comes first, the room's code under it: on a phone on its side the code would push the choice out of view.
            `<div class="pause-primary" id="p-primary"></div>${this.roomCodeHtml("p", room)}`
      }
      ${training ? stationListHtml(stationEntries(this.snap?.training ?? null), s, this.entering ? entryChoice(this.snap?.training ?? null).continues : null) : `<div class="roster" id="p-roster"></div>`}
      ${
        training
          ? ""
          : host
          ? `<div class="host-tools"><span class="host-label">👑 ${p.host}</span>
        <button id="p-start" class="primary">${p.restart}</button>
        ${this.botToolsHtml("p", room)}
      </div>`
          : `<div class="muted host-only">${p.hostOnly}</div>`
      }
      </div>
      <div class="row overlay-actions">
        <button id="p-resume" class="primary">${s.loadout.resume}</button>
        ${training ? `<button id="p-restart"${this.snap?.training?.tag === "station" ? "" : " disabled"}>${s.training.restart}</button><button id="p-over">${s.training.startOver}</button>` : `<button id="p-team"></button>`}
        ${training ? `<button id="p-loadout">${s.loadout.title}</button>` : ""}
        <button id="p-settings">${s.static.settings}</button>
        <button id="p-leave">${p.leave}</button>
      </div>`)
    $("p-resume").onclick = () => {
      this.openOverlay("none")
      this.controls.lock()
    }
    const team = document.getElementById("p-team")
    if (team) team.onclick = () => this.d.net.send({ t: "team", team: this.otherTeam() })
    const armoury = document.getElementById("p-loadout")
    if (armoury) armoury.onclick = () => this.openOverlay("loadout")
    $("p-leave").onclick = () => {
      this.d.net.send({ t: "leave" })
      this.d.onLeave()
    }
    this.bindCopy("p", room)
    $("p-settings").onclick = () => this.openOverlay("settings")
    if (training) this.bindTrainingMenu(el)
    if (!host) return
    // The host's restart ends this match: the room goes back to the Muster, whose screen the next snapshot opens.
    $("p-start").onclick = () => {
      this.d.net.send({ t: "start" })
      this.openOverlay("none")
    }
    this.bindBotTools(el, "p")
  }

  /**
   * The Muster's screen, drawn from the Muster's model: whole when it opens or its frame changes
   * (the Muster or joining a match already on, host or guest), else only what a room update
   * changes (the members, the primary chosen, the ready marks, the host's selects), so focus stays.
   */
  private renderMuster(full = false) {
    const room = this.room
    const view = this.muster.view
    if (!room || view.tag === "closed") return
    const host = room.hostId === this.me
    if (full || `${view.tag}|${host}` !== this.musterFrame) this.buildMuster(room, view, host)
    this.drawMusterSides(view)
    // The host changed single weapon: the picker locks or unlocks for everybody.
    if (room.single !== this.musterSingle) this.drawMusterPicker(room, view)
    this.drawMusterChosen(view)
    this.drawMusterActions(view)
    if (host) this.syncLevel("m", room)
    const single = document.getElementById("m-single") as SelectElement | null
    if (single && single.value !== singleValue(room.single)) single.value = singleValue(room.single)
  }

  /** What a snapshot changes on the Muster's screen: the countdown, or the score and time of the match being joined. */
  private drawMusterTick() {
    const view = this.muster.view
    if (view.tag === "closed" || this.musterFrame === null) return
    this.drawMusterActions(view)
    this.drawMusterLive(view)
  }

  /** The teams' lists, or the one list of a mode with no teams; the switch only under the other team. */
  private drawMusterSides(view: OpenMuster) {
    const s = t()
    const marks = view.actions.tag === "muster"
    const row = (m: MusterRow) => {
      const mark = !marks ? "" : m.ready ? `<span class="mu-ready on" role="img" aria-label="${s.muster.ready}" title="${s.muster.ready}">✓</span>` : `<span class="mu-ready" role="img" aria-label="${s.muster.choosing}" title="${s.muster.choosing}">…</span>`
      return `<li class="mu-member${m.me ? " me" : ""}${m.bot ? " bot" : ""}"><span class="mu-name">${esc(m.name)}${m.bot ? " 🤖" : ""}${m.host ? " 👑" : ""}${m.me ? ` <i class="mu-you">${s.muster.you}</i>` : ""}</span><span class="mu-prim">${s.weapons[m.primary].name}</span>${mark}</li>`
    }
    const list = (id: string, rows: readonly MusterRow[]) => {
      const html = rows.map(row).join("")
      const ul = $(`m-list-${id}`)
      if (ul.innerHTML !== html) ul.innerHTML = html
      $(`m-n-${id}`).textContent = String(rows.length)
    }
    const sides = view.sides
    if (sides.tag === "alone") return list("all", sides.members)
    const focused = document.activeElement
    for (const team of TEAMS) {
      list(team, sides[team])
      $(`m-to-${team}`).hidden = team === sides.mine || !sides.canSwitch
      $(`m-team-${team}`).classList.toggle("mine", team === sides.mine)
    }
    // The switch pressed is gone with the move: focus goes to the one that leads back, if it is offered.
    if (focused instanceof HTMLElement && focused.hidden && focused.classList.contains("mu-switch") && sides.canSwitch) $(`m-to-${TEAMS.find((team) => team !== sides.mine)}`).focus()
  }

  /** The primary the player enters with, large: its name, its line and its class; and its tile marked. */
  private drawMusterChosen(view: OpenMuster) {
    const chosen = view.picker.chosen
    if (chosen === this.musterChosen) return
    this.musterChosen = chosen
    const group = document.querySelector<HTMLElementTagNameMap["ui-radio-group"]>("#m-picker ui-radio-group")
    if (group && group.value !== chosen) group.value = chosen
    const s = t()
    const tile = view.picker.tiles.find((x) => x.primary === chosen)!
    $("m-chosen").innerHTML = `<img class="gear-art" alt="" src="/catalog/${chosen}.webp"><span class="tag">${s.muster.primary}</span><b>${s.weapons[chosen].name}</b><span class="blurb">${s.weapons[chosen].blurb}</span>${classBarsHtml(tile)}`
  }

  /**
   * The primary picker: a tile for each primary (one tab stop, arrow keys, the radio role). Under
   * single weapon every tile is locked, the host's choice marked, with the note saying why; nothing
   * picked there is sent or remembered. Redrawn only when the setting changes, so that focus stays.
   */
  private drawMusterPicker(room: RoomInfo, view: OpenMuster) {
    const s = t()
    const { locked, chosen, tiles } = view.picker
    this.musterSingle = room.single
    const tile = (x: PrimaryTile) =>
      `<ui-radio class="weapon mu-tile" value="${x.primary}" aria-labelledby="m-tile-${x.primary}"${locked ? " disabled" : ""}><b id="m-tile-${x.primary}">${x.primary === chosen && locked ? "🔒 " : ""}${s.weapons[x.primary].name}</b>${classBarsHtml(x)}</ui-radio>`
    $("m-picker").innerHTML = `${locked ? `<p class="mu-lock" id="m-locked">${esc(s.muster.locked(s.weapons[chosen].name))}</p>` : ""}<ui-radio-group class="mu-tiles${locked ? " locked" : ""}" aria-label="${s.muster.primary}"${locked ? ' aria-describedby="m-locked"' : ""}>${tiles.map(tile).join("")}</ui-radio-group>`
    const group = $("m-picker").querySelector<HTMLElementTagNameMap["ui-radio-group"]>("ui-radio-group")!
    group.value = chosen
    if (locked) return
    // A primary is always chosen: a change to none is refused. The browser remembers it for the next room.
    group.addEventListener("valuechange", alwaysChosen((primary) => {
      this.d.menu.choosePrimary(primary as PrimaryId)
      const send = this.muster.pick(primary as PrimaryId)
      if (send) this.d.net.send(send)
      const now = this.muster.view
      if (now.tag !== "closed") this.drawMusterChosen(now)
    }))
  }

  /** The host's single weapon in the Muster, beside the bot tools: off, or one primary for everybody. */
  private singleToolHtml(room: RoomInfo) {
    const s = t()
    const item = (value: string, name: string) => `<ui-select-item value="${value}">${name}<ui-select-item-indicator aria-hidden="true">✓</ui-select-item-indicator></ui-select-item>`
    return `<ui-select id="m-single" class="host-level" presentation="auto" default-value="${singleValue(room.single)}">
          <ui-select-label>${s.static.singleLabel}</ui-select-label>
          <ui-select-trigger><button><ui-select-value></ui-select-value></button></ui-select-trigger>
          <ui-select-content class="select-list level-list">${item(SINGLE_OFF, s.menu.singleOff)}${PRIMARIES.map((p) => item(p, s.weapons[p].name)).join("")}</ui-select-content>
        </ui-select>`
  }

  /**
   * The actions under the thumb: the ready mark and how many are ready; the countdown, and for the
   * host start while none runs and cancel while it does, focus following from one to the other.
   * Each part is written only when it changes.
   */
  private drawMusterActions(view: OpenMuster) {
    const a = view.actions
    if (a.tag !== "muster") return
    const m = t().muster
    const count = a.readyCount ? m.readyCount(a.readyCount.ready, a.readyCount.of) : ""
    if (count !== this.musterCount) {
      this.musterCount = count
      $("m-count").textContent = count
      $("m-count").hidden = count === ""
    }
    const ready = $("m-ready")
    if (ready.getAttribute("aria-pressed") !== String(a.ready)) ready.setAttribute("aria-pressed", String(a.ready))
    if (a.countdown === this.musterLeft) return
    const was = this.musterLeft
    this.musterLeft = a.countdown
    $("m-countdown").hidden = a.countdown === null
    $("m-countdown-text").textContent = a.countdown === null ? "" : m.countdown(a.countdown)
    if (was !== undefined && (was === null) === (a.countdown === null)) return
    const wait = document.getElementById("m-wait")
    if (wait) wait.hidden = a.countdown !== null
    const start = document.getElementById("m-start")
    const cancel = document.getElementById("m-cancel")
    if (!start || !cancel) return
    const focused = document.activeElement === start || document.activeElement === cancel
    start.hidden = a.start !== "start"
    cancel.hidden = a.start !== "cancel"
    if (focused) (a.start === "start" ? start : cancel).focus()
  }

  private buildMuster(room: RoomInfo, view: OpenMuster, host: boolean) {
    const wasOpen = $<DialogElement>(MENU_PARTS.muster[0]).open
    this.musterFrame = `${view.tag}|${host}`
    this.musterSingle = undefined
    this.musterChosen = null
    this.musterLive = ""
    this.musterLeft = undefined
    this.musterCount = ""
    const s = t()
    const p = s.pause
    const m = s.muster
    const joining = view.tag === "joining"
    const team = (id: string, name: string, color: string, switchTo: string) =>
      `<section class="mu-team mu-${id}" id="m-team-${id}" style="--team:${color}" aria-labelledby="m-h-${id}">
        <header><h3 id="m-h-${id}">${name}</h3><span class="muted" id="m-n-${id}"></span></header>
        <ul id="m-list-${id}"></ul>${switchTo}
      </section>`
    const sides =
      view.sides.tag === "alone"
        ? team("all", m.members, "var(--gold)", "")
        : TEAMS.map((id) => team(id, s.teams[id].name, TEAM_INFO[id].color, `<button class="mu-switch" id="m-to-${id}" hidden>${p.switchTeam(s.teams[id].name)}</button>`)).join("")
    const a = view.actions
    const foot =
      a.tag === "joining"
        ? `${a.nextMatch ? `<p class="mu-note">${m.nextMatch}</p>` : ""}<button id="m-enter" class="primary mu-go">${m.enter}</button>`
        : `<div class="mu-countdown" id="m-countdown" role="timer" hidden><b id="m-countdown-text"></b><small>${m.countdownNote}</small></div>
          ${host ? `<button id="m-start" class="primary mu-go">${p.start}<small id="m-count"></small></button><button id="m-cancel" class="mu-go mu-cancel" hidden>${m.cancel}</button>` : `<p class="mu-wait muted" id="m-wait">${p.hostOnly} <span id="m-count"></span></p>`}
          <button id="m-ready" class="mu-readybtn" aria-pressed="false">${m.ready}</button>`
    this.drawMenu(MENU_PARTS.muster[1], joining ? m.joiningTitle : m.title, `
      <div class="mu-head">
        <div class="mu-line muted">${s.modes[room.mode].name} · ${s.maps[room.map].name} · ${s.menu.minutes(room.minutes)}</div>
        ${joining ? `<div class="mu-live" id="m-match"></div><p class="mu-joinnote muted">${m.joinNote}</p>` : this.roomCodeHtml("m", room)}
      </div>
      <button id="m-leave" class="mu-leave">${p.leave}</button>
      <div class="mu-body overlay-body">
        <div class="mu-teams">${sides}</div>
        <section class="mu-mid" aria-label="${m.primary}"><div class="mu-chosen" id="m-chosen"></div><div id="m-picker"></div></section>
        <aside class="mu-aside">
          ${view.hostTools ? `<div class="host-tools mu-host"><span class="host-label">👑 ${p.host}</span>${this.botToolsHtml("m", room)}${view.hostTools.single ? this.singleToolHtml(room) : ""}</div>` : ""}
          <section class="mu-chat" aria-labelledby="m-h-chat"><h3 id="m-h-chat">${m.chat}</h3><div class="mu-chat-log" id="m-chat-log" role="log"></div><input id="m-chat" maxlength="120" placeholder="${m.chatPlaceholder}" aria-label="${m.chat}" /></section>
        </aside>
      </div>
      <div class="mu-foot">
        <span id="m-load" role="status" hidden></span><button id="m-retry" hidden>${s.loading.retry}</button>${foot}<button id="m-tour" class="film-action"${joining || this.reduced.matches ? " hidden" : ""}>${cinemaWords().tour}</button></div>`)
    $("m-retry").onclick = () => this.loadStage()
    $("m-tour").onclick = () => { if (this.stage) this.toggleFilm("tour") }
    this.showLoading()
    const el = $(MENU_PARTS.muster[1])
    this.bindCopy("m", room)
    this.renderMusterChat()
    const chat = $<HTMLInputElement>("m-chat")
    chat.addEventListener("keydown", (e) => {
      // Typing is the chat's: no key reaches the game's controls.
      e.stopPropagation()
      if (e.key !== "Enter") return
      const text = chat.value.trim()
      if (text) this.d.net.send({ t: "chat", text })
      chat.value = ""
    })
    const send = (msg: ClientMessage | null) => {
      if (msg) this.d.net.send(msg)
    }
    for (const b of el.querySelectorAll<HTMLButtonElement>(".mu-switch")) b.onclick = () => send(this.muster.switchTeam())
    $("m-leave").onclick = () => {
      this.d.net.send({ t: "leave" })
      this.d.onLeave()
    }
    if (a.tag === "joining") {
      $("m-enter").onclick = () => {
        if (!this.stage) return
        send(this.muster.enter())
        // Still inside the press: the one moment the browser grants the pointer lock the match needs.
        this.controls.lock()
      }
    } else $("m-ready").onclick = () => { if (this.stage) send(this.muster.toggleReady()) }
    if (host) this.bindBotTools(el, "m")
    if (a.tag === "muster" && host) {
      $("m-start").onclick = () => {
        if (!this.stage) return
        const start = this.muster.start()
        if (!start) return
        this.d.net.send(start.send)
        // A start that goes live at once: still inside the press, the one moment the browser grants
        // the pointer lock the match needs. A countdown keeps the pointer free for the Muster.
        if (start.live) this.controls.lock()
      }
      $("m-cancel").onclick = () => send(this.muster.cancel())
    }
    if (view.hostTools?.single)
      // The room's update sets the value back from code ("imperative"): only the host's own choice is sent.
      $<SelectElement>("m-single").addEventListener("valuechange", alwaysChosen((value, reason) => {
        if (reason !== "imperative") send(this.muster.setSingle(value))
      }))
    this.drawMusterLive(view)
    if (!wasOpen) this.openMenu(...MENU_PARTS.muster, view.focus)
  }

  /** Joining a match already on: its score (or who still stands) and the time left, written only when they change. */
  private drawMusterLive(view: OpenMuster) {
    const live = view.live
    const el = document.getElementById("m-match")
    if (!live || !el) return
    const s = t()
    const left = `<span class="muted">${s.muster.left(fmtClock(live.left))}</span>`
    const side = (team: Team, score: string) => `<span style="color:${TEAM_INFO[team].color}">${team === "benandanti" ? `${TEAM_INFO[team].short} <b>${score}</b>` : `<b>${score}</b> ${TEAM_INFO[team].short}`}</span>`
    const pct = live.tag === "teams" && live.percent ? "%" : ""
    const html = live.tag === "alone" ? `<span>${s.hud.alive(live.alive)}</span>${left}` : `${side("benandanti", `${live.benandanti}${pct}`)}${left}${side("malandanti", `${live.malandanti}${pct}`)}`
    if (html === this.musterLive) return
    this.musterLive = html
    el.innerHTML = html
  }

  private renderMusterChat() {
    const log = document.getElementById("m-chat-log")
    const view = this.muster.view
    if (!log || view.tag === "closed") return
    log.innerHTML = view.chat.map((c) => `<div>${c.team ? `<b style="color:${TEAM_INFO[c.team].color}">${esc(c.name)}</b>` : `<b>${esc(c.name)}</b>`}: ${esc(c.text)}</div>`).join("")
    log.scrollTop = log.scrollHeight
  }

  /**
   * The training's match menu: a station from the list, restart this station, start over. Each
   * closes the menu, so the training resumes there. Starting over takes a second press: it
   * clears the saved progress.
   */
  private bindTrainingMenu(el: HTMLElement) {
    const resume = () => {
      this.openOverlay("none")
      this.controls.lock()
    }
    const goTo = (station: StationId) => {
      this.d.net.send({ t: "goTo", station })
      resume()
    }
    for (const b of el.querySelectorAll<HTMLButtonElement>("[data-station]")) b.onclick = () => goTo(b.dataset.station as StationId)
    $("p-restart").onclick = () => {
      const view = this.snap?.training
      if (view?.tag === "station") goTo(view.station)
    }
    const over = $("p-over")
    over.onclick = () => {
      if (!over.classList.contains("confirm")) {
        over.classList.add("confirm")
        over.textContent = t().training.startOverSure
        return
      }
      this.d.settings.training = FRESH_TRAINING
      this.d.saveSettings()
      this.d.net.send({ t: "startOver" })
      resume()
    }
  }

  /** Did I win (my team, or me alone in Tampieste)? */
  private won(winner: Winner) {
    return typeof winner === "object" ? winner.player === this.me : winner === this.teams.get(this.me)
  }

  /**
   * The training's completion screen, in the end screen's dialog: three ways on. Home leaves the
   * training; the one-tap match leaves it and starts the home screen's match at once; the station
   * list opens the training's match menu, where the stations are listed (#51).
   */
  private showTrainingComplete() {
    const tr = t().training
    this.trainingEnded = true
    if (document.pointerLockElement) document.exitPointerLock()
    this.controls.releaseAll()
    this.drawMenu(MENU_PARTS.end[1], tr.complete, `
      <div class="overlay-body"><p class="end-sub">${tr.completeSub}</p></div>
      <div class="row overlay-actions training-done">
        <button id="c-home">${tr.done.home}</button>
        <button id="c-stations">${tr.stationList}</button>
        <button id="c-play" class="primary">${t().static.oneTap}</button>
      </div>`, "end-title", "var(--gold)")
    const leave = () => {
      this.d.net.send({ t: "leave" })
      this.d.onLeave()
    }
    $("c-home").onclick = leave
    $("c-play").onclick = () => this.d.leaveForOneTap()
    $("c-stations").onclick = () => {
      this.trainingEnded = false
      $<DialogElement>(MENU_PARTS.end[0]).open = false
      this.openOverlay("pause")
    }
    this.openMenu(...MENU_PARTS.end, "c-play")
  }

  /**
   * The end screen: drawn whole and opened when the match ends (`full`), then only its results and
   * countdown are redrawn (every second and on each scoreboard), so its buttons and focus stay.
   */
  private renderEnd(full = false) {
    const s = this.snap
    if (!s || s.phase.tag !== "Over") return
    const host = this.room?.hostId === this.me
    const winner = s.phase.winner
    const en = t().end
    if (full) {
      const title = winner === "pari" ? en.draw : this.won(winner) ? en.win : en.lose
      const color = winner === "pari" ? "var(--gold)" : typeof winner === "object" ? (this.won(winner) ? "var(--gold)" : "#9fd0ff") : TEAM_INFO[winner].color
      this.drawMenu(MENU_PARTS.end[1], title, `
      <div class="overlay-body"><div id="e-results"></div><p class="muted end-restart" id="e-restart"></p></div>
      <div class="row overlay-actions"><button id="e-reel" class="film-action"${this.highlights.length && !this.reduced.matches ? "" : " hidden"}>${cinemaWords().best}</button><button id="e-leave">${en.leave}</button><button id="e-again" class="primary"${host ? "" : " hidden"}>${en.again}</button></div>`, "end-title", color)
      $("e-reel").onclick = () => this.toggleFilm("best")
      $("e-leave").onclick = () => {
        this.d.net.send({ t: "leave" })
        this.d.onLeave()
      }
      $("e-again").onclick = () => this.d.net.send({ t: "start" })
    }
    // Not drawn yet (a scoreboard before the snapshot that ended the match): nothing to update.
    if (!document.getElementById("e-results")) return
    // Only the host can start another match: a player who becomes host gets the button, without a redraw.
    const again = $("e-again")
    if (again.hidden === host) {
      if (!host && document.activeElement === again) $("e-leave").focus()
      again.hidden = !host
    }
    const sub =
      winner === "pari" ? en.drawSub
      : typeof winner === "object" ? `${en.lastStanding(esc(winner.name))} · ${en.lastStandingSub}`
      : en.winSub(t().teams[winner].name, t().teams[winner].motto)
    const rows = [...this.board]
    const best = <K extends keyof BoardRow>(k: K) => rows.slice().sort((a, b) => (b[k] as number) - (a[k] as number))[0]
    const award = (title: string, row: BoardRow | undefined, value: string) =>
      `<div class="award"><b>${title}</b><span>${row ? esc(row.name) : "—"}</span><small>${row ? value : ""}</small></div>`
    const mvp = best("score")
    const killer = best("kills")
    const streak = best("best")
    const head = best("headshots")
    $("e-results").innerHTML = `
      <p class="end-sub">${sub}${this.room?.mode === "tampieste" ? "" : ` · ${s.score.benandanti} – ${s.score.malandanti}`}</p>
      <div class="awards">
        ${award(en.mvp[mvp?.team ?? "benandanti"], mvp, en.points(mvp?.score ?? 0))}
        ${award(en.killer, killer, en.kills(killer?.kills ?? 0))}
        ${award(en.streak, streak, en.row(streak?.best ?? 0))}
        ${award(en.head, head, en.heads(head?.headshots ?? 0))}
      </div>
      ${boardHtml(rows, this.me)}`
    $("e-restart").textContent = en.restartIn(Math.max(0, Math.ceil((s.phase.restarts - s.tick) / 60)))
    if (full) this.openMenu(...MENU_PARTS.end, endFocus(host))
  }

  // ---------------------------------------------------------------- fixed tick

  /** The simulation's own speed: the class, the weapon asked for, the sgnape, the frico carried. */
  private speedScale() {
    const you = this.you()
    if (!you) return 1
    const carrier = this.snap?.players.some((p) => p.id === this.me && p.f & FLAG_BIT.carrier) ?? false
    return speedScale(you.arsenal, this.wanted, carrier)
  }

  private fixedStep() {
    const c = this.controls
    const { mx, mz } = c.move()
    let buttons = c.buttons()
    const you = this.you()
    // Outside a live match (the Muster, the results) nobody moves or fires.
    // Keep acknowledging the simulation, with neutral commands while watching.
    const over = this.snap?.phase.tag !== "Live" || this.inMuster || this.deathClip !== null
    if (over || this.overlay !== "none") buttons = 0
    // At the turret the view stays within the arc the gun can turn through.
    const turret = you?.alive ? this.mounted() : -1
    if (turret >= 0) {
      const aim = turretAim(this.physics.map.turrets[turret], c.yaw, c.pitch)
      c.yaw = aim.yaw
      c.pitch = aim.pitch
    }
    const input: PlayerInput = {
      seq: ++this.seq,
      mx: over ? 0 : mx,
      mz: over ? 0 : mz,
      yaw: c.yaw,
      pitch: Math.max(-1.5, Math.min(1.5, c.pitch)),
      buttons,
      weapon: this.wanted,
      view: Math.max(0, Math.floor(this.renderTick))
    }
    this.d.net.send({ t: "input", i: input })
    if (!you || !you.alive || over) return

    if (turret >= 0) {
      // In the seat behind the gun for this command's look, where the server puts me too: the eye
      // turns with the look at once, and mitraie shots leave from it, predicted like any other.
      this.predictor.hold(seatedBody(turretSeat(this.physics.map.turrets[turret], input.yaw)), input, this.speedScale())
      if (this.turretCooldown > 0) this.turretCooldown--
      const gun = this.snap?.turrets[turret]
      if ((buttons & BUTTON.fire) !== 0 && gun && !gun.jammed && this.turretCooldown === 0) {
        this.localShot("mitraie", input)
        this.turretCooldown = WEAPONS.mitraie.cooldownTicks
      }
      this.prevFire = (buttons & BUTTON.fire) !== 0
      return
    }

    const before = this.predictor.body
    this.predictor.apply(input, this.speedScale())
    const after = this.predictor.body
    if (before && after) {
      if (before.grounded && !after.grounded && after.vy > MOVE.jump * 0.8 && !this.predictor.launched) this.d.audio.play("jump", { volume: 0.5 })
      if (!this.wasGrounded && after.grounded && before.vy < -6) {
        const volume = Math.min(1, -before.vy / 16)
        this.d.audio.play("land", { volume })
        this.d.audio.play("step", { volume, rate: .82, floor: this.floor(after) })
        this.stepAcc = 0
      }
      this.wasGrounded = after.grounded
      if (after.grounded) {
        this.stepAcc += Math.hypot(after.x - before.x, after.z - before.z)
        if (this.stepAcc > stepDistance(after.crouch)) {
          this.stepAcc = 0
          this.d.audio.play("step", { floor: this.floor(after), volume: after.crouch ? 0.15 : 0.35, rate: 0.9 + Math.random() * 0.2 })
        }
      }
    }

    // Predicted shots: effects right away, the server decides the damage (with the same rules).
    if (this.localCooldown > 0) this.localCooldown--
    const def = WEAPONS[this.wanted]
    const fire = (buttons & BUTTON.fire) !== 0
    const pressedFire = fire && !this.prevFire
    this.prevFire = fire
    const action = you.arsenal.action._tag
    const busy = action === "reload" || (action === "switch" && you.arsenal.current === this.wanted)
    // While sprinting the weapon is lowered: as on the server, and it then takes a moment to raise it.
    const running = sprinting(input, after?.crouch ?? false)
    if (running) this.localCooldown = Math.max(this.localCooldown, RAISE_TICKS)
    if (def.spinTicks > 0) {
      const turning = fire && !running && !busy
      if (turning && this.localSpin === 0) this.d.audio.play("spin_mulin")
      this.localSpin = turning ? Math.min(def.spinTicks, this.localSpin + 1) : Math.max(0, this.localSpin - 2)
    } else this.localSpin = 0
    const mag = this.localMag ?? you.arsenal.ammo[this.wanted].mag
    const trigger = (def.mode === "auto" || def.mode === "beam" || def.mode === "held" ? fire : pressedFire) && this.localSpin >= def.spinTicks
    if (trigger && this.localCooldown === 0 && !busy && you.arsenal.current === this.wanted) {
      if (usesAmmo(def.id) && mag <= 0) {
        if (pressedFire) this.d.audio.play("dry")
      } else {
        this.localShot(def.id, input)
        this.localCooldown = def.cooldownTicks
        if (usesAmmo(def.id)) {
          this.shots.push(input.seq)
          this.localMag = mag - 1
        }
      }
    }
  }

  private localShot(id: WeaponId, input: PlayerInput) {
    const { audio } = this.d
    const { viewmodel } = this.stage!
    const physics = this.physics
    const def = WEAPONS[id]
    viewmodel.fire(audio)
    this.sinceShot = 0
    this.kickPitch += def.kick
    this.controls.rumble(def.kick * 4, 0.15 + def.kick * 3, def.mode === "melee" ? 90 : 60)
    if (def.mode === "melee") {
      audio.play("melee_swing")
      return
    }
    // the Motosee's sound is its engine, which runs for as long as it is in hand
    if (def.mode === "held") return
    if (def.mode === "projectile") {
      audio.play(def.shell === "gjaline" ? "launch_gjaline" : "launch_frico")
      return
    }
    if (def.mode === "beam") {
      // the jet: from the nozzle to the first body or wall within range
      audio.play("beam_miedi")
      const b = this.predictor.body
      if (!b) return
      const eye = { x: b.x, y: b.y + this.eye, z: b.z }
      const dir = lookDir(input.yaw, input.pitch)
      const wall = physics.raycast(eye, dir, def.range)
      let reach = wall ? wall.dist : def.range
      for (const [pid] of this.avatars) {
        const p = this.interpolated(pid)
        if (!p || !(p.f & FLAG_BIT.alive)) continue
        const hit = rayPose(eye, dir, { x: p.x, y: p.y, z: p.z, crouch: (p.f & FLAG_BIT.crouch) !== 0 })
        if (hit && hit.dist < reach) reach = hit.dist
      }
      this.shotEffects.push({ s: this.me, w: id, e: [[eye.x + dir.x * reach, eye.y + dir.y * reach, eye.z + dir.z * reach]] })
      return
    }
    audio.play(SHOT_SOUND[id] ?? "shot_mandi")
    const b = this.predictor.body
    if (!b) return
    const eye = { x: b.x, y: b.y + this.eye, z: b.z }
    const ends: P3[] = []
    const aiming = (input.buttons & BUTTON.aim) !== 0
    const spread = aiming ? def.spread.aimed : Math.hypot(b.vx, b.vz) > 1.5 ? def.spread.moving : def.spread.still
    for (let i = 0; i < def.pellets; i++) {
      const dir = lookDir(input.yaw + (Math.random() + Math.random() - 1) * spread, input.pitch + (Math.random() + Math.random() - 1) * spread)
      const wall = physics.raycast(eye, dir, def.range)
      let reach = wall ? wall.dist : def.range
      for (const [pid] of this.avatars) {
        const p = this.interpolated(pid)
        if (!p || !(p.f & FLAG_BIT.alive)) continue
        const hit = rayPose(eye, dir, { x: p.x, y: p.y, z: p.z, crouch: (p.f & FLAG_BIT.crouch) !== 0 })
        if (hit && hit.dist < reach) reach = hit.dist
      }
      const end: P3 = [eye.x + dir.x * reach, eye.y + dir.y * reach, eye.z + dir.z * reach]
      ends.push(end)
    }
    this.shotEffects.push({ s: this.me, w: id, e: ends })
  }

  // ---------------------------------------------------------------- interpolation

  private interpolated(id: string): SnapOther | null {
    const frames = this.frames
    if (!frames.length) return null
    const t = this.renderTick
    let a = frames[0]
    let b = frames[frames.length - 1]
    for (let i = frames.length - 1; i >= 0; i--) {
      if (frames[i].tick <= t) {
        a = frames[i]
        b = frames[Math.min(i + 1, frames.length - 1)]
        break
      }
    }
    const pa = a.players.get(id)
    const pb = b.players.get(id)
    if (!pa || !pb) return pb ?? pa ?? null
    if (a === b || !(pa.f & FLAG_BIT.alive) !== !(pb.f & FLAG_BIT.alive)) return pb
    const k = Math.max(0, Math.min(1, (t - a.tick) / Math.max(1, b.tick - a.tick)))
    // A big jump (respawn, hay cart) is not interpolated.
    if (Math.hypot(pb.x - pa.x, pb.z - pa.z) > 6) return pb
    return {
      ...pb,
      x: pa.x + (pb.x - pa.x) * k,
      y: pa.y + (pb.y - pa.y) * k,
      z: pa.z + (pb.z - pa.z) * k,
      yaw: pa.yaw + wrapAngle(pb.yaw - pa.yaw) * k,
      pitch: pa.pitch + (pb.pitch - pa.pitch) * k
    }
  }

  private floor({ x, y, z }: { x: number; y: number; z: number }) {
    const contact = this.world.underfoot([x, y, z])
    return footing(this.physics.map, [x, y, z], contact?.surface, contact?.scan)
  }

  private clearCinema() {
    this.cut()
    this.frames = []
    this.deathClip = null
    this.highlights = []
    this.countdown = null
    this.fallStart = null
  }

  private cut() {
    if (!this.film) return
    if (this.film === "kill") {
      this.deathClip = null
      this.stage!.viewmodel.resetWeapon(this.wanted)
      this.shownWeapon = this.wanted
      this.controls.releaseAll()
      this.controls.buttons()
      if (this.snap?.you?.alive) this.d.audio.play("respawn")
    }
    const action = this.film === "kill" ? null : document.getElementById(this.film === "tour" ? "m-tour" : "e-reel")
    if (action) action.textContent = this.film === "tour" ? cinemaWords().tour : cinemaWords().best
    this.film = null
    $("cinema").hidden = true
    delete document.documentElement.dataset.film
    this.playback.reset()
  }

  private toggleFilm(kind: NonNullable<Game["film"]>) {
    if (this.film) return this.cut()
    if (this.reduced.matches) return
    this.film = kind
    this.filmStart = this.clock.now() / 1000
    const words = cinemaWords()
    const skip = $("film-skip")
    skip.hidden = kind !== "kill"
    if (kind === "kill") this.controls.releaseAll()
    document.documentElement.dataset.film = kind
    $("cinema").hidden = false
    if (kind !== "kill") {
      const action = $(kind === "tour" ? "m-tour" : "e-reel")
      action.textContent = words.back
      action.focus({ preventScroll: true })
    }
  }

  private direct(s: Snapshot | null, fallAge: number) {
    if (!s || this.reduced.matches || document.hidden) {
      this.deathClip = null
      return this.cut()
    }
    const phase = s.phase
    const you = s.you
    // Use only time that the host already reserves for its countdown.
    // Quick starts, late joins and training go straight to play.
    if (phase.tag === "Muster" && this.inMuster && this.countdown !== phase.starts) {
      this.countdown = phase.starts
      if (phase.starts === null && this.film === "tour") this.cut()
      if (phase.starts && phase.starts - s.tick > 300 && !this.film && document.activeElement?.id !== "m-chat") this.toggleFilm("tour")
    }
    // Cut early on a delayed connection rather than consuming all of the shield.
    const replay = phase.tag === "Live" && you && (!you.alive || you.shield > 20) && this.played && !this.inMuster && !this.boardOpen && !this.chatting && this.overlay === "none"
    if (this.deathClip && !this.film) {
      const cue = killcamCue(fallAge, s.tick - this.deathClip.end)
      if (!replay || you.alive || cue === "discard") this.deathClip = null
      else if (cue === "play") this.toggleFilm("kill")
    }
    const kind = this.film
    if (!kind) return
    const camera = this.stage!.camera
    const elapsed = Math.max(0, this.time - this.filmStart)
    const words = cinemaWords()
    let label = words[kind]
    let subject: string
    let progress: number
    let pov: ReturnType<Playback["killcam"]> | undefined
    if (kind === "tour") {
      if (phase.tag !== "Muster" || !this.inMuster || elapsed > 5 || (phase.starts && phase.starts - s.tick < 120)) return this.cut()
      progress = elapsed / 5
      subject = t().maps[this.physics.map.id].name
      camera.fov = 67 - 9 * THREE.MathUtils.smoothstep(progress, 0, 1)
      camera.updateProjectionMatrix()
      this.world.menuCamera(1.5 + 9 * progress, camera)
    } else if (kind === "best") {
      const index = Math.floor(elapsed / 2.85)
      const clip = this.highlights[index]
      if (!clip || phase.tag !== "Over") return this.cut()
      progress = elapsed / 2.85 - index
      this.playback.draw(clip, progress, camera, this.physics.raycast)
      label += "  ·  " + (index + 1) + " / " + this.highlights.length
      subject = clip.names.join("  ›  ")
    } else {
      const clip = this.deathClip
      if (!clip || !replay || elapsed >= KILLCAM_SECONDS) return this.cut()
      progress = elapsed / KILLCAM_SECONDS
      const { settings, audio } = this.d
      const { viewmodel } = this.stage!
      pov = this.playback.killcam(clip, elapsed, camera, this.physics.raycast, viewmodel, settings.fov, this.physics.map.turrets)
      const { shot, view } = pov
      if (shot) {
        const sound = shot.t === "shot" ? SHOT_SOUND[shot.w] : shot.t === "melee" ? (shot.hit ? "melee_hit" : "melee_swing")
          : shot.k === "frico" ? "launch_frico" : shot.k === "gjaline" ? "launch_gjaline" : shot.k === "mine" ? "mine_plant" : "throw"
        if (sound) audio.play(sound)
      }
      subject = clip.names[0] + "  ·  " + t().weapons[view.inHand].name
      const key = this.controls.device === "touch" ? "" : "  ·  " + (this.controls.device === "pad" ? "✕" : words.keys)
      const button = $("film-skip"), timer = $("film-respawn")
      const action = (you.alive ? words.respawn : words.skip) + key
      const countdown = you.alive || this.room?.mode === "tampieste" ? "" : t().hud.respawnIn(Math.ceil(you.respawn / 60))
      if (button.textContent !== action) button.textContent = action
      if (timer.textContent !== countdown) timer.textContent = countdown
      button.classList.toggle("primary", you.alive)
    }
    const title = $("film-label"), names = $("film-names")
    if (title.textContent !== label) title.textContent = label
    if (names.textContent !== subject) names.textContent = subject
    $("film-progress").style.transform = "scaleX(" + progress + ")"
    return pov
  }

  // ---------------------------------------------------------------- frame

  frame(dt: number, t: number) {
    if (!this.running) return
    this.time = this.clock.now() / 1000
    if (!this.stage) {
      this.controls.poll(dt, false)
      this.hud.layFor(this.controls.device)
      if (this.loadingStep !== this.d.loading()) this.showLoading()
      return
    }
    const { audio, settings } = this.d
    const { camera, viewmodel, fx } = this.stage
    const world = this.world
    if (this.offset !== null) this.renderTick = this.time * 60 + this.offset - INTERP_TICKS

    const paused = this.clock.paused
    this.controls.poll(dt, this.film !== "kill" && this.overlay === "none" && !this.chatting && this.snap?.phase.tag === "Live" && !this.trainingEnded)
    // Paused: no commands, no prediction, and the paused time never reaches the fixed tick.
    if (!paused) {
      this.acc += Math.min(dt, 0.25)
      while (this.acc >= DT) {
        this.acc -= DT
        this.fixedStep()
      }
      this.predictor.decay(dt)
    }

    const s = this.snap
    const you = s?.you ?? null
    const myTeam = this.teams.get(this.me)

    // The full local ragdoll is visible only during the death camera.
    const showFall = you && !you.alive && this.played
    const localAvatar = this.avatars.get(this.me)
    if (!showFall && localAvatar) {
      this.takeAwayBody(localAvatar)
      this.avatars.delete(this.me)
    }
    this.releases.clear()
    while (s && this.shocks.length && s.tick - this.shocks[0].tick > 16) this.shocks.shift()
    const engines: MotoseeEngine[] = []
    if (s) {
      for (const p of s.players) {
        const local = p.id === this.me
        if (local && !showFall) continue
        let entry = this.avatars.get(p.id)
        if (!entry) {
          const team = this.teams.get(p.id) ?? "benandanti"
          const avatar = this.stage!.createAvatar(team, this.names.get(p.id) ?? "?")
          this.castShadows(avatar)
          const shadow = footShadows()
          this.stage!.scene.add(avatar.object, shadow)
          entry = { avatar, shadow, team, stepAcc: 0, last: null, rev: 0 }
          this.avatars.set(p.id, entry)
        }
        const q = this.interpolated(p.id) ?? p
        entry.avatar.setLabelVisible(!local && entry.team === myTeam)
        const pose = poseOf(q, this.physics.raycast)
        entry.avatar.update(paused ? 0 : dt, local ? { ...pose, alive: false } : pose)
        if (entry.avatar.fallenAt) {
          for (const wave of this.shocks) if (wave.victims.delete(p.id)) entry.avatar.shock(wave.at, wave.radius)
        }
        if (local) {
          entry.shadow.visible = false
          continue
        }
        const held = entry.avatar.release
        const index = held && p.releasing?.[held.kind]
        if (held && index != null) this.releases.set(index, held)
        entry.shadow.visible = (q.f & FLAG_BIT.alive) !== 0
        if (entry.shadow.visible) placeShadows(entry.shadow, entry.avatar, this.physics.raycast, this.dynamicShadows)
        if (entry.last && q.f & FLAG_BIT.grounded && q.f & FLAG_BIT.alive) {
          const crouched = (q.f & FLAG_BIT.crouch) !== 0
          const moved = Math.hypot(q.x - entry.last.x, q.z - entry.last.z)
          entry.stepAcc = moved > 5 ? 0 : entry.stepAcc + moved
          if (entry.stepAcc > stepDistance(crouched)) {
            entry.stepAcc = 0
            if (Math.hypot(q.x - camera.position.x, q.y - camera.position.y, q.z - camera.position.z) < 26)
              audio.play("step", { floor: this.floor(q), at: [q.x, q.y, q.z], volume: crouched ? 0.23 : 0.5, rate: 0.88 + Math.random() * 0.24 })
          }
        } else entry.stepAcc = 0
        entry.last = { x: q.x, z: q.z }
        // A Motosee in hand is heard by everybody: idling, revving while the trigger is held, then cutting.
        const firing = (q.f & FLAG_BIT.firing) !== 0
        if (q.f & FLAG_BIT.alive && q.w === "motosee") {
          entry.rev = firing ? Math.min(REV_TICKS, entry.rev + dt * 60) : Math.max(0, entry.rev - dt * 120)
          engines.push({ id: p.id, at: [q.x, q.y + 1.1, q.z], rev: entry.rev / REV_TICKS, cutting: firing && entry.rev >= REV_TICKS })
        } else entry.rev = 0
      }
    }

    // Camera.
    const c = this.controls
    this.kickPitch *= Math.exp(-dt * 9)
    const turret = you?.alive ? this.mounted() : -1
    const aiming = c.isHeld("aim") && !!you?.alive && !this.ownReload
    this.aimBlend += ((aiming ? 1 : 0) - this.aimBlend) * Math.min(1, dt * 12)
    const reload = this.ownReload
    // The reload is over once its time has run out and the server has finished it too (its magazine is then the new one).
    if (reload && (!you?.alive || reload.weapon !== this.wanted || (this.time - reload.at >= reload.seconds && you.arsenal.action._tag !== "reload")))
      this.ownReload = null
    if (!paused) this.sinceShot += dt
    // The reload's one clock: the animation, the clucks and the hen at the mouth all read this.
    const own = this.ownReload
    const reloadProgress = own && Math.min(1, (this.time - own.at) / own.seconds)
    const spot = turret >= 0 ? this.physics.map.turrets[turret] : undefined
    const view = firstPerson({
      chosen: this.wanted,
      mount: spot ? { turret, spot } : null,
      look: { yaw: c.yaw, pitch: c.pitch },
      sinceShot: this.sinceShot,
      alive: !!you?.alive,
      aim: this.aimBlend,
      baseFov: settings.fov,
      aspect: camera.aspect,
      mag: you ? (this.localMag ?? you.arsenal.ammo[this.wanted].mag) : 0,
      reserve: you?.arsenal.ammo[this.wanted].reserve ?? 0,
      reload: own && reloadProgress !== null ? { progress: reloadProgress, mag: own.mag, reserve: own.reserve } : null
    })
    if (you?.alive && view.inHand === "motosee") {
      const rev = this.localSpin / REV_TICKS
      engines.push({ id: this.me, at: null, rev, cutting: rev >= 1 && this.prevFire })
    }
    audio.motosees(engines)
    if (own && reloadProgress !== null && view.inHand === own.weapon) own.sound(reloadProgress)
    if (this.ownReload && view.hensIn > this.ownReload.hensIn) {
      audio.play("cluck_gjaline")
      this.ownReload.hensIn = view.hensIn
    }
    const inHand = view.inHand
    const def = WEAPONS[inHand]
    camera.fov = view.fov
    if (you?.arsenal.sgnape) camera.fov += Math.sin(t * 2.3) * 2
    camera.updateProjectionMatrix()
    c.zoomScale = view.lookScale

    const b = this.predictor.body
    // On a turret the eye sits in the seat for this frame's look; on foot, between the last two predicted ticks.
    const seat = view.mitraie?.seat
    const drawn = seat ? { x: seat[0], y: seat[1], z: seat[2] } : this.predictor.render(this.acc / DT)
    if (showFall) this.fallStart ??= this.time
    const fallAge = this.fallStart === null ? 0 : this.time - this.fallStart
    if (you?.alive && b && drawn) {
      this.eye += ((b.crouch ? EYE_CROUCH : EYE_STAND) - this.eye) * Math.min(1, dt * 14)
      const sm = this.predictor.smooth
      const shakeAmp = this.shake * 0.08
      this.shake *= Math.exp(-dt * 5)
      camera.position.set(
        drawn.x + sm.x + (Math.random() - 0.5) * shakeAmp,
        drawn.y + sm.y + this.eye + (Math.random() - 0.5) * shakeAmp,
        drawn.z + sm.z + (Math.random() - 0.5) * shakeAmp
      )
      const roll = you.arsenal.sgnape > 0 ? Math.sin(t * 1.7) * 0.06 : 0
      camera.rotation.set(c.pitch + this.kickPitch, c.yaw, roll, "YXZ")
    } else if (you && b) {
      deathCamera(camera, b, this.avatars.get(this.me)?.avatar.fallenAt ?? null, c.yaw, fallAge, this.physics.raycast, this.reduced.matches)
    }
    const pov = this.direct(s, fallAge)
    camera.updateMatrixWorld()
    // Match the exact interpolated, corrected eye origin. Neither the
    // authoritative body from the previous snapshot nor camera shake
    // should displace a boot that has planted on a stair.
    if (b && drawn && you?.alive && myTeam && !seat && !this.film) {
      if (!this.ownBody) {
        const avatar = this.stage.createAvatar(myTeam, "", true)
        const shadow = footShadows()
        this.castShadows(avatar)
        this.stage.scene.add(avatar.object, shadow)
        this.ownBody = { avatar, shadow }
      }
      const { avatar, shadow } = this.ownBody
      avatar.object.visible = true
      avatar.setTeam(myTeam)
      const sm = this.predictor.smooth
      avatar.update(paused ? 0 : dt, {
        ...b, x: drawn.x + sm.x + .06 * Math.sin(c.yaw), y: drawn.y + sm.y, z: drawn.z + sm.z + .06 * Math.cos(c.yaw),
        yaw: c.yaw, pitch: c.pitch, weapon: inHand, aiming, firing: this.prevFire, alive: true,
        surface: this.physics.raycast, shield: false, carrier: false, sgnape: false
      })
      if (b.grounded) placeShadows(shadow, avatar, this.physics.raycast, this.dynamicShadows)
      else shadow.visible = false
    } else if (this.ownBody) {
      this.ownBody.avatar.object.visible = this.ownBody.shadow.visible = false
    }
    this.hud.scope(pov?.view.scope ?? view.scope)
    if (!pov) viewmodel.setVisible(view.drawWeapon)
    if (you?.alive || pov) viewmodel.illuminate(dt, world.light, this.physics.raycast)

    const lookDx = c.lookDx
    const lookDy = c.lookDy
    c.lookDx = 0
    c.lookDy = 0
    if (you && !pov) {
      if (this.shownWeapon !== inHand) {
        this.shownWeapon = inHand
        viewmodel.setWeapon(inHand)
      }
      viewmodel.update(paused ? 0 : dt, {
        trace: view.drawWeapon ? this.physics.raycast : undefined,
        speed: b ? Math.hypot(b.vx, b.vz) : 0,
        grounded: b?.grounded ?? true,
        aiming,
        sprinting: turret < 0 && sprinting({ ...IDLE_INPUT, mz: c.move().mz, buttons: c.heldButtons() }, b?.crouch ?? false),
        crouch: b?.crouch ?? false,
        lookDx,
        lookDy,
        sgnape: you.arsenal.sgnape > 0,
        spin: def.spinTicks > 0 ? this.localSpin / def.spinTicks : 0,
        henAtMouth: view.henAtMouth,
        reloadHens: view.reloadHens,
        mag: own?.weapon === inHand ? own.mag : (this.localMag ?? you.arsenal.ammo[inHand].mag),
        reloadRounds: own?.weapon === inHand ? Math.min(def.magazine - own.mag, own.reserve) : 0,
        reload: own?.weapon === inHand ? reloadProgress : null
      })
    }

    // World, effects, audio.
    if (s) {
      const mode = this.room?.mode
      const bases = this.physics.map.flagBases
      const flagPos = (team: Team): { pos: P3; state: "base" | "carried" | "dropped" } => {
        const f = s.flags[team]
        if (f._tag === "base") return { pos: bases[team], state: "base" }
        if (f._tag === "dropped") return { pos: [f.x, f.y, f.z], state: "dropped" }
        const carrier = f.by === this.me && b ? { x: b.x, y: b.y, z: b.z } : this.interpolated(f.by)
        return { pos: carrier ? [carrier.x, carrier.y + 2.1, carrier.z] : bases[team], state: "carried" }
      }
      if (s.phase.tag === "Muster") this.dayProgress = 0
      else if (s.phase.tag === "Live") this.dayProgress = daylightProgress(s.tick, s.phase.ends, this.room?.minutes ?? 0)
      world.update(paused ? 0 : dt, t, {
        walkers: s.players.filter(p => (p.f & FLAG_BIT.alive) && (p.f & FLAG_BIT.grounded)),
        trace: this.physics.raycast,
        weatherTime: s.tick * DT,
        timeOfDay: this.room?.timeOfDay,
        dayProgress: this.dayProgress,
        pickups: pickupsOf(s.pickups),
        // The markers of the objective in force only: the mode's in a room, the current step's in a training.
        flags: s.objective === "frico" ? { benandanti: flagPos("benandanti"), malandanti: flagPos("malandanti") } : null,
        hill: s.objective === "placute" ? { owner: s.hill.owner, contested: s.hill.contested } : null,
        cart: s.cart ? { at: s.cart.at, yaw: s.cart.yaw, contested: s.cart.contested, pushers: s.cart.pushers } : null,
        storm: s.storm,
        turrets: s.turrets.map((tu, i): TurretVisual => {
          const mine = tu.gunner === this.me
          const gunner = tu.gunner && !mine ? this.interpolated(tu.gunner) : null
          const seat = (pov?.view ?? view).mitraie
          const pose = seat?.turret === i ? seat : null
          return {
            yaw: pose ? pose.yaw : mine ? c.yaw : gunner?.yaw ?? 0,
            pitch: pose ? pose.pitch : mine ? c.pitch : gunner?.pitch ?? 0,
            heat: tu.heat,
            jammed: tu.jammed,
            manned: pose !== null || tu.gunner !== null,
            mine: pose !== null,
            recoil: pose?.recoil ?? 0
          }
        }),
        doors: s.doors.map((hp, i) => hp / (this.physics.map.doors[i]?.hp ?? 1)),
        panels: s.panels.map((p) => (p.tag === "wall" ? 0 : p.tag === "tearing" ? p.progress : null)),
        lyingPanels: s.panels.map((p) => (p.tag === "lying" ? p.at : null)),
        gates: this.gates,
        camera
      })
      // Resolve both local and remote effects against this frame's animation.
      for (const shot of this.shotEffects) {
        const rig = shot.s === this.me ? viewmodel : this.avatars.get(shot.s)?.avatar
        const mount = shot.w === "mitraie" ? s.turrets.findIndex((tu) => tu.gunner === shot.s) : -1
        drawShot(shot, rig, mount < 0 ? undefined : world.turretMuzzle(mount), fx)
      }
      this.shotEffects.length = 0
      // The casot's disco: audible only nearby, and muffled while the door is closed.
      audio.disco(this.room?.map === "maran" ? DISCO : null, (s.doors[0] ?? 1) <= 0)
      const release = !pov && view.drawWeapon ? viewmodel.release : null
      const index = release && you?.releasing?.[release.kind]
      if (release && index != null) this.releases.set(index, release)
      fx.projectiles(s.proj, this.releases)
      const outside = !!s.storm && !!you?.alive && !!b && outsideStorm(s.storm, b)
      this.hud.top(s, mode ?? "bataie", this.names, outside)
      this.hud.training(s.training, this.controls.device)
      // A step this device cannot perform: shown as such, then the host is told, and completes it.
      const unavailable = this.unavailableSteps.check(s.training, this.controls.device, performance.now())
      if (unavailable) this.d.net.send(unavailable)
      if (you?.alive) this.played = true
      this.hud.death(you, { phase: s.phase.tag, mode: mode ?? "bataie", played: this.played }, this.names, Math.floor(this.seed / 7))
      if (s.phase.tag === "Over" && Math.floor(t) !== Math.floor(t - dt)) this.renderEnd()
    }
    fx.update(paused ? 0 : dt, camera, world.light)
    const listener = [camera.position.x, camera.position.y, camera.position.z] as const
    audio.setListener(listener, pov ? camera.rotation.y : c.yaw)
    if (paused || !s || document.hidden || this.inMuster) {
      audio.environment(null, 0)
      this.nextProbe = 0
    } else {
      if (t >= this.nextProbe) {
        this.inRoom = roomProfile(listener, this.physics.raycast)
        this.nextProbe = t + .14
      }
      audio.environment(this.physics.map, this.inRoom.enclosed, this.physics.raycast, this.inRoom.reflection)
    }

    if (you) {
      this.hud.vitals(you, this.wanted === you.arsenal.current ? this.localMag : null, turret >= 0)
      // At the turret: the heat. Near a free one: the key to mount it (the same decision as the touch "use" button).
      const gun = turret >= 0 ? s?.turrets[turret] ?? null : null
      this.hud.turret(gun ? { heat: gun.heat, jammed: gun.jammed } : null, this.controls.turretControl === "use", this.controls.device)
      // Facing the casot's panel: the control to hold, and how far my tear has got (the same decision as the touch "use" button); or, with slot 3 taken, why it stays.
      const tearing = s?.panels.find((p) => p.tag === "tearing" && p.by === this.me)
      const slot = this.controls.turretControl === "tear" ? "free" : this.panelSlotTaken ? "taken" : null
      this.hud.panel(slot, tearing?.tag === "tearing" ? tearing.progress : 0, this.controls.device)
      // Carrying it: how much it can still take.
      const held = you.alive ? s?.panels.find((p) => p.tag === "carried" && p.by === this.me) : undefined
      this.hud.panelHealth(held?.tag === "carried" ? held.hp / PANEL_HP : null)
      const speed = b ? Math.hypot(b.vx, b.vz) : 0
      const spread = aiming ? def.spread.aimed : speed > 1.5 || !b?.grounded ? def.spread.moving : def.spread.still
      const px = (Math.tan(spread) / Math.tan(((camera.fov / 2) * Math.PI) / 180)) * (innerHeight / 2)
      this.hud.crosshair(pov ? 1 : Math.min(60, px * 1.6), pov?.view.crosshair ?? view.crosshair)
    }
    const free = this.overlay === "none" && !this.chatting && s?.phase.tag === "Live" && !this.trainingEnded && !this.inMuster
    const device = this.controls.device
    this.hud.clickToPlay(!this.controls.active && free && !this.boardOpen, device)
    this.hud.layFor(device)
    this.hud.touchShown(this.controls.touchActive && free)
  }

  /** Out of a match, every frame: the page still follows the device the player holds (the menu's key hints). */
  menuFrame() {
    this.hud.layFor(this.controls.device)
  }

  render() {
    if (this.running && this.inMuster && this.film !== "tour") return
    if (!this.stage) return
    const { renderer, look, scene, camera, viewmodel } = this.stage
    renderer.info.reset()
    if (!this.film) return look.render(scene, camera, viewmodel)
    // Keep live actors, tracers and projectiles out of the replay without
    // interrupting simulation or exposing anyone's current position.
    const hidden: THREE.Object3D[] = []
    const muted = new Map<THREE.Light, number>()
    for (const o of scene.children) {
      if (!o.visible || o === this.world.root) continue
      // Three keys shaders by light count. Keep the active FX lights in
      // the render pass so entering a replay reuses the warmed programs.
      if (o instanceof THREE.Light) {
        muted.set(o, o.intensity)
        o.intensity = 0
      } else {
        hidden.push(o)
        o.visible = false
      }
    }
    try {
      if (this.film !== "tour") scene.add(this.playback.group)
      look.render(scene, camera, this.film === "kill" ? viewmodel : undefined)
    } finally {
      this.playback.group.removeFromParent()
      for (const o of hidden) o.visible = true
      for (const [light, intensity] of muted) light.intensity = intensity
    }
  }
}
