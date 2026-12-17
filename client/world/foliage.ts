import * as THREE from "three"
import { rng } from "./geo.ts"

// Leaf sprays alpha-tested in the colour and shadow passes, instanced at twig tips.
let foliage: THREE.CanvasTexture | undefined
export function sprays() {
  if (foliage) return foliage
  const canvas = document.createElement("canvas")
  canvas.width = canvas.height = 256
  const ctx = canvas.getContext("2d")!,
    random = rng(1201)
  for (let n = 0; n < 21; n++) {
    ctx.save()
    ctx.translate(128, 128)
    ctx.rotate(n * 2.399)
    const l = 48 + random() * 59
    ctx.fillStyle = "#615c35"
    ctx.fillRect(0, 0, l, 1.55)
    for (let i = 0; i < 12; i++) {
      ctx.save()
      ctx.translate(12 + (0.85 * i * l) / 12, 0)
      ctx.rotate((0.4 + random() * 0.92) * (i % 2 ? 1 : -1))
      const size = 9 + random() * 12
      ctx.scale(size, size * (0.31 + random() * 0.37))
      ctx.fillStyle = "hsl(" + (64 + random() * 29) + ", " + (28 + random() * 23) + "%, " + (22 + random() * 33) + "%)"
      ctx.beginPath()
      ctx.moveTo(0, 0)
      ctx.bezierCurveTo(0.04, -0.83, 0.56, -0.56, 1, 0)
      ctx.bezierCurveTo(0.55, 0.65, 0.1, 0.76, 0, 0)
      ctx.fill()
      ctx.restore()
    }
    ctx.restore()
  }
  foliage = new THREE.CanvasTexture(canvas)
  foliage.colorSpace = THREE.SRGBColorSpace
  return foliage
}
