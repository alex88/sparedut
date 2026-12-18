import { WEAPONS, type WeaponId } from "../../shared/weapons.ts"
import type { GameAudio, SoundName } from "../contracts.ts"
import { HEN_RELOAD, PUMP, RIFLE_FEED } from "../firstperson.ts"

type Cue = [progress: number, sound: Extract<SoundName, `reload_${string}`>, rate?: number, volume?: number]
type Ammo = { mag: number; reserve: number }

/** Fractions of the poses in models/reload.ts. Start sliding sounds before
 * contact, so the latch or bolt hits its stop as the part seats. */
function sequence(id: WeaponId, ammo?: Ammo): Cue[] {
  // Other players' magazines are private. Give them one audible feed
  // during the hand movement, without guessing a full magazine.
  const rounds = ammo ? Math.min(WEAPONS[id].magazine - ammo.mag, ammo.reserve) : 1
  switch (id) {
    case "mandi": {
      const cues: Cue[] = [[.09, "reload_release", 1.14], [.33, "reload_pouch"], [.52, "reload_insert", 1.15]]
      // An empty pistol already has its slide locked back.
      if (ammo?.mag) cues.push([.76, "reload_pull", 1.21])
      cues.push([.83, "reload_close", 1.19])
      return cues
    }
    case "cramar":
      return [[.19, "reload_release"], [.386, "reload_pouch", .9], [.569, "reload_insert"], [.78, "reload_pull"], [.845, "reload_close"]]
    case "doplete": {
      const cues: Cue[] = [[.07, "reload_release", .82], [.19, "reload_eject"]]
      if (ammo?.mag === 0) cues.push([.213, "reload_eject", .91, .78])
      cues.push([.36, "reload_pouch"], [.65, "reload_round", .8])
      if (rounds === 2) cues.push([.672, "reload_round", .88])
      cues.push([.85, "reload_close", .68])
      return cues
    }
    case "cjampanili": {
      const cues: Cue[] = [[.096, "reload_pull", .72], [.23, "reload_pouch"]]
      for (let i = 0; i < rounds; i++) {
        const press = RIFLE_FEED.start + RIFLE_FEED.duration * (i + .6) / rounds
        cues.push([press, "reload_round", 1 + .02 * i])
      }
      cues.push([.813, "reload_pull", .85], [.91, "reload_close", .92])
      return cues
    }
    case "mulin":
      return [[.211, "reload_release", .67], [.39, "reload_pouch", .7], [.525, "reload_eject", .62, .55],
        [.692, "reload_insert", .7], [.767, "reload_close", .61, .8]]
    case "miedi":
      return Array.from({ length: PUMP.count }, (_, i) =>
        [PUMP.start + PUMP.duration * i / PUMP.count, "reload_pump", .95 + .05 * i])
    case "lanciafrico":
      return [[.13, "reload_pouch", .8], [.514, "reload_insert", .54, .7], [.74, "reload_thump"]]
    case "gjalinis":
      // The first-person view supplies a cluck for each hen that drops in.
      return [[HEN_RELOAD.lidOpen[0], "reload_release", .86], [HEN_RELOAD.lidClose[1], "reload_thump", 1.28]]
    default: return []
  }
}

/** Driven by the same progress as the hands. Pausing freezes the next
 * cue, and dropping this callback on a switch or death cancels the rest. */
export function reloadSounds(id: WeaponId, audio: Pick<GameAudio, "play">, ammo?: Ammo) {
  const cues = sequence(id, ammo)
  let next = 0
  return (progress: number, source?: { x: number; y: number; z: number }) => {
    while (next < cues.length && cues[next][0] <= progress) {
      const [at, sound, rate = 1, volume = 1] = cues[next++]
      // Don't replay a backlog of missed sounds after a suspended tab.
      if ((progress - at) * WEAPONS[id].reloadTicks > 7) continue
      if (source) audio.play(sound, { at: [source.x, source.y + 1.1, source.z], rate, volume: volume * .66 })
      else audio.play(sound, { rate, volume })
    }
  }
}
