import { expect, test } from "bun:test"
import { graphics, recommend, validGraphics } from "../client/graphics.ts"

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
