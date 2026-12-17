/** BC1 for opaque, low-chroma stone/plaster photographs. For each 4x4
 * block, fit endpoints along luminance and quantize onto the RGB565 line.
 * The decoder runs in texture hardware, including on the smaller mips. */
export function bc1(pixels: Uint8ClampedArray, width: number, height: number) {
  const packed = new Uint8Array(Math.ceil(width / 4) * Math.ceil(height / 4) * 8)
  const luma = new Uint16Array(16)
  const rgb = (k: number) => ((pixels[k] >> 3) << 11) | ((pixels[k + 1] >> 2) << 5) | (pixels[k + 2] >> 3)
  let cursor = 0
  for (let y = 0; y < height; y += 4)
    for (let x = 0; x < width; x += 4) {
      let low = Infinity,
        high = -1,
        a = 0,
        b = 0
      for (let i = 0; i < 16; i++) {
        const k = (Math.min(height - 1, y + (i >> 2)) * width + Math.min(width - 1, x + (i & 3))) * 4
        const light = (luma[i] = pixels[k] * 3 + pixels[k + 1] * 6 + pixels[k + 2])
        if (light < low) {
          low = light
          a = k
        }
        if (light > high) {
          high = light
          b = k
        }
      }
      const dark = rgb(a),
        bright = rgb(b)
      const first = Math.max(dark, bright),
        second = Math.min(dark, bright)
      packed[cursor++] = first
      packed[cursor++] = first >> 8
      packed[cursor++] = second
      packed[cursor++] = second >> 8
      let bits = 0
      if (first !== second) {
        const step = 3 / (high - low)
        for (let i = 0; i < 16; i++) {
          const d = Math.round((bright === first ? high - luma[i] : luma[i] - low) * step)
          const code = d === 0 ? 0 : d === 3 ? 1 : d + 1
          bits |= code << (2 * i)
        }
      }
      for (let j = 0; j < 4; j++) packed[cursor++] = bits >>> (j * 8)
    }
  return packed
}
