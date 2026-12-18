/** Generate the PCM away from menu input. The AudioContext and playback
 * stay on the page so the first gesture can unlock audio immediately. */
import type { SoundName } from "../contracts.ts"
import { renderMotosee, renderSound } from "./sfx.ts"

export type Samples = { name: SoundName; variants: Float32Array[] } | { saw: ReturnType<typeof renderMotosee> }

self.onmessage = ({ data }: MessageEvent<SoundName[]>) => {
  for (const name of data) {
    const variants = renderSound(name)
    self.postMessage({ name, variants } satisfies Samples, { transfer: variants.map((v) => v.buffer) })
  }
  const saw = renderMotosee()
  self.postMessage({ saw } satisfies Samples, { transfer: [saw.engine.buffer, saw.cut.buffer] })
}
