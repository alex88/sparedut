import { expect, test } from "bun:test"
import { daylightProgress, TIMES } from "../shared/day.ts"
import { solarPath } from "../client/world/time.ts"

test("the scheduled sun and moon move through the round and activate the lamps at dusk", () => {
  expect(daylightProgress(100, 36100, 10)).toBe(0)
  expect(daylightProgress(18100, 36100, 10)).toBe(.5)
  expect(daylightProgress(38000, 36100, 10)).toBe(1)
  for (const time of TIMES) {
    expect(solarPath(time, 1).az).toBeGreaterThan(solarPath(time, 0).az)
    expect(solarPath(time, 1).alt).toBeGreaterThan(0)
  }
  expect(solarPath("sunrise", 1).lamps).toBe(0)
  expect(solarPath("sunset", 1).lamps).toBe(1)
  expect(solarPath("night", .5).lamps).toBe(1)
})
