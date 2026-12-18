import type { MapId } from "../shared/map.ts"

export type LoadingStep = "engine" | "world" | "assets" | "graphics" | "failed"

/** One renderer, one active map. Reuse an in-flight selection, skip superseded
 * work, and never let a previous selection report readiness for the new one. */
export class MapLoader<T> {
  private current?: { id: MapId; result: Promise<T | null>; controller: AbortController }
  private tail: Promise<unknown> = Promise.resolve()
  step: LoadingStep = "engine"

  constructor(private readonly build: (id: MapId, signal: AbortSignal, report: (step: LoadingStep) => void) => Promise<T | null>) {}

  select(id: MapId) {
    if (this.current?.id === id) return this.current.result
    this.current?.controller.abort()
    const controller = new AbortController()
    const { signal } = controller
    this.step = "engine"
    const result = this.tail.then(async () => {
      if (signal.aborted) return null
      const stage = await this.build(id, signal, (step) => {
        if (!signal.aborted) this.step = step
      })
      return signal.aborted ? null : stage
    })
    // A speculative load can fail before a room is opened. A later selection
    // of that map must be able to retry, and other selections must still run.
    this.tail = result.catch(() => {
      if (!signal.aborted) {
        this.step = "failed"
        this.current = undefined
      }
    })
    this.current = { id, controller, result }
    return result
  }
}

/** Yield to input, layout and painting between expensive pieces of work.
 * A timer also runs in a tab whose animation frames have been suspended. */
export const yieldToBrowser = () => new Promise<void>((done) => setTimeout(done, 0))

export function timeSlice() {
  let start = performance.now()
  return async () => {
    if (performance.now() - start < 8) return
    await yieldToBrowser()
    start = performance.now()
  }
}
