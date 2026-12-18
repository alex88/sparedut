import { expect, test } from "bun:test"
import { graphics, pendingGraphics, recommend, validGraphics } from "../client/graphics.ts"

test("overrides survive preset changes without coupling the other effects", () => {
  const options = validGraphics({ shadows: "bassa", occlusion: "off", vegetation: "alta", textures: "1024", antialias: "on", reflections: "invalid", unrelated: "on" })
  expect(graphics("alta", options)).toEqual({ shadows: "bassa", reflections: true, occlusion: false, vegetation: "alta", textures: 1024, antialias: true })
  expect(graphics("bassa", options).reflections).toBe(false)
  expect(validGraphics(null)).toEqual({})
  expect(graphics("media").shadows).toBe("media")
})

test("auto quality uses the median and scales with pixel count", () => {
  expect(recommend([2, 55, 3, 5, 6], 1440000)).toBe("alta")
  expect(recommend([8, 10, 11], 1440000)).toBe("media")
  expect(recommend([8, 10, 11], 4800000)).toBe("bassa")
})

test("pending graphics persist across menu visits, track effective values and clear on undo or restart", () => {
  const running = graphics("bassa")
  const changed = graphics("bassa", { textures: "2048", antialias: "on" })
  expect(pendingGraphics(undefined, changed, "ver")).toEqual([])
  expect(pendingGraphics(running, changed, "ver")).toEqual(["textures", "antialias"])
  expect(pendingGraphics(running, { ...changed, shadows: "alta" }, "ver")).toEqual(["textures", "antialias"])
  expect(pendingGraphics(running, { ...changed, antialias: false }, "ver")).toEqual(["textures"])
  expect(pendingGraphics(running, graphics("bassa", { textures: "1024", antialias: "off" }), "ver")).toEqual([])
  expect(pendingGraphics(changed, changed, "ver")).toEqual([])
})

test("presets and automatic selection warn only for startup values the active look uses", () => {
  const running = graphics("media")
  expect(pendingGraphics(running, graphics("alta"), "ver")).toEqual([])
  expect(pendingGraphics(running, graphics("bassa"), "ver")).toEqual(["textures", "antialias"])
  expect(pendingGraphics(running, graphics("bassa", { textures: "4096" }), "ver")).toEqual(["antialias"])
  expect(pendingGraphics(running, graphics("bassa"), "cumo")).toEqual(["antialias"])
  expect(pendingGraphics(running, graphics("media", { textures: "2048" }), "cumo")).toEqual([])
})
