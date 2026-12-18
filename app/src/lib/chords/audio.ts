// The guitar the chord notebook plays.
//
// It plays one recording per pitch when the recordings are there (chords/samples/, made
// by scripts/render-guitar-samples.py and kept out of the repository), and a synthesized
// plucked string otherwise. Each string holds one note at a time: a new note on a string
// cuts the one before it, as on a real guitar.

import { OPEN, type Frets } from './theory'

const BASE = '/chords/samples/'

export type SoundKind = 'samples' | 'synth'

interface Voice { src: AudioBufferSourceNode; gain: GainNode; string: number; at: number; cut: boolean }
interface Take { buffer: AudioBuffer; offset: number }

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

export class Guitar {
  private ctx: AudioContext | null = null
  private out: GainNode | null = null
  private takes = new Map<number, Take>()
  private synth = new Map<number, Take>()
  private voices: Voice[] = []
  private loading: Promise<SoundKind> | null = null
  kind: SoundKind = 'synth'
  instrument = ''

  /** Start the audio (call from a click or key press) and load the recordings once. */
  ready(): Promise<SoundKind> {
    if (!this.ctx) {
      this.ctx = new AudioContext()
      this.out = this.ctx.createGain()
      this.out.gain.value = 0.7
      const limiter = this.ctx.createDynamicsCompressor()
      limiter.threshold.value = -8; limiter.ratio.value = 6; limiter.attack.value = 0.003; limiter.release.value = 0.2
      this.out.connect(limiter).connect(this.ctx.destination)
    }
    void this.ctx.resume()
    return (this.loading ??= this.load())
  }

  private async load(): Promise<SoundKind> {
    const ctx = this.ctx as AudioContext
    try {
      const res = await fetch(`${BASE}manifest.json`)
      if (!res.ok) throw new Error('no recordings')
      const manifest = await res.json() as { instrument: string; low: number; high: number; ext: string }
      const notes = Array.from({ length: manifest.high - manifest.low + 1 }, (_, i) => manifest.low + i)
      await Promise.all(notes.map(async (note) => {
        try {
          const file = await fetch(`${BASE}${note}.${manifest.ext}`)
          if (!file.ok) return
          const buffer = await ctx.decodeAudioData(await file.arrayBuffer())
          this.takes.set(note, { buffer, offset: onset(buffer) })
        } catch { /* this note falls back to the synthesized string */ }
      }))
      if (this.takes.size) { this.kind = 'samples'; this.instrument = manifest.instrument }
    } catch { /* no recordings here: synthesized strings */ }
    return this.kind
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
    const { buffer, offset } = this.take(OPEN[string] + fret)
    this.cut(string, time)
    const src = this.ctx.createBufferSource(), gain = this.ctx.createGain()
    src.buffer = buffer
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
