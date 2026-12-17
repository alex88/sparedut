import * as THREE from "three"
import { WEAPONS } from "../shared/weapons.ts"
import type { GameEvent } from "../shared/sim/events.ts"
import type { Avatar, Fx, Viewmodel } from "./contracts.ts"

// Retain just the visual endpoints. The event origin is at eye height.
export type ShotEffect = Pick<Extract<GameEvent, { t: "shot" }>, "s" | "w" | "e">
type Rig = Pick<Avatar, "muzzleWorld" | "flash"> | Pick<Viewmodel, "muzzleWorld">
const point = new THREE.Vector3()

/** Resolve the origin once the visible pose, camera and mounted props have updated. */
export function drawShot(
  shot: ShotEffect,
  rig: Rig | undefined,
  turret: THREE.Object3D | undefined,
  fx: Pick<Fx, "tracer" | "muzzle">
) {
  const mode = WEAPONS[shot.w].mode
  if (mode === "melee" || mode === "held") return
  const tip = shot.w === "mitraie" ? turret?.getWorldPosition(point) : rig?.muzzleWorld(point)
  if (!tip) return
  const from = tip.toArray()
  for (const end of shot.e) fx.tracer(from, end, shot.w)
  if (mode === "beam") return
  if (!turret && rig && "flash" in rig) rig.flash()
  fx.muzzle(from, turret)
}
