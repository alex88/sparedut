import { bc1 } from "./blocks.ts"

self.onmessage = ({ data: image }: MessageEvent<ImageBitmap>) => {
  try {
    let { width, height } = image
    let source: OffscreenCanvas | ImageBitmap = image
    const levels = []
    const transfer = []
    while (true) {
      const canvas = new OffscreenCanvas(width, height)
      const g = canvas.getContext("2d", { willReadFrequently: true })!
      if (source === image) {
        g.translate(0, height)
        g.scale(1, -1)
      }
      g.drawImage(source, 0, 0, width, height)
      source = canvas
      const data = bc1(g.getImageData(0, 0, width, height).data, width, height)
      levels.push({ data, width, height })
      transfer.push(data.buffer)
      if (width === 1 && height === 1) break
      width = Math.max(1, width >> 1)
      height = Math.max(1, height >> 1)
    }
    self.postMessage(levels, { transfer })
  } catch {
    self.postMessage(null)
  } finally {
    image.close()
  }
}
