import * as THREE from "three"

// These scans are opaque with little variation in hue. Keep normal maps,
// transparent sprites, and colourful artwork in their original channels.
const stones = new Set([
  "calce4",
  "calce",
  "pietraViva",
  "ciottoli",
  "pietra",
  "lastricato",
  "scaglia",
  "selciato",
  "selci",
  "ventaglio",
  "ghiaia",
  "monteRoccia"
])

export function stoneTextures(renderer: THREE.WebGLRenderer) {
  const supported =
    renderer.extensions.has("WEBGL_compressed_texture_s3tc_srgb") &&
    typeof Worker !== "undefined" &&
    typeof OffscreenCanvas !== "undefined" &&
    typeof createImageBitmap !== "undefined"
  // Keep the staging memory bounded even on the first load of a whole town.
  let previous = Promise.resolve()
  let worker: Worker | undefined
  let idle: number
  const stop = () => {
    worker?.terminate()
    worker = undefined
  }
  return async (name: string, original: THREE.Texture): Promise<THREE.Texture> => {
    const image = original.image as HTMLImageElement
    if (!supported || !stones.has(name) || !THREE.MathUtils.isPowerOfTwo(image.width) || !THREE.MathUtils.isPowerOfTwo(image.height)) return original
    const result = previous.then(async () => {
      window.clearTimeout(idle)
      try {
        const encoder = (worker ??= new Worker(new URL("./compress.worker.ts", import.meta.url), { type: "module" }))
        const bitmap = await createImageBitmap(image)
        const mips = await new Promise<THREE.CompressedTexture["mipmaps"]>((resolve, reject) => {
          encoder.onmessage = (e) => resolve(e.data)
          encoder.onerror = reject
          encoder.postMessage(bitmap, [bitmap])
        })
        if (!mips?.length) return original
        const texture = new THREE.CompressedTexture(mips, image.width, image.height, THREE.RGB_S3TC_DXT1_Format)
        texture.colorSpace = THREE.SRGBColorSpace
        texture.wrapS = texture.wrapT = THREE.RepeatWrapping
        texture.repeat.copy(original.repeat)
        texture.anisotropy = original.anisotropy
        texture.needsUpdate = true
        return texture
      } catch {
        stop()
        return original
      } finally {
        idle = window.setTimeout(stop, 2500)
      }
    })
    previous = result.then(() => {})
    return result
  }
}
