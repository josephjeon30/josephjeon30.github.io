// features.js — speech features with no dependencies: sound -> log-mel spectrogram -> MFCCs.
//
// Each function is one stage of the pipeline; analyze() chains them and keeps
// every intermediate result so the page can draw it. Feature tables are flat
// Float32Arrays, one row per frame: value(frame, column) = table[frame * columns + column].

var FEAT = (function () {

  // Boost high frequencies: y[t] = x[t] - coeff * x[t-1]. Speech loses energy as
  // frequency rises; this evens it out so the quiet upper formants are not drowned.
  function preemphasis(x, coeff) {
    var y = new Float32Array(x.length);
    y[0] = x[0];
    for (var t = 1; t < x.length; t++) y[t] = x[t] - coeff * x[t - 1];
    return y;
  }

  // Hann window: tapers a frame to zero at both edges, so that cutting the
  // signal into pieces does not add frequencies that were never there.
  function hann(n) {
    var w = new Float32Array(n);
    for (var i = 0; i < n; i++) w[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / n);
    return w;
  }

  // In-place fast Fourier transform of re + i*im; the length must be a power of two.
  function fft(re, im) {
    var n = re.length, i, j, bit, tmp;
    for (i = 1, j = 0; i < n; i++) {             // reorder by bit-reversed index
      for (bit = n >> 1; j & bit; bit >>= 1) j ^= bit;
      j ^= bit;
      if (i < j) { tmp = re[i]; re[i] = re[j]; re[j] = tmp; tmp = im[i]; im[i] = im[j]; im[j] = tmp; }
    }
    for (var size = 2; size <= n; size <<= 1) {   // combine pairs, then fours, then eights...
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
  }

  function hzToMel(hz) { return 2595 * Math.log10(1 + hz / 700); }
  function melToHz(mel) { return 700 * (Math.pow(10, mel / 2595) - 1); }

  // The nMels + 2 frequencies where the triangles start, peak and end.
  function melEdges(nMels, rate) {
    var top = hzToMel(rate / 2), edges = new Float64Array(nMels + 2);
    for (var i = 0; i < nMels + 2; i++) edges[i] = melToHz(top * i / (nMels + 1));
    return edges;
  }

  // Triangular filters evenly spaced on the mel scale: [nMels x (nFft/2 + 1)].
  // Filter m rises from center m-1 to its own center, then falls to center m+1,
  // so neighbours overlap by half and the narrow filters sit at low frequencies.
  function melFilterbank(nMels, nFft, rate) {
    var bins = nFft / 2 + 1, edges = melEdges(nMels, rate), fb = new Float32Array(nMels * bins);
    for (var m = 0; m < nMels; m++) {
      var left = edges[m], center = edges[m + 1], right = edges[m + 2];
      for (var b = 0; b < bins; b++) {
        var hz = b * rate / nFft;
        var v = Math.min((hz - left) / (center - left), (right - hz) / (right - center));
        if (v > 0) fb[m * bins + b] = v;
      }
    }
    return fb;
  }

  // Orthonormal DCT-II basis: [nOut x nIn]. Row k is a cosine with k half-cycles,
  // so row 0 measures the average level, row 1 the tilt, row 2 one bump, and so on.
  function dctMatrix(nOut, nIn) {
    var d = new Float32Array(nOut * nIn);
    for (var k = 0; k < nOut; k++) {
      var scale = Math.sqrt((k === 0 ? 1 : 2) / nIn);
      for (var n = 0; n < nIn; n++) d[k * nIn + n] = scale * Math.cos(Math.PI * k * (2 * n + 1) / (2 * nIn));
    }
    return d;
  }

  // The whole pipeline. options: nMels (40), nMfcc (13), preemph (0.97; 0 turns it off),
  // frameMs (25), hopMs (10).
  function analyze(x, rate, options) {
    options = options || {};
    var nMels = options.nMels || 40, nMfcc = Math.min(options.nMfcc || 13, nMels);
    var coeff = options.preemph == null ? 0.97 : options.preemph;
    var frameLen = Math.round(rate * (options.frameMs || 25) / 1000);
    var hop = Math.round(rate * (options.hopMs || 10) / 1000);
    var nFft = 1; while (nFft < frameLen) nFft <<= 1;   // next power of two
    var bins = nFft / 2 + 1;
    if (x.length < frameLen) throw new Error("clip is shorter than one frame");

    var emphasized = coeff ? preemphasis(x, coeff) : Float32Array.from(x);
    var frames = 1 + Math.floor((x.length - frameLen) / hop);   // the ragged tail is dropped
    var window = hann(frameLen), fb = melFilterbank(nMels, nFft, rate), dct = dctMatrix(nMfcc, nMels);
    var power = new Float32Array(frames * bins), logMel = new Float32Array(frames * nMels);
    var mfcc = new Float32Array(frames * nMfcc);
    var re = new Float64Array(nFft), im = new Float64Array(nFft), f, i, m, k, sum;

    for (f = 0; f < frames; f++) {
      // 1. frame and window (zero-padded up to the FFT size)
      re.fill(0); im.fill(0);
      for (i = 0; i < frameLen; i++) re[i] = emphasized[f * hop + i] * window[i];
      // 2. power at each frequency
      fft(re, im);
      for (i = 0; i < bins; i++) power[f * bins + i] = re[i] * re[i] + im[i] * im[i];
      // 3. pool the frequencies into mel bands, and 4. take the log
      for (m = 0; m < nMels; m++) {
        sum = 0;
        for (i = 0; i < bins; i++) sum += power[f * bins + i] * fb[m * bins + i];
        logMel[f * nMels + m] = Math.log(sum + 1e-10);
      }
      // 5. describe the shape of that log spectrum with a few cosines
      for (k = 0; k < nMfcc; k++) {
        sum = 0;
        for (m = 0; m < nMels; m++) sum += logMel[f * nMels + m] * dct[k * nMels + m];
        mfcc[f * nMfcc + k] = sum;
      }
    }
    return { rate: rate, frames: frames, frameLen: frameLen, hop: hop, nFft: nFft, bins: bins, nMels: nMels,
             nMfcc: nMfcc, emphasized: emphasized, window: window, filterbank: fb, dct: dct,
             power: power, logMel: logMel, mfcc: mfcc };
  }

  // The log-mel frame that the kept MFCCs describe: the smooth shape, minus the fine ripple.
  function smoothFromMfcc(result, frame) {
    var out = new Float32Array(result.nMels);
    for (var m = 0; m < result.nMels; m++) {
      var sum = 0;
      for (var k = 0; k < result.nMfcc; k++) sum += result.mfcc[frame * result.nMfcc + k] * result.dct[k * result.nMels + m];
      out[m] = sum;
    }
    return out;
  }

  return { preemphasis: preemphasis, hann: hann, fft: fft, hzToMel: hzToMel, melToHz: melToHz, melEdges: melEdges,
           melFilterbank: melFilterbank, dctMatrix: dctMatrix, analyze: analyze, smoothFromMfcc: smoothFromMfcc };
})();

if (typeof module !== "undefined") module.exports = FEAT;
