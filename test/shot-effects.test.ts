import { expect, test } from "bun:test"
import * as THREE from "three"
import { drawShot } from "../client/shot-effects.ts"
import type { P3 } from "../client/contracts.ts"
import { WEAPON_IDS, WEAPONS } from "../shared/weapons.ts"

function capture() {
  const traces: P3[] = []
  const lights: P3[] = []
  const sprites: THREE.Object3D[] = []
  const fx = {
    tracer(from: P3) { traces.push(from) },
    muzzle(at: P3, turret?: THREE.Object3D) {
      lights.push(at)
      if (turret) sprites.push(turret)
    }
  }
  return { fx, traces, lights, sprites }
}

test("remote effects use the posed model and never add a second sprite at eye height", () => {
  const hand = new THREE.Group()
  const marker = new THREE.Object3D()
  hand.add(marker)
  marker.position.set(0, 0.06, -0.5)
  let flashes = 0
  const avatar = {
    muzzleWorld: (p: THREE.Vector3) => marker.getWorldPosition(p),
    flash: () => { flashes++ }
  }
  const { fx, lights, traces, sprites } = capture()
  const event = { s: "visitor", w: "cramar", o: [1, 1.6, 2], e: [[0, 1, -8], [1, 1, -8]] } as const
  hand.position.set(1, 1, 2)
  hand.rotation.y = Math.PI / 2
  drawShot(event, avatar, undefined, fx)
  expect(flashes).toBe(1)
  expect(sprites).toHaveLength(0)
  expect(lights).toEqual([[0.5, 1.06, 2]])
  expect(traces).toEqual([lights[0], lights[0]])
  drawShot(event, undefined, undefined, fx)
  drawShot(event, { ...avatar, muzzleWorld: () => null }, undefined, fx)
  expect(lights).toHaveLength(1)
  expect(traces).toHaveLength(2)
})

test("all models use the right effect source, including the mounted prop and the beam", () => {
  const mount = new THREE.Object3D()
  mount.position.set(6, 2, 1)
  for (const w of WEAPON_IDS) {
    const { fx, lights, traces, sprites } = capture()
    const mode = WEAPONS[w].mode
    const mounted = w === "mitraie"
    const passive = mode === "melee" || mode === "held"
    const carried = { muzzleWorld: (p: THREE.Vector3) => p.set(1, 2, 3) }
    const ends: P3[] = mode === "projectile" ? [] : [[4, 5, 6]]
    drawShot({ w, s: "local", e: ends }, carried, mounted ? mount : undefined, fx)
    const tip: P3 = mounted ? mount.position.toArray() : [1, 2, 3]
    expect(lights).toEqual(passive || mode === "beam" ? [] : [tip])
    expect(traces).toEqual(passive || !ends.length ? [] : [tip])
    expect(sprites).toEqual(mounted ? [mount] : [])
  }
  const { fx, lights } = capture()
  drawShot({ s: "remote", w: "mitraie", e: [] }, undefined, undefined, fx)
  expect(lights).toHaveLength(0)
})
