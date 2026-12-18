/**
 * Props shared between the viewmodel and effects: the boce of sgnape with its fuse
 * and the frico wheel. Geometries are cached: each call only creates the meshes.
 */
import * as THREE from "three"
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js"
import { Baker, canvasTexture, fricoTex, linenTex, std, woodTex } from "./kit.ts"

const labelTex = () =>
  canvasTexture("sgnape-label", 512, 128, (g, w, h) => {
    g.fillStyle = "#163d39"
    g.fillRect(0, 0, w, h)
    for (let i = 0; i < 2; i++) {
      g.save()
      g.translate(w * (0.25 + 0.5 * i), h / 2)
      g.strokeStyle = "#e7ae56"
      g.fillStyle = "#ffe4ad"
      g.lineWidth = 3
      g.strokeRect(-120, -56, 240, 112)
      g.strokeRect(-115, -51, 230, 102)
      for (const x of [-100, 100]) {
        g.beginPath()
        g.moveTo(x, -24)
        g.lineTo(x + 7, 0)
        g.lineTo(x, 24)
        g.lineTo(x - 7, 0)
        g.fill()
      }
      g.textAlign = "center"
      g.font = "bold 37px Georgia, serif"
      g.fillText("SGNAPE", 0, 1)
      g.font = "20px Georgia, serif"
      g.fillText("Glemone · 70°", 0, 32)
      g.restore()
    }
  })

let bottleGeo: { glass: THREE.BufferGeometry; liquid: THREE.BufferGeometry; label: THREE.BufferGeometry; cork: THREE.BufferGeometry; rag: THREE.BufferGeometry } | null = null

const bottleMats = () => ({
  glass: std("p-glass", { color: 0xcfeee6, roughness: 0.08, metalness: 0.1, transparent: true, opacity: 0.5, depthWrite: false }),
  liquid: std("p-liquid", { color: 0xbfe2ff, emissive: 0x10304a, roughness: 0.2 }),
  label: std("p-label", { map: labelTex(), roughness: 0.9 }),
  cork: std("p-cork", { color: 0xb08a5a, map: woodTex(), roughness: 1 }),
  rag: std("p-rag", { color: 0xe8dcc0, map: linenTex(), roughness: 1, emissive: 0x401000 })
})

/** A grappa bottle ~22 cm tall, base at y=0. */
export function sgnapeBottle(): THREE.Group {
  if (!bottleGeo) {
    const prof = [
      [0.001, 0],
      [0.034, 0],
      [0.037, 0.01],
      [0.037, 0.11],
      [0.028, 0.14],
      [0.012, 0.16],
      [0.012, 0.2],
      [0.014, 0.205]
    ].map(([r, y]) => new THREE.Vector2(r, y))
    bottleGeo = {
      glass: new THREE.LatheGeometry(prof, 32),
      liquid: new THREE.CylinderGeometry(0.031, 0.031, 0.1, 32).translate(0, 0.058, 0),
      label: new THREE.CylinderGeometry(0.038, 0.038, 0.055, 32, 1, true).translate(0, 0.065, 0),
      cork: new THREE.CylinderGeometry(0.011, 0.01, 0.022, 8).translate(0, 0.212, 0),
      rag: new THREE.BoxGeometry(0.012, 0.04, 0.006).translate(0, 0.24, 0)
    }
  }
  const m = bottleMats()
  const g = new THREE.Group()
  g.add(new THREE.Mesh(bottleGeo.liquid, m.liquid))
  g.add(new THREE.Mesh(bottleGeo.label, m.label))
  g.add(new THREE.Mesh(bottleGeo.cork, m.cork))
  g.add(new THREE.Mesh(bottleGeo.rag, m.rag))
  const glass = new THREE.Mesh(bottleGeo.glass, m.glass)
  glass.renderOrder = 1
  g.add(glass)
  return g
}

// One stamped housing for the carried and planted versions. Only the
// indicator has per-instance material state, so planted mines can blink independently.
let mineBody: THREE.BufferGeometry | undefined
const indicator = new THREE.SphereGeometry(0.018, 12, 8)
export function raiblMine() {
  if (!mineBody) {
    const body = new Baker()
    const rim = 0x383d33, enamel = 0x777858, bronze = 0xba9051
    const disc = (base: number, top: number, bottom: number, y: number, tint: number) =>
      body.add(new THREE.CylinderGeometry(top, base, y - bottom, 40), tint, 0, (bottom + y) / 2)
    disc(0.236, 0.254, 0, 0.015, rim)
    disc(0.254, 0.254, 0.015, 0.061, enamel)
    disc(0.26, 0.26, 0.055, 0.067, rim)
    disc(0.253, 0.217, 0.067, 0.091, enamel)
    disc(0.178, 0.178, 0.091, 0.097, rim)
    disc(0.155, 0.143, 0.097, 0.111, 0x999870)
    disc(0.072, 0.066, 0.111, 0.136, bronze)
    disc(0.049, 0.046, 0.136, 0.143, rim)
    body.add(new THREE.BoxGeometry(0.062, 0.006, 0.011), bronze, 0, 0.144, 0)
    for (const r of [0.115, 0.14, 0.211])
      body.add(new THREE.TorusGeometry(r, 0.004, 6, 40), r > 0.2 ? bronze : rim, 0, r > 0.2 ? 0.091 : 0.111, 0, Math.PI / 2)
    for (let i = 0; i < 12; i++) {
      const a = i * Math.PI / 6
      const x = Math.sin(a), z = Math.cos(a)
      body.add(new THREE.CylinderGeometry(0.011, 0.014, 0.008, 6), bronze, 0.193 * x, 0.095, 0.193 * z)
      body.add(new THREE.BoxGeometry(0.038, 0.03, 0.009), rim, 0.253 * x, 0.036, 0.253 * z, 0, a)
    }
    body.add(new THREE.CylinderGeometry(0.026, 0.03, 0.017, 16), rim, 0.119, 0.119, 0)
    mineBody = body.build()
  }
  const g = new THREE.Group()
  g.name = "raibl-mine"
  const light = new THREE.MeshBasicMaterial({ color: 0xff3519, toneMapped: false })
  const led = new THREE.Mesh(indicator, light)
  led.position.set(0.119, 0.129, 0)
  g.add(new THREE.Mesh(mineBody, std("raibl-iron", { vertexColors: true, roughness: 0.54, metalness: 0.43 })), led)
  return { g, light }
}

let fricoGeo: { disc: THREE.BufferGeometry; rim: THREE.BufferGeometry } | null = null

/** A frico wheel, ~32 cm across, faces towards ±y. */
export function fricoDisc(): THREE.Group {
  if (!fricoGeo) fricoGeo = { disc: new THREE.CylinderGeometry(0.16, 0.16, 0.035, 40), rim: new THREE.TorusGeometry(0.155, 0.018, 8, 40).rotateX(Math.PI / 2) }
  const mat = std("p-frico", { color: 0xf0b850, map: fricoTex(), roughness: 0.7, emissive: 0x5a2400 })
  const g = new THREE.Group()
  g.add(new THREE.Mesh(fricoGeo.disc, mat))
  g.add(new THREE.Mesh(fricoGeo.rim, std("p-crust", { color: 0xcf7b32, map: fricoTex(), roughness: 0.68 })))
  return g
}

let henGeo: { body: THREE.BufferGeometry; head: THREE.BufferGeometry; beak: THREE.BufferGeometry; comb: THREE.BufferGeometry; wattle: THREE.BufferGeometry; tail: THREE.BufferGeometry; wing: THREE.BufferGeometry; eye: THREE.BufferGeometry; leg: THREE.BufferGeometry } | null = null

/**
 * The gjaline: a russet hen ~40 cm long facing +z, with its feet at y≈-0.15.
 * The wings (`wings`, left and right) rotate around the z axis to flap.
 */
export function gjaline(): { g: THREE.Group; wings: THREE.Object3D[] } {
  if (!henGeo) {
    // Each fan is a single mesh so the extra plumage adds no draw calls.
    const fan = (count: number, feather: (i: number) => THREE.BufferGeometry) =>
      mergeGeometries(Array.from({ length: count }, (_, i) => feather(i - (count - 1) / 2)))!
    henGeo = {
      body: new THREE.SphereGeometry(1, 14, 10).scale(0.13, 0.12, 0.18),
      head: new THREE.SphereGeometry(0.065, 10, 8).translate(0, 0.15, 0.15),
      beak: new THREE.ConeGeometry(0.022, 0.06, 6).rotateX(Math.PI / 2).translate(0, 0.14, 0.235),
      comb: fan(3, (i) => new THREE.SphereGeometry(1, 10, 7).scale(0.011, 0.034 - Math.abs(i) * 0.007, 0.017).translate(0, 0.218, 0.15 + i * 0.025)),
      wattle: new THREE.SphereGeometry(0.02, 6, 5).scale(1, 1.6, 1).translate(0, 0.095, 0.2),
      tail: fan(5, (i) => new THREE.SphereGeometry(1, 10, 6).scale(0.024, 0.036, 0.11).rotateX(0.78 - Math.abs(i) * 0.16).rotateY(i * 0.21).translate(i * 0.017, 0.073, -0.17)),
      wing: fan(7, (i) => new THREE.SphereGeometry(1, 10, 6).scale(0.16 - Math.abs(i) * 0.012, 0.029, 0.04).rotateY(i * 0.14).translate(0.14, 0, -i * 0.021)),
      eye: new THREE.SphereGeometry(0.012, 6, 4),
      leg: new THREE.CylinderGeometry(0.01, 0.01, 0.1, 5).translate(0, -0.15, 0)
    }
  }
  const white = std("p-hen", { color: 0xe9d2ac, roughness: 0.95 })
  const russet = std("p-hen-body", { color: 0x9a5029, roughness: 0.88 })
  const umber = std("p-hen-plumes", { color: 0x643a2a, roughness: 0.93 })
  const red = std("p-hen-red", { color: 0x98211e, roughness: 0.6 })
  const yellow = std("p-hen-beak", { color: 0xf0b030, roughness: 0.5 })
  const black = std("p-hen-eye", { color: 0x101010, roughness: 0.3 })
  const g = new THREE.Group()
  const G = henGeo
  g.add(new THREE.Mesh(G.body, russet), new THREE.Mesh(G.head, white), new THREE.Mesh(G.tail, umber))
  g.add(new THREE.Mesh(G.beak, yellow), new THREE.Mesh(G.comb, red), new THREE.Mesh(G.wattle, red))
  for (const sx of [-1, 1]) {
    const eye = new THREE.Mesh(G.eye, black)
    eye.position.set(sx * 0.052, 0.165, 0.185)
    const leg = new THREE.Mesh(G.leg, yellow)
    leg.position.set(sx * 0.05, 0, -0.02)
    g.add(eye, leg)
  }
  const wings = [-1, 1].map((sx) => {
    const pivot = new THREE.Group()
    pivot.position.set(sx * 0.08, 0.04, 0)
    const w = new THREE.Mesh(G.wing, russet)
    w.scale.x = sx
    pivot.add(w)
    g.add(pivot)
    return pivot
  })
  g.traverse((o) => (o.castShadow = true))
  return { g, wings }
}
