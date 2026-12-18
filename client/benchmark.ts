import type { MapId } from "../shared/map.ts"
import type { Stage } from "./game.ts"
import type { combat } from "./combat.ts"
import { t } from "./i18n.ts"

/** Runs from the main menu only. The modal blocks mouse, keyboard and touch
 * input to the menu until the caller closes it, including during preparation. */
export function bindBenchmark(prepare: (id: MapId) => Promise<Stage | null>, restore: () => void) {
  const picker = document.getElementById("s-combat-map") as HTMLSelectElement
  const start = document.getElementById("s-combat") as HTMLButtonElement
  const close = document.getElementById("combat-stop") as HTMLButtonElement
  const panel = document.getElementById("combat") as HTMLDialogElement
  const status = document.getElementById("combat-status")!
  const progress = document.getElementById("combat-progress") as HTMLProgressElement
  const output = document.getElementById("combat-result")!
  let run: ReturnType<typeof combat> | undefined
  let generation = 0
  function stop() {
    run?.dispose()
    run = undefined
  }
  function exit() {
    if (!panel.open) return
    generation++
    stop()
    panel.close()
    document.documentElement.classList.remove("testing-combat")
    restore()
  }
  function fail(error: unknown) {
    console.error(error)
    stop()
    status.textContent = t().static.benchFailed
    progress.hidden = true
  }
  function metric(name: string, value: string) {
    const item = document.createElement("div")
    const data = document.createElement("b")
    data.textContent = value
    item.append(name, data)
    output.append(item)
  }
  start.onclick = async () => {
    if (panel.open) return
    const token = ++generation
    panel.showModal()
    close.focus()
    output.replaceChildren()
    progress.hidden = false
    progress.removeAttribute("value")
    const map = picker.value as MapId
    status.textContent = t().maps[map].name + " · " + t().static.combat
    try {
      const [stage, simulation] = await Promise.all([prepare(map), import("./combat.ts")])
      if (token !== generation) return
      if (!stage) throw Error("Benchmark stage unavailable")
      run = simulation.combat(stage)
      document.documentElement.classList.add("testing-combat")
    } catch (error) {
      if (token === generation) fail(error)
    }
  }
  panel.oncancel = (e) => {
    e.preventDefault()
    exit()
  }
  close.onclick = exit
  document.addEventListener("visibilitychange", () => {
    if (document.hidden && (run || !progress.hidden)) exit()
  })
  return {
    active: () => panel.open,
    cancel: exit,
    frame(now: number) {
      if (!run) return
      try {
        const r = run.tick(now)
        if (typeof r === "number") {
          progress.value = r
          return
        }
        stop()
        progress.hidden = true
        const labels = t().static
        status.textContent = t().maps[r.map].name + " · " + r.width + " × " + r.height + " · " + r.frames + " " + labels.combatFrames
        metric(labels.combatMean, r.fps.toFixed(1) + " FPS")
        metric("1% low", r.frames < 100 ? labels.combatFew : r.low.toFixed(1) + " FPS")
        metric(labels.combatSlow, r.worst.toFixed(1) + " ms")
        metric("> 33.3 ms", String(r.spikes))
        metric("GPU", r.gpu === null ? labels.combatUnavailable : r.gpu.toFixed(2) + " ms")
        metric("Draw calls", Math.round(r.calls).toLocaleString())
        metric(labels.combatTris, Math.round(r.triangles).toLocaleString())
      } catch (error) {
        fail(error)
      }
    }
  }
}
