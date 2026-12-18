import { expect, test } from "bun:test"
import { MapLoader } from "../client/loading.ts"

test("the lobby waits for the same map the menu is preparing", async () => {
  let calls = 0
  const assets = Promise.withResolvers<string>()
  const loader = new MapLoader(async (_id, _signal, report) => {
    calls++
    report("assets")
    return assets.promise
  })
  const background = loader.select("glemone")
  await Promise.resolve()
  expect(loader.step).toBe("assets")
  expect(loader.select("glemone")).toBe(background)
  assets.resolve("ready")
  expect(await background).toBe("ready")
  expect(loader.select("glemone")).toBe(background)
  expect(calls).toBe(1)
})

test("rapid changes skip intermediate maps and a late first map cannot unlock the last", async () => {
  const built: string[] = []
  const first = Promise.withResolvers<void>()
  const loader = new MapLoader(async (id, signal, report) => {
    built.push(id)
    if (id === "glemone") {
      await first.promise
      expect(signal.aborted).toBe(true)
      report("graphics")
    }
    return id
  })
  const old = loader.select("glemone")
  await Promise.resolve()
  const skipped = loader.select("venzone")
  const final = loader.select("maran")
  first.resolve()
  expect(await old).toBeNull()
  expect(await skipped).toBeNull()
  expect(await final).toBe("maran")
  expect(loader.step).toBe("engine")
  expect(built).toEqual(["glemone", "maran"])
})

test("a failed map can be retried without reloading the page", async () => {
  let attempts = 0
  const loader = new MapLoader(async () => {
    if (++attempts === 1) throw Error("offline")
    return true
  })
  await expect(loader.select("glemone")).rejects.toThrow("offline")
  expect(loader.step).toBe("failed")
  expect(await loader.select("glemone")).toBe(true)
})
