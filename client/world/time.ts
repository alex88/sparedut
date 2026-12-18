import * as THREE from "three"
import type { TimeOfDay } from "../../shared/day.ts"
import { SKIES, type SkyPalette } from "./backdrop.ts"

const noon: SkyPalette = {
  ...SKIES.di, zenith: "#17578a", mid: "#75b5df", horizon: "#d5e6f4",
  hemi: { sky: "#d5ebff", ground: "#cdc0a6", intensity: 1.77 },
  sun: { color: "#fff6e2", intensity: 4.15 }
}

/** Angles in radians. East is +X, and the midday sun passes to the south.
 * A match covers part of a day. Even a late arrival sees the same sky. */
export function solarPath(time: TimeOfDay, p: number) {
  switch (time) {
    case "sunrise": return { from: SKIES.alba, to: noon, mix: .75 * p, az: .05 + p * .79, alt: .105 + .57 * p, lamps: 1 - THREE.MathUtils.smoothstep(p, 0, .35) }
    case "noon": return { from: noon, to: noon, mix: 0, az: 1.08 + p, alt: .94 + .12 * Math.sin(Math.PI * p), lamps: 0 }
    case "sunset": return { from: SKIES.dusk, to: SKIES.gnot, mix: THREE.MathUtils.smoothstep(p, .25, 1), az: 2.45 + .62 * p, alt: .43 - .36 * p, lamps: THREE.MathUtils.smoothstep(p, .36, .76) }
    case "night": return { from: SKIES.gnot, to: SKIES.gnot, mix: 0, az: -.78 + .98 * p, alt: .38 + .29 * p, lamps: 1 }
  }
}

export function skyClock(sky: THREE.ShaderMaterial, palette: SkyPalette, direction: THREE.Vector3,
  horizon: THREE.Color, fog: THREE.FogExp2, sun: THREE.DirectionalLight, hemi: THREE.HemisphereLight,
  refit: () => void) {
  const initial = direction.clone()
  const u = sky.uniforms
  const end = new THREE.Color(), other = new THREE.Vector3()
  let previous: TimeOfDay | undefined, last = -1
  let direct = 1, ambient = 1, lamps = 0
  return (time: TimeOfDay | undefined, progress: number, dynamic: boolean) => {
    // Limit expensive shadow refreshes on the cached-shadow preset.
    const p = time ? Math.floor(progress * (dynamic ? 3600 : 120)) / (dynamic ? 3600 : 120) : 0
    if (previous !== time || p !== last) {
      previous = time
      last = p
      const path = time && solarPath(time, p)
      const a = path?.from ?? palette, b = path?.to ?? palette, mix = path?.mix ?? 0
      const colour = (out: THREE.Color, first: string, second: string) => out.set(first).lerp(end.set(second), mix)
      if (path) {
        const { az, alt } = path
        direction.set(Math.cos(az) * Math.cos(alt), Math.sin(alt), Math.sin(az) * Math.cos(alt))
      } else direction.copy(initial)
      sun.position.copy(sun.target.position).addScaledVector(direction, 260)
      u.uSun.value.copy(direction)
      colour(horizon, a.horizon, b.horizon)
      fog.color.copy(horizon)
      colour(sun.color, a.sun.color, b.sun.color)
      colour(hemi.color, a.hemi.sky, b.hemi.sky)
      colour(hemi.groundColor, a.hemi.ground, b.hemi.ground)
      colour(u.uMid.value, a.mid, b.mid)
      colour(u.uZenith.value, a.zenith, b.zenith)
      u.uHorizon.value.copy(horizon)
      for (const [key, name] of [["uDisc", "disc"], ["uHalo", "halo"], ["uGlow", "glow"], ["uCloudDark", "cloudDark"], ["uCloudLit", "cloudLit"]] as const)
        u[key].value.set(...a[name]).lerp(other.set(...b[name]), mix)
      u.uDiscCos.value = THREE.MathUtils.lerp(a.discCos, b.discCos, mix)
      u.uCloudAlpha.value = THREE.MathUtils.lerp(a.cloudAlpha, b.cloudAlpha, mix)
      u.uStars.value = THREE.MathUtils.lerp(a.stars, b.stars, mix)
      sun.userData.night = path ? u.uStars.value : 0
      u.uClock.value = time ? 1 : 0
      lamps = path?.lamps ?? 0
      direct = THREE.MathUtils.lerp(a.sun.intensity, b.sun.intensity, mix) / palette.sun.intensity
      ambient = THREE.MathUtils.lerp(a.hemi.intensity, b.hemi.intensity, mix) / palette.hemi.intensity
      refit()
    }
    // Weather computes a fresh baseline, including lightning, every frame.
    sun.intensity *= direct
    hemi.intensity *= ambient
    return lamps
  }
}

/** Lantern sockets are recorded as the architecture is built. */
const sockets = new WeakMap<object, THREE.Vector3[]>()
export function lanterns(batch: object) {
  let points = sockets.get(batch)
  if (!points) sockets.set(batch, points = [])
  return points
}

/** One real pool of light per nearby wall, with a stable light count. */
export function streetLights(batch: object, root: THREE.Group) {
  const points = lanterns(batch)
  const lights = points.slice(0, 2).map(() => {
    const light = new THREE.PointLight(0xffb866, 0, 10, 1.7)
    root.add(light)
    return light
  })
  const previous = new THREE.Vector3(Infinity, 0, 0)
  let lit = false
  return (eye: THREE.Vector3, lamps: number) => {
    if (!lamps && !lit) return
    lit = !!lamps
    if (lit && eye.distanceToSquared(previous) > .25) {
      previous.copy(eye)
      // Only the nearest two sockets matter, even on a long street.
      for (let i = 0; i < lights.length; i++) {
        let best = i
        for (let j = i + 1; j < points.length; j++)
          if (points[j].distanceToSquared(eye) < points[best].distanceToSquared(eye)) best = j
        if (best !== i) [points[i], points[best]] = [points[best], points[i]]
      }
    }
    for (let i = 0; i < lights.length; i++) {
      const light = lights[i]
      light.position.copy(points[i])
      light.intensity = 29 * lamps * (1 - THREE.MathUtils.smoothstep(eye.distanceTo(points[i]), 10, 22))
    }
  }
}
