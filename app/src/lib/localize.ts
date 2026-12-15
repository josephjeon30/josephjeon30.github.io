// Single-molecule localization, from first principles.
//
// One fluorescent molecule is far smaller than the wavelength of its own light, so a
// microscope shows it as a blurred spot a few hundred nanometres wide. This file simulates
// that spot on a camera, pixel by pixel and photon by photon, and then finds where the
// molecule was by fitting the spot. Everything is plain arithmetic: no libraries.
//
// Units: positions are in camera pixels, with pixel (i, j) covering [i-0.5, i+0.5].

/** A repeatable random number generator (mulberry32), so a run can be replayed. */
export function rng(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** A standard normal draw (Box–Muller). */
export function normal(rand: () => number) {
  const u = 1 - rand(), v = rand()
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v)
}

/** How many photons arrive when `mean` are expected: a Poisson draw. */
export function poisson(mean: number, rand: () => number) {
  if (mean <= 0) return 0
  if (mean < 50) {                       // Knuth: multiply uniforms until the product drops below e^-mean
    const limit = Math.exp(-mean)
    let k = 0, p = rand()
    while (p > limit) { k++; p *= rand() }
    return k
  }
  // Large means: a Poisson is close to a normal with the same mean and variance.
  return Math.max(0, Math.round(mean + Math.sqrt(mean) * normal(rand)))
}

/** The error function, to about 1e-7 (Abramowitz and Stegun 7.1.26). */
export function erf(x: number) {
  const s = x < 0 ? -1 : 1, z = Math.abs(x)
  const t = 1 / (1 + 0.3275911 * z)
  const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-z * z)
  return s * y
}

export interface Spot { x: number; y: number; photons: number; background: number }

const SQRT2 = Math.SQRT2, SQRT2PI = Math.sqrt(2 * Math.PI)

/** The share of a Gaussian spot centred at `c` that lands in pixel `i` along one axis. */
function share(i: number, c: number, sigma: number) {
  return 0.5 * (erf((i + 0.5 - c) / (SQRT2 * sigma)) - erf((i - 0.5 - c) / (SQRT2 * sigma)))
}
/** How that share changes as the centre moves: first and second derivative. */
function dShare(i: number, c: number, sigma: number) {
  const a = i - 0.5 - c, b = i + 0.5 - c
  return (Math.exp(-a * a / (2 * sigma * sigma)) - Math.exp(-b * b / (2 * sigma * sigma))) / (SQRT2PI * sigma)
}
function d2Share(i: number, c: number, sigma: number) {
  const a = i - 0.5 - c, b = i + 0.5 - c
  return (a * Math.exp(-a * a / (2 * sigma * sigma)) - b * Math.exp(-b * b / (2 * sigma * sigma))) / (SQRT2PI * sigma * sigma * sigma)
}

/** The photons each pixel of a size×size camera expects from one spot. */
export function expected(spot: Spot, sigma: number, size: number) {
  const out = new Float64Array(size * size)
  const ex = new Float64Array(size), ey = new Float64Array(size)
  for (let i = 0; i < size; i++) { ex[i] = share(i, spot.x, sigma); ey[i] = share(i, spot.y, sigma) }
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) out[j * size + i] = spot.photons * ex[i] * ey[j] + spot.background
  return out
}

/** One camera exposure: the expected image with photon-counting noise. */
export function expose(spot: Spot, sigma: number, size: number, rand: () => number) {
  const mean = expected(spot, sigma, size), out = new Float64Array(mean.length)
  for (let k = 0; k < mean.length; k++) out[k] = poisson(mean[k], rand)
  return out
}

/** The simplest estimate: the brightness-weighted centre, after subtracting the edge level. */
export function centroid(image: Float64Array, size: number): { x: number; y: number } {
  const edge: number[] = []
  for (let i = 0; i < size; i++) edge.push(image[i], image[(size - 1) * size + i], image[i * size], image[i * size + size - 1])
  edge.sort((a, b) => a - b)
  const base = edge[edge.length >> 1]
  let sx = 0, sy = 0, s = 0
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const v = Math.max(0, image[j * size + i] - base)
    sx += v * i; sy += v * j; s += v
  }
  return s > 0 ? { x: sx / s, y: sy / s } : { x: (size - 1) / 2, y: (size - 1) / 2 }
}

/**
 * The best estimate: the position, brightness and background that make the observed
 * photon counts most likely (maximum likelihood for Poisson noise). Each pass nudges one
 * number at a time by Newton's method, as in Smith et al., Nature Methods 7, 373 (2010).
 */
export function fit(image: Float64Array, size: number, sigma: number, passes = 30): Spot {
  const start = centroid(image, size)
  let lo = Infinity, total = 0
  for (const v of image) { if (v < lo) lo = v; total += v }
  const p: Spot = { x: start.x, y: start.y, background: Math.max(lo, 0.1), photons: Math.max(total - lo * size * size, 10) }
  const ex = new Float64Array(size), ey = new Float64Array(size)
  const dx = new Float64Array(size), dy = new Float64Array(size), ddx = new Float64Array(size), ddy = new Float64Array(size)

  for (let pass = 0; pass < passes; pass++) {
    for (let i = 0; i < size; i++) {
      ex[i] = share(i, p.x, sigma); ey[i] = share(i, p.y, sigma)
      dx[i] = dShare(i, p.x, sigma); dy[i] = dShare(i, p.y, sigma)
      ddx[i] = d2Share(i, p.x, sigma); ddy[i] = d2Share(i, p.y, sigma)
    }
    const num = [0, 0, 0, 0], den = [0, 0, 0, 0]
    for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
      const mu = Math.max(p.photons * ex[i] * ey[j] + p.background, 1e-9)
      const d = image[j * size + i]
      const a = d / mu - 1, b = d / (mu * mu)
      const g = [p.photons * dx[i] * ey[j], p.photons * ex[i] * dy[j], ex[i] * ey[j], 1]      // slope of mu in x, y, photons, background
      const h = [p.photons * ddx[i] * ey[j], p.photons * ex[i] * ddy[j], 0, 0]                 // its curvature
      for (let k = 0; k < 4; k++) { num[k] += g[k] * a; den[k] += h[k] * a - g[k] * g[k] * b }
    }
    const step = num.map((n, k) => (den[k] !== 0 ? n / den[k] : 0))
    const moved = Math.abs(step[0]) + Math.abs(step[1])
    p.x -= Math.max(-1, Math.min(1, step[0]))
    p.y -= Math.max(-1, Math.min(1, step[1]))
    p.photons = Math.max(1, p.photons - Math.max(-p.photons / 2, Math.min(p.photons, step[2])))
    p.background = Math.max(0.01, p.background - Math.max(-p.background, Math.min(p.background / 2 + 1, step[3])))
    if (moved < 1e-6) break
  }
  return p
}

/** Solve a small linear system's inverse by Gauss–Jordan elimination. */
function invert(m: number[][]) {
  const n = m.length, a = m.map((row, i) => [...row, ...row.map((_, j) => (i === j ? 1 : 0))])
  for (let c = 0; c < n; c++) {
    let best = c
    for (let r = c + 1; r < n; r++) if (Math.abs(a[r][c]) > Math.abs(a[best][c])) best = r
    ;[a[c], a[best]] = [a[best], a[c]]
    const d = a[c][c]
    for (let k = 0; k < 2 * n; k++) a[c][k] /= d
    for (let r = 0; r < n; r++) if (r !== c) {
      const f = a[r][c]
      for (let k = 0; k < 2 * n; k++) a[r][k] -= f * a[c][k]
    }
  }
  return a.map((row) => row.slice(n))
}

/**
 * The best precision any unbiased method can reach for this spot: the Cramér–Rao bound.
 * It comes from the Fisher information, which adds up how sharply each pixel's expected
 * count responds to a small shift. Returns the standard deviation of x, in pixels.
 */
export function bound(spot: Spot, sigma: number, size: number) {
  const info = [0, 1, 2, 3].map(() => [0, 0, 0, 0])
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const ex = share(i, spot.x, sigma), ey = share(j, spot.y, sigma)
    const mu = spot.photons * ex * ey + spot.background
    const g = [spot.photons * dShare(i, spot.x, sigma) * ey, spot.photons * ex * dShare(j, spot.y, sigma), ex * ey, 1]
    for (let a = 0; a < 4; a++) for (let b = 0; b < 4; b++) info[a][b] += g[a] * g[b] / mu
  }
  return Math.sqrt(invert(info)[0][0])
}

/** Repeat the experiment many times and measure how far each method lands from the truth. */
export function trials(spot: Spot, sigma: number, size: number, count: number, rand: () => number) {
  const fits: { x: number; y: number }[] = [], centres: { x: number; y: number }[] = []
  let f2 = 0, c2 = 0
  for (let t = 0; t < count; t++) {
    const image = expose(spot, sigma, size, rand)
    const f = fit(image, size, sigma), c = centroid(image, size)
    fits.push({ x: f.x - spot.x, y: f.y - spot.y }); centres.push({ x: c.x - spot.x, y: c.y - spot.y })
    f2 += (f.x - spot.x) ** 2; c2 += (c.x - spot.x) ** 2
  }
  return { fits, centres, fitError: Math.sqrt(f2 / count), centroidError: Math.sqrt(c2 / count) }
}
