import * as THREE from "three"
import { rng } from "./geo.ts"
import { canvasTexture } from "../models/kit.ts"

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
  foliage.userData.wind = "leaves"
  foliage.colorSpace = THREE.SRGBColorSpace
  return foliage
}

/** A small cutout of layered boughs for the distant forest. Slightly bowed
 * branches overlap down the trunk, and stay legible in the smaller mip levels. */
export function firCrown() {
  return canvasTexture("fir-crown", 128, 256, (g) => {
    const r = rng(961)
    g.fillStyle = "#665344"
    g.fillRect(61, 8, 6, 248)
    for (let i = 0; i < 38; i++) {
      const t = i / 38
      for (const s of [-1, 1]) {
        const y = 216 - t * 208 + 5 * r()
        const len = (1 - 0.9 * t) * (37 + r() * 25)
        const light = 39 + t * 24 + r() * 27
        g.save()
        g.translate(64, y)
        g.scale(s, 1)
        g.rotate(0.35 - r() * 0.32 - t * 0.51)
        g.fillStyle = "hsl(80, 8%, " + light + "%)"
        g.beginPath()
        g.moveTo(-2, -10)
        g.lineTo(len, 0)
        for (let j = 12; j > 0; j--) {
          const u = j / 12
          g.lineTo(len * u + 2, (1 - u) * 13 + r() * 12)
          g.lineTo(len * u - 2, (1 - u) * 7)
        }
        g.fill()
        g.restore()
      }
    }
  })
}

/** Root-darkened grass blades and plumes. Reeds use a taller, narrower silhouette. */
export function tussock(reeds = false) {
  const tex = canvasTexture(reeds ? "giunchi" : "ciuffi", 256, 256, (g, w, h) => {
    const r = rng(830)
    for (let i = 0; i < (reeds ? 45 : 121); i++) {
      const centre = r() - 0.5
      const x = w * (0.5 + centre * 0.72)
      const plume = r() < (reeds ? 0.16 : 0.07)
      const y = h * (1 - (plume ? 0.71 + r() * 0.2 : 0.18 + r() * 0.6) * (1 - centre * centre * 1.5))
      const tip = x + (r() - 0.48) * 55 + centre * (reeds ? 11 : 35)
      const bend = x + (tip - x) * 0.13
      const width = plume ? 1.3 : 1 + r() * (reeds ? 4.8 : 2.8)
      const shade = g.createLinearGradient(x, h, x, y)
      shade.addColorStop(0, "#363226")
      shade.addColorStop(0.33, r() < 0.5 ? "#8f9480" : "#b8b39c")
      shade.addColorStop(1, r() < 0.6 ? "#ffffef" : "#c2b578")
      g.fillStyle = shade
      g.beginPath()
      g.moveTo(x - width, h)
      g.quadraticCurveTo(bend - width, y + 22, tip, y)
      g.quadraticCurveTo(bend + width, y + 22, x + width, h)
      g.fill()
      if (plume) {
        g.fillStyle = reeds ? "#bc844d" : "#fff3c0"
        g.beginPath()
        g.ellipse(tip, y, reeds ? 4 : 2, 12, (tip - x) * 0.011, 0, Math.PI * 2)
        g.fill()
      }
    }
  })
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping
  return tex
}
