// The guitar the chord notebook plays.
//
// It plays one recording per pitch from a sound set in chords/samples/, made by
// scripts/render-guitar-samples.py. The sets listed in samples/index.json are published
// with the site; the ones in samples/local/ exist only on my computer, because they are
// someone's recordings that I have no permission to share. With no set, or
// when "synth" is chosen, it plays a synthesized plucked string. Each string holds one note at a time: a new note on a string
// cuts the one before it, as on a real guitar.

import { OPEN, type Frets } from './theory'

const BASE = '/chords/samples/'

/** A set of recordings, or the built-in string. */
export interface SoundSet {
  id: string; name: string; low?: number; high?: number; ext?: string; base?: string
  /** Cents each recording is off true pitch, by MIDI note. Corrected as the note plays. */
  tune?: Record<string, number>
}
export const SYNTH: SoundSet = { id: 'synth', name: 'Synthesized string' }

interface Voice { src: AudioBufferSourceNode; gain: GainNode; string: number; at: number; cut: boolean }
interface Take { buffer: AudioBuffer; offset: number; rate?: number }

/** Where the note really starts, so a strum stays tight whatever the encoder padded. */
function onset(buffer: AudioBuffer): number {
  const d = buffer.getChannelData(0), n = Math.min(d.length, buffer.sampleRate)
  let peak = 0
  for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(d[i]))
  for (let i = 0; i < n; i++) if (Math.abs(d[i]) > 0.02 * peak) return Math.max(0, i / buffer.sampleRate - 0.002)
  return 0
}

/** Karplus-Strong: a burst of noise going round a delay line as long as one period, losing its highs each lap. */
function plucked(ctx: AudioContext, note: number): AudioBuffer {
  const sr = ctx.sampleRate, period = Math.max(2, Math.round(sr / (440 * 2 ** ((note - 69) / 12))))
  const buffer = ctx.createBuffer(1, sr * 4, sr), d = buffer.getChannelData(0)
  let last = 0
  for (let i = 0; i < period; i++) { const r = Math.random() * 2 - 1; d[i] = last = 0.6 * r + 0.4 * last }
  for (let i = period; i < d.length; i++) d[i] = 0.4985 * (d[i - period] + d[i - period + 1])
  const fade = sr * 0.2
  for (let i = 0; i < fade; i++) d[d.length - 1 - i] *= i / fade
  return buffer
}

/** A room to play in: 2.4 seconds of noise dying away, duller as it goes, different in each ear. */
function room(ctx: AudioContext): AudioBuffer {
  const sr = ctx.sampleRate, length = Math.round(sr * 2.4), wait = Math.round(sr * 0.012)
  const impulse = ctx.createBuffer(2, length, sr)
  for (let c = 0; c < 2; c++) {
    const d = impulse.getChannelData(c)
    let low = 0, energy = 0
    for (let i = wait; i < length; i++) {
      const t = (i - wait) / sr
      low += (Math.random() * 2 - 1 - low) * (0.55 - 0.4 * Math.min(1, t / 1.5))   // the highs die first
      d[i] = low * Math.exp(-t / 0.36) * Math.min(1, t / 0.004)
      energy += d[i] * d[i]
    }
    const scale = 1 / Math.sqrt(energy)
    for (let i = 0; i < length; i++) d[i] *= scale
  }
  return impulse
}

export class Guitar {
  private ctx: AudioContext | null = null
  private out: GainNode | null = null
  private wet: GainNode | null = null
  private reverb = 0.3
  private loaded = new Map<string, Promise<Map<number, Take>>>()
  private takes = new Map<number, Take>()
  private synth = new Map<number, Take>()
  private voices: Voice[] = []
  private listing: Promise<SoundSet[]> | null = null
  /** The sets found on this server: published ones, then local ones, then the synthesized string. The first is the default. */
  sets: SoundSet[] = [SYNTH]
  current: SoundSet = SYNTH

  /** Start the audio. Call from a click or key press. */
  private start(): AudioContext {
    if (!this.ctx) {
      this.ctx = new AudioContext()
      this.out = this.ctx.createGain()
      this.out.gain.value = 0.7
      const limiter = this.ctx.createDynamicsCompressor()
      limiter.threshold.value = -8; limiter.ratio.value = 6; limiter.attack.value = 0.003; limiter.release.value = 0.2
      this.out.connect(limiter).connect(this.ctx.destination)
      // The reverb sits after the strings, so it rings on when a chord changes and cuts them.
      const hall = this.ctx.createConvolver()
      hall.buffer = room(this.ctx)
      this.wet = this.ctx.createGain()
      this.wet.gain.value = this.reverb
      // Only the reverb is darkened: a low-pass takes the highs off the tail and leaves the strings bright.
      const dark = this.ctx.createBiquadFilter()
      dark.type = 'lowpass'; dark.frequency.value = 2800; dark.Q.value = 0.5
      this.out.connect(hall).connect(dark).connect(this.wet).connect(limiter)
    }
    void this.ctx.resume()
    return this.ctx
  }

  /** Which sets this server has. */
  list(): Promise<SoundSet[]> {
    return (this.listing ??= (async () => {
      const read = async (base: string): Promise<SoundSet[]> => {
        try {
          const res = await fetch(`${base}index.json`)
          if (!res.ok) return []
          return (await res.json() as SoundSet[]).map((set) => ({ ...set, base: `${base}${set.id}/` }))
        } catch { return [] }
      }
      this.sets = [...await read(BASE), ...await read(`${BASE}local/`), SYNTH]
      return this.sets
    })())
  }

  /** Start the audio and switch to a set (the first one found when none is named), loading its recordings once. */
  async use(id?: string | null): Promise<SoundSet> {
    const ctx = this.start()
    const sets = await this.list()
    const set = sets.find((s) => s.id === id) ?? sets[0]
    if (!set.base) { this.takes = new Map(); return (this.current = set) }
    let loading = this.loaded.get(set.id)
    if (!loading) {
      loading = (async () => {
        const takes = new Map<number, Take>()
        const notes = Array.from({ length: (set.high ?? 0) - (set.low ?? 0) + 1 }, (_, i) => (set.low ?? 0) + i)
        await Promise.all(notes.map(async (note) => {
          try {
            const file = await fetch(`${set.base}${note}.${set.ext}`)
            if (!file.ok) return
            const buffer = await ctx.decodeAudioData(await file.arrayBuffer())
            takes.set(note, { buffer, offset: onset(buffer), rate: 2 ** (-(set.tune?.[note] ?? 0) / 1200) })
          } catch { /* this note falls back to the synthesized string */ }
        }))
        return takes
      })()
      this.loaded.set(set.id, loading)
    }
    const takes = await loading
    if (!takes.size) return this.use('synth')
    this.takes = takes
    return (this.current = set)
  }

  /** How much reverb, from 0 (none) to 1. */
  setReverb(amount: number) {
    this.reverb = amount
    if (this.wet && this.ctx) this.wet.gain.setTargetAtTime(amount, this.ctx.currentTime, 0.03)
  }

  now(): number { return this.ctx ? this.ctx.currentTime : 0 }

  private take(note: number): Take {
    const recorded = this.takes.get(note)
    if (recorded) return recorded
    let made = this.synth.get(note)
    if (!made) { made = { buffer: plucked(this.ctx as AudioContext, note), offset: 0 }; this.synth.set(note, made) }
    return made
  }

  /** Stop whatever a string is sounding at `time`. */
  private cut(string: number, time: number) {
    for (const v of this.voices) {
      if (v.string !== string || v.cut || v.at >= time) continue
      v.cut = true
      v.gain.gain.setTargetAtTime(0, time, 0.012)
      v.src.stop(time + 0.15)
    }
  }

  pluck(string: number, fret: number, time: number, level = 1) {
    if (!this.ctx || !this.out || fret < 0) return
    const { buffer, offset, rate } = this.take(OPEN[string] + fret)
    this.cut(string, time)
    const src = this.ctx.createBufferSource(), gain = this.ctx.createGain()
    src.buffer = buffer
    if (rate) src.playbackRate.value = rate
    gain.gain.value = level
    src.connect(gain).connect(this.out)
    src.start(Math.max(time, this.ctx.currentTime), offset)
    const voice: Voice = { src, gain, string, at: time, cut: false }
    this.voices.push(voice)
    src.onended = () => { gain.disconnect(); this.voices = this.voices.filter((v) => v !== voice) }
  }

  /** Strum a fingering: the strings one after another, low to high unless `up`. `top` keeps only the highest strings. */
  strum(frets: Frets, time: number, { up = false, level = 1, spread = 0.016, top = 6 } = {}) {
    let strings = frets.map((f, s) => (f < 0 ? -1 : s)).filter((s) => s >= 0)
    strings = strings.slice(-top)
    if (up) strings.reverse()
    strings.forEach((s, i) => this.pluck(s, frets[s], time + i * spread, level * (up ? 0.8 : 1)))
  }

  /** Damp all six strings at `time`. */
  mute(time: number) { for (let s = 0; s < 6; s++) this.cut(s, time) }

  /** Silence everything now, including notes scheduled for later. */
  stopAll() {
    if (!this.ctx) return
    const now = this.ctx.currentTime
    for (const v of this.voices) {
      v.gain.gain.cancelScheduledValues(now)
      v.gain.gain.setTargetAtTime(0, now, 0.02)
      v.src.stop(v.at > now ? 0 : now + 0.15)
    }
    this.voices = []
  }
}
