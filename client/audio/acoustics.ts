import type { MapDef } from "../../shared/map.ts"
import type { P3, SoundName } from "../contracts.ts"
import { ambience, footfall, roomImpulse } from "./location-sounds.ts"
import { emitters, propagation, type Footing } from "./soundscape.ts"
import { SR } from "./dsp.ts"

const report = (name: SoundName) => name.startsWith("shot_") || name.startsWith("boom") || name.startsWith("launch_")

export function spatialEffect(name: SoundName) {
  return (
    report(name) ||
    name.startsWith("door_") ||
    name.startsWith("melee_") ||
    name === "reload" ||
    name === "step" ||
    name === "land" ||
    name === "jump" ||
    name === "bounce" ||
    name === "throw"
  )
}

interface Cue {
  at?: P3
  floor?: Footing
  gain: number
  rate: number
  limit: number
  range: Pick<PannerOptions, "distanceModel" | "refDistance" | "rolloffFactor" | "maxDistance">
}

export function acoustics(ctx: BaseAudioContext, output: AudioNode) {
  const buffers = new Map<string, AudioBuffer>()
  const voices = new Map<SoundName, Set<AudioBufferSourceNode>>()
  const shots = ctx.createGain()
  const room = ctx.createConvolver()
  const send = ctx.createGain()
  const air = ctx.createGain()
  const outdoor = ctx.createBiquadFilter()
  outdoor.type = "lowpass"
  outdoor.frequency.value = 14000
  outdoor.Q.value = -0.5
  outdoor.connect(air).connect(output)
  shots.connect(output)
  shots.connect(send).connect(room).connect(output)
  send.gain.value = 0.025
  const impulse = ctx.createBuffer(2, Math.ceil(ctx.sampleRate * 1.74), ctx.sampleRate)
  for (let i = 0; i < 2; i++) impulse.getChannelData(i).set(roomImpulse(ctx.sampleRate, i))
  room.normalize = false
  room.buffer = impulse

  // Two staggered, dark returns soften distant reports without doubling
  // the sharp transient. The room send is independent of these open-air echoes.
  const echoes = ctx.createBiquadFilter()
  echoes.type = "lowpass"
  echoes.frequency.value = 1360
  for (const [seconds, level] of [
    [0.102, 0.7],
    [0.224, 0.39]
  ]) {
    const delay = ctx.createDelay()
    const gain = ctx.createGain()
    gain.gain.value = level
    delay.delayTime.value = seconds
    echoes.connect(delay).connect(gain).connect(output)
  }

  function sample(key: string, render: () => Float32Array) {
    let found = buffers.get(key)
    if (!found) {
      const pcm = render()
      found = ctx.createBuffer(1, pcm.length, SR)
      found.getChannelData(0).set(pcm)
      buffers.set(key, found)
    }
    return found
  }

  function position(at: P3, range: Cue["range"], hrtf: boolean) {
    const p = ctx.createPanner()
    Object.assign(p, range)
    p.panningModel = hrtf ? "HRTF" : "equalpower"
    p.positionX.value = at[0]
    p.positionY.value = at[1]
    p.positionZ.value = at[2]
    return p
  }

  let map: MapDef | null = null
  let loops: AudioBufferSourceNode[] = []
  let currentRoom = -1
  let step = 0

  function environment(next: MapDef | null, enclosed: number) {
    const now = ctx.currentTime
    if (map !== next) {
      for (const s of loops) s.stop(now + 0.12)
      loops = []
      map = next
      if (map) {
        air.gain.cancelScheduledValues(now)
        air.gain.setValueAtTime(0, now)
        for (const { kind, at, radius, gain } of emitters(map)) {
          const s = ctx.createBufferSource()
          s.buffer = sample(kind, () => ambience(kind))
          s.loop = true
          const level = ctx.createGain()
          level.gain.value = gain
          const p = position(at, { distanceModel: "inverse", refDistance: radius * 0.46, rolloffFactor: 1.55 }, false)
          s.connect(level)
            .connect(p)
            .connect(kind === "stove" || kind === "drips" ? air : outdoor)
          s.start(now, Math.random() * s.buffer.duration)
          loops.push(s)
        }
      } else {
        for (const pool of voices.values()) {
          for (const source of pool) source.stop()
          pool.clear()
        }
      }
      currentRoom = -1
    }
    if (Math.abs(currentRoom - enclosed) < 0.025) return
    currentRoom = enclosed
    air.gain.setTargetAtTime(map ? 1 : 0, now, map ? 0.27 : 0.022)
    send.gain.setTargetAtTime(0.025 + enclosed * 0.64, now, 0.095)
    outdoor.frequency.setTargetAtTime(14500 * Math.pow(0.053, enclosed), now, 0.115)
  }

  function play(name: SoundName, samples: Float32Array[], listener: P3, cue: Cue) {
    const { at, floor = "stone", rate, gain, limit, range } = cue
    const distance = at ? Math.hypot(at[0] - listener[0], at[1] - listener[1], at[2] - listener[2]) : 0
    if (range.distanceModel === "linear" && distance >= (range.maxDistance ?? Infinity)) return
    const loud = report(name)
    const travel = propagation(distance)
    const source = ctx.createBufferSource()
    const variant = Math.floor(Math.random() * samples.length)
    if (name === "step") {
      const i = step++ % 5
      source.buffer = sample(floor + i, () => footfall(floor, i))
    } else {
      source.buffer = sample(name + variant, () => samples[variant])
    }
    source.playbackRate.value = rate
    const level = ctx.createGain()
    level.gain.value = gain
    if (loud && at) {
      const filter = ctx.createBiquadFilter()
      filter.frequency.value = Math.min(ctx.sampleRate * 0.45, travel.cutoff)
      filter.Q.value = -0.6
      source.connect(filter).connect(level)
    } else source.connect(level)
    const heard = at ? level.connect(position(at, range, true)) : level
    heard.connect(shots)
    if (loud) {
      const tail = ctx.createGain()
      tail.gain.value = travel.echo
      heard.connect(tail).connect(echoes)
    }
    const pool = voices.get(name) ?? new Set<AudioBufferSourceNode>()
    voices.set(name, pool)
    if (pool.size >= limit) {
      const oldest = pool.values().next().value!
      oldest.stop()
      pool.delete(oldest)
    }
    pool.add(source)
    source.onended = () => {
      pool.delete(source)
    }
    source.start(ctx.currentTime + (loud ? travel.delay : 0))
  }

  return { environment, play }
}
