// voice-worklet.js — the live voice. The browser's audio thread calls process()
// every 128 samples (about 3 ms) and plays whatever is written into `out`.
//
// Same chain as synthVowel in dsp.js, but endless: every stage keeps the tail of
// its last block (phase, last source sample, two outputs per resonator), which
// is what lets consecutive blocks join with no seam.

var UPPER_FORMANTS = [2500, 3500];  // F3 and F4 stay fixed

class Voice extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return ["f1", "f2", "pitch", "level"].map(function (name) {
      return { name: name, defaultValue: name === "level" ? 0 : 500, automationRate: "k-rate" };
    });
  }

  constructor() {
    super();
    this.tilt = Math.pow(0.97, 16000 / sampleRate);  // same softening per second at any sample rate
    this.noise = 1e-3 / (1 - 0.97);
    this.phase = 1;          // position within the current pitch period (0 to 1)
    this.last = 0;           // last sample of the softened source
    this.y1 = [0, 0, 0, 0];  // each resonator's previous output...
    this.y2 = [0, 0, 0, 0];  // ...and the one before it
    this.peak = 0;           // recent loudest sample, to keep the volume steady
    this.scale = 0;          // gain at the end of the previous block
    this.seed = 1;
    this.buffer = new Float64Array(128);
  }

  uniform() {
    this.seed = (this.seed * 1664525 + 1013904223) >>> 0;
    return this.seed / 4294967296;
  }

  process(inputs, outputs, params) {
    var out = outputs[0][0], n = out.length, level = params.level[0];
    if (level < 1e-4 && this.scale === 0) return true;  // silent: leave the zeros
    if (this.buffer.length !== n) this.buffer = new Float64Array(n);
    var x = this.buffer, t;

    // Vocal cords: a click per pitch period, softened by a leaky running sum.
    var step = params.pitch[0] / sampleRate;
    for (t = 0; t < n; t++) {
      var click = 0;
      if (this.phase >= 1) { this.phase -= 1; click = 1; }
      this.phase += step;
      this.last = click - step + this.tilt * this.last;
      var breath = (this.uniform() + this.uniform() + this.uniform() + this.uniform() - 2) * 1.7320508;
      x[t] = this.last + this.noise * breath;
    }

    // Vocal tract: y[t] = a*x[t] + b*y[t-1] + c*y[t-2], once per formant.
    var formants = [params.f1[0], params.f2[0], UPPER_FORMANTS[0], UPPER_FORMANTS[1]];
    for (var i = 0; i < formants.length; i++) {
      var hz = formants[i];
      var r = Math.exp(-Math.PI * (60 + hz / 25) / sampleRate);
      var b = 2 * r * Math.cos(2 * Math.PI * hz / sampleRate), c = -r * r, a = 1 - b - c;
      var y1 = this.y1[i], y2 = this.y2[i];
      for (t = 0; t < n; t++) {
        var y = a * x[t] + b * y1 + c * y2;
        y2 = y1; y1 = y; x[t] = y;
      }
      this.y1[i] = y1; this.y2[i] = y2;
    }

    // Volume: follow the recent peak, and ramp the gain across the block so
    // starting, stopping and loudness changes never click.
    var loudest = 1e-9;
    for (t = 0; t < n; t++) loudest = Math.max(loudest, Math.abs(x[t]));
    this.peak = Math.max(loudest, this.peak * Math.pow(0.9, n / sampleRate / 0.032));
    var target = level < 1e-4 ? 0 : 0.4 * level / this.peak;
    var slope = (target - this.scale) / n;
    for (t = 0; t < n; t++) out[t] = x[t] * (this.scale + slope * (t + 1));
    this.scale = target;
    return true;
  }
}

registerProcessor("voice", Voice);
