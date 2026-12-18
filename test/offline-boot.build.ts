/**
 * Over the production build: run after `pnpm build` with `pnpm test:build` (CI does). Not a
 * `*.test.ts`, so `pnpm test` never reads `dist/`, present or stale.
 *
 * What the page needs to boot and play in Cumò is worked out here from the build itself,
 * independently of the list: what `index.html` loads, then every build file a loaded script
 * names (the host worker, the physics it loads, lazy chunks), and so on.
 */
import { expect, test } from "bun:test"
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs"
import { join } from "node:path"
import { deployOrigin } from "../scripts/deploy-origin.ts"
import { WEAPON_IDS } from "../shared/weapons.ts"
import { STRINGS } from "../client/i18n.ts"
import { readOpening } from "../client/opening.ts"
import { readPrecache } from "../scripts/service-worker.ts"
import { currentBuild } from "../scripts/game-version.ts"

const DIST = join(import.meta.dir, "../dist")
if (!existsSync(join(DIST, "index.html"))) throw new Error("no production build in dist/: run `pnpm build` first")

const precache = readPrecache(join(DIST, "sw.js"))
const listed = new Set(precache.urls)
const fileOf = (url: string) => join(DIST, url === "/" ? "index.html" : url)

/** The paths the page loads, followed through the scripts and styles that name other build files. */
function neededToBoot(): Set<string> {
  const assets = readdirSync(join(DIST, "assets"))
  const needed = new Set<string>(["/"])
  const html = readFileSync(join(DIST, "index.html"), "utf8")
  for (const [, url] of html.matchAll(/(?:src|href)="(\/[^"#?]*)"/g)) needed.add(url)
  const queue = [...needed].filter((url) => /\.(js|css)$/.test(url))
  for (let url = queue.pop(); url; url = queue.pop()) {
    const code = readFileSync(fileOf(url), "utf8")
    for (const name of assets) {
      const asset = `/assets/${name}`
      if (needed.has(asset) || !code.includes(name)) continue
      needed.add(asset)
      if (/\.(js|css)$/.test(name)) queue.push(asset)
    }
  }
  return needed
}

test("every file needed to boot and play in Cumò is in the precache list", () => {
  const needed = neededToBoot()
  // The walk above must have found the in-browser host and its physics, or it proves nothing.
  expect([...needed].some((url) => /^\/assets\/host\.worker-.*\.js$/.test(url))).toBe(true)
  expect([...needed].some((url) => /^\/assets\/rapier_wasm3d_bg-.*\.wasm$/.test(url))).toBe(true)
  expect([...needed].some((url) => /^\/assets\/synthesis\.worker-.*\.js$/.test(url))).toBe(true)
  expect([...needed].some((url) => /^\/assets\/engine-.*\.js$/.test(url))).toBe(true)
  // These shared images now participate in the same start gate as the weapons.
  needed.add("/viandants.webp")
  for (const name of readdirSync(join(DIST, "glemone"))) needed.add("/glemone/" + name)
  for (const id of WEAPON_IDS) needed.add(`/carvings/${id}.glb`)
  expect(needed).toContain("/boot.js")
  expect(needed).toContain("/favicon.svg")
  expect([...needed].filter((url) => !listed.has(url))).toEqual([])
})

test("the installed game's manifest and every icon it names are in the precache list", () => {
  const html = readFileSync(join(DIST, "index.html"), "utf8")
  const manifest = html.match(/<link rel="manifest" href="([^"]+)"/)?.[1]
  const apple = html.match(/<link rel="apple-touch-icon" href="([^"]+)"/)?.[1]
  expect(manifest).toBeDefined()
  expect(apple).toBeDefined()
  const icons = (JSON.parse(readFileSync(fileOf(manifest!), "utf8")) as { icons: { src: string }[] }).icons.map((icon) => icon.src)
  expect(icons.length).toBeGreaterThan(0)
  expect([manifest!, apple!, ...icons].filter((url) => !listed.has(url))).toEqual([])
})

test("every listed file exists in the build", () => {
  expect(precache.urls.filter((url) => !existsSync(fileOf(url)))).toEqual([])
})

test("no Vêr model or surface is listed", () => {
  expect(readdirSync(join(DIST, "models")).length).toBeGreaterThan(0)
  expect(readdirSync(join(DIST, "tex")).length).toBeGreaterThan(0)
  expect(precache.urls.filter((url) => url.startsWith("/models/") || url.startsWith("/tex/"))).toEqual([])
})

test("the size cached at install", () => {
  const bytes = precache.urls.reduce((sum, url) => sum + statSync(fileOf(url)).size, 0)
  expect(bytes).toBe(precache.bytes)
  console.log(`precached at install: ${precache.urls.length} files, ${(bytes / 1e6).toFixed(2)} MB (build ${precache.version})`)
})

test("the built page carries the link preview, every absolute address on the build's domain, and its picture is not cached at install", () => {
  const html = readFileSync(join(DIST, "index.html"), "utf8")
  const meta = (key: string) => html.match(new RegExp(`<meta (?:name|property)="${key}" content="([^"]*)"`))?.[1]
  const origin = deployOrigin(process.env)
  for (const key of ["description", "og:title", "og:description", "og:type", "og:locale", "og:image:alt", "twitter:card", "twitter:image:alt"]) expect([key, meta(key)]).toEqual([key, expect.any(String)])
  expect(meta("og:url")).toBe(`${origin}/`)
  const addresses = [...html.matchAll(/"([a-z][a-z0-9+.-]*:\/\/[^"]*)"/gi)].map((m) => m[1]!)
  expect(addresses.length).toBeGreaterThanOrEqual(3)
  expect(addresses.filter((url) => !url.startsWith(`${origin}/`))).toEqual([])
  const image = new URL(meta("og:image")!).pathname
  const bytes = readFileSync(fileOf(image))
  expect([bytes.readUInt32BE(16), bytes.readUInt32BE(20)]).toEqual([Number(meta("og:image:width")), Number(meta("og:image:height"))])
  expect([meta("og:image:width"), meta("og:image:height")]).toEqual(["1200", "630"])
  expect(listed.has(image)).toBe(false)
})

test("every screenshot of the built manifest exists at the size it declares, within Chrome's limits, and is not cached at install", () => {
  const html = readFileSync(join(DIST, "index.html"), "utf8")
  const manifest = JSON.parse(readFileSync(fileOf(html.match(/<link rel="manifest" href="([^"]+)"/)![1]!), "utf8")) as {
    lang?: string
    description?: string
    screenshots?: { src: string; sizes: string; type: string; form_factor?: string; label?: string }[]
  }
  expect(manifest.lang).toBe("fur")
  expect(manifest.description).toEqual(expect.any(String))
  const shots = manifest.screenshots ?? []
  expect(shots.some((shot) => shot.form_factor === "narrow")).toBe(true)
  expect(shots.some((shot) => shot.form_factor === "wide")).toBe(true)
  for (const shot of shots) {
    expect([shot.src, existsSync(fileOf(shot.src))]).toEqual([shot.src, true])
    const bytes = readFileSync(fileOf(shot.src))
    const [w, h] = shot.sizes.split("x").map(Number) as [number, number]
    expect([shot.src, bytes.toString("latin1", 1, 4), bytes.readUInt32BE(16), bytes.readUInt32BE(20)]).toEqual([shot.src, "PNG", w, h])
    // Chrome: each side from 320 to 3840 pixels, the long one at most 2.3 times the short one.
    expect([shot.src, Math.min(w, h) >= 320 && Math.max(w, h) <= 3840 && Math.max(w, h) <= 2.3 * Math.min(w, h)]).toEqual([shot.src, true])
    expect([shot.src, shot.label]).toEqual([shot.src, expect.any(String)])
    expect([shot.src, listed.has(shot.src)]).toEqual([shot.src, false])
  }
})

test("the built manifest offers the home screen's button as the icon's shortcut, opening the game on it, and focuses an open game", () => {
  const html = readFileSync(join(DIST, "index.html"), "utf8")
  const url = html.match(/<link rel="manifest" href="([^"]+)"/)?.[1]
  const manifest = JSON.parse(readFileSync(fileOf(url!), "utf8")) as {
    shortcuts?: { name: string; url: string; icons?: { src: string }[] }[]
    launch_handler?: unknown
  }
  expect(manifest.shortcuts?.map((shortcut) => shortcut.name)).toEqual([STRINGS.fur.static.oneTap])
  const target = new URL(manifest.shortcuts![0]!.url, "https://sparedut.example")
  expect(readOpening(target.search, target.hash)).toEqual({ kind: "shortcut" })
  for (const icon of manifest.shortcuts![0]!.icons ?? []) expect(existsSync(fileOf(icon.src))).toBe(true)
  expect(manifest.launch_handler).toEqual({ client_mode: "focus-existing" })
})

test("the built page carries this version and commit, stamped in place of the build's constants", () => {
  const build = currentBuild()
  const code = readdirSync(join(DIST, "assets")).filter((name) => name.endsWith(".js")).map((name) => readFileSync(join(DIST, "assets", name), "utf8"))
  expect(code.some((js) => js.includes(build.version) && js.includes(build.commit))).toBe(true)
  expect(code.filter((js) => /__SPAREDUT_(VERSION|COMMIT)__/.test(js))).toEqual([])
})
