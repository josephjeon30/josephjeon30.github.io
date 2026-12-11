// The working parts of the SHA-256 and Bitcoin mining page, as they were before the page moved to React.
// init() runs once, after the page's markup (pages/sha256.tsx) is on screen, and finds
// its elements by id.

export function init() {
    const $ = (id) => document.getElementById(id);
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const enc = new TextEncoder();
    const hex8 = (x) => (x >>> 0).toString(16).padStart(8, '0');
    const hex2 = (x) => x.toString(16).padStart(2, '0');
    const bin8 = (x) => x.toString(2).padStart(8, '0');
    const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const printable = (b) => (b > 32 && b < 127 ? esc(String.fromCharCode(b)) : b === 32 ? '␣' : '·');
    const fmt = (n) => Math.round(n).toLocaleString('en-US');

    // ---------- SHA-256 constants ----------
    // H0: first 32 bits of the fractional parts of the square roots of the first 8 primes.
    // K:  the same for the cube roots of the first 64 primes.
    const H0 = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
    const K = [
      0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,
      0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,
      0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,
      0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,
      0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,
      0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,
      0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,
      0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2,
    ];

    // ---------- traced SHA-256 (keeps every intermediate value) ----------
    const rotr = (x, n) => ((x >>> n) | (x << (32 - n))) >>> 0;
    const s0f = (x) => (rotr(x, 7) ^ rotr(x, 18) ^ (x >>> 3)) >>> 0;
    const s1f = (x) => (rotr(x, 17) ^ rotr(x, 19) ^ (x >>> 10)) >>> 0;
    const S0f = (x) => (rotr(x, 2) ^ rotr(x, 13) ^ rotr(x, 22)) >>> 0;
    const S1f = (x) => (rotr(x, 6) ^ rotr(x, 11) ^ rotr(x, 25)) >>> 0;
    const chf = (e, f, g) => ((e & f) ^ (~e & g)) >>> 0;
    const majf = (a, b, c) => ((a & b) ^ (a & c) ^ (b & c)) >>> 0;
    const add = (...v) => v.reduce((s, x) => (s + x) >>> 0, 0);

    function pad(bytes) {
      const L = bytes.length, n = ((L + 72) >> 6) << 6;
      const p = new Uint8Array(n);
      p.set(bytes);
      p[L] = 0x80;
      new DataView(p.buffer).setUint32(n - 4, L * 8);
      return p;
    }

    function traceBlock(Hin, p, off) {
      const dv = new DataView(p.buffer, p.byteOffset), W = [];
      for (let i = 0; i < 16; i++) W.push(dv.getUint32(off + 4 * i));
      for (let t = 16; t < 64; t++) W.push(add(s1f(W[t - 2]), W[t - 7], s0f(W[t - 15]), W[t - 16]));
      const states = [Hin.slice()], steps = [];
      let [a, b, c, d, e, f, g, h] = Hin;
      for (let t = 0; t < 64; t++) {
        const S1 = S1f(e), ch = chf(e, f, g), T1 = add(h, S1, ch, K[t], W[t]);
        const S0 = S0f(a), maj = majf(a, b, c), T2 = add(S0, maj);
        steps.push({ S1, ch, T1, S0, maj, T2 });
        h = g; g = f; f = e; e = add(d, T1); d = c; c = b; b = a; a = add(T1, T2);
        states.push([a, b, c, d, e, f, g, h]);
      }
      return { W, states, steps, Hin: Hin.slice(), Hout: Hin.map((x, i) => add(x, states[64][i])) };
    }

    function trace(bytes) {
      const p = pad(bytes), blocks = [];
      let H = H0.slice();
      for (let off = 0; off < p.length; off += 64) { const b = traceBlock(H, p, off); blocks.push(b); H = b.Hout; }
      return { bytes, p, blocks, words: H, hash: H.map(hex8).join('') };
    }

    // ---------- fast SHA-256 (for mining) ----------
    const Kc = Int32Array.from(K), H0c = Int32Array.from(H0), Wb = new Int32Array(64);
    function compress(st, buf, off) {
      const w = Wb;
      for (let i = 0; i < 16; i++, off += 4) w[i] = (buf[off] << 24) | (buf[off + 1] << 16) | (buf[off + 2] << 8) | buf[off + 3];
      for (let i = 16; i < 64; i++) {
        const x = w[i - 15], y = w[i - 2];
        w[i] = (w[i - 16] + ((x >>> 7 | x << 25) ^ (x >>> 18 | x << 14) ^ (x >>> 3)) + w[i - 7] + ((y >>> 17 | y << 15) ^ (y >>> 19 | y << 13) ^ (y >>> 10))) | 0;
      }
      let a = st[0], b = st[1], c = st[2], d = st[3], e = st[4], f = st[5], g = st[6], h = st[7];
      for (let i = 0; i < 64; i++) {
        const t1 = (h + ((e >>> 6 | e << 26) ^ (e >>> 11 | e << 21) ^ (e >>> 25 | e << 7)) + ((e & f) ^ (~e & g)) + Kc[i] + w[i]) | 0;
        const t2 = (((a >>> 2 | a << 30) ^ (a >>> 13 | a << 19) ^ (a >>> 22 | a << 10)) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
        h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
      }
      st[0] = (st[0] + a) | 0; st[1] = (st[1] + b) | 0; st[2] = (st[2] + c) | 0; st[3] = (st[3] + d) | 0;
      st[4] = (st[4] + e) | 0; st[5] = (st[5] + f) | 0; st[6] = (st[6] + g) | 0; st[7] = (st[7] + h) | 0;
    }
    function shaSt(bytes) {
      const p = pad(bytes), st = H0c.slice();
      for (let off = 0; off < p.length; off += 64) compress(st, p, off);
      return st;
    }
    function stBytes(st) {
      const o = new Uint8Array(32), dv = new DataView(o.buffer);
      for (let i = 0; i < 8; i++) dv.setInt32(i * 4, st[i]);
      return o;
    }
    const dshaSt = (bytes) => shaSt(stBytes(shaSt(bytes)));
    const stHex = (st) => Array.from(st, hex8).join('');
    const bytesHex = (b) => Array.from(b, hex2).join('');
    const lz = (st) => { let n = 0; for (let i = 0; i < 8; i++) { if (st[i] === 0) n += 32; else return n + Math.clz32(st[i]); } return n; };

    // Returns f(nonce) → state of the double hash. The first 64 header bytes never
    // change while the nonce does, so their compression (the "midstate") is done once.
    function makeMiner(header) {
      const p = pad(header), mid = H0c.slice();
      compress(mid, p, 0);
      const b2 = new Uint8Array(64), st = new Int32Array(8), st2 = new Int32Array(8);
      b2[32] = 0x80; b2[62] = 1;
      return function (nonce) {
        p[76] = nonce >>> 24; p[77] = (nonce >>> 16) & 255; p[78] = (nonce >>> 8) & 255; p[79] = nonce & 255;
        st.set(mid); compress(st, p, 64);
        for (let i = 0, j = 0; i < 8; i++) { const v = st[i]; b2[j++] = v >>> 24; b2[j++] = (v >>> 16) & 255; b2[j++] = (v >>> 8) & 255; b2[j++] = v & 255; }
        st2.set(H0c); compress(st2, b2, 0);
        return st2;
      };
    }

    // ---------- small helpers ----------
    function bitRow(label, v, cls, res) {
      let h = `<div class="bitrow${res ? ' res' : ''}"><span class="bl">${label}</span>`;
      for (let i = 31; i >= 0; i--) {
        const on = (v >>> i) & 1, c = typeof cls === 'function' ? cls(i) : (cls || '');
        h += `<i class="${on ? 'on ' : ''}${c}"></i>`;
      }
      return h + `<span class="bv">${hex8(v)}</span></div>`;
    }
    function onFirstView(el, fn) {
      if (!('IntersectionObserver' in window)) { fn(); return; }
      const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { io.disconnect(); fn(); } }, { threshold: 0.25 });
      io.observe(el);
    }
    function player(btn, o) {
      let timer = null;
      const stop = () => { clearTimeout(timer); timer = null; btn.textContent = 'Play'; btn.classList.remove('on'); };
      const tick = () => { if (!o.step()) { stop(); return; } timer = setTimeout(tick, o.delay()); };
      const start = () => { if (timer) return; if (o.atEnd()) o.reset(); btn.textContent = 'Pause'; btn.classList.add('on'); timer = setTimeout(tick, 250); };
      btn.addEventListener('click', () => (timer ? stop() : start()));
      return { start, stop };
    }

    // ---------- shared state ----------
    let T = null, blk = 0;
    const sched = { t: 16 }, rnd = { t: 0 };
    let flip = -1, verifyToken = 0;

    // ---------- top card ----------
    function renderTop() {
      $('topHash').innerHTML = `<span class="muted">SHA-256 </span>${T.hash}`;
      const n = T.blocks.length, pick = $('blkPick');
      pick.hidden = n < 2;
      if (n > 1) {
        pick.innerHTML = `<span class="muted small">This message needs ${n} blocks. Sections 2 to 4 show block</span>` +
          T.blocks.map((_, i) => `<button class="py-run${i === blk ? ' on' : ''}" type="button" data-b="${i}">${i + 1}</button>`).join('');
      }
    }
    $('blkPick').addEventListener('click', (e) => {
      const b = e.target.getAttribute('data-b');
      if (b == null) return;
      stopPlayers(); blk = +b; sched.t = 16; rnd.t = 0;
      renderTop(); renderBlockUnits();
    });

    // ---------- 1. padding ----------
    function renderPad() {
      const { bytes, p } = T, L = bytes.length;
      $('chips').innerHTML = L ? Array.from(bytes, (b) => `<span class="chip"><b>${printable(b)}</b>${hex2(b)}</span>`).join('')
        : '<span class="muted small">(empty message: the padding is the whole block)</span>';
      const tMsg = Math.min(L * 0.04, 1), nz = p.length - 8 - L - 1;
      let h = '';
      for (let off = 0; off < p.length; off += 64) {
        if (p.length > 64) h += `<div class="blkname">Block ${off / 64 + 1}</div>`;
        h += '<div class="scroll"><div class="blk">';
        for (let w = 0; w < 16; w++) {
          h += '<span>';
          for (let j = 0; j < 4; j++) {
            const i = off + w * 4 + j;
            const cls = i < L ? 'm' : i === L ? 'one' : i >= p.length - 8 ? 'len' : 'z';
            const d = cls === 'm' ? (i / Math.max(L, 1)) * tMsg : cls === 'one' ? tMsg + 0.35
              : cls === 'z' ? tMsg + 0.8 + ((i - L) / Math.max(nz, 1)) * 0.6 : tMsg + 1.7;
            h += `<span class="by ${cls}" style="--d:${d.toFixed(3)}s">${hex2(p[i])}</span>`;
          }
          h += '</span>';
        }
        h += '</div></div>';
      }
      $('blocks').innerHTML = h;
      $('closeup').innerHTML = `<span class="muted">in bits: </span>… ${L ? `<span class="k1">${bin8(bytes[L - 1])}</span> ` : ''}<b>1</b><span class="k2">0000000</span> <span class="muted">00000000 00000000 …</span>`;
      const nb = p.length / 64;
      $('padInfo').textContent = `Message: ${L} byte${L === 1 ? '' : 's'} = ${L * 8} bits. Padded: ${p.length} bytes = ${nb} block${nb === 1 ? '' : 's'} of 512 bits. Length field: ${L * 8} = 0x${(L * 8).toString(16)}.`;
    }
    $('padReplay').addEventListener('click', renderPad);

    // ---------- 2. message schedule ----------
    const sDelay = () => [900, 550, 280, 110, 35][$('sSpeed').value - 1];
    function buildSched() {
      let h = '';
      for (let t = 0; t < 64; t++) h += `<div class="wc" id="wc${t}"><small>W[${t}]</small><span></span></div>`;
      $('wgrid').innerHTML = h;
    }
    function renderSched() {
      const W = T.blocks[blk].W, t = sched.t;
      const src = t < 64 ? { [t - 16]: 's16', [t - 15]: 's15', [t - 7]: 's7', [t - 2]: 's2' } : {};
      for (let i = 0; i < 64; i++) {
        const el = $('wc' + i), shown = i <= t;
        el.className = 'wc' + (shown ? '' : ' todo') + (i === t ? ' cur' : '') + (src[i] ? ' ' + src[i] : '');
        el.lastChild.textContent = shown ? hex8(W[i]) : '········';
      }
      if (t >= 64) {
        $('sCalc').innerHTML = 'All 64 words are ready. Round t of the next stage consumes W[t].';
        $('sBits').innerHTML = '';
        return;
      }
      const a = W[t - 2], b = W[t - 7], c = W[t - 15], d = W[t - 16];
      $('sCalc').innerHTML =
        `<b>W[${t}]</b> = <span class="k4">σ1(W[${t - 2}])</span> + <span class="k3">W[${t - 7}]</span> + <span class="k2">σ0(W[${t - 15}])</span> + <span class="k1">W[${t - 16}]</span>\n` +
        `      = <span class="k4">${hex8(s1f(a))}</span> + <span class="k3">${hex8(b)}</span> + <span class="k2">${hex8(s0f(c))}</span> + <span class="k1">${hex8(d)}</span>\n` +
        `      = <b>${hex8(W[t])}</b>  (mod 2³²)`;
      $('sBits').innerHTML =
        `<div>${bitRow(`W[${t - 15}]`, c)}${bitRow('rotr 7', rotr(c, 7))}${bitRow('rotr 18', rotr(c, 18))}${bitRow('shr 3', c >>> 3)}${bitRow('xor = σ0', s0f(c), 'k2', 1)}</div>` +
        `<div>${bitRow(`W[${t - 2}]`, a)}${bitRow('rotr 17', rotr(a, 17))}${bitRow('rotr 19', rotr(a, 19))}${bitRow('shr 10', a >>> 10)}${bitRow('xor = σ1', s1f(a), 'k4', 1)}</div>`;
    }
    const sPlayer = player($('sPlay'), {
      step: () => { if (sched.t < 64) sched.t++; renderSched(); return sched.t < 64; },
      delay: sDelay, atEnd: () => sched.t >= 64, reset: () => { sched.t = 16; renderSched(); },
    });
    $('sStep').addEventListener('click', () => { sPlayer.stop(); if (sched.t < 64) sched.t++; renderSched(); });
    $('sReset').addEventListener('click', () => { sPlayer.stop(); sched.t = 16; renderSched(); });

    // ---------- 3. rounds ----------
    const rDelay = () => [1600, 900, 450, 160, 40][$('rSpeed').value - 1];
    let regEls = [];
    function mkReg(v, slot) {
      const d = document.createElement('div');
      d.className = 'reg';
      d.style.transform = `translateX(${slot * 100}%)`;
      d.style.opacity = slot < 0 || slot > 7 ? 0 : 1;
      d.appendChild(document.createElement('span')).textContent = hex8(v);
      return d;
    }
    function buildRegs() {
      const box = $('regs');
      box.innerHTML = '';
      regEls = T.blocks[blk].states[rnd.t].map((v, i) => box.appendChild(mkReg(v, i)));
    }
    // Bit-history colors come from the site theme.
    const themeRgb = (name) => {
      const g = document.createElement('canvas').getContext('2d');
      g.fillStyle = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
      g.fillRect(0, 0, 1, 1);
      return g.getImageData(0, 0, 1, 1).data;
    };
    const HIST = { todo: themeRgb('--code-bg'), off: themeRgb('--card'), on: themeRgb('--fg'), cur: themeRgb('--accent') };
    function drawHist() {
      const ctx = $('hist').getContext('2d'), img = ctx.createImageData(256, 65), S = T.blocks[blk].states, px = img.data;
      for (let r = 0; r < 65; r++) {
        const shown = r <= rnd.t, cur = r === rnd.t;
        for (let w = 0; w < 8; w++) {
          const v = S[r][w];
          for (let b = 0; b < 32; b++) {
            const o = (r * 256 + w * 32 + b) * 4, on = (v >>> (31 - b)) & 1;
            const c = !shown ? HIST.todo : on ? (cur ? HIST.cur : HIST.on) : HIST.off;
            px[o] = c[0]; px[o + 1] = c[1]; px[o + 2] = c[2];
            px[o + 3] = 255;
          }
        }
      }
      ctx.putImageData(img, 0, 0);
    }
    function renderRoundInfo() {
      const B = T.blocks[blk], t = rnd.t;
      $('rScrub').value = t;
      $('rOut').textContent = t;
      drawHist();
      if (t >= 64) {
        $('rCalc').innerHTML = 'All 64 rounds done. These eight words go to the feed-forward step below.';
        $('rBits').innerHTML = '';
        return;
      }
      const s = B.steps[t], [a, b, c, d, e, f, g, h] = B.states[t], nx = B.states[t + 1];
      $('rCalc').innerHTML =
        `<b>Round ${t}</b>    K[${t}] = ${hex8(K[t])}    W[${t}] = ${hex8(B.W[t])}\n` +
        `<span class="k1">T1</span> = h + Σ1(e) + Ch(e,f,g) + K[${t}] + W[${t}]\n` +
        `   = ${hex8(h)} + ${hex8(s.S1)} + ${hex8(s.ch)} + ${hex8(K[t])} + ${hex8(B.W[t])} = <b class="k1">${hex8(s.T1)}</b>\n` +
        `<span class="k2">T2</span> = Σ0(a) + Maj(a,b,c)\n` +
        `   = ${hex8(s.S0)} + ${hex8(s.maj)} = <b class="k2">${hex8(s.T2)}</b>\n` +
        `new a = <span class="k1">T1</span> + <span class="k2">T2</span> = <b>${hex8(nx[0])}</b>      new e = <span class="k3">d</span> + <span class="k1">T1</span> = <b>${hex8(nx[4])}</b>`;
      $('rBits').innerHTML =
        `<div>${bitRow('e', e)}${bitRow('f', f, 'k2')}${bitRow('g', g, 'k4')}${bitRow('Ch', s.ch, (i) => ((e >>> i) & 1 ? 'k2' : 'k4'), 1)}</div>` +
        `<div>${bitRow('a', a)}${bitRow('b', b)}${bitRow('c', c)}${bitRow('Maj', s.maj, 'k2', 1)}</div>`;
    }
    function roundStep(animate) {
      if (rnd.t >= 64) return false;
      rnd.t++;
      const S = T.blocks[blk].states[rnd.t];
      if (animate && !reduce && regEls.length === 8) {
        const dur = Math.min(450, rDelay() * 0.6);
        document.documentElement.style.setProperty('--dur', dur + 'ms');
        const old = regEls.pop();
        old.style.transform = 'translateX(800%)'; old.style.opacity = 0;
        setTimeout(() => old.remove(), dur + 50);
        const nb = mkReg(S[0], -1);
        nb.classList.add('new');
        $('regs').appendChild(nb);
        nb.getBoundingClientRect();
        regEls.unshift(nb);
        regEls.forEach((el, i) => { el.style.transform = `translateX(${i * 100}%)`; el.style.opacity = 1; });
        const eEl = regEls[4];
        eEl.firstChild.textContent = hex8(S[4]);
        eEl.classList.add('flash');
        setTimeout(() => { nb.classList.remove('new'); eEl.classList.remove('flash'); }, dur + 300);
      } else buildRegs();
      renderRoundInfo();
      return rnd.t < 64;
    }
    const rPlayer = player($('rPlay'), {
      step: () => roundStep(rDelay() >= 400), delay: rDelay,
      atEnd: () => rnd.t >= 64, reset: () => { rnd.t = 0; buildRegs(); renderRoundInfo(); },
    });
    $('rStep').addEventListener('click', () => { rPlayer.stop(); roundStep(true); });
    $('rReset').addEventListener('click', () => { rPlayer.stop(); rnd.t = 0; buildRegs(); renderRoundInfo(); });
    $('rScrub').addEventListener('input', () => { rPlayer.stop(); rnd.t = +$('rScrub').value; buildRegs(); renderRoundInfo(); });

    // ---------- 4. feed-forward ----------
    function renderFF() {
      const B = T.blocks[blk], last = blk === T.blocks.length - 1, names = 'abcdefgh';
      $('ff').innerHTML = B.Hin.map((x, i) =>
        `<div class="ffrow" style="--d:${(i * 0.18).toFixed(2)}s"><span class="muted">H${i}</span> ${hex8(x)} + <span class="muted">${names[i]}</span> ${hex8(B.states[64][i])} = <b>${hex8(B.Hout[i])}</b></div>`).join('');
      $('ffOk').textContent = '';
      if (!last) {
        $('ffHash').innerHTML = `<span class="muted small" style="font-family:inherit">These sums are the starting state for block ${blk + 2}. The final hash comes from the last block.</span>`;
        return;
      }
      $('ffHash').innerHTML = `<span class="ffrow" style="--d:1.6s;white-space:normal;display:inline-block">${B.Hout.map((x, i) => `<span class="${i % 2 ? '' : 'alt'}">${hex8(x)}</span>`).join('')}</span>`;
      const token = ++verifyToken;
      if (window.crypto && crypto.subtle) {
        crypto.subtle.digest('SHA-256', T.bytes).then((buf) => {
          if (token !== verifyToken) return;
          const ok = bytesHex(new Uint8Array(buf)) === T.hash;
          $('ffOk').textContent = ok ? '✓ Matches this browser\'s built-in SHA-256.' : '✗ Does not match the built-in SHA-256.';
        }).catch(() => {});
      }
    }
    $('ffReplay').addEventListener('click', renderFF);

    // ---------- 5. avalanche ----------
    const popc = (x) => { x = x - ((x >>> 1) & 0x55555555); x = (x & 0x33333333) + ((x >>> 2) & 0x33333333); return Math.imul((x + (x >>> 4)) & 0x0f0f0f0f, 0x01010101) >>> 24; };
    function showBytes(b) {
      return Array.from(b).every((x) => x >= 32 && x < 127) ? '"' + esc(String.fromCharCode(...b)) + '"' : bytesHex(b);
    }
    function buildAva() {
      const { bytes } = T;
      $('mbits').innerHTML = bytes.length ? Array.from(bytes, (b, i) =>
        `<span class="mb">${printable(b)}<div>${[...bin8(b)].map((c, j) => `<button type="button" data-bit="${i * 8 + j}">${c}</button>`).join('')}</div></span>`).join('')
        : '<span class="muted small">Type a message above to get some bits to flip.</span>';
      $('dgrid').innerHTML = '<i></i>'.repeat(256);
      $('bars').innerHTML = '<i></i>'.repeat(64);
    }
    function renderAva() {
      const { bytes } = T, bars = $('bars').children, cells = $('dgrid').children;
      $('mbits').querySelectorAll('button').forEach((b) => {
        const i = +b.getAttribute('data-bit'), on = i === flip, orig = (bytes[i >> 3] >> (7 - (i & 7))) & 1;
        b.classList.toggle('flip', on);
        b.textContent = on ? 1 - orig : orig;
      });
      if (flip < 0 || !bytes.length) {
        for (const c of cells) c.className = '';
        for (const b of bars) b.style.height = 0;
        $('avaPair').innerHTML = '';
        $('avaCount').textContent = bytes.length ? 'No bit flipped. Click one above.' : '';
        return;
      }
      const mod = bytes.slice();
      mod[flip >> 3] ^= 0x80 >> (flip & 7);
      const T2 = trace(mod);
      let diff = 0;
      for (let w = 0; w < 8; w++) {
        const x = T.words[w] ^ T2.words[w];
        diff += popc(x);
        for (let b = 0; b < 32; b++) cells[w * 32 + b].className = (x >>> (31 - b)) & 1 ? 'd' : '';
      }
      $('avaPair').innerHTML =
        `<span class="muted">original</span><span class="mono">${showBytes(bytes)}</span>` +
        `<span></span><span class="mono">${T.hash}</span>` +
        `<span class="muted">one bit flipped</span><span class="mono">${showBytes(mod)}</span>` +
        `<span></span><span class="mono">${T2.hash}</span>`;
      $('avaCount').textContent = `${diff} of the 256 output bits differ (${Math.round(diff / 2.56)}%). Each square above is one output bit.`;
      const bi = flip >> 9, A = T.blocks[bi].states, Bs = T2.blocks[bi].states;
      for (const b of bars) { b.style.transition = 'none'; b.style.height = 0; }
      $('bars').getBoundingClientRect();
      for (let r = 1; r <= 64; r++) {
        let n = 0;
        for (let w = 0; w < 8; w++) n += popc(A[r][w] ^ Bs[r][w]);
        const el = bars[r - 1];
        el.style.transition = '';
        el.style.transitionDelay = reduce ? '0s' : (r * 0.012).toFixed(3) + 's';
        el.style.height = (n / 256 * 100).toFixed(1) + '%';
        el.title = `after round ${r}: ${n} bits differ`;
      }
    }
    $('mbits').addEventListener('click', (e) => {
      const b = e.target.getAttribute('data-bit');
      if (b == null) return;
      flip = flip === +b ? -1 : +b;
      renderAva();
    });
    $('avaRand').addEventListener('click', () => {
      const n = T.bytes.length * 8;
      if (!n) return;
      let b = Math.floor(Math.random() * n);
      if (b === flip) b = (b + 1) % n;
      flip = b;
      renderAva();
    });

    // ---------- message wiring ----------
    function stopPlayers() { sPlayer.stop(); rPlayer.stop(); }
    function renderBlockUnits() { renderSched(); buildRegs(); renderRoundInfo(); renderFF(); }
    function setMessage() {
      stopPlayers();
      T = trace(enc.encode($('msg').value));
      blk = 0; sched.t = 16; rnd.t = 0;
      flip = T.bytes.length * 8 - 1;
      renderTop(); renderPad(); renderBlockUnits(); buildAva(); renderAva();
    }
    $('msg').addEventListener('input', setMessage);
    buildSched();
    setMessage();
    if (!reduce) {
      onFirstView($('schedCard'), () => sPlayer.start());
      onFirstView($('roundCard'), () => rPlayer.start());
    }
    onFirstView($('ffCard'), renderFF);
    onFirstView($('avaCard'), renderAva);

    // ---------- mining engine: one job at a time ----------
    let job = null;
    function cancelJob() {
      if (!job) return;
      const j = job;
      job = null;
      j.cancelled = true;
      clearTimeout(j.timer); cancelAnimationFrame(j.raf);
      if (j.onCancel) j.onCancel();
    }
    function mine(o) {
      cancelJob();
      const f = makeMiner(o.header), j = { cancelled: false, onCancel: o.onCancel, owner: o.owner }, t0 = performance.now();
      let nonce = 0, tries = 0;
      job = j;
      const rate = () => tries / Math.max((performance.now() - t0) / 1000, 0.001);
      function frame() {
        if (j.cancelled) return;
        if (o.slow && o.slow()) {
          const st = f(nonce), ok = lz(st) >= o.bits;
          tries++;
          o.onTick({ nonce, st, tries, ok, rate: rate(), log: true });
          if (ok) { job = null; o.onDone({ nonce, tries }); return; }
          nonce = (nonce + 1) >>> 0;
          j.timer = setTimeout(frame, 170);
          return;
        }
        const end = performance.now() + 12;
        let st;
        do {
          for (let k = 0; k < 256; k++) {
            st = f(nonce); tries++;
            if (lz(st) >= o.bits) { o.onTick({ nonce, st, tries, ok: true, rate: rate(), log: true }); job = null; o.onDone({ nonce, tries }); return; }
            nonce = (nonce + 1) >>> 0;
          }
        } while (performance.now() < end);
        o.onTick({ nonce: (nonce - 1) >>> 0, st, tries, ok: false, rate: rate(), log: (j.n = (j.n || 0) + 1) % 6 === 0 });
        j.raf = requestAnimationFrame(frame);
      }
      frame();
    }

    const NOW = Math.floor(Date.now() / 1000);
    function makeHeader(prev, data, bits, nonce) {
      const h = new Uint8Array(80), dv = new DataView(h.buffer);
      dv.setUint32(0, 1);
      h.set(prev, 4);
      h.set(stBytes(dshaSt(enc.encode(data))), 36);
      dv.setUint32(68, NOW); dv.setUint32(72, bits); dv.setUint32(76, nonce >>> 0);
      return h;
    }
    const zeroHi = (hx) => { const n = hx.match(/^0*/)[0].length; return `<span class="zz">${hx.slice(0, n)}</span>${hx.slice(n)}`; };

    // ---------- 6. single block miner ----------
    const PREV = stBytes(dshaSt(enc.encode('the block before this one')));
    const mBits = () => +$('mBits').value;
    function mStatic() {
      const bits = mBits(), hd = makeHeader(PREV, $('mData').value, bits, 0);
      $('mBitsOut').textContent = bits;
      $('mHdr').innerHTML =
        `<span>version</span><span>${bytesHex(hd.subarray(0, 4))}</span>` +
        `<span>previous hash</span><span>${bytesHex(hd.subarray(4, 36))}</span>` +
        `<span>merkle root</span><span>${bytesHex(hd.subarray(36, 68))}</span>` +
        `<span>time</span><span>${bytesHex(hd.subarray(68, 72))}</span>` +
        `<span>difficulty</span><span>${bytesHex(hd.subarray(72, 76))}</span>` +
        `<span>nonce</span><span class="tick" id="mNonce">00000000</span>`;
      const full = bits >> 2, rem = bits & 3;
      $('mTarget').innerHTML = zeroHi('0'.repeat(full) + (rem ? (0xf >> rem).toString(16) : '') + 'f'.repeat(64 - full - (rem ? 1 : 0)));
      $('mHash').textContent = '—';
      $('mVerdict').className = 'verdict no';
      $('mVerdict').textContent = 'Press Mine to start trying nonces.';
      $('mTries').textContent = '0'; $('mRate').textContent = '0';
      $('mExp').textContent = fmt(2 ** bits) + ' attempts (1 in 2^' + bits + ' each)';
      $('mLog').innerHTML = '';
    }
    function mTick(t) {
      const hx = stHex(t.st);
      $('mNonce').textContent = hex8(t.nonce);
      $('mHash').innerHTML = zeroHi(hx);
      $('mTries').textContent = fmt(t.tries);
      $('mRate').textContent = fmt(t.rate);
      if (!t.ok) { $('mVerdict').className = 'verdict no'; $('mVerdict').textContent = `✗ nonce ${t.nonce}: only ${lz(t.st)} leading zero bits, need ${mBits()}`; }
      if (t.log) {
        const log = $('mLog'), d = document.createElement('div');
        d.textContent = `${t.ok ? '✓' : '✗'} nonce ${hex8(t.nonce)} → ${hx}`;
        if (t.ok) d.className = 'win';
        log.insertBefore(d, log.firstChild);
        while (log.children.length > 7) log.lastChild.remove();
      }
    }
    function mStart() {
      mStatic();
      $('mGo').textContent = 'Stop'; $('mGo').classList.add('on');
      const done = () => { $('mGo').textContent = 'Mine'; $('mGo').classList.remove('on'); };
      mine({
        owner: 'm', header: makeHeader(PREV, $('mData').value, mBits(), 0), bits: mBits(),
        slow: () => $('mSlow').checked, onTick: mTick, onCancel: done,
        onDone: (r) => {
          done();
          $('mVerdict').className = 'verdict ok';
          $('mVerdict').textContent = `✓ Block found: nonce ${r.nonce} after ${fmt(r.tries)} attempt${r.tries === 1 ? '' : 's'}.`;
        },
      });
    }
    $('mGo').addEventListener('click', () => { if (job && job.owner === 'm') cancelJob(); else mStart(); });
    const mChanged = () => { if (job && job.owner === 'm') cancelJob(); mStatic(); };
    $('mBits').addEventListener('input', mChanged);
    $('mData').addEventListener('input', mChanged);
    mStatic();

    // ---------- 7. chain ----------
    const CH_BITS = 18, ZERO32 = new Uint8Array(32);
    const chain = ['Alice pays Bob 5', 'Bob pays Carol 2', 'Carol pays Dave 1', 'Dave pays Erin 3'].map((data) => ({ data, prev: ZERO32, nonce: 0, ok: false }));
    const short = (hx) => zeroHi(hx.slice(0, 14)) + '…';
    function buildChain() {
      $('chain').innerHTML = chain.map((b, i) =>
        `<div class="cb bad" id="cb${i}"><h3>Block ${i + 1}</h3>` +
        `<input type="text" data-i="${i}" value="${esc(b.data)}" maxlength="40" autocomplete="off" spellcheck="false" aria-label="Block ${i + 1} data">` +
        `<dl><dt>prev</dt><dd id="cbP${i}"></dd><dt>nonce</dt><dd id="cbN${i}"></dd><dt>hash</dt><dd id="cbH${i}"></dd></dl>` +
        `<p class="st" id="cbS${i}"></p><button class="py-run" type="button" data-mine="${i}">Mine</button></div>`).join('');
    }
    function renderChain() {
      let prevOk = true, prevHex = null;
      chain.forEach((b, i) => {
        const st = dshaSt(makeHeader(b.prev, b.data, CH_BITS, b.nonce)), hx = stHex(st);
        const pow = lz(st) >= CH_BITS, link = i === 0 || bytesHex(b.prev) === prevHex;
        b.ok = pow && link && prevOk;
        b.hash = stBytes(st);
        const mining = job && job.owner === 'c' + i;
        $('cb' + i).className = 'cb' + (mining ? ' mining' : b.ok ? '' : ' bad');
        $('cbP' + i).innerHTML = short(bytesHex(b.prev));
        if (!mining) { $('cbN' + i).textContent = b.nonce; $('cbH' + i).innerHTML = short(hx); }
        $('cbS' + i).textContent = mining ? 'mining…' : b.ok ? 'valid' : !link ? 'prev does not match block ' + i
          : !pow ? 'hash is above the target' : 'follows an invalid block';
        prevOk = b.ok; prevHex = hx;
      });
    }
    function mineBlock(i, cont) {
      cancelJob();
      const b = chain[i];
      b.prev = i ? chain[i - 1].hash : ZERO32;
      b.nonce = 0;
      mine({
        owner: 'c' + i, header: makeHeader(b.prev, b.data, CH_BITS, 0), bits: CH_BITS,
        onTick: (t) => { $('cbN' + i).textContent = t.nonce; $('cbH' + i).innerHTML = short(stHex(t.st)); },
        onCancel: renderChain,
        onDone: (r) => {
          b.nonce = r.nonce;
          renderChain();
          if (cont) { const n = chain.findIndex((x) => !x.ok); if (n >= 0) mineBlock(n, true); }
        },
      });
      renderChain();
    }
    function fixChain() { renderChain(); const n = chain.findIndex((x) => !x.ok); if (n >= 0) mineBlock(n, true); }
    $('chain').addEventListener('input', (e) => {
      const i = e.target.getAttribute('data-i');
      if (i == null) return;
      if (job && job.owner && job.owner[0] === 'c') cancelJob();
      chain[+i].data = e.target.value;
      renderChain();
    });
    $('chain').addEventListener('click', (e) => {
      const i = e.target.getAttribute('data-mine');
      if (i != null) mineBlock(+i, false);
    });
    $('chFix').addEventListener('click', fixChain);
    buildChain();
    renderChain();
    // Wait for the single-block miner if it is still running, then mine the chain.
    onFirstView($('chainCard'), function go() { if (job) setTimeout(go, 300); else fixChain(); });
    onFirstView($('mineCard'), () => { if (!reduce && !job) mStart(); });
  
}
