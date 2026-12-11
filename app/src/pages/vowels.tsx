// Vowel knobs: a synthetic voice with glass controls.
//
// The sound is made in public/vowels/voice-worklet.js on the audio thread. This page
// owns the knobs, tells the worklet about them, and draws three views of a short clip
// that lib/dsp.js synthesizes with the same equations. Behind the vowel chart it also
// draws a scrolling log-mel spectrogram of the sound that is actually playing.

import { useCallback, useEffect, useRef, useState } from 'react'

import { GlassButton } from '@/components/liquid-glass'
import { RangeSlider } from '@/components/liquid-glass/controls/RangeSlider'
import DSP from '@/lib/dsp'
import { T, useText } from '@/site/content'
import { Layout, mount } from '@/site/Layout'
import { themeColor } from '@/site/theme'

import content from '../../../content/vowels.json'

const DOC = 'content/vowels.json'
const UPPER = [2500, 3500]            // F3 and F4 stay fixed
const CLIP = 8000, FFT = 4096         // half a second at 16 kHz to analyze
const LIMITS = { f1: [200, 1000], f2: [600, 3000] }
const REF: Record<string, [number, number]> = {
  i: [270, 2290], ɪ: [390, 1990], ɛ: [530, 1840], æ: [660, 1720], ɑ: [730, 1090],
  ɔ: [570, 840], ʊ: [440, 1020], u: [300, 870], ʌ: [640, 1190], ɝ: [490, 1350],
}
// Filled in from the site theme when the page starts (see readTheme below).
const C = { ink: '#F1F6FF', muted: '#c9b8e6', accent: '#FF8FA3', rule: '#45297D', sky: '#8FB8FF' }
function readTheme() {
  for (const name of Object.keys(C) as (keyof typeof C)[]) C[name] = themeColor(name) || C[name]
}
const PAD = { l: 46, r: 12, t: 10, b: 34 }

type Knobs = { f1: number; f2: number; pitch: number }

// ---------- drawing ----------

function fit(canvas: HTMLCanvasElement) {
  const dpr = window.devicePixelRatio || 1, w = canvas.clientWidth, h = canvas.clientHeight
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr)
  }
  const g = canvas.getContext('2d') as CanvasRenderingContext2D
  g.setTransform(dpr, 0, 0, dpr, 0, 0)
  g.clearRect(0, 0, w, h)
  g.font = "12px -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif"
  return { g, w, h }
}

// The chart's axes are logarithmic and reversed, as phoneticians draw them:
// F2 falls left to right, F1 grows downward.
function chartScale(w: number, h: number) {
  const lx = Math.log(LIMITS.f2[1] / LIMITS.f2[0]), ly = Math.log(LIMITS.f1[1] / LIMITS.f1[0])
  const pw = w - PAD.l - PAD.r, ph = h - PAD.t - PAD.b
  return {
    x: (f2: number) => PAD.l + pw * Math.log(LIMITS.f2[1] / f2) / lx,
    y: (f1: number) => PAD.t + ph * Math.log(f1 / LIMITS.f1[0]) / ly,
    f2: (x: number) => LIMITS.f2[1] / Math.exp((x - PAD.l) / pw * lx),
    f1: (y: number) => LIMITS.f1[0] * Math.exp((y - PAD.t) / ph * ly),
  }
}

function drawChart(canvas: HTMLCanvasElement, k: Knobs, heard: number[]) {
  const { g, w, h } = fit(canvas), s = chartScale(w, h)
  g.strokeStyle = C.rule; g.fillStyle = C.muted; g.lineWidth = 1
  g.textAlign = 'center'; g.textBaseline = 'top'
  for (const f of [600, 800, 1000, 1500, 2000, 3000]) {
    const x = s.x(f)
    g.beginPath(); g.moveTo(x, PAD.t); g.lineTo(x, h - PAD.b); g.stroke()
    g.fillText(String(f), x, h - PAD.b + 4)
  }
  g.fillText('F2 (Hz): tongue front ↔ back', PAD.l + (w - PAD.l - PAD.r) / 2, h - 15)
  g.textAlign = 'right'; g.textBaseline = 'middle'
  for (const f of [200, 300, 400, 600, 800, 1000]) {
    const y = s.y(f)
    g.beginPath(); g.moveTo(PAD.l, y); g.lineTo(w - PAD.r, y); g.stroke()
    g.fillText(String(f), PAD.l - 6, y)
  }
  g.save(); g.translate(11, PAD.t + (h - PAD.t - PAD.b) / 2); g.rotate(-Math.PI / 2)
  g.textAlign = 'center'; g.fillText('F1 (Hz): mouth open ↔ closed', 0, 0); g.restore()

  g.font = "22px -apple-system, 'Segoe UI', 'Charis SIL', 'Doulos SIL', sans-serif"
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = C.sky; g.globalAlpha = 0.6
  for (const [symbol, [f1, f2]] of Object.entries(REF)) g.fillText(symbol, s.x(f2), s.y(f1))
  g.globalAlpha = 1

  if (isFinite(heard[0]) && isFinite(heard[1])) {
    g.strokeStyle = C.ink; g.lineWidth = 2
    g.beginPath(); g.arc(s.x(heard[1]), s.y(heard[0]), 11, 0, 2 * Math.PI); g.stroke()
  }
  g.fillStyle = C.accent
  g.beginPath(); g.arc(s.x(k.f2), s.y(k.f1), 6, 0, 2 * Math.PI); g.fill()
}

function drawWave(canvas: HTMLCanvasElement, x: Float64Array) {
  const { g, w, h } = fit(canvas), n = DSP.RATE * 40 / 1000, start = CLIP / 2, mid = h / 2
  g.strokeStyle = C.rule; g.lineWidth = 1
  g.beginPath(); g.moveTo(0, mid); g.lineTo(w, mid); g.stroke()
  g.strokeStyle = C.accent; g.lineWidth = 1.5; g.lineJoin = 'round'
  g.beginPath()
  for (let i = 0; i < n; i++) {
    const px = i / (n - 1) * w, py = mid - x[start + i] / 0.55 * (mid - 4)
    if (i) g.lineTo(px, py); else g.moveTo(px, py)
  }
  g.stroke()
}

function drawSpectrum(canvas: HTMLCanvasElement, x: Float64Array, formants: number[]) {
  const { g, w, h } = fit(canvas), top = 5, bottom = -70, maxHz = 4000, base = h - 18
  const px = (hz: number) => hz / maxHz * w
  const py = (db: number) => (top - Math.max(db, bottom)) / (top - bottom) * base
  const mag: Float64Array = DSP.fftMagnitude(x, (CLIP - FFT) / 2, FFT), bins = Math.round(maxHz / DSP.RATE * FFT)

  g.fillStyle = C.muted; g.strokeStyle = C.rule; g.lineWidth = 1; g.textBaseline = 'top'
  for (const hz of [0, 1000, 2000, 3000, 4000]) {
    g.textAlign = hz === 0 ? 'left' : hz === maxHz ? 'right' : 'center'
    g.fillText(hz === 0 ? '0 Hz' : String(hz), px(hz), base + 4)
  }
  g.beginPath(); g.moveTo(0, base); g.lineTo(w, base); g.stroke()

  g.setLineDash([3, 4]); g.strokeStyle = C.accent; g.globalAlpha = 0.5
  for (const hz of formants) { g.beginPath(); g.moveTo(px(hz), 0); g.lineTo(px(hz), base); g.stroke() }
  g.setLineDash([]); g.globalAlpha = 1

  let peak = 0
  for (let i = 3; i <= bins; i++) peak = Math.max(peak, mag[i])
  g.strokeStyle = C.muted; g.lineWidth = 1; g.beginPath()
  for (let i = 0; i <= bins; i++) {
    const y = py(20 * Math.log10(mag[i] / peak + 1e-9))
    if (i) g.lineTo(px(i * DSP.RATE / FFT), y); else g.moveTo(0, y)
  }
  g.stroke()

  // What the harmonics should trace out: the source's tilt times every resonator.
  const envelope: number[] = []
  let envelopePeak = 0
  for (let i = 0; i <= 400; i++) {
    const hz = Math.max(i / 400 * maxHz, 55)
    let v: number = DSP.sourceResponse(hz, DSP.RATE)
    for (const f of formants) v *= DSP.resonatorResponse(hz, f, DSP.bandwidth(f), DSP.RATE)
    envelope.push(v); envelopePeak = Math.max(envelopePeak, v)
  }
  g.strokeStyle = C.accent; g.lineWidth = 2.5; g.beginPath()
  envelope.forEach((v, i) => {
    const ex = i / 400 * w, ey = py(20 * Math.log10(v / envelopePeak))
    if (i) g.lineTo(ex, ey); else g.moveTo(ex, ey)
  })
  g.stroke()
}

// ---------- the live spectrogram behind the chart ----------

const MEL_BANDS = 64, MEL_LO = 50, MEL_HI = 8000, MEL_COLS = 300
const mel = (hz: number) => 2595 * Math.log10(1 + hz / 700)
const melToHz = (m: number) => 700 * (10 ** (m / 2595) - 1)

/** Triangular mel filters over an analyser's bins: for each band, the bins it covers and their weights. */
function melFilters(binHz: number, bins: number) {
  const edges = Array.from({ length: MEL_BANDS + 2 }, (_, i) => melToHz(mel(MEL_LO) + (mel(MEL_HI) - mel(MEL_LO)) * i / (MEL_BANDS + 1)))
  return Array.from({ length: MEL_BANDS }, (_, b) => {
    const [lo, mid, hi] = [edges[b], edges[b + 1], edges[b + 2]]
    const taps: [number, number][] = []
    for (let k = Math.ceil(lo / binHz); k * binHz < hi && k < bins; k++) {
      const hz = k * binHz
      taps.push([k, hz <= mid ? (hz - lo) / (mid - lo) : (hi - hz) / (hi - mid)])
    }
    if (!taps.length) taps.push([Math.min(bins - 1, Math.round(mid / binHz)), 1])   // a band narrower than one bin
    return taps
  })
}

/**
 * Keep a scrolling picture of the analyser's output and paint it into `canvas`, inside
 * the chart's plot area. Returns a function that stops it.
 */
function runSpectrogram(canvas: HTMLCanvasElement, analyser: AnalyserNode) {
  const bins = analyser.frequencyBinCount
  const filters = melFilters(analyser.context.sampleRate / analyser.fftSize, bins)
  const db = new Float32Array(bins)
  const strip = document.createElement('canvas')
  strip.width = MEL_COLS; strip.height = MEL_BANDS
  const sg = strip.getContext('2d') as CanvasRenderingContext2D
  const column = sg.createImageData(1, MEL_BANDS)
  const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
  const cool = rgb(C.sky), hot = rgb(C.accent)
  let frame = 0, quiet = 0

  const tick = () => {
    frame = requestAnimationFrame(tick)
    analyser.getFloatFrequencyData(db)
    let loudest = 0
    for (let b = 0; b < MEL_BANDS; b++) {
      let power = 0
      for (const [k, wgt] of filters[b]) power += wgt * 10 ** (db[k] / 10)
      // Log of the band's power, from 0 (silence, -95 dB) to 1 (-35 dB).
      const v = Math.min(1, Math.max(0, (10 * Math.log10(power + 1e-12) + 95) / 60))
      loudest = Math.max(loudest, v)
      const o = (MEL_BANDS - 1 - b) * 4
      for (let c = 0; c < 3; c++) column.data[o + c] = cool[c] + (hot[c] - cool[c]) * v
      column.data[o + 3] = 255 * v ** 1.5
    }
    // Stop scrolling once a silence has crossed the whole picture: nothing left to show.
    quiet = loudest > 0.02 ? 0 : quiet + 1
    if (quiet > MEL_COLS) return
    sg.globalCompositeOperation = 'copy'
    sg.drawImage(strip, -1, 0)
    sg.globalCompositeOperation = 'source-over'
    sg.putImageData(column, MEL_COLS - 1, 0)

    const { g, w, h } = fit(canvas)
    g.globalAlpha = 0.45
    g.imageSmoothingEnabled = true
    g.drawImage(strip, PAD.l, PAD.t, w - PAD.l - PAD.r, h - PAD.t - PAD.b)
  }
  tick()
  return () => cancelAnimationFrame(frame)
}

// ---------- the page ----------

function Vowels() {
  const [knobs, setKnobs] = useState<Knobs>({ f1: 500, f2: 1500, pitch: 120 })
  const [sustain, setSustain] = useState(false)
  const [heard, setHeard] = useState<number[]>([NaN, NaN])
  const [resized, setResized] = useState(0)
  const [audioNote, setAudioNote] = useState('')
  const live = useRef<HTMLCanvasElement>(null)
  const chart = useRef<HTMLCanvasElement>(null), wave = useRef<HTMLCanvasElement>(null), spectrum = useRef<HTMLCanvasElement>(null)
  // Live sound state. Kept outside React's state because the audio thread reads it between renders.
  const audio = useRef<{ ctx?: AudioContext; voice?: AudioWorkletNode; stopLive?: () => void; down: boolean; sustained: boolean; knobs: Knobs }>(
    { down: false, sustained: false, knobs })
  audio.current.knobs = knobs

  const sendKnobs = useCallback((jump: boolean) => {
    const a = audio.current
    if (!a.ctx || !a.voice) return
    for (const name of ['f1', 'f2', 'pitch'] as const) {
      const p = a.voice.parameters.get(name) as AudioParam
      if (jump) p.setValueAtTime(a.knobs[name], a.ctx.currentTime)
      else p.setTargetAtTime(a.knobs[name], a.ctx.currentTime, 0.008)   // glide over a few ms instead of stepping
    }
  }, [])

  const sendLevel = useCallback(() => {
    const a = audio.current
    if (!a.ctx || !a.voice) return
    ;(a.voice.parameters.get('level') as AudioParam).setTargetAtTime(a.down || a.sustained ? 1 : 0, a.ctx.currentTime, 0.015)
  }, [])

  const startAudio = useCallback(() => {
    const a = audio.current
    if (a.ctx) { if (a.ctx.state === 'suspended') a.ctx.resume(); return }
    if (!window.AudioContext || !window.AudioWorkletNode) { setAudioNote('This browser cannot play live audio here.'); return }
    const ctx = new AudioContext({ latencyHint: 'interactive' })
    a.ctx = ctx
    ctx.audioWorklet.addModule('/vowels/voice-worklet.js').then(() => {
      a.voice = new AudioWorkletNode(ctx, 'voice', { numberOfInputs: 0, outputChannelCount: [1] })
      // The speakers hear the voice directly; the analyser listens in for the spectrogram.
      a.voice.connect(ctx.destination)
      const analyser = new AnalyserNode(ctx, { fftSize: 4096, smoothingTimeConstant: 0 })
      a.voice.connect(analyser)
      readTheme()
      if (live.current) a.stopLive = runSpectrogram(live.current, analyser)
      sendKnobs(true)
      sendLevel()
    }).catch(() => setAudioNote('Could not start the audio engine.'))
  }, [sendKnobs, sendLevel])

  const hold = useCallback((on: boolean) => {
    audio.current.down = on
    if (on) startAudio()
    sendLevel()
  }, [startAudio, sendLevel])

  // One update: tell the live voice, synthesize a clip, listen to it, draw everything.
  useEffect(() => {
    readTheme()
    sendKnobs(false)
    const formants = [knobs.f1, knobs.f2, ...UPPER]
    const x: Float64Array = DSP.synthVowel(formants, knobs.pitch, CLIP)
    const h: number[] = DSP.heardFormants(x)
    setHeard(h)
    if (chart.current) drawChart(chart.current, knobs, h)
    if (wave.current) drawWave(wave.current, x)
    if (spectrum.current) drawSpectrum(spectrum.current, x, formants)
  }, [knobs, resized, sendKnobs])

  useEffect(() => {
    audio.current.sustained = sustain
    if (sustain) startAudio()
    sendLevel()
  }, [sustain, startAudio, sendLevel])

  useEffect(() => {
    const release = () => { if (audio.current.down) hold(false) }
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement
      // Space is a shortcut for Sustain, except while typing or on a control that uses it.
      if (e.code !== 'Space' || e.repeat || el.isContentEditable || /^(INPUT|TEXTAREA|BUTTON|SELECT)$/.test(el.tagName)) return
      e.preventDefault()
      setSustain((s) => !s)
    }
    const onResize = () => setResized((n) => n + 1)
    window.addEventListener('pointerup', release)
    window.addEventListener('pointercancel', release)
    window.addEventListener('resize', onResize)
    document.addEventListener('keydown', onKey)
    return () => {
      audio.current.stopLive?.()
      window.removeEventListener('pointerup', release)
      window.removeEventListener('pointercancel', release)
      window.removeEventListener('resize', onResize)
      document.removeEventListener('keydown', onKey)
    }
  }, [hold])

  function chartTo(e: React.PointerEvent<HTMLCanvasElement>) {
    const rect = e.currentTarget.getBoundingClientRect(), s = chartScale(rect.width, rect.height)
    const snap = (v: number, [lo, hi]: number[], step: number) => Math.min(hi, Math.max(lo, Math.round(v / step) * step))
    setKnobs((k) => ({ ...k, f1: snap(s.f1(e.clientY - rect.top), LIMITS.f1, 5), f2: snap(s.f2(e.clientX - rect.left), LIMITS.f2, 10) }))
  }

  const pad = (v: number) => (isFinite(v) ? v.toFixed(0) : '–').padStart(5)
  const heading = 'm-0 mb-1.5 text-base'
  const caption = 'mt-2 mb-0 text-[0.85rem] text-muted'
  const hint = useText(DOC, 'hint')

  return (
    <Layout wide>
      <header className="pt-8 pb-2">
        <T doc={DOC} k="title" as="h1" className="m-0 mb-1.5 text-[2.1rem] leading-[1.2]" />
        <T doc={DOC} k="intro" as="p" className="m-0 text-[0.9rem] text-muted" />
      </header>

      <div className="mt-5 grid gap-9 min-[800px]:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
        <div className="min-w-0">
          <T doc={DOC} k="chart.heading" as="h3" className={heading} />
          <div className="relative">
          <canvas ref={live} aria-hidden="true" className="pointer-events-none absolute inset-0 size-full" />
          <canvas
            ref={chart} role="img" aria-label="Vowel chart: F2 across, F1 down. Drag to set both."
            className="relative block aspect-[5/4] w-full cursor-crosshair touch-none"
            onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); hold(true); chartTo(e); e.preventDefault() }}
            onPointerMove={(e) => { if (e.currentTarget.hasPointerCapture(e.pointerId)) chartTo(e) }}
          />
          </div>
          <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-[0.85rem] text-muted">
            <span><i className="mr-1.5 inline-block size-2.5 rounded-full bg-accent align-[-1px]" /><T doc={DOC} k="chart.knobs" /></span>
            <span><i className="mr-1.5 inline-block size-2.5 rounded-full border-2 border-ink align-[-1px]" /><T doc={DOC} k="chart.heard" /></span>
            <span><b className="mr-1.5 font-semibold text-sky">ɑ</b><T doc={DOC} k="chart.ref" /></span>
            <span><i className="mr-1.5 inline-block h-2.5 w-4 rounded-sm bg-gradient-to-r from-sky to-accent align-[-1px] opacity-70" /><T doc={DOC} k="chart.live" /></span>
          </div>
          <p className="mt-2 mb-0 font-mono text-[0.85rem] leading-normal whitespace-pre">
            {`knobs  F1${pad(knobs.f1)}  F2${pad(knobs.f2)}\nheard  F1${pad(heard[0])}  F2${pad(heard[1])}`}
          </p>
        </div>
        <div className="grid min-w-0 gap-7">
          <div>
            <T doc={DOC} k="wave.heading" as="h3" className={heading} />
            <canvas ref={wave} role="img" aria-label="Waveform of the vowel" className="block h-[190px] w-full" />
            <T doc={DOC} k="wave.caption" as="p" className={caption} />
          </div>
          <div>
            <T doc={DOC} k="spectrum.heading" as="h3" className={heading} />
            <canvas ref={spectrum} role="img" aria-label="Spectrum of the vowel with the filter shape drawn over it" className="block h-[190px] w-full" />
            <T doc={DOC} k="spectrum.caption" as="p" className={caption} />
          </div>
        </div>
      </div>

      {/* The controls: glass sliders and one glass button. Pressing a slider also starts the sound. */}
      <div className="mt-10 grid gap-x-9 gap-y-6 min-[800px]:grid-cols-3" onPointerDownCapture={(e) => { if ((e.target as HTMLElement).closest('[data-knob]')) hold(true) }}>
        <div data-knob><RangeSlider label="F1 (Hz)" min={200} max={1000} step={5} value={knobs.f1} color={C.sky} theme="dark" onChange={(f1) => setKnobs((k) => ({ ...k, f1 }))} /></div>
        <div data-knob><RangeSlider label="F2 (Hz)" min={600} max={3000} step={10} value={knobs.f2} color={C.sky} theme="dark" onChange={(f2) => setKnobs((k) => ({ ...k, f2 }))} /></div>
        <div data-knob><RangeSlider label="Pitch (Hz)" min={70} max={300} step={1} value={knobs.pitch} color={C.sky} theme="dark" onChange={(pitch) => setKnobs((k) => ({ ...k, pitch }))} /></div>
        <div className="flex flex-wrap items-center gap-3 min-[800px]:col-span-3">
          <GlassButton
            aria-pressed={sustain} onClick={() => setSustain((s) => !s)}
            material={sustain ? 'tinted' : 'clear'} className={sustain ? 'bg-accent text-on-accent' : ''}
          >
            Sustain
          </GlassButton>
          <span className="text-[0.85rem] text-muted">{audioNote || hint}</span>
        </div>
      </div>

      <section className="max-w-[760px] py-10">
        <T doc={DOC} k="how.heading" as="h2" className="m-0 mb-4 text-[1.3rem]" />
        <T doc={DOC} k="how.p1" as="p" className="mt-0 mb-4" />
        <pre className="mb-4 overflow-x-auto rounded bg-well p-3.5 font-mono text-[0.85rem]">{
          'source[t] = click[t] + 0.97 * source[t-1]\ny[t]      = a * x[t] + b * y[t-1] + c * y[t-2]      b = 2r cos(w),  c = -r²,  a = 1 - b - c'
        }</pre>
        <T doc={DOC} k="how.p2" as="p" className="mt-0 mb-4" />
        <T doc={DOC} k="how.p3" as="p" className="m-0" />
        <p className="mt-8 mb-0 text-[0.9rem]">
          <a href="/projects/">← All projects</a> · <a href="/bot/#speak"><T doc={DOC} k="mapLink" /></a>
        </p>
      </section>
    </Layout>
  )
}

mount(<Vowels />, { [DOC]: content })
