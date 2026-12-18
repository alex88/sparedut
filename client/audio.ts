/**
 * Game audio: every sound is synthesized here (no files), encoded as WAV
 * or mixed in the shared Howler context with 3D positioning and room responses.
 */
import { Howl, Howler } from "howler"
import type { GameAudio, MotoseeEngine, P3, SoundName } from "./contracts.ts"
import { acoustics, spatialEffect } from "./audio/acoustics.ts"
import { SR, wav } from "./audio/dsp.ts"
import { renderTechno } from "./audio/techno.ts"
import { renderVillotta } from "./audio/music.ts"
import type { Samples } from "./audio/synthesis.worker.ts"
import { renderMotosee, SFX, renderSound } from "./audio/sfx.ts"

type Range = "far" | "mid" | "near"

/** Attenuation for a ~150 m map: shots are heard everywhere, footsteps up close. */
const RANGES: Record<Range, { distanceModel: "inverse" | "linear"; refDistance: number; rolloffFactor: number; maxDistance: number }> = {
  far: { distanceModel: "inverse", refDistance: 10, rolloffFactor: 0.55, maxDistance: 10000 },
  mid: { distanceModel: "inverse", refDistance: 4, rolloffFactor: 1.1, maxDistance: 10000 },
  near: { distanceModel: "linear", refDistance: 2, rolloffFactor: 1, maxDistance: 26 }
}

/**
 * The Motosee's engine, every number in one place. It carries farther than a gunshot ("far":
 * reference 10 m, roll-off 0.55): at 100 m a shot has fallen to 17% of its level, the Motosee
 * to 38%. Only the nearest `voices` engines are heard (your own always among them), and together
 * they go through one bus that gives way as more join and a compressor that keeps them from
 * swamping the shots and the steps.
 */
export const MOTOSEE_SOUND = {
  refDistance: 16,
  rolloffFactor: 0.3,
  voices: 3,
  /** Engine level and playback rate at idle and at full rev. */
  idle: { gain: 0.3, rate: 1 },
  full: { gain: 0.55, rate: 2.7 },
  /** While cutting: the engine bogs down a little under the load and the grind comes in. */
  cutting: { rate: 2.35, grind: 0.6 },
  /** Your own engine, in your hands: a little lower, as it never goes away. */
  own: 0.7,
  /** Seconds for the engine to follow a change: slower up (a rev takes a moment) than down. */
  rise: 0.1,
  fall: 0.18,
  fade: 0.06
} as const

interface Spec {
  readonly range: Range
  /** Maximum simultaneous voices. */
  readonly voices: number
  readonly gain: number
  /** Random pitch variation (±). */
  readonly jitter: number
}

const spec = (range: Range, voices: number, gain = 1, jitter = 0): Spec => ({ range, voices, gain, jitter })

const SPECS: Record<SoundName, Spec> = {
  shot_mandi: spec("far", 6, 0.9, 0.04),
  shot_cramar: spec("far", 8, 0.75, 0.04),
  shot_doplete: spec("far", 4, 1, 0.03),
  shot_cjampanili: spec("far", 3, 1, 0.02),
  shot_mulin: spec("far", 10, 0.55, 0.05),
  spin_mulin: spec("mid", 2, 0.6, 0.02),
  beam_miedi: spec("mid", 4, 0.45, 0.06),
  launch_gjaline: spec("far", 3, 0.85, 0.06),
  boom_gjaline: spec("far", 4, 0.9, 0.08),
  cluck_gjaline: spec("near", 3, 0.7, 0.08),
  shot_mitraie: spec("far", 10, 0.7, 0.04),
  turret_on: spec("mid", 2, 0.7),
  turret_hot: spec("mid", 2, 0.75),
  door_hit: spec("mid", 3, 0.9, 0.06),
  door_break: spec("far", 2, 1),
  mine_plant: spec("mid", 2, 0.7, 0.03),
  heal: spec("near", 2, 0.45, 0.04),
  launch_frico: spec("far", 3, 0.9, 0.03),
  throw: spec("mid", 3, 0.6, 0.05),
  boom: spec("far", 4, 1, 0.06),
  bounce: spec("mid", 4, 0.6, 0.08),
  reload_release: spec("near", 5, .76, .035),
  reload_pouch: spec("near", 4, .45, .05),
  reload_insert: spec("near", 5, .82, .025),
  reload_pull: spec("near", 5, .72, .03),
  reload_close: spec("near", 5, .81, .02),
  reload_eject: spec("near", 6, .56, .055),
  reload_round: spec("near", 6, .74, .04),
  reload_pump: spec("near", 4, .64, .02),
  reload_thump: spec("near", 4, .78, .04),
  switch: spec("near", 2, 0.5),
  dry: spec("near", 2, 0.6),
  melee_swing: spec("mid", 3, 0.6, 0.08),
  melee_hit: spec("mid", 3, 0.9, 0.06),
  hitmarker: spec("near", 3, 0.6),
  headshot: spec("near", 2, 0.7),
  kill: spec("near", 2, 0.7),
  death: spec("mid", 4, 0.75, 0.04),
  step: spec("near", 8, 0.35, 0.08),
  jump: spec("near", 3, 0.4, 0.05),
  land: spec("near", 3, 0.5, 0.05),
  pad: spec("mid", 3, 0.8, 0.03),
  pickup_frico: spec("mid", 2, 0.7),
  pickup_gubane: spec("mid", 2, 0.7),
  pickup_sgnape: spec("mid", 2, 0.7),
  pickup_munizions: spec("mid", 2, 0.7),
  pickup_lanciafrico: spec("mid", 2, 0.8),
  flag_taken: spec("far", 2, 0.8),
  flag_captured: spec("far", 2, 0.8),
  flag_returned: spec("far", 2, 0.8),
  bells: spec("far", 1, 0.9),
  streak: spec("near", 1, 0.7),
  ui_click: spec("near", 3, 0.5),
  ui_hover: spec("near", 2, 0.35),
  chat: spec("near", 2, 0.5),
  respawn: spec("near", 1, 0.6),
  victory: spec("near", 1, 0.8),
  defeat: spec("near", 1, 0.8)
}

const NAMES = Object.keys(SFX) as SoundName[]
const MUSIC_FADE = 1200

const toUrl = (pcm: Float32Array) => URL.createObjectURL(new Blob([wav(pcm)], { type: "audio/wav" }))
const tick = () => new Promise(r => setTimeout(r, 0))

export function createAudio(): GameAudio & { ready: Promise<void> } {
  const urls = new Map<SoundName, string[]>()
  const spatial = new Map<SoundName, Float32Array[]>()
  let field: ReturnType<typeof acoustics> | null = null
  let ambientOn = false
  const scene = () => field ??= acoustics(Howler.ctx, Howler.masterGain)
  // Howls are created on first use, so the AudioContext is born after a gesture
  let howls: Map<SoundName, Howl[]> | null = null
  let listener: [P3, number] = [[0, 0, 0], 0]
  const applyListener = () => {
    const [pos, yaw] = listener
    Howler.pos(pos[0], pos[1], pos[2])
    Howler.orientation(-Math.sin(yaw), 0, -Math.cos(yaw), 0, 1, 0)
  }
  const active = new Map<SoundName, [Howl, number][]>()
  const makeHowls = (name: SoundName) => {
    const s = SPECS[name]
    const attrs = { ...RANGES[s.range], panningModel: "HRTF" as const }
    howls!.set(name, urls.get(name)!.map(src => new Howl({ src: [src], format: ["wav"], volume: s.gain, ...attrs })))
  }
  const ensure = () => {
    if (howls) return howls
    howls = new Map()
    for (const name of urls.keys()) makeHowls(name)
    Howler.volume(master)
    applyListener()
    return howls
  }
  const prepareSound = (name: SoundName, samples?: Float32Array[]) => {
    if (samples && spatialEffect(name)) {
      spatial.set(name, samples)
      return
    }
    if (urls.has(name)) return
    urls.set(name, (samples ?? spatial.get(name) ?? renderSound(name)).map(toUrl))
    if (howls) makeHowls(name)
  }
  const howlsOf = (name: SoundName) => {
    const h = ensure()
    prepareSound(name)
    return h.get(name)
  }

  let master = 1
  let musicVol = 0.6
  let music: Howl | null = null
  let musicOn = false
  let musicLoading = false
  // Keep the first menu paint and its click handlers independent of the
  // synthesizer. A sound requested before its turn is made by howlsOf.
  let sawPcm: ReturnType<typeof renderMotosee>
  const ready = (async () => {
    let worker: Worker | undefined
    try {
      worker = new Worker(new URL("./audio/synthesis.worker.ts", import.meta.url), { type: "module" })
      const synth = worker
      sawPcm = await new Promise<ReturnType<typeof renderMotosee>>((resolve, reject) => {
        synth.onerror = synth.onmessageerror = reject
        synth.onmessage = ({ data }: MessageEvent<Samples>) => {
          if ("saw" in data) resolve(data.saw)
          else prepareSound(data.name, data.variants)
        }
        synth.postMessage(NAMES)
      })
    } catch {
      // The game can still play if module workers are unavailable.
      for (const name of NAMES) {
        if (spatial.has(name) || urls.has(name)) continue
        await tick()
        prepareSound(name, renderSound(name))
      }
      sawPcm = renderMotosee()
    } finally {
      worker?.terminate()
    }
  })()
  const musicUrl = ready.then(async () => toUrl(await renderVillotta()))

  const startMusic = () => {
    if (!musicOn) return
    if (music) {
      if (!music.playing()) music.play()
      music.fade(music.volume(), musicVol, MUSIC_FADE)
      return
    }
    if (musicLoading) return
    musicLoading = true
    void musicUrl.then(src => {
      ensure()
      music = new Howl({ src: [src], format: ["wav"], loop: true, volume: 0 })
      musicLoading = false
      startMusic()
    })
  }

  // The casot's disco: two loops (open and muffled) at the same point, one heard at a time.
  let disco: { open: Howl; muffled: Howl } | null = null
  let discoLoading = false
  let discoWant: { at: P3; open: boolean } | null = null
  const discoGain = () => musicVol * 1.4
  const applyDisco = () => {
    if (!disco) return
    for (const [h, on] of [[disco.open, discoWant?.open ?? false], [disco.muffled, !(discoWant?.open ?? true)]] as const) {
      if (!discoWant) {
        if (h.playing()) h.pause()
        continue
      }
      h.pos(discoWant.at[0], discoWant.at[1], discoWant.at[2])
      if (!h.playing()) h.play()
      const target = on ? discoGain() : 0
      if (Math.abs(h.volume() - target) > 0.01) h.fade(h.volume(), target, 400)
    }
  }
  const loadDisco = () => {
    if (disco || discoLoading) return
    discoLoading = true
    void renderTechno().then(({ open, muffled }) => {
      ensure()
      const attrs = { distanceModel: "inverse" as const, refDistance: 5, rolloffFactor: 1.3, maxDistance: 10000, panningModel: "HRTF" as const }
      const a = new Howl({ src: [toUrl(open)], format: ["wav"], loop: true, volume: 0, ...attrs })
      const m = new Howl({ src: [toUrl(muffled)], format: ["wav"], loop: true, volume: 0, ...attrs })
      // same instant in both loops: the door opening doesn't skip the beat
      a.once("play", () => m.seek(a.seek()))
      disco = { open: a, muffled: m }
      discoLoading = false
      applyDisco()
    })
  }

  // The Motosee's engines: two loops per engine (the engine and the grind), on Web Audio directly
  // so that rev and grind glide; synthesized now, turned into buffers once the context exists.
  /** One engine running: its two loops, their levels, where it is heard from, and the targets last set. */
  type Engine = {
    engine: AudioBufferSourceNode
    cut: AudioBufferSourceNode
    engineGain: GainNode
    cutGain: GainNode
    panner: PannerNode | null
    rate: number
    gain: number
    grind: number
  }
  let saw: { engine: AudioBuffer; cut: AudioBuffer; bus: GainNode; shown: number } | null = null
  const engines = new Map<string, Engine>()
  const sawBus = () => {
    if (saw) return saw
    const ctx = Howler.ctx
    const buf = (pcm: Float32Array) => {
      const b = ctx.createBuffer(1, pcm.length, SR)
      b.copyToChannel(pcm as Float32Array<ArrayBuffer>, 0)
      return b
    }
    const bus = ctx.createGain()
    const squeeze = ctx.createDynamicsCompressor()
    squeeze.threshold.value = -20
    squeeze.ratio.value = 4
    bus.connect(squeeze).connect(Howler.masterGain)
    saw = { engine: buf(sawPcm.engine), cut: buf(sawPcm.cut), bus, shown: 0 }
    return saw
  }
  /** Sets a new target only when it moves: each one glides on from wherever the last had got to. */
  const glide = (p: AudioParam, from: number, to: number, now: number) => {
    if (Math.abs(from - to) < 0.005) return from
    p.setTargetAtTime(to, now, to > from ? MOTOSEE_SOUND.rise : MOTOSEE_SOUND.fall)
    return to
  }
  const startEngine = (s: NonNullable<typeof saw>, own: boolean): Engine => {
    const ctx = Howler.ctx
    const now = ctx.currentTime
    const loop = (b: AudioBuffer) => {
      const n = ctx.createBufferSource()
      n.buffer = b
      n.loop = true
      return n
    }
    const engine = loop(s.engine)
    const cut = loop(s.cut)
    const engineGain = ctx.createGain()
    const cutGain = ctx.createGain()
    engineGain.gain.value = 0
    cutGain.gain.value = 0
    const out = ctx.createGain()
    out.gain.value = own ? MOTOSEE_SOUND.own : 1
    engine.connect(engineGain).connect(out)
    cut.connect(cutGain).connect(out)
    let panner: PannerNode | null = null
    if (own) out.connect(s.bus)
    else {
      panner = new PannerNode(ctx, { panningModel: "HRTF", distanceModel: "inverse", refDistance: MOTOSEE_SOUND.refDistance, rolloffFactor: MOTOSEE_SOUND.rolloffFactor, maxDistance: 10000 })
      out.connect(panner).connect(s.bus)
    }
    // each engine from its own point in the loop: two saws never beat in step
    engine.start(now, Math.random() * s.engine.duration)
    cut.start(now, Math.random() * s.cut.duration)
    return { engine, cut, engineGain, cutGain, panner, rate: 1, gain: 0, grind: 0 }
  }
  const stopEngine = (e: Engine) => {
    const now = Howler.ctx.currentTime
    for (const g of [e.engineGain.gain, e.cutGain.gain]) g.setTargetAtTime(0, now, MOTOSEE_SOUND.fade)
    e.engine.stop(now + MOTOSEE_SOUND.fade * 5)
    e.cut.stop(now + MOTOSEE_SOUND.fade * 5)
  }
  /** The engines heard: your own first, then the nearest to the listener. */
  const heard = (list: readonly MotoseeEngine[]) => {
    const [p] = listener
    const far = (e: MotoseeEngine) => (e.at ? (e.at[0] - p[0]) ** 2 + (e.at[1] - p[1]) ** 2 + (e.at[2] - p[2]) ** 2 : -1)
    return list.length <= MOTOSEE_SOUND.voices ? list : [...list].sort((a, b) => far(a) - far(b)).slice(0, MOTOSEE_SOUND.voices)
  }

  return {
    ready,
    motosees(list) {
      if (!list.length && !engines.size) return
      ensure()
      const ctx = Howler.ctx
      if (!ctx || ctx.state !== "running") return
      const s = sawBus()
      const now = ctx.currentTime
      const chosen = heard(list)
      for (const [id, e] of engines)
        if (!chosen.some((c) => c.id === id)) {
          stopEngine(e)
          engines.delete(id)
        }
      const { idle, full, cutting } = MOTOSEE_SOUND
      for (const c of chosen) {
        let e = engines.get(c.id)
        if (!e) {
          e = startEngine(s, c.at === null)
          engines.set(c.id, e)
        }
        const rev = Math.max(0, Math.min(1, c.rev))
        e.rate = glide(e.engine.playbackRate, e.rate, c.cutting ? cutting.rate : idle.rate + (full.rate - idle.rate) * rev, now)
        e.gain = glide(e.engineGain.gain, e.gain, idle.gain + (full.gain - idle.gain) * rev, now)
        e.grind = glide(e.cutGain.gain, e.grind, c.cutting ? cutting.grind : 0, now)
        if (e.panner && c.at) {
          e.panner.positionX.value = c.at[0]
          e.panner.positionY.value = c.at[1]
          e.panner.positionZ.value = c.at[2]
        }
      }
      // more engines, each a little lower: three saws are louder than one, not three times as loud
      const shown = engines.size ? 1 / Math.sqrt(engines.size) : 1
      if (shown !== s.shown) {
        s.bus.gain.setTargetAtTime(shown, now, 0.1)
        s.shown = shown
      }
    },

    unlock() {
      ensure()
      if (Howler.ctx && Howler.ctx.state !== "running") void Howler.ctx.resume()
      startMusic()
    },

    environment(map, enclosed, trace, reflection) {
      if (!map && !field) return
      ensure()
      if (!Howler.usingWebAudio || !Howler.ctx) return
      // Howler cannot count sources scheduled on our Web Audio bus.
      if (ambientOn !== !!map) {
        ambientOn = !!map
        Howler.autoSuspend = !ambientOn
        if (ambientOn && Howler.ctx.state === "suspended") void Howler.ctx.resume()
      }
      scene().environment(map, enclosed, trace, reflection)
    },

    play(name, opts) {
      const s = SPECS[name]
      const samples = spatial.get(name)
      const rate = (opts?.rate ?? 1) * (1 + (Math.random() * 2 - 1) * s.jitter)
      const gain = s.gain * (opts?.volume ?? 1)
      if (samples) {
        ensure()
        if (Howler.usingWebAudio && Howler.ctx) {
          scene().play(name, samples, listener[0], { at: opts?.at, floor: opts?.floor, trajectories: opts?.trajectories, gain, rate, limit: s.voices, range: RANGES[s.range] })
          return
        }
      }
      const variants = howlsOf(name)
      if (!variants) return
      // voice limit: the oldest one is silenced
      const list = (active.get(name) ?? []).filter(([h, id]) => h.playing(id))
      while (list.length >= s.voices) {
        const [h, id] = list.shift()!
        h.stop(id)
      }
      const howl = variants[Math.floor(Math.random() * variants.length)]
      const id = howl.play()
      howl.volume(gain, id)
      if (rate !== 1) howl.rate(rate, id)
      if (opts?.at) howl.pos(opts.at[0], opts.at[1], opts.at[2], id)
      list.push([howl, id])
      active.set(name, list)
    },

    setListener(pos, yaw) {
      listener = [pos, yaw]
      if (howls) applyListener()
    },

    menuMusic(on) {
      musicOn = on
      if (on) startMusic()
      else if (music) {
        const m = music
        m.fade(m.volume(), 0, MUSIC_FADE)
        m.once("fade", () => {
          if (!musicOn) m.pause()
        })
      }
    },

    setVolumes(m, mu) {
      master = Math.max(0, Math.min(1, m))
      musicVol = Math.max(0, Math.min(1, mu))
      Howler.volume(master)
      if (music && musicOn) music.volume(musicVol)
      applyDisco()
    },

    disco(at, open) {
      const same = discoWant && at && discoWant.open === open && discoWant.at === at
      if (same || (!discoWant && !at)) return
      discoWant = at ? { at, open } : null
      if (at) loadDisco()
      applyDisco()
    }
  }
}
