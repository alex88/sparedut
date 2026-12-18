import * as THREE from "three"
import { cabinPlan } from "../../shared/cabin.ts"
import type { Building } from "../../shared/map.ts"
import { elevation } from "./masonry.ts"
import type { SceneryKit } from "./scenery.ts"
import type { V } from "./geo.ts"

const timber = "#a27954",
  oak = "#744932",
  paper = "#ffedbb",
  brass = "#daaa57",
  metal = "#363736",
  green = "#505d4c"

export function cabinFittings({ B, C }: SceneryKit, b: Building) {
  const plan = cabinPlan(b)
  const { centre, normal, props, d, w, h } = plan
  const room = elevation({ B, C }, centre, normal)
  const [desk, bench, shelves] = props.map((p) => elevation({ B: B.prop(p.name), C }, centre, normal))
  // Continuous duckboards end just inside the open gables.
  for (let i = 0; i < 32; i++)
    room.block("legno", i % 3 ? timber : oak, 0, 0.009, -d + ((i + 0.5) * d) / 16, 2 * w - 0.61, 0.024, d / 16 - 0.006)
  room.rod([0, h - 0.19, 0], [0, 2.73, 0], 0.017)
  room.add("ferro", new THREE.CylinderGeometry(0.085, 0.301, 0.163, 12).translate(0, 2.68, 0), green)
  room.add("luce", new THREE.SphereGeometry(0.099, 8, 6).translate(0, 2.568, 0), "#ffcf85")
  for (const s of [-1, 1]) {
    for (const j of [-1, 1]) desk.block("legno", oak, -1.59 + s * 0.385, 0.384, j * 1.07, 0.116, 0.768, 0.12)
    desk.block("legno", timber, -1.59, 0.66, s * 1.064, 0.98, 0.16, 0.135)
    bench.block("legno", oak, 1.77, 0.199, -1.42 + s * 0.807, 0.47, 0.401, 0.107)
    shelves.block("legno", oak, 1.84, 0.94, 1.52 + s * 0.89, 0.5, 1.88, 0.08)
  }
  desk.block("legno", timber, -1.59, 0.799, 0, 1, 0.082, 2.38)
  desk.block("legno", oak, -1.59, 0.37, 0, 0.74, 0.74, 2.14)
  bench.block("legno", timber, 1.77, 0.433, -1.42, 0.55, 0.074, 2.03)
  bench.block("legno", oak, 1.77, 0.24, -1.42, 0.1, 0.132, 1.614)
  shelves.block("legno", oak, 2.06, 0.94, 1.52, 0.06, 1.88, 1.72)
  for (let i = 0; i <= 4; i++) {
    const y = 0.068 + i * 0.443
    shelves.block("legno", timber, 1.84, y, 1.52, 0.5, 0.078, 1.728)
    if (i === 4) continue
    for (let j = 0; j < 4; j++) {
      const z = 0.898 + j * 0.414
      shelves.block("legno", (j + i) % 2 ? green : oak, 1.82, y + 0.197, z, 0.39, 0.312, 0.369)
      shelves.block("stoffa", paper, 1.62, y + 0.195, z, 0.017, 0.089, 0.222)
      shelves.block("ferro", brass, 1.603, y + 0.18, z, 0.02, 0.034, 0.108)
    }
  }
  return { room, desk, bench, plan }
}

export function commandPost(kit: SceneryKit, b: Building) {
  const {
    room,
    desk,
    bench,
    plan: { w, d, h, opening, lintel, use }
  } = cabinFittings(kit, b)
  const signals = use === "signals"
  const tint = signals ? "#676751" : "#526255"
  room.block("legno", oak, 0, h - 0.095, 0, w * 2, 0.19, d * 2)
  for (let j = -2; j <= 2; j++) room.block("legno", oak, 0, h - 0.289, j * 1.79, w * 2 - 0.6, 0.2, 0.231)
  for (const s of [-1, 1]) {
    // Clad both gables around their actual openings. The side windows retain their exterior joinery.
    room.block("legno", timber, 0, (h + lintel) / 2, s * (d - 0.18), w * 2, h - lintel, 0.36)
    room.block("legno", oak, 0, lintel + 0.079, s * d, 2.62, 0.16, 0.251)
    for (const j of [-1, 1]) {
      room.block("legno", timber, (j * (w + opening)) / 2, lintel / 2, s * (d - 0.18), w - opening, lintel, 0.36)
      room.block("legno", oak, j * (opening + 0.072), lintel / 2, s * (d - 0.163), 0.153, lintel, 0.61)
      for (let i = 0; i < 10; i++)
        room.block(
          "legno",
          i % 2 ? oak : timber,
          (j * (w + opening)) / 2,
          0.138 + i * 0.25,
          s * (d + 0.026),
          w - opening,
          0.232,
          0.054
        )
    }
    room.lantern(s * 1.56, 1.83, s * (d + 0.28))
    room.block("legno", tint, 0, 2.926, s * (d + 0.051), 2.36, 0.63, 0.084)
    for (let j = -1; j <= 1; j++)
      room.rod([j * 0.489 - 0.115, 2.8, s * (d + 0.11)], [j * 0.489 + 0.115, 3.051, s * (d + 0.11)], 0.06, "stoffa", paper)
    room.block("legno", timber, s * (w - 0.391), h / 2, 0, 0.069, h, d * 2 - 0.687)
    for (let j = -2; j <= 2; j++) room.block("legno", oak, s * (w - 0.45), 1.69, j * 1.86, 0.132, 3.38, 0.13)
  }
  for (let j = 0; j < 3; j++) {
    const z = -1.85 + j * 0.46
    bench.rod([1.54, 0.637, z], [2, 0.637, z], 0.163, "stoffa", j % 2 ? tint : "#bcaa82")
    for (const x of [1.64, 1.91]) bench.rod([x, 0.637, z], [x + 0.037, 0.637, z], 0.171, "legno", oak)
  }
  room.block("legno", oak, -1.968, 1.997, 0, 0.17, 1.67, 3.36)
  room.block("stoffa", signals ? tint : paper, -1.872, 1.997, 0, 0.036, 1.521, 3.18)
  if (signals) {
    // Telephone exchange with patch cords and a field handset.
    for (let j = 0; j < 9; j++) {
      const z = -1.29 + j * 0.32
      for (const y of [1.56, 2.37]) room.rod([-1.85, y, z], [-1.756, y, z], 0.055, "ferro", brass)
      const cord = (i: number): V => [
        -1.763 + 0.165 * Math.sin((i * Math.PI) / 12),
        2.37 - 0.0675 * i - 0.32 * Math.sin((i * Math.PI) / 12),
        z - 0.19 * Math.sin((i * Math.PI) / 6)
      ]
      if (j % 3 !== 2) for (let i = 0; i < 12; i++) room.rod(cord(i), cord(i + 1), 0.019, "stoffa", j % 2 ? metal : "#bc5133")
    }
    desk.block("legno", green, -1.61, 1.025, 0, 0.59, 0.37, 0.824)
    desk.rod([-1.61, 1.345, -0.385], [-1.61, 1.345, 0.385], 0.062)
    for (const j of [-1, 1]) desk.rod([-1.61, 1.177, j * 0.331], [-1.61, 1.365, j * 0.331], 0.112)
    for (let i = 0; i < 4; i++) desk.rod([-1.39, 0.995, -0.256 + i * 0.17], [-1.26, 0.995, -0.256 + i * 0.17], 0.049, "ferro", brass)
    for (const z of [-0.839, 0.839]) {
      desk.rod([-1.6, 0.84, z], [-1.6, 1.203, z], 0.153, "ferro", "#a35932")
      for (const y of [0.84, 1.16]) desk.rod([-1.6, y, z], [-1.6, y + 0.047, z], 0.185, "legno", oak)
    }
  } else {
    for (let j = 0; j < 5; j++) {
      const path = (i: number): V => [-1.842, 1.455 + 0.26 * j + 0.118 * Math.sin(j + i * 0.58), -1.42 + i * 0.151]
      for (let i = 0; i < 19; i++) room.rod(path(i), path(i + 1), 0.018, "stoffa", j === 1 ? "#ab3625" : green)
      const [, y, z] = path(3 + j * 3)
      room.rod([-1.841, y, z], [-1.766, y, z], 0.062, "ferro", j % 2 ? metal : "#a33220")
    }
    desk.block("stoffa", paper, -1.6, 0.855, 0, 0.816, 0.025, 1.394)
    for (let i = 0; i < 7; i++) {
      const z = -0.6 + i * 0.185
      desk.rod([-1.97, 0.885, z], [-1.28, 0.885, z + 0.09], 0.011, "stoffa", tint)
      desk.rod([-1.6, 0.88, z], [-1.6, 0.928, z], 0.058, "ferro", i % 2 ? metal : "#a33d29")
    }
    for (const z of [-0.932, 0.948]) desk.rod([-2, 0.926, z], [-1.2, 0.926, z], 0.083, "stoffa", paper)
  }
}
