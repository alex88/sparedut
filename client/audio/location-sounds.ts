/** Procedural location sounds. All samples except the room impulse are at SR. */
import { buffer, click, mode, normalize, rng, SR, voice } from "./dsp.ts"
import type { Ambience, Footing } from "./soundscape.ts"

/** Heel, sole and debris. Variation changes each point of contact independently. */
export function footfall(floor: Footing, variant: number) {
  const b = buffer(0.4)
  const r = rng(5047 + variant * 409)
  const noise = (at: number, amp: number, lp: number, d: number, hp = 72) =>
    voice(b, { at, dur: d * 5, wave: "noise", hp, lp, amp, a: 0.001, d, rnd: r })
  const sole = 0.047 + r() * 0.035
  const hard = floor === "stone" || floor === "metal" || floor === "wood"
  noise(0, 0.8, hard ? 1250 : 510, 0.023)
  mode(b, 0, 85 + r() * 31, 0.27, 0.021)
  noise(sole, 0.5, hard ? 2000 : 840, 0.026)
  switch (floor) {
    case "stone":
      mode(b, 0.002, 434 + r() * 145, 0.29, 0.012)
      mode(b, sole, 1870 + r() * 220, 0.09, 0.009)
      noise(sole + 0.012, 0.27, 5500, 0.023, 2300)
      break
    case "wood":
      for (const [f, amp] of [
        [152, 0.45],
        [302, 0.17],
        [916, 0.11]
      ])
        mode(b, 0.003, f * (0.89 + 0.23 * r()), amp, 0.058)
      noise(sole, 0.31, 3200, 0.025, 740)
      break
    case "metal":
      for (const f of [238, 491, 871, 1489, 3241]) mode(b, 0.003, f * (0.98 + 0.04 * r()), 0.16, 0.061 + r() * 0.053)
      click(b, sole, 0.5, 4100, r)
      break
    case "snow":
    case "gravel":
    case "grass": {
      const grit = floor === "gravel"
      const snow = floor === "snow"
      noise(0.012, 0.62, snow ? 3400 : 5100, 0.064, 540)
      for (let i = 0; i < (grit ? 18 : 35); i++) {
        const at = 0.009 + r() * 0.145
        if (grit) mode(b, at, 730 + r() * 3600, 0.08 + r() * 0.15, 0.003 + r() * 0.007)
        else noise(at, 0.1 + r() * 0.17, snow ? 2200 : 6500, 0.003 + r() * 0.008, snow ? 350 : 1700)
      }
      break
    }
    case "mud":
    case "water": {
      const wet = floor === "water"
      noise(0.006, 0.9, wet ? 6800 : 1300, 0.059, 160)
      for (let i = 0; i < (wet ? 22 : 6); i++) {
        const f = (wet ? 680 : 190) * (1 + 3 * r())
        voice(b, { at: 0.035 + r() * 0.15, dur: 0.085, f: (t) => f * (1 + 6 * t), amp: 0.12, a: 0.001, d: 0.009 })
      }
      noise(0.12, 0.48, wet ? 3800 : 780, 0.055)
      break
    }
  }
  return normalize(b, 0.64)
}

/** A decorrelated pair of room responses. Early wall returns are followed
 * by an increasingly diffuse, high-frequency damped tail. */
export function roomImpulse(rate: number, channel: number) {
  const out = new Float32Array(Math.ceil(1.74 * rate))
  const random = rng(1928 + 581 * channel)
  for (const ms of [11, 18, 26, 34, 48, 57, 79]) {
    const sample = Math.floor((ms + random() * 3) * rate * 0.001)
    out[sample] = (random() > 0.5 ? 1 : -1) * 0.39 * Math.exp(-ms * 0.021)
  }
  let lp = 0
  for (let i = Math.floor(0.027 * rate); i < out.length; i++) {
    const t = i / rate
    lp += (0.13 + 0.54 * Math.exp(-6 * t)) * (random() * 2 - 1 - lp)
    out[i] += 0.046 * Math.sqrt(32000 / rate) * lp * Math.exp(-4.3 * t) * Math.min(1, (t - 0.026) * 35)
  }
  return out
}

/** Independent, seamless loops. The crossfade folds a little extra time
 * back into the start of the buffer so the repeating boundary is inaudible. */
export function ambience(kind: Ambience) {
  const r = rng(7931 + kind.charCodeAt(1) * 23)
  const fade = Math.floor(0.28 * SR)
  const n = Math.round((5.1 + r() * 1.7) * SR)
  const b = new Float32Array(n + fade)
  const duration = b.length / SR
  let slow = 0,
    middle = 0,
    air = 0
  for (let i = 0; i < b.length; i++) {
    const t = i / SR
    const noise = r() * 2 - 1
    slow += (noise - slow) * 0.012
    middle += (noise - middle) * 0.081
    air += (noise - air) * 0.38
    const wash = 0.68 + 0.21 * Math.sin(t * 2.9) + 0.11 * Math.sin(t * 6.2)
    if (kind === "wind") b[i] = wash * (slow + 0.095 * middle)
    if (kind === "waves") b[i] = (0.1 + wash ** 3) * (middle * 0.54 + air * 0.095 + slow)
    if (kind === "fountain") b[i] = (air - middle + 0.14 * noise) * 0.24 * wash
    if (kind === "stove") b[i] = slow * 0.36 * wash
    if (kind === "insects") b[i] = 0.006 * air
  }
  if (kind === "insects") {
    for (let at = 0.13; at < duration; at += 0.54 + r() * 0.94) {
      const f = 3350 + 900 * r()
      for (let j = 0; j < 5; j++) voice(b, { at: at + j * 0.046, f: (t) => f * (1 + t * 1.63), dur: 0.031, amp: 0.048, a: 0.008, d: 0.012 })
    }
  } else if (kind === "stove") {
    for (let i = 0; i < 78; i++) click(b, r() * duration, 0.05 + 0.24 * r(), 1000 + r() * 4800, r)
  } else if (kind === "fountain" || kind === "drips") {
    for (let i = 0; i < (kind === "drips" ? 9 : 180); i++) {
      const f = 450 + 2100 * r()
      const at = r() * duration
      voice(b, { at, f: (t) => f * (1 + 5 * t), dur: 0.11, a: 0.001, d: 0.012, amp: 0.04 + 0.13 * r() })
      if (kind === "drips") mode(b, at + 0.013, f * 0.68, 0.03, 0.17)
    }
  }
  for (let i = 0; i < fade; i++) b[i] = b[i + n] * (1 - i / fade) + (b[i] * i) / fade
  // Cut on a quiet crossing so even a short stove crackle is clear of the seam.
  let start = 1
  for (let i = 2; i < SR / 10; i++) if (Math.abs(b[i]) + Math.abs(b[i - 1]) < Math.abs(b[start]) + Math.abs(b[start - 1])) start = i
  b.copyWithin(n, 0, start)
  return normalize(b.slice(start, n + start), 0.59)
}

/** The short positive/negative pressure pulse of a passing round, followed
 * by an airy wake. No sustained high-frequency tone after an explosion. */
export function bulletCrack() {
  const b = buffer(.115)
  const pulse = Math.round(SR * .00068)
  for (let i = 0; i < pulse; i++) b[i] = 1 - 2 * i / (pulse - 1)
  voice(b, { dur: .105, wave: "noise", hp: 780, lp: 8200, amp: .72, a: .0005, d: .012, rnd: rng(743) })
  mode(b, .002, 1370, .28, .006)
  return normalize(b, .76)
}
