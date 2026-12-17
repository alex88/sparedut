/**
 * The match menu's primary section (issue #93), drawn from `menuPrimary`: in a live match the
 * Muster's tiles, the one in hand marked "in hand", another pressed marked "next life" until the
 * next respawn brings it, the one in hand pressed again to cancel; under single weapon the tiles
 * locked on the room's primary; in the Tampieste the primary, read-only.
 *
 * The tiles are one UI SDK radio group (one tab stop, arrow keys, the radio role) whose value is
 * the primary the player comes back with. It is drawn whole only when its frame changes (the kind
 * of section, the language); a snapshot or an answer from the room updates it in place, so focus
 * and the screen reader's place stay.
 */
import { CLASSES, PRIMARIES, type PrimaryId } from "../shared/weapons.ts"
import { alwaysChosen } from "./choice.ts"
import { esc } from "./hud.ts"
import { lang, t } from "./i18n.ts"
import type { MenuPrimary } from "./match-menus.ts"
import { classFigures } from "./menu-model.ts"
import { PRIMARY_TILES, type PrimaryTile } from "./muster-model.ts"

type RadioGroup = HTMLElementTagNameMap["ui-radio-group"]

/** A primary's health and speed: the armoury's figures, each with a bar to compare at a glance. */
export function classBarsHtml(tile: PrimaryTile) {
  const [[healthLabel, health], [speedLabel, speed]] = classFigures(t(), tile.primary)
  const bar = (label: string, value: string, v: number) => `<span class="mu-stat">${label}<i style="--v:${v.toFixed(3)}"></i><b>${value}</b></span>`
  return `<span class="mu-stats">${bar(healthLabel, health, tile.bars.health)}${bar(speedLabel, speed, tile.bars.speed)}</span>`
}

/** The two figures in short, for a short screen where the bars do not fit: ♥ health · speed. */
const figuresShort = (p: PrimaryId) => `♥ ${CLASSES[p].hp} · ${Math.round(CLASSES[p].speed * 100)}%`

/** The tag over a tile's name: in hand, next life, or nothing (kept in place, so the rows stay level). */
function tagOf(shown: MenuPrimary, p: PrimaryId): "hand" | "next" | null {
  if (shown.tag !== "choose") return null
  if (p === shown.primary) return "hand"
  return p === shown.next ? "next" : null
}

function tileHtml(shown: Extract<MenuPrimary, { tag: "choose" | "locked" }>, tile: PrimaryTile) {
  const p = tile.primary
  const s = t()
  const locked = shown.tag === "locked"
  return `<ui-radio class="weapon mu-tile np-tile" value="${p}" aria-labelledby="p-tile-${p}" aria-describedby="p-tag-${p}"${locked ? " disabled" : ""}>
    <span class="np-tag" id="p-tag-${p}"></span><b id="p-tile-${p}">${locked && p === shown.primary ? "🔒 " : ""}${s.weapons[p].name}</b>${classBarsHtml(tile)}<span class="np-nums">${figuresShort(p)}</span></ui-radio>`
}

/** What a frame is drawn for: a change here draws the section whole. */
const frameOf = (shown: MenuPrimary) => `${shown.tag}|${shown.tag === "locked" ? shown.primary : ""}|${lang()}`

/**
 * Draws the section into `el` (the match menu's `#p-primary`), whole or in place. `choose` gets
 * the primary pressed; what it sends is the caller's (`NextPrimary.choose`), which then draws again.
 */
export function drawMenuPrimary(el: HTMLElement, shown: MenuPrimary, choose: (p: PrimaryId) => void) {
  const s = t()
  const p = s.pause
  const frame = frameOf(shown)
  if (el.dataset.frame !== frame) {
    el.dataset.frame = frame
    el.classList.toggle("np-section", shown.tag === "choose" || shown.tag === "locked")
    if (shown.tag === "none" || shown.tag === "armoury") el.innerHTML = ""
    else if (shown.tag === "fixed") {
      const figures = classFigures(s, shown.primary).map(([label, value]) => `<span class="stat figure">${label}<b>${value}</b></span>`).join("")
      el.innerHTML = `<div class="muted">${p.primary}</div><div class="pause-primary-name">${s.weapons[shown.primary].name}</div><div class="pause-primary-figures">${figures}</div><p class="muted">${p.primaryFixed}</p>`
    } else {
      const locked = shown.tag === "locked"
      el.innerHTML = `<div class="muted" id="p-primary-label">${p.primary}</div>
        ${locked ? `<p class="mu-lock" id="p-locked">${esc(s.muster.locked(s.weapons[shown.primary].name))}</p>` : `<div class="np-note" id="p-next-note" aria-live="polite"></div>`}
        <ui-radio-group class="mu-tiles np-tiles${locked ? " locked" : ""}" aria-labelledby="p-primary-label" aria-describedby="${locked ? "p-locked" : "p-next-note"}">${PRIMARY_TILES.map((x) => tileHtml(shown, x)).join("")}</ui-radio-group>`
      if (!locked) {
        // The room's answer sets the value back from code ("imperative"): only the player's own press asks.
        el.querySelector<RadioGroup>("ui-radio-group")!.addEventListener("valuechange", alwaysChosen((value, reason) => {
          if (reason !== "imperative") choose(value as PrimaryId)
        }))
      }
    }
  }
  if (shown.tag === "choose" || shown.tag === "locked") update(el, shown, choose)
}

/** The parts that change without a new frame: the value, the tags, the note under the label. */
function update(el: HTMLElement, shown: Extract<MenuPrimary, { tag: "choose" | "locked" }>, choose: (p: PrimaryId) => void) {
  const s = t()
  const p = s.pause
  const value = shown.tag === "choose" ? (shown.next ?? shown.primary) : shown.primary
  const group = el.querySelector<RadioGroup>("ui-radio-group")!
  if (group.value !== value) group.value = value
  for (const x of PRIMARIES) {
    const tag = tagOf(shown, x)
    const span = el.querySelector<HTMLElement>(`#p-tag-${x}`)!
    span.textContent = tag === "hand" ? p.inHand : tag === "next" ? p.nextLife : ""
    span.className = `np-tag${tag === "next" ? " next" : ""}${tag === null ? " np-blank" : ""}`
    el.querySelector(`ui-radio[value="${x}"]`)!.classList.toggle("np-next", tag === "next")
  }
  if (shown.tag !== "choose") return
  const note = el.querySelector<HTMLElement>("#p-next-note")!
  const key = `${shown.primary}|${shown.next ?? ""}`
  if (note.dataset.key === key) return
  note.dataset.key = key
  if (shown.next === null) {
    note.classList.remove("on")
    note.innerHTML = `<span>${p.chooseNext}</span>`
    return
  }
  note.classList.add("on")
  note.innerHTML = `<span><b>${p.nextLifeOf(s.weapons[shown.next].name)}</b></span><button type="button" class="np-cancel" id="p-next-cancel">${p.cancelNext}</button>`
  const cancel = note.querySelector<HTMLButtonElement>("#p-next-cancel")!
  cancel.onclick = () => {
    // The button goes with the change: focus goes to the tile in hand, now the one chosen.
    el.querySelector<HTMLElement>(`ui-radio[value="${shown.primary}"]`)?.focus()
    choose(shown.primary)
  }
}
