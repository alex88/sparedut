/**
 * The contracts between the client core (network, prediction, loop, HUD) and the
 * presentation modules: world, avatars, first-person weapon, effects, audio.
 * Each presentation module exports its `create*` function with these signatures.
 */
import type { Footing } from "./audio/soundscape.ts"
import type { Strike } from "./effects/surfaces.ts"
import type * as THREE from "three"
import type { PhysicsWorld, RayHit } from "../shared/physics.ts"
import type { MapDef, PickupKind, Team } from "../shared/map.ts"
import type { PickupView } from "../shared/sim/view.ts"
import type { Deployable, ProjectileKind, WeaponId } from "../shared/weapons.ts"

export type P3 = readonly [number, number, number]

/**
 * Graphics quality. "alta" (high): dynamic shadows redrawn every frame (players' too).
 * "media" (medium): town shadows computed once, players get a disc shadow.
 * "bassa" (low): no shadows, fewer lights, full resolution capped at 1x.
 */
export type Quality = "bassa" | "media" | "alta"

// --- client/world.ts: export async function createWorld(scene, renderer, map): Promise<WorldScene> ----
export interface FlagVisual {
  readonly pos: P3
  readonly state: "base" | "carried" | "dropped"
}
export interface WorldFrame {
  readonly walkers?: readonly { x: number; y: number; z: number }[]
  /** Simulation time shared by clients, independent of the local animation clock. */
  readonly trace?: PhysicsWorld["raycast"]
  readonly weatherTime?: number
  readonly timeOfDay?: import("../shared/day.ts").TimeOfDay
  readonly dayProgress?: number
  /** One per `PICKUPS` point, same order: there, taken and coming back (drawn see-through), or not on the map (not drawn). */
  readonly pickups: readonly PickupView[]
  /** Only in "frico" mode. */
  readonly flags: Readonly<Record<Team, FlagVisual>> | null
  /** Only in "culine" mode. */
  readonly hill: { readonly owner: Team | null; readonly contested: boolean } | null
  /** Only in "cjar" mode: the cart on the track. */
  readonly cart: { readonly at: P3; readonly yaw: number; readonly contested: boolean; readonly pushers: number } | null
  /** Only during an ongoing Tampieste: the safe circle. */
  readonly storm: { readonly x: number; readonly z: number; readonly radius: number } | null
  /** One per map turret: where the gun points, how hot it is, whether someone is using it. */
  readonly turrets: readonly TurretVisual[]
  /** Health of each breakable door, from 0 (broken) to 1 (intact). */
  readonly doors: readonly number[]
  /** One per `map.panels`: how far it is torn off its wall, from 0 (at rest) to 1, or null once off (its gap open). */
  readonly panels: readonly (number | null)[]
  /** One per `map.panels`: where it lies on the ground, fallen from its carrier, or null. */
  readonly lyingPanels: readonly (P3 | null)[]
  /** One per `map.gates`: true while the gate closes the way (the training's way to the next station). */
  readonly gates: readonly boolean[]
  readonly camera: THREE.PerspectiveCamera
}
export interface TurretVisual {
  readonly yaw: number
  readonly pitch: number
  readonly heat: number
  readonly jammed: boolean
  readonly manned: boolean
  /** I'm the one using it: the gun snaps to my aim, with no lag, and is the only gun I see. */
  readonly mine: boolean
  /** How far my last shot throws the gun back along its barrel (m); 0 when it is not mine. */
  readonly recoil: number
}
export interface Daylight {
  readonly direction: THREE.Vector3
  readonly sun: THREE.DirectionalLight
  readonly hemisphere: THREE.HemisphereLight
  readonly environment: THREE.Texture
  readonly indirect?: (point: THREE.Vector3, result: THREE.Vector2) => boolean
}
export interface WorldScene {
  readonly root: THREE.Group
  readonly light: Daylight
  impact(from: P3, at: P3, weapon: WeaponId): Strike | null
  underfoot(at: P3): Strike | null
  blast(at: P3, radius: number, trace: PhysicsWorld["raycast"]): void
  resetDamage(): void
  /** Call every frame. `t` in seconds since startup. */
  update(dt: number, t: number, frame: WorldFrame): void
  /** Shadows and lights according to quality; can be called again mid-match. */
  setQuality(q: Quality, options?: import("./graphics.ts").GraphicsOptions): void
  /** The moving effect marker on turret `i`. */
  turretMuzzle(i: number): THREE.Object3D | undefined
  /** Framing for the menu background: the camera slowly circles the map. */
  menuCamera(t: number, camera: THREE.PerspectiveCamera): void
  /** Removes the map from the scene and frees geometries, materials and textures. */
  dispose(): void
}

// --- client/avatars.ts: export function createAvatar(team, name): Avatar ------------------
export interface AvatarPose {
  readonly x: number
  readonly y: number
  readonly z: number
  readonly yaw: number
  readonly pitch: number
  readonly vx: number
  readonly vy?: number
  readonly vz: number
  readonly surface?: PhysicsWorld["raycast"]
  readonly crouch: boolean
  readonly grounded: boolean
  readonly alive: boolean
  readonly weapon: WeaponId
  readonly aiming?: boolean
  readonly firing: boolean
  readonly shield: boolean
  readonly carrier: boolean
  readonly sgnape: boolean
}
export interface Avatar {
  readonly fallenAt?: THREE.Vector3 | null
  readonly object: THREE.Object3D
  update(dt: number, pose: AvatarPose): void
  /** Visual reaction to an observed nonlethal hit, in the facing frame. */
  hit(damage: number, side: number, head: boolean): void
  /** Muzzle flash (the core calls it on other players' shots). */
  flash(): void
  deploy(kind: Deployable): void
  readonly release: Release | null
  shock(at: P3, radius: number): void
  /** Other players start their reload on the corresponding match event. */
  reload(id: WeaponId, onProgress?: (progress: number, pose: AvatarPose) => void): void
  /** Handheld effect marker after posing the avatar, absent when the model is hidden. */
  muzzleWorld(target: THREE.Vector3): THREE.Vector3 | null
  /** The centre of each sole after the gait has been applied. */
  soles(left: THREE.Vector3, right: THREE.Vector3): void
  setTeam(team: Team): void
  /** Name label above the head (only teammates or aimed-at players). */
  setLabelVisible(visible: boolean): void
  dispose(): void
}

// --- client/viewmodel.ts: export function createViewmodel(worldCamera): Viewmodel --------
// The weapon lives in its own scene, drawn after the world with a cleared depth buffer
// (so it doesn't clip into walls). The core does: renderer.render(world); renderer.clearDepth();
// renderer.render(viewmodel.scene, viewmodel.camera). The weapon camera has a fixed FOV.
export interface ViewmodelFrame {
  readonly trace?: PhysicsWorld["raycast"]
  readonly speed: number
  readonly grounded: boolean
  readonly aiming: boolean
  readonly sprinting: boolean
  readonly crouch: boolean
  /** Look change this frame (radians), for weapon inertia. */
  readonly lookDx: number
  readonly lookDy: number
  readonly sgnape: boolean
  /** Mulin spin, from 0 to 1. */
  readonly spin: number
  /** A hen sits at the hen cannon's mouth (from the first-person presentation). */
  readonly henAtMouth: boolean
  /** Hens the hen cannon's reload under way drops in (from the first-person presentation). */
  readonly reloadHens: number
  /**
   * How far the reload of the weapon in hand has gone, from 0 to 1, or null when not reloading.
   * On the match clock, like the clucks and the hens: a pause holds it where it is.
   */
  readonly reload: number | null
  /** Live rounds, or the magazine as it was when the reload started. */
  readonly mag?: number
  /** Actual rounds to insert, limited by the magazine and reserve. */
  readonly reloadRounds?: number
}
/** During a throw the world item starts at the glove and catches up
 * to its simulated position. A negative fraction means it is still held. */
export interface Release {
  readonly kind: Deployable
  readonly origin: THREE.Vector3
  readonly rotation: THREE.Quaternion
  readonly scale: number
  readonly fraction: number
}

export interface Viewmodel {
  illuminate(dt: number, light: Daylight, trace: PhysicsWorld["raycast"]): void
  readonly scene: THREE.Scene
  readonly camera: THREE.PerspectiveCamera
  setWeapon(id: WeaponId): void
  /** A hard cut between the local player and a recorded first-person view. */
  resetWeapon(id: WeaponId): void
  /** Replaces a weapon's meshes with a detailed model (`client/models/detailed.ts`). */
  remodel(id: WeaponId, detailed: THREE.Object3D): void
  inspect(audio?: Pick<GameAudio, "play">): void
  fire(audio?: Pick<GameAudio, "play">): void
  deploy(kind: Deployable): void
  readonly release: Release | null
  update(dt: number, frame: ViewmodelFrame): void
  setVisible(visible: boolean): void
  /** Muzzle point in the world (for tracers and flashes), given an up-to-date `worldCamera`. */
  muzzleWorld(target: THREE.Vector3): THREE.Vector3
}

// --- client/fx.ts: export function createFx(scene): Fx -----------------------------------
export interface Fx {
  clear(): void
  tracer(from: P3, to: P3, weapon: WeaponId): void
  impact(at: P3, hit?: Strike, trace?: PhysicsWorld["raycast"]): void
  /** A hit: polenta crumbs (no blood). */
  hitPuff(at: P3, head: boolean): void
  /** World illumination. Handheld sprites live on their rigs. */
  muzzle(at: P3, turret?: THREE.Object3D): void
  /** Explosion: fireball, shrapnel, shockwave. With `ground` (y of the floor below) it leaves fire and a scorch mark. */
  explosion(at: P3, kind: ProjectileKind, ground: number | null, normal?: RayHit["normal"]): void
  /** Projectiles in flight and planted mines: spinning frico wheels, sgnape bottles, blinking mines. Call every frame with the current list. */
  projectiles(list: readonly (readonly [ProjectileKind, number, number, number])[], releases?: ReadonlyMap<number, Release>): void
  /** Wood splinters: a door hit, or (`big`) broken down. */
  splinters(at: P3, big: boolean, floor?: number): void
  /** Rings/puffs of hay when someone uses a cjar di fen. */
  padBurst(at: P3): void
  pickupBurst(at: P3, kind: PickupKind): void
  update(dt: number, camera: THREE.Camera, light?: Daylight): void
  /** How many point lights the flashes use (each one costs on every pixel of the world). */
  budget(scale: number): void
  setQuality(q: Quality): void
}

// --- client/audio.ts: export function createAudio(): GameAudio ----------------------------
export type SoundName =
  | "shot_mandi"
  | "shot_cramar"
  | "shot_doplete"
  | "shot_cjampanili"
  | "shot_mulin"
  | "spin_mulin"
  | "beam_miedi"
  | "launch_gjaline"
  | "boom_gjaline"
  | "cluck_gjaline"
  | "shot_mitraie"
  | "turret_on"
  | "turret_hot"
  | "door_hit"
  | "door_break"
  | "mine_plant"
  | "heal"
  | "launch_frico"
  | "throw"
  | "boom"
  | "bounce"
  | "reload_release"
  | "reload_pouch"
  | "reload_insert"
  | "reload_pull"
  | "reload_close"
  | "reload_eject"
  | "reload_round"
  | "reload_pump"
  | "reload_thump"
  | "switch"
  | "dry"
  | "melee_swing"
  | "melee_hit"
  | "hitmarker"
  | "headshot"
  | "kill"
  | "death"
  | "step"
  | "jump"
  | "land"
  | "pad"
  | "pickup_frico"
  | "pickup_gubane"
  | "pickup_sgnape"
  | "pickup_munizions"
  | "pickup_lanciafrico"
  | "flag_taken"
  | "flag_captured"
  | "flag_returned"
  | "bells"
  | "streak"
  | "ui_click"
  | "ui_hover"
  | "chat"
  | "respawn"
  | "victory"
  | "defeat"

export interface GameAudio {
  /** Unlocks audio (call on the user's first gesture). */
  unlock(): void
  /** No `at`: non-positional sound (UI, your own shots). */
  play(name: SoundName, opts?: { readonly at?: P3; readonly volume?: number; readonly rate?: number; readonly floor?: Footing; readonly trajectories?: readonly P3[] }): void
  setListener(pos: P3, yaw: number): void
  environment(map: MapDef | null, enclosed: number, trace?: PhysicsWorld["raycast"], reflection?: number): void
  /** Menu music (villotta) on or off. */
  menuMusic(on: boolean): void
  setVolumes(master: number, music: number): void
  /**
   * A map's disco music (the casot in Maran): loops at point `at`,
   * muffled if the door is closed. `null` turns it off.
   */
  disco(at: P3 | null, open: boolean): void
  /**
   * Every Motosee in hand, every frame: each one's engine runs for as long as it is in this list,
   * idling, revving and cutting as it says, and stops when it leaves it. Only the nearest are heard.
   */
  motosees(engines: readonly MotoseeEngine[]): void
}

/** A Motosee in someone's hand, as its engine sounds. */
export interface MotoseeEngine {
  /** Whose it is: the same id frame after frame keeps the same engine running. */
  readonly id: string
  /** Where it is; null for your own, heard in your hands. */
  readonly at: P3 | null
  /** How far the engine has been revved, 0 (idle) to 1 (full). */
  readonly rev: number
  /** Whether the chain is biting: full rev with the trigger held. */
  readonly cutting: boolean
}
