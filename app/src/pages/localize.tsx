// Finding one molecule: single-molecule localization, simulated photon by photon.
//
// The arithmetic (the camera, the noise, the fit and the theoretical bound) is in
// lib/localize.ts. This page owns the controls and draws four views: one exposure,
// many repeats of it, a picture built up from fitted blinks, and a molecule that moves
// while the camera is open.

import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'

import { GlassButton } from '@/components/liquid-glass'
import { RangeSlider } from '@/components/liquid-glass/controls/RangeSlider'
import { bound, centroid, counted, expected, expose, fit, fitSpread, line, movingTrials, path, poisson, rng, smeared, trials, type Point, type Spot } from '@/lib/localize'
import { T, useText } from '@/site/content'
import { Layout, mount } from '@/site/Layout'
import { themeColor } from '@/site/theme'

import content from '../../../content/localize.json'

const DOC = 'content/localize.json'
const NM = 100                    // one camera pixel, in nanometres
const SIZE = 11                   // the patch of camera around one molecule, in pixels
const MID = (SIZE - 1) / 2

// Filled in from the site theme when the page starts.
const C = { ink: '#F1F6FF', muted: '#c9b8e6', accent: '#FF8FA3', rule: '#45297D', sky: '#8FB8FF', leaf: '#7fdca4', well: '#0F0324' }
function readTheme() {
  for (const name of Object.keys(C) as (keyof typeof C)[]) C[name] = themeColor(name) || C[name]
}

const H2 = 'm-0 mb-3 text-[1.45rem]'
const P = 'm-0 mb-4'
const NOTE = 'm-0 text-[0.9rem] text-muted'
const PANEL = 'block w-full rounded-lg border border-rule bg-well'

// ---------- drawing ----------

function fitCanvas(canvas: HTMLCanvasElement) {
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

const hex = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16))
/** Dark to blue to white: how bright a pixel is. */
function glow(t: number) {
  const a = hex(C.well), b = hex(C.sky), c = hex(C.ink)
  const v = Math.max(0, Math.min(1, t))
  const [p, q, f] = v < 0.6 ? [a, b, v / 0.6] : [b, c, (v - 0.6) / 0.4]
  return `rgb(${p.map((x, i) => Math.round(x + (q[i] - x) * f)).join(',')})`
}

function cross(g: CanvasRenderingContext2D, x: number, y: number, color: string, r = 7) {
  g.strokeStyle = color; g.lineWidth = 2
  g.beginPath(); g.moveTo(x - r, y); g.lineTo(x + r, y); g.moveTo(x, y - r); g.lineTo(x, y + r); g.stroke()
}

/** One exposure as big pixels, with the true position and the two estimates marked. */
function drawExposure(canvas: HTMLCanvasElement, image: Float64Array, truth: Spot, est: Spot, centre: { x: number; y: number }) {
  const { g, w } = fitCanvas(canvas)
  const cell = w / SIZE
  let top = 1
  for (const v of image) if (v > top) top = v
  for (let j = 0; j < SIZE; j++) for (let i = 0; i < SIZE; i++) {
    g.fillStyle = glow(image[j * SIZE + i] / top)
    g.fillRect(i * cell, j * cell, cell + 0.5, cell + 0.5)
  }
  const at = (v: number) => (v + 0.5) * cell
  cross(g, at(centre.x), at(centre.y), C.sky)
  cross(g, at(est.x), at(est.y), C.accent)
  cross(g, at(truth.x), at(truth.y), C.leaf, 5)
}

/** Where 500 estimates landed, relative to the truth, with the bound drawn as a ring. */
function drawScatter(canvas: HTMLCanvasElement, fits: { x: number; y: number }[], centres: { x: number; y: number }[], limit: number) {
  const { g, w, h } = fitCanvas(canvas)
  const span = Math.max(limit * 4.5, 0.02)          // half-width of the view, in pixels
  const s = Math.min(w, h) / (2 * span), cx = w / 2, cy = h / 2
  g.strokeStyle = C.rule; g.lineWidth = 1
  g.beginPath(); g.moveTo(0, cy); g.lineTo(w, cy); g.moveTo(cx, 0); g.lineTo(cx, h); g.stroke()
  const dots = (pts: { x: number; y: number }[], color: string, alpha: number) => {
    g.fillStyle = color; g.globalAlpha = alpha
    for (const p of pts) { g.beginPath(); g.arc(cx + p.x * s, cy + p.y * s, 2, 0, 2 * Math.PI); g.fill() }
    g.globalAlpha = 1
  }
  dots(centres, C.sky, 0.35)
  dots(fits, C.accent, 0.7)
  g.strokeStyle = C.leaf; g.lineWidth = 2
  g.beginPath(); g.arc(cx, cy, limit * s, 0, 2 * Math.PI); g.stroke()
  // A scale bar, so the picture means something in nanometres.
  const barNm = [1, 2, 5, 10, 20, 50, 100, 200].find((n) => (n / NM) * s >= 40) ?? 200
  const bar = (barNm / NM) * s
  g.strokeStyle = C.ink; g.lineWidth = 2
  g.beginPath(); g.moveTo(14, h - 16); g.lineTo(14 + bar, h - 16); g.stroke()
  g.fillStyle = C.ink; g.fillText(`${barNm} nm`, 14, h - 24)
}

type Series = { points: [number, number][]; color: string }
interface Axes { xs: [number, number]; ys: [number, number]; xTicks: number[]; yTicks: number[] }
const PHOTON_AXES: Axes = { xs: [50, 5000], ys: [0.5, 100], xTicks: [50, 100, 500, 1000, 5000], yTicks: [1, 10, 100] }
const TIME_AXES: Axes = { xs: [5, 500], ys: [1, 300], xTicks: [5, 10, 20, 50, 100, 200, 500], yTicks: [1, 10, 100] }

/** A chart on logarithmic axes: theory as lines, measurements as dots, the current setting as a dashed line. */
function drawCurve(canvas: HTMLCanvasElement, lines: Series[], dots: Series[], now: number, labels: { x: string; y: string }, axes: Axes) {
  const { g, w, h } = fitCanvas(canvas)
  const L = 52, R = 14, Tp = 12, B = 36
  const { xs, ys } = axes
  const X = (n: number) => L + ((Math.log10(n) - Math.log10(xs[0])) / (Math.log10(xs[1]) - Math.log10(xs[0]))) * (w - L - R)
  const Y = (v: number) => h - B - ((Math.log10(v) - Math.log10(ys[0])) / (Math.log10(ys[1]) - Math.log10(ys[0]))) * (h - Tp - B)
  g.strokeStyle = C.rule; g.fillStyle = C.muted; g.lineWidth = 1
  for (const v of axes.yTicks) {
    g.beginPath(); g.moveTo(L, Y(v)); g.lineTo(w - R, Y(v)); g.stroke()
    g.textAlign = 'right'; g.fillText(String(v), L - 6, Y(v) + 4)
  }
  for (const n of axes.xTicks) {
    g.beginPath(); g.moveTo(X(n), Tp); g.lineTo(X(n), h - B); g.stroke()
    g.textAlign = 'center'; g.fillText(String(n), X(n), h - B + 15)
  }
  g.textAlign = 'center'; g.fillText(labels.x, (L + w - R) / 2, h - 5)
  g.save(); g.translate(13, (Tp + h - B) / 2); g.rotate(-Math.PI / 2); g.fillText(labels.y, 0, 0); g.restore()
  g.save(); g.beginPath(); g.rect(L, Tp, w - L - R, h - Tp - B); g.clip()      // lines stop at the edge of the plot
  g.lineWidth = 2
  for (const { points, color } of lines) {
    g.strokeStyle = color; g.beginPath()
    points.forEach(([n, v], i) => (i ? g.lineTo(X(n), Y(v)) : g.moveTo(X(n), Y(v))))
    g.stroke()
  }
  g.restore()
  for (const { points, color } of dots) {
    g.fillStyle = color
    for (const [n, v] of points) { g.beginPath(); g.arc(X(n), Y(Math.max(ys[0], Math.min(ys[1], v))), 4, 0, 2 * Math.PI); g.fill() }
  }
  if (now >= xs[0] && now <= xs[1]) {
    g.strokeStyle = C.ink; g.lineWidth = 1; g.setLineDash([4, 4])
    g.beginPath(); g.moveTo(X(now), Tp); g.lineTo(X(now), h - B); g.stroke(); g.setLineDash([])
  }
  g.textAlign = 'left'
}

// ---------- the picture built from blinks ----------

const FIELD = { w: 36, h: 20 }     // camera pixels: 3.6 by 2.0 micrometres

/** Two parallel lines `gap` nm apart, and a ring 300 nm across. Positions in camera pixels. */
function structure(gap: number) {
  const pts: [number, number][] = []
  const half = gap / NM / 2
  for (let i = 0; i < 90; i++) {
    const y = 3 + (14 * i) / 89
    pts.push([11 - half, y], [11 + half, y])
  }
  for (let i = 0; i < 70; i++) {
    const a = (2 * Math.PI * i) / 70
    pts.push([26 + 1.5 * Math.cos(a), 10 + 1.5 * Math.sin(a)])
  }
  return pts
}

/** Every molecule lit at once, as the camera would record it. */
function drawWidefield(canvas: HTMLCanvasElement, pts: [number, number][], sigma: number, photons: number, seed: number) {
  const { g, w, h } = fitCanvas(canvas)
  const mean = new Float64Array(FIELD.w * FIELD.h).fill(2)
  for (const [x, y] of pts) {
    const patch = expected({ x: x - Math.round(x) + MID, y: y - Math.round(y) + MID, photons: photons / 6, background: 0 }, sigma, SIZE)
    for (let j = 0; j < SIZE; j++) for (let i = 0; i < SIZE; i++) {
      const px = Math.round(x) - MID + i, py = Math.round(y) - MID + j
      if (px >= 0 && px < FIELD.w && py >= 0 && py < FIELD.h) mean[py * FIELD.w + px] += patch[j * SIZE + i]
    }
  }
  const rand = rng(seed)
  let top = 1
  const shot = mean.map((m) => poisson(m, rand))
  for (const v of shot) if (v > top) top = v
  const cw = w / FIELD.w, ch = h / FIELD.h
  for (let j = 0; j < FIELD.h; j++) for (let i = 0; i < FIELD.w; i++) {
    g.fillStyle = glow(shot[j * FIELD.w + i] / top)
    g.fillRect(i * cw, j * ch, cw + 0.5, ch + 0.5)
  }
}

function drawDots(canvas: HTMLCanvasElement, dots: [number, number][]) {
  const { g, w, h } = fitCanvas(canvas)
  const sx = w / FIELD.w, sy = h / FIELD.h
  g.fillStyle = C.accent; g.globalAlpha = 0.75
  for (const [x, y] of dots) g.fillRect((x + 0.5) * sx - 0.9, (y + 0.5) * sy - 0.9, 1.8, 1.8)
  g.globalAlpha = 1
  const bar = (500 / NM) * sx                       // 500 nm
  g.strokeStyle = C.ink; g.lineWidth = 2
  g.beginPath(); g.moveTo(12, h - 14); g.lineTo(12 + bar, h - 14); g.stroke()
  g.fillStyle = C.ink; g.fillText('500 nm', 12, h - 21)
}

// ---------- the molecule that moves ----------

const BACKDROP = 100               // background photons per pixel per second
const TRACK = 1                    // how long the molecule is followed, in seconds

/**
 * What one exposure of a moving molecule needs: how far it travels (pixels), a patch of
 * camera big enough to hold the smear, and enough time slices that the smear comes out smooth.
 */
function reach(pace: number, tau: number, sigma: number) {
  const length = pace * tau
  const n = Math.ceil(length + 6 * sigma), size = Math.max(SIZE, n % 2 ? n : n + 1)
  return { length, size, mid: (size - 1) / 2, steps: length > 0 ? Math.max(16, Math.ceil((8 * length) / sigma)) : 1 }
}

/** The positions the molecule passes through in one exposure, centred off-pixel on its patch like the still molecule. */
function passage(pace: number, tau: number, sigma: number) {
  const r = reach(pace, tau, sigma)
  return { ...r, points: path({ x: r.mid + 0.31 - r.length / 2, y: r.mid - 0.22 }, pace, tau, r.steps) }
}

/** One frame of the track as big pixels, with the stretch the molecule covered and the fit. */
function drawFrame(canvas: HTMLCanvasElement, image: Float64Array, size: number, points: Point[], est: Spot) {
  const { g, w } = fitCanvas(canvas)
  const cell = w / size
  let top = 1
  for (const v of image) if (v > top) top = v
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    g.fillStyle = glow(image[j * size + i] / top)
    g.fillRect(i * cell, j * cell, cell + 0.5, cell + 0.5)
  }
  const at = (v: number) => (v + 0.5) * cell
  const a = points[0], b = points[points.length - 1]
  cross(g, at(est.x), at(est.y), C.accent)
  g.strokeStyle = C.leaf; g.lineWidth = 3; g.lineCap = 'round'
  g.beginPath(); g.moveTo(at(a.x), at(a.y)); g.lineTo(at(b.x), at(b.y)); g.stroke(); g.lineCap = 'butt'
  if (points.length === 1) cross(g, at(a.x), at(a.y), C.leaf, 5)
}

/** Position along the track against time: the true path as a line, each exposure as a bar at its fitted position. */
function drawTrack(canvas: HTMLCanvasElement, times: number[], found: number[], tau: number, pace: number, labels: { x: string; y: string }) {
  const { g, w, h } = fitCanvas(canvas)
  const L = 58, R = 14, Tp = 12, B = 36
  const far = pace * TRACK * NM, pad = Math.max(60, far * 0.08)        // nanometres
  const lo = -pad, hi = far + pad
  const X = (t: number) => L + (t / TRACK) * (w - L - R)
  const Y = (v: number) => h - B - ((v - lo) / (hi - lo)) * (h - Tp - B)
  const stepNm = [20, 50, 100, 200, 500, 1000].find((s) => (hi - lo) / s <= 7) ?? 1000
  g.strokeStyle = C.rule; g.fillStyle = C.muted; g.lineWidth = 1
  for (let v = Math.ceil(lo / stepNm) * stepNm; v <= hi; v += stepNm) {
    g.beginPath(); g.moveTo(L, Y(v)); g.lineTo(w - R, Y(v)); g.stroke()
    g.textAlign = 'right'; g.fillText(String(v), L - 6, Y(v) + 4)
  }
  for (const t of [0, 0.2, 0.4, 0.6, 0.8, 1]) {
    g.beginPath(); g.moveTo(X(t), Tp); g.lineTo(X(t), h - B); g.stroke()
    g.textAlign = 'center'; g.fillText(String(t), X(t), h - B + 15)
  }
  g.textAlign = 'center'; g.fillText(labels.x, (L + w - R) / 2, h - 5)
  g.save(); g.translate(13, (Tp + h - B) / 2); g.rotate(-Math.PI / 2); g.fillText(labels.y, 0, 0); g.restore()
  g.strokeStyle = C.leaf; g.lineWidth = 2
  g.beginPath(); g.moveTo(X(0), Y(0)); g.lineTo(X(TRACK), Y(far)); g.stroke()
  g.strokeStyle = C.accent; g.lineWidth = 2
  g.beginPath()
  times.forEach((t, k) => { g.moveTo(X(t - tau / 2) + 0.5, Y(found[k] * NM)); g.lineTo(X(t + tau / 2) - 0.5, Y(found[k] * NM)) })
  g.stroke()
  g.textAlign = 'left'
}

// ---------- the page ----------

const nm = (pixels: number) => {
  const v = pixels * NM
  return `${v < 10 ? v.toFixed(1) : Math.round(v)} nm`
}

function Stat({ k, value, color }: { k: string; value: string; color?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-t border-rule py-2">
      <span className="text-muted">{color && <span className="mr-2 inline-block size-2.5 rounded-full align-middle" style={{ background: color }} />}<T doc={DOC} k={k} /></span>
      <span className="font-mono text-[0.95rem]">{value}</span>
    </div>
  )
}

function Localize() {
  const [photons, setPhotons] = useState(1000)
  const [background, setBackground] = useState(5)
  const [blur, setBlur] = useState(130)              // standard deviation of the spot, in nm
  const [shot, setShot] = useState(1)
  const [gap, setGap] = useState(120)
  const [blinkPhotons, setBlinkPhotons] = useState(1500)
  const [running, setRunning] = useState(false)
  const [count, setCount] = useState(0)
  const [speed, setSpeed] = useState(800)             // nm per second
  const [rate, setRate] = useState(10000)             // photons per second
  const [shutter, setShutter] = useState(100)               // exposure time, in ms
  const [run, setRun] = useState(1)
  const [themed, setThemed] = useState(false)

  const exposure = useRef<HTMLCanvasElement>(null)
  const scatter = useRef<HTMLCanvasElement>(null)
  const curve = useRef<HTMLCanvasElement>(null)
  const wide = useRef<HTMLCanvasElement>(null)
  const built = useRef<HTMLCanvasElement>(null)
  const snap = useRef<HTMLCanvasElement>(null)
  const trace = useRef<HTMLCanvasElement>(null)
  const trade = useRef<HTMLCanvasElement>(null)
  const dots = useRef<[number, number][]>([])

  const sigma = blur / NM
  // The molecule sits off-centre in its pixel, so nothing lines up by luck.
  const truth: Spot = useMemo(() => ({ x: MID + 0.31, y: MID - 0.22, photons, background }), [photons, background])

  useEffect(() => { readTheme(); setThemed(true) }, [])

  // One exposure and its two estimates.
  const one = useMemo(() => {
    const image = expose(truth, sigma, SIZE, rng(shot * 7919 + 1))
    return { image, est: fit(image, SIZE, sigma), centre: centroid(image, SIZE) }
  }, [truth, sigma, shot])
  const miss = Math.hypot(one.est.x - truth.x, one.est.y - truth.y)

  // The same exposure 500 times, and the bound it is measured against.
  const many = useMemo(() => trials(truth, sigma, SIZE, 500, rng(shot * 104729 + 3)), [truth, sigma, shot])
  const limit = useMemo(() => bound(truth, sigma, SIZE), [truth, sigma])

  // Precision against photons, for the current background and blur.
  const sweep = useMemo(() => {
    const line: [number, number][] = [], measured: [number, number][] = []
    for (let e = Math.log10(50); e <= Math.log10(5000) + 1e-9; e += 0.05) {
      const n = 10 ** e
      line.push([n, bound({ ...truth, photons: n }, sigma, SIZE) * NM])
    }
    const rand = rng(17)
    for (const n of [50, 150, 500, 1500, 5000]) measured.push([n, trials({ ...truth, photons: n }, sigma, SIZE, 200, rand).fitError * NM])
    return { line, measured }
  }, [truth, sigma])

  // The moving molecule. `pace` is its speed in pixels per second and `tau` the exposure in seconds.
  const pace = speed / NM, tau = shutter / 1000
  // One second of track, cut into exposures with no gap between them. Each is fitted as if the molecule stood still.
  const track = useMemo(() => {
    const rand = rng(run * 6007 + 11)
    const r = reach(pace, tau, sigma), frames = Math.floor(TRACK / tau + 1e-9), from = 2.31
    const times: number[] = [], found: number[] = []
    let shown: { image: Float64Array; est: Spot; points: Point[] } | null = null
    for (let k = 0; k < frames; k++) {
      const start = from + pace * tau * k
      const corner = Math.round(start + r.length / 2) - r.mid        // the patch of camera follows the molecule
      const points = path({ x: start - corner, y: r.mid - 0.22 }, pace, tau, r.steps)
      const image = counted(smeared(points, rate * tau, BACKDROP * tau, sigma, r.size), rand)
      const est = fit(image, r.size, sigma)
      times.push((k + 0.5) * tau); found.push(corner + est.x - from)
      if (k === frames >> 1) shown = { image, est, points }
    }
    return { times, found, shown: shown as { image: Float64Array; est: Spot; points: Point[] } | null, size: r.size, travel: r.length, speed: line(times, found) }
  }, [pace, tau, rate, sigma, run])

  // The current exposure 300 times: the error against the average position, and against a random moment.
  const moved = useMemo(() => {
    const s = passage(pace, tau, sigma)
    return movingTrials(s.points, rate * tau, BACKDROP * tau, sigma, s.size, 300, rng(run * 15485863 + 7))
  }, [pace, tau, rate, sigma, run])

  // Error against exposure time, at this speed and photon rate. It is the slowest sum on the
  // page, so it waits for a slider to settle instead of holding it up.
  const slow = { pace: useDeferredValue(pace), rate: useDeferredValue(rate), sigma: useDeferredValue(sigma) }
  const trading = useMemo(() => {
    const { pace, rate, sigma } = slow
    const sweepOf = (t: number) => passage(pace, t, sigma)
    const still: [number, number][] = [], smear: [number, number][] = [], fitted: [number, number][] = [], total: [number, number][] = []
    const fitDots: [number, number][] = [], totalDots: [number, number][] = []
    const centre = (s: { mid: number }, t: number): Spot => ({ x: s.mid + 0.31, y: s.mid - 0.22, photons: rate * t, background: BACKDROP * t })
    for (let e = Math.log10(5); e <= Math.log10(500) + 1e-9; e += 0.05) {
      const ms = 10 ** e, t = ms / 1000, s = sweepOf(t), blurred = s.length / Math.sqrt(12)
      still.push([ms, bound(centre(s, t), sigma, s.size) * NM])
      if (pace > 0) smear.push([ms, blurred * NM])
      const along = fitSpread(smeared(s.points, rate * t, BACKDROP * t, sigma, s.size), s.size, sigma).x
      // Past four blur widths of travel the spot is a streak and this prediction stops matching the fit, so the line ends.
      if (Number.isFinite(along) && s.length <= 4 * sigma) { fitted.push([ms, along * NM]); total.push([ms, Math.hypot(along, blurred) * NM]) }
    }
    const rand = rng(23)
    for (const ms of [5, 10, 20, 50, 100, 200, 500]) {
      const t = ms / 1000, s = sweepOf(t)
      if (rate * t < 50) continue                       // too few photons for any fit to be trusted
      const m = movingTrials(s.points, rate * t, BACKDROP * t, sigma, s.size, 200, rand)
      fitDots.push([ms, m.along * NM]); totalDots.push([ms, m.instant * NM])
    }
    // Where photon noise² / t + (speed · t)² / 12 is smallest. The bound falls exactly as 1/√t, so one value fixes it.
    const s = sweepOf(0), c2 = bound(centre(s, 1), sigma, s.size) ** 2
    const best = pace > 0 ? Math.cbrt((6 * c2) / (pace * pace)) : Infinity
    return { still, smear, fitted, total, fitDots, totalDots, best, bestError: Math.sqrt(c2 / best + (pace * best) ** 2 / 12) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slow.pace, slow.rate, slow.sigma])

  const labels = { x: useText(DOC, 'many.axisX'), y: useText(DOC, 'many.axisY') }
  const axes = { time: useText(DOC, 'moving.axisTime'), place: useText(DOC, 'moving.axisPlace'), open: useText(DOC, 'moving.axisOpen'), error: useText(DOC, 'moving.axisError') }
  const gain = useText(DOC, 'many.gain').replace('{x}', (sigma / many.fitError).toFixed(0))

  const redraw = useCallback(() => {
    if (exposure.current) drawExposure(exposure.current, one.image, truth, one.est, one.centre)
    if (scatter.current) drawScatter(scatter.current, many.fits, many.centres, limit)
    if (curve.current) drawCurve(curve.current, [{ points: sweep.line, color: C.leaf }], [{ points: sweep.measured, color: C.accent }], photons, labels, PHOTON_AXES)
    if (snap.current && track.shown) drawFrame(snap.current, track.shown.image, track.size, track.shown.points, track.shown.est)
    if (trace.current) drawTrack(trace.current, track.times, track.found, tau, pace, { x: axes.time, y: axes.place })
    if (trade.current) drawCurve(trade.current,
      [{ points: trading.still, color: C.leaf }, { points: trading.smear, color: C.sky }, { points: trading.fitted, color: C.accent }, { points: trading.total, color: C.ink }],
      [{ points: trading.fitDots, color: C.accent }, { points: trading.totalDots, color: C.ink }],
      shutter, { x: axes.open, y: axes.error }, TIME_AXES)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [one, many, limit, sweep, photons, truth, labels.x, labels.y, track, trading, tau, pace, shutter, axes.time, axes.place, axes.open, axes.error])

  useEffect(() => { if (themed) redraw() }, [themed, redraw])

  // The picture: the structure, its blurred view, and the dots so far.
  const molecules = useMemo(() => structure(gap), [gap])
  const paint = useCallback(() => {
    if (wide.current) drawWidefield(wide.current, molecules, sigma, blinkPhotons, 5)
    if (built.current) drawDots(built.current, dots.current)
  }, [molecules, sigma, blinkPhotons])

  useEffect(() => { dots.current = []; setCount(0); if (themed) paint() }, [themed, paint])

  useEffect(() => {
    const again = () => { redraw(); paint() }
    window.addEventListener('resize', again)
    return () => window.removeEventListener('resize', again)
  }, [redraw, paint])

  // While running, a few molecules blink on each frame; each blink is exposed and fitted alone.
  useEffect(() => {
    if (!running) return
    const rand = rng(Date.now() & 0xffff)
    let frame = 0
    const tick = () => {
      for (let b = 0; b < 12; b++) {
        const [x, y] = molecules[Math.floor(rand() * molecules.length)]
        const ix = Math.round(x), iy = Math.round(y)
        const spot: Spot = { x: x - ix + MID, y: y - iy + MID, photons: blinkPhotons, background: 5 }
        const est = fit(expose(spot, sigma, SIZE, rand), SIZE, sigma)
        dots.current.push([ix - MID + est.x, iy - MID + est.y])
      }
      if (built.current) drawDots(built.current, dots.current)
      setCount(dots.current.length)
      if (dots.current.length >= 6000) { setRunning(false); return }
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [running, molecules, sigma, blinkPhotons])

  const reset = () => { setRunning(false); dots.current = []; setCount(0); paint() }

  const label = {
    photons: useText(DOC, 'one.photons'), background: useText(DOC, 'one.background'), blur: useText(DOC, 'one.blur'),
    gap: useText(DOC, 'build.gap'), blink: useText(DOC, 'build.photons'),
    speed: useText(DOC, 'moving.speed'), rate: useText(DOC, 'moving.rate'), open: useText(DOC, 'moving.open'),
  }

  return (
    <Layout>
      <header className="pt-8 pb-2">
        <T doc={DOC} k="title" as="h1" className="m-0 mb-2 text-[2.1rem] leading-[1.2]" />
        <T doc={DOC} k="intro" as="p" className="m-0 text-[1.05rem] text-muted" />
      </header>

      <section className="py-7">
        <T doc={DOC} k="one.heading" as="h2" className={H2} />
        <T doc={DOC} k="one.text" as="p" className={P} />
        <div className="grid gap-5 min-[700px]:grid-cols-[minmax(0,340px)_1fr]">
          <canvas ref={exposure} className={`${PANEL} aspect-square`} role="img" aria-label="A simulated camera image of one molecule, with the true and estimated positions marked" />
          <div>
            <div data-knob><RangeSlider label={label.photons} min={50} max={5000} step={50} value={photons} color={C.sky} theme="dark" onChange={setPhotons} /></div>
            <div data-knob><RangeSlider label={label.background} min={0} max={50} step={1} value={background} color={C.sky} theme="dark" onChange={setBackground} /></div>
            <div data-knob><RangeSlider label={label.blur} min={80} max={250} step={10} value={blur} color={C.sky} theme="dark" onChange={setBlur} /></div>
            <div className="mt-3 mb-4"><GlassButton onClick={() => setShot((s) => s + 1)}><T doc={DOC} k="one.again" /></GlassButton></div>
            <Stat k="one.truth" value="" color={C.leaf} />
            <Stat k="one.fit" value="" color={C.accent} />
            <Stat k="one.centroid" value="" color={C.sky} />
            <Stat k="one.missed" value={nm(miss)} />
          </div>
        </div>
        <T doc={DOC} k="one.note" as="p" className={`${NOTE} mt-4`} />
      </section>

      <section className="py-7">
        <T doc={DOC} k="many.heading" as="h2" className={H2} />
        <T doc={DOC} k="many.text" as="p" className={P} />
        <div className="grid gap-5 min-[700px]:grid-cols-[minmax(0,340px)_1fr]">
          <canvas ref={scatter} className={`${PANEL} aspect-square`} role="img" aria-label="Scatter of 500 position estimates around the true position, with a ring at the theoretical limit" />
          <div>
            <Stat k="many.fit" value={nm(many.fitError)} color={C.accent} />
            <Stat k="many.centroid" value={nm(many.centroidError)} color={C.sky} />
            <Stat k="many.bound" value={nm(limit)} color={C.leaf} />
            <Stat k="many.blur" value={nm(sigma)} />
            <p className="mt-4 mb-0 font-head text-[1.1rem]">{gain}</p>
          </div>
        </div>
        <figure className="m-0 mt-6">
          <canvas ref={curve} className={`${PANEL} h-[280px]`} role="img" aria-label="Precision in nanometres against photons collected, on logarithmic axes" />
          <T doc={DOC} k="many.curve" as="figcaption" className="mt-2 text-[0.85rem] text-dim" />
        </figure>
      </section>

      <section className="py-7">
        <T doc={DOC} k="build.heading" as="h2" className={H2} />
        <T doc={DOC} k="build.text" as="p" className={P} />
        <div className="grid gap-x-5 min-[700px]:grid-cols-2">
          <div data-knob><RangeSlider label={label.gap} min={20} max={400} step={10} value={gap} color={C.sky} theme="dark" onChange={setGap} /></div>
          <div data-knob><RangeSlider label={label.blink} min={100} max={5000} step={100} value={blinkPhotons} color={C.sky} theme="dark" onChange={setBlinkPhotons} /></div>
        </div>
        <div className="my-3 flex flex-wrap items-center gap-3">
          <GlassButton material="tinted" className="bg-accent text-on-accent" onClick={() => setRunning((r) => !r)}><T doc={DOC} k={running ? 'build.pause' : 'build.run'} /></GlassButton>
          <GlassButton onClick={reset}><T doc={DOC} k="build.reset" /></GlassButton>
          <span className="text-[0.9rem] text-muted"><span className="font-mono">{count}</span> <T doc={DOC} k="build.count" /></span>
        </div>
        <div className="grid gap-4 min-[700px]:grid-cols-2">
          <figure className="m-0">
            <canvas ref={wide} className={`${PANEL} aspect-[9/5]`} role="img" aria-label="The structure with every molecule lit, blurred by the microscope" />
            <T doc={DOC} k="build.left" as="figcaption" className="mt-2 text-[0.85rem] text-dim" />
          </figure>
          <figure className="m-0">
            <canvas ref={built} className={`${PANEL} aspect-[9/5]`} role="img" aria-label="The same structure drawn as one dot for each fitted blink" />
            <T doc={DOC} k="build.right" as="figcaption" className="mt-2 text-[0.85rem] text-dim" />
          </figure>
        </div>
        <T doc={DOC} k="build.caveat" as="p" className={`${NOTE} mt-4`} />
      </section>

      <section className="py-7">
        <T doc={DOC} k="moving.heading" as="h2" className={H2} />
        <T doc={DOC} k="moving.text" as="p" className={P} />
        <div className="grid gap-5 min-[700px]:grid-cols-[minmax(0,340px)_1fr]">
          <canvas ref={snap} className={`${PANEL} aspect-square`} role="img" aria-label="One camera frame of a moving molecule, with the stretch it covered during the exposure and the fitted position marked" />
          <div>
            <div data-knob><RangeSlider label={label.speed} min={0} max={2000} step={50} value={speed} color={C.sky} theme="dark" onChange={setSpeed} /></div>
            <div data-knob><RangeSlider label={label.rate} min={2000} max={50000} step={1000} value={rate} color={C.sky} theme="dark" onChange={setRate} /></div>
            <div data-knob><RangeSlider label={label.open} min={5} max={250} step={5} value={shutter} color={C.sky} theme="dark" onChange={setShutter} /></div>
            <div className="mt-3 mb-4"><GlassButton onClick={() => setRun((r) => r + 1)}><T doc={DOC} k="moving.again" /></GlassButton></div>
            <Stat k="moving.count" value={String(Math.round(rate * tau))} />
            <Stat k="moving.travel" value={nm(track.travel)} color={C.leaf} />
            <Stat k="moving.fitError" value={nm(moved.along)} color={C.accent} />
            <Stat k="moving.momentError" value={nm(moved.instant)} color={C.ink} />
            <Stat k="moving.best" value={Number.isFinite(trading.best) ? `${Math.round(trading.best * 1000)} ms (${nm(trading.bestError)})` : '–'} />
            <Stat k="moving.found" value={`${(track.speed.slope * NM).toFixed(0)} ± ${(track.speed.slopeError * NM).toFixed(0)} nm/s`} />
          </div>
        </div>
        <figure className="m-0 mt-6">
          <canvas ref={trace} className={`${PANEL} h-[280px]`} role="img" aria-label="Position along the track against time: the true path as a straight line and each exposure as a bar at its fitted position" />
          <T doc={DOC} k="moving.track" as="figcaption" className="mt-2 text-[0.85rem] text-dim" />
        </figure>
        <T doc={DOC} k="moving.trade" as="p" className="m-0 mt-6 mb-4" />
        <figure className="m-0">
          <canvas ref={trade} className={`${PANEL} h-[300px]`} role="img" aria-label="Error along the direction of motion against exposure time, on logarithmic axes, with the photon limit, the smear and their combination" />
          <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-[0.85rem] text-muted">
            {([['still', C.leaf], ['smear', C.sky], ['fitted', C.accent], ['total', C.ink]] as const).map(([k, color]) => (
              <span key={k}><span className="mr-2 inline-block size-2.5 rounded-full align-middle" style={{ background: color }} /><T doc={DOC} k={`moving.key.${k}`} /></span>
            ))}
          </div>
          <T doc={DOC} k="moving.curve" as="figcaption" className="mt-2 text-[0.85rem] text-dim" />
        </figure>
        <T doc={DOC} k="moving.caveat" as="p" className={`${NOTE} mt-4`} />
      </section>

      <section className="py-7">
        <T doc={DOC} k="how.heading" as="h2" className={H2} />
        <ol className="m-0 list-decimal pl-5">
          {content.how.items.map((_, i) => (
            <li key={i} className="mb-2"><T doc={DOC} k={`how.items.${i}`} /></li>
          ))}
        </ol>
        <T doc={DOC} k="how.source" as="p" className={`${NOTE} mt-4`} />
        <p className="mt-8 mb-0 text-[0.9rem]"><a href="/projects/">← All projects</a></p>
      </section>
    </Layout>
  )
}

mount(<Localize />, { [DOC]: content })
