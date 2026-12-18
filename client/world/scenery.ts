/**
 * The contract between the visible world (`client/world.ts`) and each map's scenery.
 *
 * The world builds terrain, ramps, town houses and shared props. Each map
 * builds its landmarks, specialized buildings, backdrop and menu camera path.
 * Both work from the same collision volumes and contribute to one static batch.
 */
import type * as THREE from "three"
import type { MapDef } from "../../shared/map.ts"
import type { Quality } from "../contracts.ts"
import type { Sky } from "./backdrop.ts"
import type { Batch, Inst, V } from "./geo.ts"
import type { Atlas, Region, SignSpec, WorldTextures } from "./tex.ts"

/** The world's materials: every geometry added to the `Batch` picks one. */
export type K =
  | "canne"
  | "lamiera"
  | "mattoni"
  | "ruderi"
  | "pietra"
  | "pietraChiara"
  | "intonaco"
  | "porfido"
  | "legno"
  | "cassa"
  | "fen"
  | "coppi"
  | "erba"
  | "marmo"
  | "ferro"
  | "pavimento"
  | "stoffa"
  | "vetro"
  | "luce"
  | "acqua"
  | "terra"
  | "roccia"
  | "sacs"
  | "atlas"

/** The instanced repeats: windows, frames, shutters, doors, flower pots, capitals, bases, chimneys. */
export interface Instances {
  readonly vetro: Inst
  readonly cornice: Inst
  readonly scuri: Inst
  readonly porta: Inst
  readonly vaso: Inst
  readonly capitello: Inst
  readonly base: Inst
  readonly comignolo: Inst
}

export interface SceneryKit {
  readonly map: MapDef
  /** Static geometry merged by material (world-space UVs, per-vertex colour). */
  readonly B: Batch<K>
  readonly I: Instances
  /** The map's group: lights and animated objects go here (discarded on map change). */
  readonly root: THREE.Group
  /** Mouths of chimneys and stove pipes, in world space. */
  readonly flues?: V[]
  readonly MATS: Readonly<Record<K, THREE.Material>>
  readonly tex: WorldTextures
  readonly atlas: Atlas
  /** Deterministic randomness. */
  readonly R: () => number
  readonly C: (hex: string) => THREE.Color
  /** Ground height (`terreno` blocks and ramps) at a point. */
  readonly groundAt: (x: number, z: number) => number
  /** One face of a box as a quad (outward normal). */
  readonly face: (min: V, max: V, side: "top" | "bottom" | "east" | "west" | "south" | "north") => THREE.BufferGeometry
  /** Rotates the geometry so its normal faces `dir`. */
  readonly orient: (g: THREE.BufferGeometry, dir: V) => THREE.BufferGeometry
  /** Cylinder between two points. */
  readonly cylBetween: (a: V, b: V, r0: number, r1?: number, seg?: number) => THREE.BufferGeometry
  readonly sphere: (c: V, r: number, sy?: number, seg?: number) => THREE.BufferGeometry
  /** Pitched roof over the rectangle, ridge along the long side. */
  readonly roof: (x0: number, z0: number, x1: number, z1: number, yTop: number, gable: THREE.Color, rise?: number, gableKey?: K) => { ridge: number; alongZ: boolean; rise: number }
  /** Window (glass, frame, shutters if `shutter`) on the face with normal `n`, centred at `p`. */
  readonly win: (n: V, p: V, w: number, h: number, shutter: THREE.Color | null, vase: boolean) => void
  /** Door with its base at `p`. */
  readonly door: (n: V, p: V, w: number, h: number, tint: THREE.Color) => void
  /** The map's own painted signs, on one sheet: its material (cut out, both sides) and each sign's region, in order. */
  readonly paint: (specs: readonly SignSpec[]) => { readonly material: THREE.Material; readonly regions: readonly Region[] }
}

/** What the scenery animates after construction. */
export interface SceneryLive {
  update?(t: number): void
  setQuality?(q: Quality): void
}

export interface Scenery {
  /** The map's monuments and decorations, inside the `bounds`. */
  build(kit: SceneryKit): SceneryLive | void | Promise<SceneryLive | void>
  /** The unreachable backdrop beyond the edges (mountains, hills, trees). */
  backdrop(kit: SceneryKit): THREE.Object3D[]
  /** The menu camera's slow tour: points (closed into a loop) and where it looks. */
  readonly menu: { readonly path: readonly V[]; readonly look: readonly V[] }
  /** Light and haze: direction of the sun or moon (towards the body), fog, day or night. */
  readonly light?: { readonly sun?: V; readonly fog?: number; readonly sky?: Sky }
}
