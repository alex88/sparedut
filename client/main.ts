/**
 * Client startup: renderer, world, audio, menu, connection, match.
 */
import "./zod-config.ts"
import { PROTOCOL_VERSION, type ServerMessage } from "../shared/protocol.ts"
import { createAudio } from "./audio.ts"
import { isLocalHost } from "../shared/hosts.ts"
import { Game, type Stage } from "./game.ts"
import { inviteLink } from "./invite.ts"
import { decideOpening, Launches, type Opening, readOpening } from "./opening.ts"
import { t } from "./i18n.ts"
import { lookFromUrl } from "./look-choice.ts"
import { graphics } from "./graphics.ts"
import { MapLoader } from "./loading.ts"
import type { Engine } from "./engine.ts"
import { bindBenchmark } from "./benchmark.ts"
import { Menu } from "./menu.ts"
import { Net } from "./net.ts"
import { BrowserHostConnection } from "./offline.ts"
import { registerServiceWorker } from "./offline-cache/register.ts"
import { keepVerFilesOnceControlled, lookToShow, verState } from "./offline-cache/ver.ts"
import { CheckOnReturn, SelfUpdate } from "./offline-cache/self-update.ts"
import { loadNewVersion, watchNewVersion } from "./offline-cache/update.ts"
import { addsToHomeScreenByHand, keepStorage, runsInstalled } from "./installed.ts"
import { Link } from "./connection.ts"
import { loadSettings, saveSettings } from "./settings.ts"

const settings = loadSettings()
let game: Game | null = null
const canvas = document.getElementById("view") as HTMLCanvasElement
const chosenLook = lookFromUrl()
// A browser reporting no network may still reach a local host. Only
// graphics waits for this probe, so even a timeout leaves the menu usable.
const shownLook = (async () => {
  const state = chosenLook === "ver" && !navigator.onLine
    ? await verState({ caches: "caches" in globalThis ? caches : undefined, fetch: (url, init) => fetch(url, init) })
    : "reachable"
  return lookToShow(chosenLook, state)
})()
// On the first visit Vêr's files may arrive before the service worker controls the page.
if (chosenLook === "ver" && import.meta.env.PROD)
  keepVerFilesOnceControlled({
    container: navigator.serviceWorker as ServiceWorkerContainer | undefined,
    fetched: () => performance.getEntriesByType("resource").map((entry) => entry.name),
    fetch: (url) => fetch(url),
    origin: location.origin
  })
const audio = createAudio()
audio.setVolumes(settings.master, settings.music)
// Paint and bind the menu before downloading the renderer or touching WebGL.
let engine: Engine | undefined
const painted = new Promise<void>((resolve) => requestAnimationFrame(() => setTimeout(resolve, 0)))
const maps = new MapLoader<Stage>(async (id, signal, report) => {
  await painted
  if (signal.aborted) return null
  const { look } = await shownLook
  if (signal.aborted) return null
  if (!engine) {
    engine = await (await import("./engine.ts")).createEngine(canvas, settings, look, audio.ready)
    menu.graphicsStarted(engine.startup)
  }
  if (signal.aborted) return null
  return engine.prepare(id, signal, report)
})

window.addEventListener("keydown", (e: KeyboardEvent) => {
  if (e.code !== "F3") return
  e.preventDefault()
  settings.showInfo = !settings.showInfo
  engine?.showInfo()
  menu.syncSettings()
  saveSettings(settings)
})

const net = new Net()
/** An Offline room's host, in a worker of this page: started on create, ended on leave. */
const browserHostConnection = new BrowserHostConnection()
/** What the game talks to: the server, or the browser's host while in an Offline room. */
const link = new Link([net, browserHostConnection])
const offline = () => link.uses(browserHostConnection)
// After one visit online the game opens with no network (`client/offline-cache/`): production
// build only, after the page has loaded so the worker's downloads don't compete with the boot.
// `navigator.serviceWorker` is missing over plain http on a LAN address: the game plays as before.
const serviceWorkers = navigator.serviceWorker as ServiceWorkerContainer | undefined
const registration = new Promise<ServiceWorkerRegistration | null>((resolve) => {
  const register = () => resolve(registerServiceWorker({ production: import.meta.env.PROD, container: serviceWorkers }))
  if (document.readyState === "complete") register()
  else addEventListener("load", register, { once: true })
})
/** A cached game too old for the server updates itself; a match or an Offline room is never cut. */
const selfUpdate = new SelfUpdate({
  registration,
  container: serviceWorkers,
  session: sessionStorage,
  reload: () => location.reload(),
  tell: (notice) => toast(t().tooOld[notice]),
  playing: () => playing()
})
/**
 * An installed game brought to the front from its icon does not reload (`launch_handler:
 * focus-existing`): coming back into view or back to the menu looks for a new version, quietly.
 */
const checkOnReturn = new CheckOnReturn({
  registration,
  visible: () => document.visibilityState === "visible",
  playing: () => playing(),
  now: () => Date.now()
})
document.addEventListener("visibilitychange", () => checkOnReturn.returned())
browserHostConnection.onError = (error) => {
  console.error("The Offline room's host failed:", error)
  toast(t().net.offlineFailed)
  if (offline()) leaveOffline()
  backToMenu()
}
/** Back to the server: the browser's host and its Offline room end. */
function leaveOffline() {
  browserHostConnection.close()
  link.use(net)
}
const persist = () => {
  saveSettings(settings)
  audio.setVolumes(settings.master, settings.music)
  game?.applySettings()
  engine?.applySettings()
  game?.setQuality(graphics(settings.quality, settings.graphics).shadows)
}

/** The room being joined, for the password prompt. */
let joining = ""
/** The password of the room being created, joined or played, if it has one: it goes into the invite link. */
let roomPassword: string | null = null
/** The name the game server knows the player by: the one told on connecting, or since. */
let toldName: string | null = null
/** Tells the game server the player's name (`hello`), so that a room created or joined next shows it. */
const sayHello = () => {
  toldName = settings.name
  net.send({ t: "hello", name: settings.name, version: PROTOCOL_VERSION })
}
const sendJoin = (code: string, password?: string) => {
  joining = code
  roomPassword = password ?? null
  net.send({ t: "join", code, ...(password === undefined ? {} : { password }), primary: settings.primary })
}

const menu = new Menu(settings, audio, {
  create: (o) => {
    if (o.reach === "offline") {
      // Still inside the tap that asks for the match: the only moment the browser grants fullscreen.
      game?.requestFullscreen()
      // The room lives in this page: the game server need not be reachable.
      roomPassword = null
      // An invite still in the address must not pull the player out when the server comes back.
      forgetRoomAddress()
      link.use(browserHostConnection)
      menu.status(t().loading.room)
      browserHostConnection.open(settings.name)
      browserHostConnection.send({ t: "create", ...o, primary: settings.primary })
      return
    }
    if (!ensureOnline()) return
    game?.requestFullscreen()
    roomPassword = o.access.kind === "password" ? o.access.password : null
    sayHello()
    net.send({ t: "create", ...o, primary: settings.primary })
  },
  training: (start) => {
    // Like an Offline room: in this page, with or without the game server, entered from the tap.
    game?.requestFullscreen()
    roomPassword = null
    forgetRoomAddress()
    link.use(browserHostConnection)
    browserHostConnection.open(settings.name)
    menu.status(t().loading.room)
    browserHostConnection.send({ t: "training", primary: settings.primary, ...start })
  },
  mapChanged: (id) => {
    if (!game?.active) void maps.select(id)
  },
  join: (code, password) => {
    if (!ensureOnline()) return
    game?.requestFullscreen()
    sayHello()
    sendJoin(code, password)
  },
  settingsChanged: persist,
  install: promptInstall,
  // The menu asks only from the menu: never over a match.
  update: () => void registration.then((reg) => loadNewVersion(reg, serviceWorkers, () => location.reload()))
}, chosenLook)
void shownLook.then(({ look, fellBack }) => {
  if (!fellBack) return
  menu.showLook(look)
  toast(t().net.verOffline)
})

/** Public address announced by the server: used for invite links when playing from localhost. */
let publicUrl: string | null = null
const inviteBase = () => `${publicUrl && isLocalHost(location.hostname) ? publicUrl : location.origin}${location.pathname}`

/** What to do once the room is left (its `left` message): a match asked for while leaving waits for it. */
let afterLeft: (() => void) | null = null
game = new Game({
  canvas,
  loadMap: (id) => maps.select(id),
  loading: () => maps.step,
  audio,
  net: link,
  settings,
  menu,
  saveSettings: () => saveSettings(settings),
  onLeave: backToMenu,
  leaveForOneTap: () => {
    afterLeft = () => menu.press("one-tap")
    link.send({ t: "leave" })
    backToMenu()
  },
  inviteBase,
  roomPassword: () => roomPassword
})
game.setQuality(graphics(settings.quality, settings.graphics).shadows)
void maps.select(settings.lastMap)

function toast(text: string) {
  const t = document.getElementById("toast")!
  t.textContent = text
  t.classList.remove("hidden")
  setTimeout(() => t.classList.add("hidden"), 3500)
}

function ensureOnline() {
  if (net.open) return true
  toast(t().net.down)
  void connect()
  return false
}

/** The address no longer names a room: nothing joins it again on its own. */
function forgetRoomAddress() {
  history.replaceState(null, "", location.pathname)
}

function backToMenu() {
  game?.stop()
  menu.show(true)
  menu.status(net.open ? t().net.connected(settings.name || t().net.stranger) : t().net.retry)
  audio.menuMusic(true)
  selfUpdate.atMenu()
  checkOnReturn.returned()
}

link.on((msg: ServerMessage) => {
  switch (msg.t) {
    case "welcome":
      publicUrl = msg.publicUrl
      // Only the game server's word counts: the in-browser host is this very build, it always accepts.
      if (!offline()) selfUpdate.welcomed()
      return
    case "public":
      publicUrl = msg.url
      return
    case "rooms":
      menu.rooms(msg.rooms)
      return
    case "joined":
      menu.show(false)
      audio.menuMusic(false)
      if (msg.room.reach !== "offline") history.replaceState(null, "", inviteLink("", msg.room.code, roomPassword))
      // Roster, chat, and settings work as soon as the room opens.
      game!.start(msg.room, msg.you)
      return
    case "left":
      if (offline()) leaveOffline()
      roomPassword = null
      forgetRoomAddress()
      backToMenu()
      if (afterLeft) {
        const then = afterLeft
        afterLeft = null
        then()
      }
      return
    case "error":
      // A password room: ask for it, saying why when the last one did not work.
      if (msg.code === "passwordRequired" || msg.code === "wrongPassword" || msg.code === "tooManyAttempts") menu.hostRefused(joining, msg.code)
      // Too old for the server: fetch the new version and reload into it, once (or say why not).
      else if (msg.code === "version") selfUpdate.refused()
      else toast(t().errors[msg.code])
      return
  }
})

/** A single pending retry: a failure or a click while offline never adds a second one. */
let retry = 0
let connecting = false
const reconnect = (ms: number) => {
  clearTimeout(retry)
  retry = window.setTimeout(connect, ms)
}

/** A match is in progress (an Offline room or the training counts). */
function playing() {
  return Boolean(game?.active) || offline()
}

/**
 * Acts on how the page was opened (`client/opening.ts`): never over a match in progress. An
 * invite joins through the game server, so only once it is connected; the shortcut starts an
 * Offline room, so it does not wait for it.
 */
function answerOpening(opening: Opening) {
  const action = decideOpening(opening, { playing: playing(), named: Boolean(settings.name) })
  switch (action.kind) {
    case "join":
      if (!net.open) {
        // As if the page had been opened on the invite: `connect` joins it once the game server is there.
        history.replaceState(null, "", inviteLink("", action.code, action.password))
        return
      }
      menu.status(t().net.invite(action.code))
      // A connection older than the name would join under the old one: the server learns the new one first.
      if (toldName !== settings.name) sayHello()
      sendJoin(action.code, action.password ?? undefined)
      return
    case "start":
      menu.press(action.button)
      return
    case "askName":
      toast(action.message(t().net))
      return
    case "nothing":
      return
  }
}

async function connect() {
  clearTimeout(retry)
  if (connecting || net.open) return
  connecting = true
  menu.status(t().net.connecting)
  try {
    const name = settings.name || "Furlan"
    await net.connect(name)
    toldName = name
    connecting = false
    menu.status(t().net.connected(settings.name || t().net.stranger))
    net.send({ t: "list" })
    const opening = readOpening(location.search, location.hash)
    if (opening.kind === "invite") answerOpening(opening)
  } catch {
    connecting = false
    menu.status(t().net.retry)
    reconnect(2500)
  }
}
net.onClose = () => {
  if (game?.active && !offline()) {
    toast(t().net.lost)
    roomPassword = null
    forgetRoomAddress()
    backToMenu()
  }
  menu.status(t().net.lostRetry)
  reconnect(2000)
}
// Each launch of the installed game is answered once. The one that opened the page is answered
// here: the shortcut at once, then its marker leaves the address so that nothing starts again on
// its own; an invite once the game server is connected (`connect`).
const launches = new Launches(location.href)
const opened = readOpening(location.search, location.hash)
if (opened.kind === "shortcut") {
  forgetRoomAddress()
  answerOpening(opened)
}
// The installed game launched again while open (its icon, its shortcut, a captured invite) focuses
// this window (`launch_handler` in the manifest) and the launch arrives here.
;(window as { launchQueue?: LaunchQueue }).launchQueue?.setConsumer(({ targetURL }) => {
  if (targetURL) answerOpening(launches.opening(targetURL))
})
void connect()
setInterval(() => net.open && !game?.active && net.send({ t: "list" }), 3000)

// Music starts on the first gesture (browsers block audio before that).
addEventListener("pointerdown", () => {
  audio.unlock()
  if (!game?.active) audio.menuMusic(true)
}, { once: true })

const benchmark = bindBenchmark(
  () => maps.select("glemone"),
  () => { if (!game?.active) void maps.select(settings.lastMap) }
)
const cover = document.getElementById("menu")!
const home = document.getElementById("menu-home")!
let last = performance.now()
const loop = (now: number) => {
  const dt = Math.min(0.1, (now - last) / 1000)
  last = now
  engine?.beforeFrame(now)
  const cpuStart = performance.now()
  if (game?.active) {
    benchmark.cancel()
    game.frame(dt, now / 1000)
    game.render()
  } else if (benchmark.active()) benchmark.frame(now)
  else game?.menuFrame()
  const presenting = !game?.active && !benchmark.active() && !document.hidden && !home.classList.contains("hidden") && !cover.classList.contains("hidden")
  cover.classList.toggle("live-portrait", !!engine?.portrait(now, menu.previewTeam, presenting))
  engine?.afterFrame(now, dt, performance.now() - cpuStart, game?.inPlay ? game.netStats() : null)
  requestAnimationFrame(loop)
}
requestAnimationFrame(loop)

// The translated menu is interactive now. No world frame is needed behind it.
document.documentElement.classList.remove("booting")
const loader = document.getElementById("loader")!
loader.classList.add("done")
loader.addEventListener("transitionend", () => loader.remove(), { once: true })
setTimeout(() => loader.remove(), 1000)

// Installed, the game asks the browser to keep its storage (cache, settings, training progress):
// at every start, since the browser may only grant it later, and in the tab that installs it.
const storage = navigator.storage as StorageManager | undefined
const installed = runsInstalled({ matchMedia: (q) => matchMedia(q), fullscreenElement: document.fullscreenElement, standalone: (navigator as { standalone?: boolean }).standalone })
void keepStorage({ installed, storage })
addEventListener("appinstalled", () => void keepStorage({ installed: true, storage }), { once: true })

// The menu's install entry: the browser's own prompt where it has one, how to do it by hand on
// iPhone and iPad, nothing once installed. Then its update notice when a new version waits.
/** `beforeinstallprompt`, which no TypeScript library describes yet. */
interface InstallPromptEvent extends Event {
  prompt(): Promise<unknown>
}
/** The browser's install prompt, kept for the entry's tap: it can be shown once. */
let installPrompt: InstallPromptEvent | null = null
menu.installSurroundings({ installed, byHand: addsToHomeScreenByHand(navigator) })
addEventListener("beforeinstallprompt", (e) => {
  // The browser's own banner stays away: the menu offers it.
  e.preventDefault()
  installPrompt = e as InstallPromptEvent
  menu.installOffered()
})
addEventListener("appinstalled", () => menu.installed())
function promptInstall() {
  void installPrompt?.prompt().catch((error: unknown) => console.warn("install prompt refused", error))
  installPrompt = null
}
void registration.then((reg) => reg && watchNewVersion(reg, () => Boolean(serviceWorkers?.controller), () => menu.newVersionWaiting()))
