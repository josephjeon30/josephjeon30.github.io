// The working parts of the Modular arithmetic page, as they were before the page moved to React.
// init() runs once, after the page's markup (pages/modular.tsx) is on screen, and finds
// its elements by id.

export function init() {
    const md = (a, n) => ((a % n) + n) % n;
    const gcd = (a, b) => (b ? gcd(b, a % b) : a);
    const $ = (id) => document.getElementById(id);
    const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

    // ---------- Unit 1: modular clock ----------
    function drawClock() {
      const n = +$('u1n').value, a = +$('u1a').value, r = md(a, n), q = (a - r) / n;
      $('u1nOut').textContent = n;
      $('u1aOut').textContent = a;
      $('u1eq').textContent = `${a} ≡ ${r} (mod ${n})`;
      $('u1div').textContent = `${a} = (${q})·${n} + ${r}`;
      const cls = [];
      for (let k = -2; k <= 3; k++) cls.push(r + k * n);
      $('u1cls').textContent = '… ' + cls.join(', ') + ' …';
      const acc = css('--accent'), fg = css('--fg'), card = css('--card'), border = css('--border'), muted = css('--muted');
      let s = `<circle cx="130" cy="130" r="100" fill="none" stroke="${border}" stroke-width="1.5"/>`;
      for (let i = 0; i < n; i++) {
        const t = 2 * Math.PI * i / n - Math.PI / 2, x = 130 + 100 * Math.cos(t), y = 130 + 100 * Math.sin(t), on = i === r;
        s += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${on ? 16 : 12}" fill="${on ? acc : card}" stroke="${on ? acc : border}"/>`;
        s += `<text x="${x.toFixed(1)}" y="${(y + 5).toFixed(1)}" text-anchor="middle" font-size="13" fill="${on ? css('--on-accent') : fg}">${i}</text>`;
      }
      const t = 2 * Math.PI * r / n - Math.PI / 2;
      s += `<line x1="130" y1="130" x2="${(130 + 70 * Math.cos(t)).toFixed(1)}" y2="${(130 + 70 * Math.sin(t)).toFixed(1)}" stroke="${acc}" stroke-width="2"/>`;
      s += `<text x="130" y="135" text-anchor="middle" font-size="12" fill="${muted}">laps: ${q}</text>`;
      $('u1clock').innerHTML = s;
    }
    $('u1n').addEventListener('input', drawClock);
    $('u1a').addEventListener('input', drawClock);
    drawClock();

    // ---------- Unit 2: Euclid tiling ----------
    let E = { steps: [], shown: 0, a: 0, b: 0 };
    function buildEuclid() {
      let a = parseInt($('u2a').value, 10), b = parseInt($('u2b').value, 10);
      if (!(a > 0 && b > 0 && a <= 99999 && b <= 99999)) { $('u2err').textContent = 'Enter whole numbers from 1 to 99999'; return false; }
      $('u2err').textContent = '';
      if (b > a) [a, b] = [b, a];
      const steps = [];
      let x = a, y = b;
      while (y > 0) { steps.push([x, Math.floor(x / y), y, x % y]); [x, y] = [y, x % y]; }
      E = { steps, shown: 0, a, b };
      return true;
    }
    function renderEuclid() {
      const { a, b, steps, shown } = E;
      const sc = Math.min(680 / a, 220 / b), W = a * sc, H = b * sc;
      const cols = [[css('--accent'), css('--accent-bg')], [css('--blue'), css('--blue-bg')]];
      $('u2rect').setAttribute('viewBox', `0 0 700 ${Math.ceil(H + 20)}`);
      let s = `<rect x="10" y="10" width="${W.toFixed(1)}" height="${H.toFixed(1)}" fill="none" stroke="${css('--border')}" stroke-width="1.5"/>`;
      let ox = 0, oy = 0, w = a, h = b;
      for (let k = 0; k < shown; k++) {
        const sz = Math.min(w, h), cnt = Math.floor(Math.max(w, h) / sz), [stroke, fill] = cols[k % 2];
        for (let j = 0; j < cnt; j++) {
          const px = w >= h ? ox + j * sz : ox, py = w >= h ? oy : oy + j * sz;
          s += `<rect x="${(10 + px * sc).toFixed(1)}" y="${(10 + py * sc).toFixed(1)}" width="${(sz * sc).toFixed(1)}" height="${(sz * sc).toFixed(1)}" fill="${fill}" stroke="${stroke}" stroke-width="1"/>`;
          if (sz * sc > 28) s += `<text x="${(10 + (px + sz / 2) * sc).toFixed(1)}" y="${(10 + (py + sz / 2) * sc + 5).toFixed(1)}" text-anchor="middle" font-size="12" fill="${stroke}">${sz}</text>`;
        }
        if (w >= h) { ox += cnt * sz; w -= cnt * sz; } else { oy += cnt * sz; h -= cnt * sz; }
      }
      $('u2rect').innerHTML = s;
      $('u2steps').innerHTML = steps.slice(0, shown).map((t) => `<div>${t[0]} = ${t[1]}·${t[2]} + ${t[3]}</div>`).join('');
      if (shown === steps.length) {
        const g = steps[steps.length - 1][2];
        $('u2res').textContent = `gcd(${a}, ${b}) = ${g} in ${steps.length} step${steps.length > 1 ? 's' : ''}${g === 1 ? ' (coprime)' : ''}`;
      } else $('u2res').textContent = '';
    }
    $('u2run').addEventListener('click', () => { if (buildEuclid()) renderEuclid(); });
    $('u2step').addEventListener('click', () => { if (!E.steps.length && !buildEuclid()) return; if (E.shown < E.steps.length) E.shown++; renderEuclid(); });
    $('u2all').addEventListener('click', () => { if (!E.steps.length && !buildEuclid()) return; E.shown = E.steps.length; renderEuclid(); });
    ['u2a', 'u2b'].forEach((id) => $(id).addEventListener('input', () => { $('u2err').textContent = ''; E.steps = []; }));
    buildEuclid(); renderEuclid();

    // ---------- Unit 3: extended Euclid + multiplication table ----------
    function extEuclid() {
      const a = parseInt($('u3a').value, 10), n = parseInt($('u3n').value, 10);
      if (!(a > 0 && n > 1 && a < 1e9 && n < 1e9)) { $('u3err').textContent = 'Enter a ≥ 1 and n ≥ 2 (below a billion)'; return; }
      $('u3err').textContent = '';
      const R = [['—', n, 0, 1], ['—', a, 1, 0]];
      while (R[R.length - 1][1] !== 0) {
        const p = R[R.length - 2], c = R[R.length - 1], q = Math.floor(p[1] / c[1]);
        R.push([q, p[1] - q * c[1], p[2] - q * c[2], p[3] - q * c[3]]);
      }
      let h = '<tr><th>q</th><th>r</th><th>s (coef of a)</th><th>t (coef of n)</th><th>check: a·s + n·t</th></tr>';
      R.forEach((r, i) => {
        h += `<tr class="${i === R.length - 2 ? 'final' : ''}"><td>${r[0]}</td><td>${r[1]}</td><td>${r[2]}</td><td>${r[3]}</td><td>${a}·(${r[2]}) + ${n}·(${r[3]}) = ${a * r[2] + n * r[3]}</td></tr>`;
      });
      $('u3tab').innerHTML = h;
      const g = R[R.length - 2];
      if (g[1] === 1) {
        const inv = md(g[2], n);
        $('u3res').textContent = `${a}⁻¹ ≡ ${inv} (mod ${n})`;
        $('u3chk').textContent = `check: ${a} · ${inv} = ${a * inv} = ${Math.floor(a * inv / n)}·${n} + ${md(a * inv, n)}`;
      } else {
        $('u3res').textContent = `gcd = ${g[1]}, so ${a} has no inverse mod ${n}`;
        $('u3chk').textContent = '';
      }
    }
    $('u3go').addEventListener('click', extEuclid);
    ['u3a', 'u3n'].forEach((id) => $(id).addEventListener('input', () => { $('u3err').textContent = ''; }));
    extEuclid();

    function multGrid() {
      const n = +$('u3g').value;
      $('u3gOut').textContent = n;
      const units = [];
      let h = '<table class="t mult"><tr><th>×</th>';
      for (let j = 0; j < n; j++) h += `<th>${j}</th>`;
      h += '</tr>';
      for (let i = 0; i < n; i++) {
        const unit = gcd(i, n) === 1;
        if (unit) units.push(i);
        h += `<tr><th class="${unit ? '' : 'dim'}">${i}</th>`;
        for (let j = 0; j < n; j++) {
          const v = (i * j) % n;
          h += `<td class="${v === 1 ? 'one' : unit ? '' : 'dim'}">${v}</td>`;
        }
        h += '</tr>';
      }
      $('u3grid').innerHTML = h + '</table>';
      $('u3units').textContent = `Invertible mod ${n}: {${units.join(', ')}}, count = ${units.length}.`;
    }
    $('u3g').addEventListener('input', multGrid);
    multGrid();
  
}
