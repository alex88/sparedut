/** Omission keeps the map designer's lighting, including legacy rooms. */
export const TIMES = ["sunrise", "noon", "sunset", "night"] as const
export type TimeOfDay = typeof TIMES[number]

export function daylightProgress(tick: number, ends: number, minutes: number) {
  return minutes > 0 ? Math.max(0, Math.min(1, 1 - (ends - tick) / (minutes * 3600))) : 0
}
