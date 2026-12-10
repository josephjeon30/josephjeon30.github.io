// featureView.js — everything the feature pipeline page draws, kept as plain JavaScript.
//
// The React page owns the controls and the text; this owns the six canvases. Give it
// the canvas elements and it returns the handful of actions the controls call.
//
//   els:   { wave, frame, spectrum, bands, logmel, mfcc }  canvas elements
//   hooks: { onStatus(text), onReadout(text), onRecording(on) }

import FEAT from './features.js'

export function createFeatureView(els, hooks) {
    var RATE = 16000, MAX_SECONDS = 6;
    var $ = function (id) { return els[id]; };
    var color = function (name) { return getComputedStyle(document.documentElement).getPropertyValue(name).trim(); };
    var C = { fg: color("--color-ink"), muted: color("--color-muted"), accent: color("--color-accent"), border: color("--color-rule"),
              bar: color("--color-dim"), cool: color("--color-sky") };
    var options = { nMels: 40, nMfcc: 13, preemph: true };
    var PADL = 46, PADR = 8;                 // shared by the three time views so their cursors line up
    var clip = null, labels = [], result = null, frame = 0;

    // ---------- demo sounds, made from a buzz, noise and resonators ----------
    function coefficients(hz, bw) {
      var r = Math.exp(-Math.PI * bw / RATE), b = 2 * r * Math.cos(2 * Math.PI * hz / RATE), c = -r * r;
      return [1 - b - c, b, c];
    }
    function builder(secondsLong) {
      var x = new Float32Array(Math.round(secondsLong * RATE)), seed = 3, labels = [];
      function noise() { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2147483648 - 1; }
      function envelope(t, t0, t1) { return Math.max(0, Math.min(1, (t - t0) / 0.03, (t1 - t) / 0.05)); }
      // keys: [time, value, value, ...]; the values move in straight lines between keys.
      function glide(keys, t) {
        var k = 1; while (k < keys.length - 1 && keys[k][0] < t) k++;
        var w = Math.max(0, Math.min(1, (t - keys[k - 1][0]) / (keys[k][0] - keys[k - 1][0])));
        return keys[k].slice(1).map(function (v, i) { return keys[k - 1][i + 1] + w * (v - keys[k - 1][i + 1]); });
      }
      function mixIn(part, start, peak, name, t0, t1) {
        var m = 1e-9, n;
        for (n = 0; n < part.length; n++) m = Math.max(m, Math.abs(part[n]));
        for (n = 0; n < part.length; n++) x[start + n] += part[n] * peak / m;
        if (name) labels.push([t0, t1, name]);
      }
      // A voiced sound: clicks at the pitch, softened, through resonators at the formants.
      function voiced(name, keys, pitch0, pitch1, peak) {
        var t0 = keys[0][0], t1 = keys[keys.length - 1][0], start = Math.round(t0 * RATE);
        var part = new Float32Array(Math.round(t1 * RATE) - start), phase = 1, last = 0, y1 = [0, 0, 0, 0], y2 = [0, 0, 0, 0], co = [];
        for (var n = 0; n < part.length; n++) {
          var t = (start + n) / RATE, u = (t - t0) / (t1 - t0);
          if ((n & 31) === 0) {              // move the resonators every 2 ms
            co = glide(keys, t).map(function (hz) { return coefficients(hz, 60 + hz / 25); });
            co.push(coefficients(3500, 200));
          }
          var step = (pitch0 + u * (pitch1 - pitch0)) / RATE, click = 0;
          if (phase >= 1) { phase -= 1; click = 1; }
          phase += step;
          last = click - step + 0.97 * last;
          var v = last + 0.02 * noise();
          for (var i = 0; i < 4; i++) { var y = co[i][0] * v + co[i][1] * y1[i] + co[i][2] * y2[i]; y2[i] = y1[i]; y1[i] = y; v = y; }
          part[n] = v * envelope(t, t0, t1);
        }
        mixIn(part, start, peak, name, t0, t1);
      }
      // A hiss: noise with its low end removed (differenced `sharp` times), through two
      // resonators side by side. Where those sit decides which sibilant it is.
      // buzzHz, if given, makes the hiss pulse at the pitch, as in "z".
      function hiss(name, keys, widths, sharp, peak, buzzHz) {
        var t0 = keys[0][0], t1 = keys[keys.length - 1][0], start = Math.round(t0 * RATE);
        var part = new Float32Array(Math.round(t1 * RATE) - start), prev = [0, 0], y1 = [0, 0], y2 = [0, 0], co = [];
        for (var n = 0; n < part.length; n++) {
          var t = (start + n) / RATE;
          if ((n & 31) === 0) co = glide(keys, t).map(function (hz, i) { return coefficients(hz, widths[i]); });
          var v = noise(), out = 0;
          for (var d = 0; d < sharp; d++) { var diff = v - prev[d]; prev[d] = v; v = diff; }
          for (var i = 0; i < 2; i++) { var y = co[i][0] * v + co[i][1] * y1[i] + co[i][2] * y2[i]; y2[i] = y1[i]; y1[i] = y; out += y; }
          if (buzzHz) out *= 0.55 + 0.45 * Math.sin(2 * Math.PI * buzzHz * t);
          part[n] = out * envelope(t, t0, t1);
        }
        mixIn(part, start, peak, name, t0, t1);
      }
      return { x: x, labels: labels, voiced: voiced, hiss: hiss };
    }
    var EE = [270, 2290, 3010], AH = [730, 1090, 2440], OO = [300, 870, 2240];
    var S = [5200, 6800], S_WIDE = [1000, 1400], SH = [2300, 3300], SH_WIDE = [400, 700];
    var HUM = [250, 1400, 2500];             // the low voiced band under "z" and "zh"
    function at(t, values) { return [t].concat(values); }

    function demoVowels() {
      var b = builder(2.45);
      b.voiced(null, [at(0.05, EE), at(0.5, EE), at(0.68, AH), at(1.05, AH), at(1.23, OO), at(1.6, OO)], 140, 100, 0.6);
      b.labels.push([0.05, 0.55, "ee"], [0.68, 1.1, "ah"], [1.23, 1.6, "oo"]);
      b.hiss("s", [at(1.72, S), at(2.0, S)], S_WIDE, 2, 0.22);
      b.voiced("ah", [at(2.06, AH), at(2.4, AH)], 120, 95, 0.55);
      return b;
    }
    // "see", "she", "zoo", "zh-ah", then an s sliding down into sh.
    function demoSibilants() {
      var b = builder(3.35);
      b.hiss("s", [at(0.05, S), at(0.27, S)], S_WIDE, 2, 0.2);
      b.voiced("ee", [at(0.24, EE), at(0.55, EE)], 130, 115, 0.6);
      b.hiss("sh", [at(0.70, SH), at(0.92, SH)], SH_WIDE, 1, 0.26);
      b.voiced("ee", [at(0.89, EE), at(1.2, EE)], 130, 115, 0.6);
      b.hiss("z", [at(1.35, S), at(1.57, S)], S_WIDE, 2, 0.12, 120);
      b.voiced(null, [at(1.35, HUM), at(1.57, HUM)], 120, 120, 0.12);
      b.voiced("oo", [at(1.54, OO), at(1.85, OO)], 120, 105, 0.6);
      b.hiss("zh", [at(2.0, SH), at(2.22, SH)], SH_WIDE, 1, 0.15, 115);
      b.voiced(null, [at(2.0, HUM), at(2.22, HUM)], 115, 115, 0.12);
      b.voiced("ah", [at(2.19, AH), at(2.5, AH)], 115, 100, 0.6);
      b.hiss("s → sh", [at(2.7, S), at(2.85, S), at(3.1, SH), at(3.25, SH)], [700, 1000], 1, 0.22);
      return b;
    }
    var DEMOS = {
      vowels: [demoVowels, "the vowel demo: a synthetic “ee-ah-oo”, an “s”, then “ah”"],
      sibilants: [demoSibilants, "the sibilant demo: “see”, “she”, “zoo”, “zh-ah”, then s sliding into sh"],
    };
    function showDemo(which) { var b = DEMOS[which][0](); setClip(b.x, DEMOS[which][1], b.labels); }

    // ---------- other sources ----------
    var audio = null;
    function context() {
      if (!audio) audio = new (window.AudioContext || window.webkitAudioContext)();
      if (audio.state === "suspended") audio.resume();
      return audio;
    }
    // Any decoded audio -> mono float samples at 16 kHz.
    function to16k(buffer) {
      var seconds = Math.min(buffer.duration, MAX_SECONDS);
      var off = new OfflineAudioContext(1, Math.ceil(seconds * RATE), RATE), src = off.createBufferSource();
      src.buffer = buffer; src.connect(off.destination); src.start();
      return off.startRendering().then(function (out) { return out.getChannelData(0).slice(); });
    }
    function loadBytes(bytes, name) {
      return context().decodeAudioData(bytes).then(to16k).then(function (x) {
        setClip(x, name);
      }).catch(function () { status("Could not read that as audio."); });
    }
    function record() {
      if (!navigator.mediaDevices || !window.MediaRecorder) { status("This browser cannot record here."); return; }
      hooks.onRecording(true);
      navigator.mediaDevices.getUserMedia({ audio: true }).then(function (stream) {
        var recorder = new MediaRecorder(stream), chunks = [];
        recorder.ondataavailable = function (e) { chunks.push(e.data); };
        recorder.onstop = function () {
          stream.getTracks().forEach(function (track) { track.stop(); });
          hooks.onRecording(false);
          new Blob(chunks, { type: recorder.mimeType }).arrayBuffer().then(function (b) { return loadBytes(b, "your recording"); });
        };
        status("Recording: speak now.");
        recorder.start();
        setTimeout(function () { recorder.stop(); }, 2500);
      }).catch(function () { hooks.onRecording(false); status("Microphone not available or not allowed."); });
    }
    function play() {
      if (!clip) return;
      var ctx = context(), buffer = ctx.createBuffer(1, clip.length, RATE), src = ctx.createBufferSource();
      buffer.copyToChannel(clip, 0);
      src.buffer = buffer; src.connect(ctx.destination); src.start();
    }
    function status(text) { hooks.onStatus(text); }

    // ---------- analysis ----------
    function setClip(x, name, spans) {
      if (x.length < RATE * 0.03) { status("That clip is too short: it needs at least 25 ms."); return; }
      clip = x;
      labels = spans || [];
      status("Showing " + name + ".");
      analyze(true);
    }
    function analyze(resetFrame) {
      var nMels = options.nMels, nMfcc = Math.min(options.nMfcc, nMels);   // cannot keep more coefficients than bands
      result = FEAT.analyze(clip, RATE, { nMels: nMels, nMfcc: nMfcc, preemph: options.preemph ? 0.97 : 0 });
      // Loudest value anywhere, and 14 natural-log units (about 60 dB) below it, set the shading range.
      var hi = -Infinity, i;
      for (i = 0; i < result.logMel.length; i++) hi = Math.max(hi, result.logMel[i]);
      result.hi = hi; result.lo = hi - 14;
      var maxPower = 0;
      for (i = 0; i < result.power.length; i++) maxPower = Math.max(maxPower, result.power[i]);
      result.maxPower = maxPower || 1;
      var mags = [];
      for (var f = 0; f < result.frames; f++) for (var k = 1; k < result.nMfcc; k++) mags.push(Math.abs(result.mfcc[f * result.nMfcc + k]));
      mags.sort(function (p, q) { return p - q; });
      result.mfccScale = mags[Math.floor(mags.length * 0.98)] || 1;
      if (resetFrame) frame = Math.round(result.frames * 0.12);
      frame = Math.min(frame, result.frames - 1);
      heatLogMel = heatMfcc = null;
      draw();
    }

    // ---------- drawing ----------
    function fit(canvas) {
      var dpr = window.devicePixelRatio || 1, w = canvas.clientWidth, h = canvas.clientHeight;
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
      }
      var g = canvas.getContext("2d");
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, w, h);
      g.font = "11.5px -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif";
      g.lineWidth = 1;
      return { g: g, w: w, h: h };
    }
    function seconds() { return clip.length / RATE; }
    function timeX(t, w) { return PADL + (w - PADL - PADR) * t / seconds(); }
    function frameTime(f) { return (f * result.hop + result.frameLen / 2) / RATE; }   // center of frame f
    function mix(a, b, u) { return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u]; }
    // Heatmap colors come from the site theme: the panel color for "nothing", up to the text color for "most".
    function rgb(name) {
      var g = document.createElement("canvas").getContext("2d");
      g.fillStyle = color(name); g.fillRect(0, 0, 1, 1);
      var d = g.getImageData(0, 0, 1, 1).data;
      return [d[0], d[1], d[2]];
    }
    var BASE = rgb("--color-page"), WARM = rgb("--color-accent"), PEAK = rgb("--color-ink"), COOL = rgb("--color-sky");
    function loudness(u) { u = Math.max(0, Math.min(1, u)); return u < 0.55 ? mix(BASE, WARM, u / 0.55) : mix(WARM, PEAK, (u - 0.55) / 0.45); }
    function signed(u) { u = Math.max(-1, Math.min(1, u)); u = Math.sign(u) * Math.pow(Math.abs(u), 0.6);   // lift small values so they show
      return u < 0 ? mix(BASE, COOL, -u) : mix(BASE, WARM, u); }

    function cursor(g, w, top, bottom) {
      var x = timeX(frameTime(frame), w);
      g.strokeStyle = C.fg; g.lineWidth = 1.5;
      g.beginPath(); g.moveTo(x, top); g.lineTo(x, bottom); g.stroke();
    }

    function drawWave() {
      var c = fit($("wave")), g = c.g, top = 16, base = c.h - 18, mid = (top + base) / 2, half = (base - top) / 2 - 2;
      var pw = c.w - PADL - PADR, peak = 1e-6, i;
      for (i = 0; i < clip.length; i++) peak = Math.max(peak, Math.abs(clip[i]));
      var a = timeX(frame * result.hop / RATE, c.w), b = timeX((frame * result.hop + result.frameLen) / RATE, c.w);
      g.fillStyle = "rgba(" + WARM.join(", ") + ", 0.25)"; g.fillRect(a, top, Math.max(b - a, 2), base - top);
      g.strokeStyle = C.accent; g.beginPath();
      for (var px = 0; px < pw; px++) {      // one vertical stroke per pixel: the range of samples it covers
        var s0 = Math.floor(px / pw * clip.length), s1 = Math.max(s0 + 1, Math.floor((px + 1) / pw * clip.length)), lo = 1, hi = -1;
        for (i = s0; i < s1; i++) { lo = Math.min(lo, clip[i]); hi = Math.max(hi, clip[i]); }
        g.moveTo(PADL + px + 0.5, mid - hi / peak * half); g.lineTo(PADL + px + 0.5, mid - lo / peak * half + 1);
      }
      g.stroke();
      g.fillStyle = C.muted; g.textBaseline = "top"; g.textAlign = "center";
      for (var t = 0; t <= seconds(); t += seconds() > 3.5 ? 1 : 0.5) g.fillText(t.toFixed(1) + " s", timeX(t, c.w), base + 4);
      // Which sound is where (demo clips only): a name over a bracket.
      g.strokeStyle = C.muted; g.fillStyle = C.fg;
      labels.forEach(function (l) {
        var x0 = timeX(l[0], c.w) + 2, x1 = timeX(l[1], c.w) - 2;
        g.beginPath(); g.moveTo(x0, 15); g.lineTo(x0, 12.5); g.lineTo(x1, 12.5); g.lineTo(x1, 15); g.stroke();
        g.fillText(l[2], (x0 + x1) / 2, 0);
      });
      cursor(g, c.w, top, base);
    }

    function drawFrame() {
      var c = fit($("frame")), g = c.g, n = result.frameLen, start = frame * result.hop, mid = (c.h - 18) / 2, peak = 1e-6, i;
      for (i = 0; i < n; i++) peak = Math.max(peak, Math.abs(result.emphasized[start + i]));
      var x = function (k) { return 4 + (c.w - 8) * k / (n - 1); }, y = function (v) { return mid - v / peak * (mid - 4); };
      g.strokeStyle = C.border; g.beginPath(); g.moveTo(0, mid); g.lineTo(c.w, mid); g.stroke();
      g.setLineDash([4, 4]); g.strokeStyle = C.muted; g.beginPath();   // the window itself
      for (i = 0; i < n; i++) { if (i) g.lineTo(x(i), y(result.window[i] * peak)); else g.moveTo(x(i), y(0)); }
      g.stroke(); g.setLineDash([]);
      g.strokeStyle = C.bar; g.lineWidth = 1.5; g.beginPath();
      for (i = 0; i < n; i++) { if (i) g.lineTo(x(i), y(result.emphasized[start + i])); else g.moveTo(x(i), y(result.emphasized[start])); }
      g.stroke();
      g.strokeStyle = C.accent; g.lineWidth = 1.5; g.beginPath();
      for (i = 0; i < n; i++) { var v = result.emphasized[start + i] * result.window[i]; if (i) g.lineTo(x(i), y(v)); else g.moveTo(x(i), y(v)); }
      g.stroke();
      g.fillStyle = C.muted; g.textBaseline = "top";
      g.textAlign = "left"; g.fillText("0 ms", 4, c.h - 14);
      g.textAlign = "right"; g.fillText("25 ms", c.w - 4, c.h - 14);
    }

    function drawSpectrum() {
      var c = fit($("spectrum")), g = c.g, bins = result.bins, strip = 30, base = c.h - 18 - strip, i;
      var x = function (hz) { return 4 + (c.w - 8) * hz / (RATE / 2); };
      var y = function (db) { return 4 + (base - 4) * Math.min(1, -db / 90); };   // 0 dB at the top, -90 at the bottom
      g.strokeStyle = C.accent; g.lineWidth = 1.2; g.beginPath();
      for (i = 0; i < bins; i++) {
        var db = 10 * Math.log10(result.power[frame * bins + i] / result.maxPower + 1e-12);
        if (i) g.lineTo(x(i * RATE / result.nFft), y(db)); else g.moveTo(x(0), y(db));
      }
      g.stroke();
      // The mel filters: each triangle rises to its center and falls to the next one's.
      var edges = FEAT.melEdges(result.nMels, RATE), top = base + 6, bottom = base + strip;
      g.strokeStyle = C.muted; g.lineWidth = 1; g.beginPath();
      for (var m = 0; m < result.nMels; m++) { g.moveTo(x(edges[m]), bottom); g.lineTo(x(edges[m + 1]), top); g.lineTo(x(edges[m + 2]), bottom); }
      g.stroke();
      g.fillStyle = C.muted; g.textBaseline = "top";
      [0, 2000, 4000, 6000, 8000].forEach(function (hz) {
        g.textAlign = hz === 0 ? "left" : hz === 8000 ? "right" : "center";
        g.fillText(hz === 0 ? "0 Hz" : hz, x(hz), c.h - 14);
      });
    }

    function drawBands() {
      var c = fit($("bands")), g = c.g, n = result.nMels, base = c.h - 18, bw = (c.w - 8) / n;
      var y = function (v) { return base - (base - 6) * Math.max(0, Math.min(1, (v - result.lo) / (result.hi - result.lo))); };
      g.fillStyle = C.bar;
      for (var m = 0; m < n; m++) {
        var top = y(result.logMel[frame * n + m]);
        g.fillRect(4 + m * bw + 0.5, top, Math.max(bw - 1, 1), base - top);
      }
      var smooth = FEAT.smoothFromMfcc(result, frame);
      g.strokeStyle = C.accent; g.lineWidth = 2; g.lineJoin = "round"; g.beginPath();
      for (m = 0; m < n; m++) { var px = 4 + (m + 0.5) * bw; if (m) g.lineTo(px, y(smooth[m])); else g.moveTo(px, y(smooth[0])); }
      g.stroke();
      g.fillStyle = C.muted; g.textBaseline = "top";
      g.textAlign = "left"; g.fillText("band 1 (low)", 4, c.h - 14);
      g.textAlign = "right"; g.fillText("band " + n + " (high)", c.w - 4, c.h - 14);
    }

    // A table of frames x rows painted one pixel per cell, then stretched to fit.
    function paint(columns, first, shade) {
      var rows = columns - first, off = document.createElement("canvas");
      off.width = result.frames; off.height = rows;
      var g = off.getContext("2d"), img = g.createImageData(result.frames, rows);
      for (var f = 0; f < result.frames; f++) {
        for (var r = 0; r < rows; r++) {
          var rgb = shade(f, first + r), p = ((rows - 1 - r) * result.frames + f) * 4;   // row 0 at the bottom
          img.data[p] = rgb[0]; img.data[p + 1] = rgb[1]; img.data[p + 2] = rgb[2]; img.data[p + 3] = 255;
        }
      }
      g.putImageData(img, 0, 0);
      return off;
    }
    var heatLogMel = null, heatMfcc = null;
    function drawHeat(id, image, labels) {
      var c = fit($(id)), g = c.g, half = result.hop / 2 / RATE;
      var x0 = timeX(frameTime(0) - half, c.w), x1 = timeX(frameTime(result.frames - 1) + half, c.w);
      g.imageSmoothingEnabled = false;
      g.drawImage(image, x0, 0, x1 - x0, c.h);
      g.fillStyle = C.muted; g.textAlign = "right"; g.textBaseline = "middle";
      labels.forEach(function (l) { g.fillText(l[0], PADL - 6, Math.max(7, Math.min(c.h - 7, c.h * (1 - l[1])))); });
      cursor(g, c.w, 0, c.h);
    }

    function draw() {
      if (!result) return;
      if (!heatLogMel) {
        heatLogMel = paint(result.nMels, 0, function (f, m) { return loudness((result.logMel[f * result.nMels + m] - result.lo) / (result.hi - result.lo)); });
        heatMfcc = paint(result.nMfcc, 1, function (f, k) { return signed(result.mfcc[f * result.nMfcc + k] / result.mfccScale); });
      }
      drawWave(); drawFrame(); drawSpectrum(); drawBands();
      var top = FEAT.hzToMel(RATE / 2);
      drawHeat("logmel", heatLogMel, [0, 500, 1000, 2000, 4000, 8000].map(function (hz) { return [hz === 0 ? "0 Hz" : hz, FEAT.hzToMel(hz) / top]; }));
      var rows = result.nMfcc - 1;
      drawHeat("mfcc", heatMfcc, rows < 1 ? [] : [["1", 0.5 / rows], [String(rows), 1 - 0.5 / rows]]);
      var weighted = 0, total = 0;             // the frame's power-weighted average frequency
      for (var i = 0; i < result.bins; i++) { var pw = result.power[frame * result.bins + i]; weighted += pw * i * RATE / result.nFft; total += pw; }
      var center = total > result.maxPower * 1e-6 ? "energy centered at " + Math.round(weighted / total / 10) * 10 + " Hz" : "silence";
      hooks.onReadout(seconds().toFixed(2) + " s  ·  " + result.frames + " frames  ·  log-mel " + result.frames + " × " + result.nMels +
        "  ·  MFCC " + result.frames + " × " + result.nMfcc + "  ·  frame " + (frame + 1) + " at " + frameTime(frame).toFixed(2) + " s  ·  " + center);
      window.featureDemo = { frame: frame, result: result, clip: clip, labels: labels, center: center };   // for inspection from the console
    }


    // ---------- pointing at a moment ----------
    var queued = false, alive = true;
    function redraw() { if (!queued && alive) { queued = true; requestAnimationFrame(function () { queued = false; if (alive) draw(); }); } }
    var unbind = ["wave", "logmel", "mfcc"].map(function (id) {
      var canvas = $(id);
      function pick(e) {
        if (!result) return;
        var rect = canvas.getBoundingClientRect(), t = (e.clientX - rect.left - PADL) / (rect.width - PADL - PADR) * seconds();
        var f = Math.round((t * RATE - result.frameLen / 2) / result.hop);
        frame = Math.max(0, Math.min(result.frames - 1, f));
        redraw();
      }
      function down(e) { canvas.setPointerCapture(e.pointerId); pick(e); }
      canvas.addEventListener("pointerdown", down);
      canvas.addEventListener("pointermove", pick);
      return function () { canvas.removeEventListener("pointerdown", down); canvas.removeEventListener("pointermove", pick); };
    });
    window.addEventListener("resize", redraw);

    return {
      showDemo: showDemo,
      loadBytes: loadBytes,
      record: record,
      play: play,
      setOptions: function (next) { options = next; if (clip) analyze(false); },
      destroy: function () { alive = false; unbind.forEach(function (f) { f(); }); window.removeEventListener("resize", redraw); },
    };
}
