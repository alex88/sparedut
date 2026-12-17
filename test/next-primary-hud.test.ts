/**
 * What the HUD says of a next primary (#93): the mark while alive and the death screen's summary,
 * from the snapshot's own player. No DOM.
 */
import { expect, test } from "bun:test"
import { nextLife, nextPrimary } from "../client/hud.ts"
import { CLASSES } from "../shared/weapons.ts"

const you = (primary: "doplete" | "mulin" | "cjampanili", nextPrimary: "doplete" | "mulin" | null | undefined, kit: "full" | "single" = "full") => ({
  arsenal: { primary, kit },
  nextPrimary
})

test("nothing is waiting when no next primary was asked for, or the snapshot does not say", () => {
  expect(nextPrimary(you("doplete", null))).toBeNull()
  expect(nextPrimary(you("doplete", undefined))).toBeNull()
})

test("asking for the primary in hand is no change", () => {
  expect(nextPrimary(you("doplete", "doplete"))).toBeNull()
  expect(nextLife(you("doplete", "doplete"))).toBeNull()
})

test("another primary asked for is the one the player comes back with", () => {
  expect(nextPrimary(you("doplete", "mulin"))).toBe("mulin")
})

test("under single weapon there is nothing to change, whatever the snapshot says", () => {
  expect(nextPrimary(you("cjampanili", "mulin", "single"))).toBeNull()
})

test("the death screen's summary names both primaries and takes each class figure from one to the other", () => {
  const v = nextLife(you("doplete", "mulin"))
  expect(v?.now).toBe("doplete")
  expect(v?.next).toBe("mulin")
  expect(v?.figures.map(([, now, next]) => [now, next])).toEqual([
    [`${CLASSES.doplete.hp}`, `${CLASSES.mulin.hp}`],
    [`${Math.round(CLASSES.doplete.speed * 100)}%`, `${Math.round(CLASSES.mulin.speed * 100)}%`]
  ])
})
