// dsp.js — the signal processing behind the vowel knobs, with no dependencies.
//
//   synthVowel       buzz -> soften -> one resonator per formant (what you hear)
//   fftMagnitude     the spectrum of a chunk of sound
//   heardFormants    linear prediction (LPC): recover the formants from the sound alone
//
// The live sound is made by the same equations in voice-worklet.js. This file
// makes a short clip at 16 kHz for the pictures and for the tracker to listen to.

var DSP = (function () {
  var RATE = 16000;
  var TILT = 0.97;            // how much of each sample the softened source keeps from the last
  var NOISE = 1e-3 / (1 - TILT);  // a little breath

  // Typical formant bandwidth: higher formants ring for a shorter time, so are wider.
  function bandwidth(hz) { return 60 + hz / 25; }

  // (a, b, c) for  y[t] = a*x[t] + b*y[t-1] + c*y[t-2].
  // b and c place a pair of poles at radius r and angle w: the filter rings at w,
  // and r (just under 1) sets how sharp the peak is. a leaves low frequencies unchanged.
  function resonatorCoefficients(hz, bw, rate) {
    var r = Math.exp(-Math.PI * bw / rate);
    var w = 2 * Math.PI * hz / rate;
    var b = 2 * r * Math.cos(w), c = -r * r;
    return [1 - b - c, b, c];
  }

  // How much one resonator amplifies frequency f (a gain, not dB).
  function resonatorResponse(f, hz, bw, rate) {
    var k = resonatorCoefficients(hz, bw, rate);
    var w = 2 * Math.PI * f / rate;
    // |a / (1 - b z - c z^2)| with z = e^{-jw}
    var re = 1 - k[1] * Math.cos(w) - k[2] * Math.cos(2 * w);
    var im = k[1] * Math.sin(w) + k[2] * Math.sin(2 * w);
    return k[0] / Math.sqrt(re * re + im * im);
  }

  // How much the softened pulse source contains of frequency f.
  function sourceResponse(f, rate) {
    var w = 2 * Math.PI * f / rate;
    var re = 1 - TILT * Math.cos(w), im = TILT * Math.sin(w);
    return 1 / Math.sqrt(re * re + im * im);
  }

  // A steady vowel: n samples at 16 kHz, centered on zero, peak 0.5.
  function synthVowel(formants, f0, n) {
    var x = new Float64Array(n);
    var step = f0 / RATE, phase = 1, last = 0, seed = 1;
    function uniform() { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }
    for (var t = 0; t < n; t++) {
      // Vocal cords: a click each time the phase completes a pitch period...
      var click = 0;
      if (phase >= 1) { phase -= 1; click = 1; }
      phase += step;
      // ...softened by a leaky running sum (minus the average, to stay centered on zero).
      last = click - step + TILT * last;
      var breath = (uniform() + uniform() + uniform() + uniform() - 2) * 1.7320508;
      x[t] = last + NOISE * breath;
    }
    // Vocal tract: one resonator per formant, each fed by the one before.
    for (var i = 0; i < formants.length; i++) {
      var k = resonatorCoefficients(formants[i], bandwidth(formants[i]), RATE);
      var y1 = 0, y2 = 0;
      for (t = 0; t < n; t++) {
        var y = k[0] * x[t] + k[1] * y1 + k[2] * y2;
        y2 = y1; y1 = y; x[t] = y;
      }
    }
    var mean = 0, peak = 0;
    for (t = 0; t < n; t++) mean += x[t];
    mean /= n;
    for (t = 0; t < n; t++) { x[t] -= mean; peak = Math.max(peak, Math.abs(x[t])); }
    for (t = 0; t < n; t++) x[t] *= 0.5 / peak;
    return x;
  }

  function hann(n) {
    var w = new Float64Array(n);
    for (var i = 0; i < n; i++) w[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / n);
    return w;
  }

  // Magnitude spectrum of x[start .. start+n) under a Hann window; n must be a power of two.
  function fftMagnitude(x, start, n) {
    var re = new Float64Array(n), im = new Float64Array(n), w = hann(n), i, j, bit;
    for (i = 0; i < n; i++) re[i] = x[start + i] * w[i];
    for (i = 1, j = 0; i < n; i++) {           // bit-reversal reordering
      for (bit = n >> 1; j & bit; bit >>= 1) j ^= bit;
      j ^= bit;
      if (i < j) { var tmp = re[i]; re[i] = re[j]; re[j] = tmp; }
    }
    for (var size = 2; size <= n; size <<= 1) {  // butterflies, doubling the block size each pass
      var half = size >> 1, angle = -2 * Math.PI / size;
      for (var s = 0; s < n; s += size) {
        for (var k = 0; k < half; k++) {
          var cr = Math.cos(angle * k), ci = Math.sin(angle * k);
          var a = s + k, b = a + half;
          var tr = re[b] * cr - im[b] * ci, ti = re[b] * ci + im[b] * cr;
          re[b] = re[a] - tr; im[b] = im[a] - ti;
          re[a] += tr; im[a] += ti;
        }
      }
    }
    var mag = new Float64Array(n / 2 + 1);
    for (i = 0; i <= n / 2; i++) mag[i] = Math.sqrt(re[i] * re[i] + im[i] * im[i]);
    return mag;
  }

  // Linear prediction: the a[1..p] that best fit x[t] = -(a[1] x[t-1] + ... + a[p] x[t-p]),
  // solved from the frame's autocorrelation by the Levinson-Durbin recursion.
  function lpc(frame, order) {
    var n = frame.length, r = new Float64Array(order + 1), i, j;
    for (var lag = 0; lag <= order; lag++) {
      var sum = 0;
      for (i = 0; i + lag < n; i++) sum += frame[i] * frame[i + lag];
      r[lag] = sum;
    }
    r[0] = r[0] * (1 + 1e-9) + 1e-12;          // keeps silent frames solvable
    var a = new Float64Array(order + 1), prev = new Float64Array(order + 1), err = r[0];
    a[0] = 1;
    for (i = 1; i <= order; i++) {
      var acc = r[i];
      for (j = 1; j < i; j++) acc += a[j] * r[i - j];
      var k = -acc / err;
      prev.set(a);
      for (j = 1; j < i; j++) a[j] = prev[j] + k * prev[i - j];
      a[i] = k;
      err *= 1 - k * k;
    }
    return a;
  }

  // All complex roots of z^p + a[1] z^(p-1) + ... + a[p] (Durand-Kerner iteration):
  // start with p guesses on a circle and repeatedly nudge each one by
  // polynomial(guess) / product of its distances to the other guesses.
  function polyRoots(a) {
    var p = a.length - 1, re = new Float64Array(p), im = new Float64Array(p), i, j;
    for (i = 0; i < p; i++) {
      re[i] = 0.9 * Math.cos(2 * Math.PI * i / p + 0.4);
      im[i] = 0.9 * Math.sin(2 * Math.PI * i / p + 0.4);
    }
    for (var iter = 0; iter < 500; iter++) {
      var moved = 0;
      for (i = 0; i < p; i++) {
        var pr = 1, pi = 0, t;
        for (j = 1; j <= p; j++) {             // Horner evaluation of the polynomial
          t = pr * re[i] - pi * im[i] + a[j];
          pi = pr * im[i] + pi * re[i];
          pr = t;
        }
        var dr = 1, di = 0;
        for (j = 0; j < p; j++) {
          if (j === i) continue;
          var ur = re[i] - re[j], ui = im[i] - im[j];
          t = dr * ur - di * ui;
          di = dr * ui + di * ur;
          dr = t;
        }
        var den = dr * dr + di * di;
        var qr = (pr * dr + pi * di) / den, qi = (pi * dr - pr * di) / den;
        re[i] -= qr; im[i] -= qi;
        moved = Math.max(moved, Math.abs(qr) + Math.abs(qi));
      }
      if (moved < 1e-11) break;
    }
    return { re: re, im: im };
  }

  // The formants of one windowed frame, lowest first. A root at radius r and
  // angle w is a resonance at w; only sharp ones (narrow bandwidth) count.
  function frameFormants(frame, rate, order) {
    var roots = polyRoots(lpc(frame, order)), found = [];
    for (var i = 0; i < roots.re.length; i++) {
      if (roots.im[i] <= 0) continue;
      var freq = Math.atan2(roots.im[i], roots.re[i]) * rate / (2 * Math.PI);
      var bw = -Math.log(Math.max(Math.hypot(roots.re[i], roots.im[i]), 1e-12)) * rate / Math.PI;
      if (freq > 90 && freq < rate / 2 - 50 && bw < 400) found.push(freq);
    }
    return found.sort(function (p, q) { return p - q; });
  }

  function median(values) {
    if (!values.length) return NaN;
    var v = values.slice().sort(function (p, q) { return p - q; }), m = v.length >> 1;
    return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
  }

  // What a listener with no access to the knobs would say F1 and F2 are:
  // the median over 25 ms frames from the middle half of the clip.
  function heardFormants(x) {
    var frameLen = 400, hop = 320, order = 2 + RATE / 1000, w = hann(frameLen);
    var pre = new Float64Array(x.length);
    pre[0] = x[0];
    for (var t = 1; t < x.length; t++) pre[t] = x[t] - 0.97 * x[t - 1];  // pre-emphasis undoes the tilt
    var f1 = [], f2 = [], frame = new Float64Array(frameLen);
    for (var start = x.length >> 2; start + frameLen <= x.length - (x.length >> 2); start += hop) {
      for (var i = 0; i < frameLen; i++) frame[i] = pre[start + i] * w[i];
      var f = frameFormants(frame, RATE, order);
      if (f.length > 0) f1.push(f[0]);
      if (f.length > 1) f2.push(f[1]);
    }
    return [median(f1), median(f2)];
  }

  return {
    RATE: RATE, TILT: TILT, bandwidth: bandwidth,
    resonatorCoefficients: resonatorCoefficients, resonatorResponse: resonatorResponse,
    sourceResponse: sourceResponse, synthVowel: synthVowel, fftMagnitude: fftMagnitude,
    lpc: lpc, polyRoots: polyRoots, frameFormants: frameFormants, heardFormants: heardFormants,
  };
})();

if (typeof module !== "undefined") module.exports = DSP;
