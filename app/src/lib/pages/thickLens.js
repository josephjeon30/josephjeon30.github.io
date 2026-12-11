// The working parts of the Thick lens bench page, as they were before the page moved to React.
// init() runs once, after the page's markup (pages/thick-lens.tsx) is on screen, and finds
// its elements by id.

export function init() {
(() => {
  const PRESETS = [
    { name: "Biconvex crown glass in air", mode: "radii", no: 1, nl: 1.523, ni: 1, r1: "5", r2: "-5", d: 1.5, l: -20, h: 1 },
    { name: "Lecture example: two +16.67 D surfaces, 5 cm apart", mode: "powers", no: 1, nl: 1, ni: 1, F1: 16.67, F2: 16.67, d: 5, l: -19, h: 1 },
    { name: "Thick plano-convex", mode: "radii", no: 1, nl: 1.5, ni: 1, r1: "inf", r2: "-4", d: 2.5, l: -18, h: 1.2 },
    { name: "Positive meniscus (strong bend)", mode: "radii", no: 1, nl: 1.5, ni: 1, r1: "3", r2: "5", d: 2, l: -15, h: 1 },
    { name: "Biconcave in air", mode: "radii", no: 1, nl: 1.6, ni: 1, r1: "-6", r2: "6", d: 0.8, l: -14, h: 1.2 },
    { name: "Air in front, water behind", mode: "radii", no: 1, nl: 1.5, ni: 1.333, r1: "4", r2: "-6", d: 3, l: -25, h: 1 },
  ];
  const $ = (id) => document.getElementById(id);
  const svg = $("bench");
  const NS = "http://www.w3.org/2000/svg";
  let mode = "radii";

  const sel = $("preset");
  PRESETS.forEach((p, i) => { const o = document.createElement("option"); o.value = i; o.textContent = p.name; sel.appendChild(o); });

  function setMode(m) {
    mode = m;
    $("mode-radii").setAttribute("aria-pressed", m === "radii");
    $("mode-powers").setAttribute("aria-pressed", m === "powers");
    $("radii-set").hidden = m !== "radii";
    $("powers-set").hidden = m !== "powers";
  }
  function loadPreset(i) {
    const p = PRESETS[i];
    setMode(p.mode);
    $("no").value = p.no; $("nl").value = p.nl; $("ni").value = p.ni;
    if (p.mode === "radii") { $("r1").value = p.r1; $("r2").value = p.r2; }
    else { $("F1in").value = p.F1; $("F2in").value = p.F2; }
    $("d").value = p.d; $("d-range").value = p.d;
    $("l").value = p.l; $("l-range").value = Math.max(-120, p.l);
    $("h").value = p.h;
    update();
  }

  function parseR(s) {
    s = String(s).trim().toLowerCase();
    if (s === "" || s === "∞" || s === "inf" || s === "infinity" || s === "plano" || s === "+∞" || s === "-∞") return Infinity;
    const v = parseFloat(s);
    return Number.isFinite(v) && v !== 0 ? v : Infinity;
  }
  const num = (id, fb) => { const v = parseFloat($(id).value); return Number.isFinite(v) ? v : fb; };

  function compute() {
    const no = Math.max(1, num("no", 1)), nl = Math.max(1, num("nl", 1.5)), ni = Math.max(1, num("ni", 1));
    const dcm = Math.max(0, num("d", 0)), lcm = num("l", -20), h = num("h", 1);
    let F1, F2, r1 = Infinity, r2 = Infinity;
    if (mode === "radii") {
      r1 = parseR($("r1").value); r2 = parseR($("r2").value);
      F1 = Number.isFinite(r1) ? (nl - no) / (r1 / 100) : 0;
      F2 = Number.isFinite(r2) ? (ni - nl) / (r2 / 100) : 0;
    } else { F1 = num("F1in", 0); F2 = num("F2in", 0); }
    const d = dcm / 100, dh = d / nl;
    const Fe = F1 + F2 - dh * F1 * F2;
    const den1 = 1 - dh * F1, den2 = 1 - dh * F2;
    const Fv = Fe / den1, Fn = Fe / den2;
    const r = { no, nl, ni, dcm, lcm, h, F1, F2, r1, r2, d, dh, Fe, Fv, Fn, den1, den2, afocal: Math.abs(Fe) < 1e-6 };
    if (r.afocal) return r;
    r.f1e = -no / Fe; r.f2e = ni / Fe;                 // from H1, H2 (m)
    r.fv = ni * den1 / Fe; r.fn = -no * den2 / Fe;     // from A2, A1 (m)
    r.A1H1 = r.fn - r.f1e; r.A2H2 = r.fv - r.f2e; r.HN = (ni - no) / Fe;
    r.l1H1 = lcm / 100 - r.A1H1;
    r.L1 = no / r.l1H1; r.L2 = r.L1 + Fe;
    r.imgInf = Math.abs(r.L2) < 1e-9;
    if (!r.imgInf) { r.l2H2 = ni / r.L2; r.l2A2 = r.l2H2 + r.A2H2; r.m = r.L1 / r.L2; }
    return r;
  }

  const cm = (m) => m * 100;
  const sgn = (x, dp = 2) => { if (!Number.isFinite(x)) return x > 0 ? "+∞" : "−∞"; const s = Math.abs(x).toFixed(dp); return (x < 0 && Number(s) !== 0 ? "−" : "+") + s; };
  const D = (x) => `${sgn(x)} D`;
  const C = (m) => `${sgn(cm(m))} cm`;

  function el(tag, attrs, parent) { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); (parent || svg).appendChild(e); return e; }
  function text(x, y, s, attrs = {}) { const t = el("text", Object.assign({ x, y, "font-family": "JetBrains Mono, ui-monospace, monospace", "font-size": 20, fill: "var(--ink)" }, attrs)); t.textContent = s; return t; }

  const W = 1200, H = 640, mx = 30, my = 40;
  let lastView = null, drag = null, focusKind = null, nodalSlope = null;
  function draw(r, frozen) {
    while (svg.firstChild) svg.removeChild(svg.firstChild);
    const defs = el("defs", {});
    const cp = el("clipPath", { id: "clip" }, defs); el("rect", { x: 0, y: 0, width: W, height: H }, cp);
    const g = el("g", { "clip-path": "url(#clip)" });
    const dcm = r.dcm;
    if (r.afocal) {
      text(W / 2, H / 2, "Equivalent power is zero: the lens is afocal", { "text-anchor": "middle", fill: "var(--muted)" });
      return;
    }
    const xH1 = cm(r.A1H1), xH2 = dcm + cm(r.A2H2), xF1 = xH1 + cm(r.f1e), xF2 = xH2 + cm(r.f2e);
    const xN1 = xH1 + cm(r.HN), xN2 = xH2 + cm(r.HN), xo = r.lcm;
    const imgFinite = !r.imgInf && Number.isFinite(r.l2A2);
    const xi = imgFinite ? dcm + cm(r.l2A2) : NaN, yi = imgFinite ? r.m * r.h : NaN;
    const LIM = 400;
    const xs = [xo, 0, dcm, xH1, xH2, xF1, xF2].filter((x) => Math.abs(x) < LIM);
    const showImg = imgFinite && Math.abs(xi) < LIM && Math.abs(yi) < 60;
    if (showImg) xs.push(xi);
    let xmin, xmax, a, ymax;
    if (frozen) ({ xmin, xmax, a, ymax } = frozen);
    else {
      xmin = Math.min(...xs); xmax = Math.max(...xs);
      const span = Math.max(xmax - xmin, 10), pad = span * 0.12;
      xmin -= pad; xmax += pad;
      const rmins = [r.r1, r.r2].filter(Number.isFinite).map(Math.abs);
      const want = Math.max(1.5, Math.abs(r.h) * 1.3);
      a = rmins.length ? Math.min(0.95 * Math.min(...rmins), want) : want;
      ymax = Math.max(Math.abs(r.h), a, showImg ? Math.abs(yi) : 0) * 1.3;
    }
    lastView = { xmin, xmax, a, ymax };
    const X = (x) => mx + (x - xmin) / (xmax - xmin) * (W - 2 * mx);
    const Y = (y) => H / 2 - y / ymax * (H / 2 - my);

    // optical axis
    el("line", { x1: 0, y1: Y(0), x2: W, y2: Y(0), stroke: "var(--muted)", "stroke-width": 1, "stroke-dasharray": "2 4" }, g);

    // lens body
    if (mode === "radii") {
      const sag = (rad, y) => Number.isFinite(rad) ? rad - Math.sign(rad) * Math.sqrt(Math.max(0, rad * rad - y * y)) : 0;
      const N = 40, pts = [];
      for (let k = 0; k <= N; k++) { const y = a - 2 * a * k / N; pts.push([0 + sag(r.r1, y), y]); }
      for (let k = 0; k <= N; k++) { const y = -a + 2 * a * k / N; pts.push([dcm + sag(r.r2, y), y]); }
      el("polygon", { points: pts.map(([x, y]) => `${X(x).toFixed(1)},${Y(y).toFixed(1)}`).join(" "), fill: "var(--glass)", stroke: "var(--optic)", "stroke-width": 1.6 }, g);
    } else {
      el("rect", { x: X(0), y: Y(a), width: Math.max(1, X(dcm) - X(0)), height: Y(-a) - Y(a), fill: "var(--glass)" }, g);
      [0, dcm].forEach((x) => el("line", { x1: X(x), y1: Y(a), x2: X(x), y2: Y(-a), stroke: "var(--optic)", "stroke-width": 2.4 }, g));
    }
    text(X(0) - 6, Y(0) + 20, "A₁", { "text-anchor": "end", "font-size": 17, fill: "var(--muted)" });
    text(X(dcm) + 6, Y(0) + 20, "A₂", { "font-size": 17, fill: "var(--muted)" });

    // principal planes
    const top = Y(ymax * 0.92), bot = Y(-ymax * 0.92);
    [[xH1, "H₁"], [xH2, "H₂"]].forEach(([x, lab], i) => {
      el("line", { x1: X(x), y1: top, x2: X(x), y2: bot, stroke: "var(--optic)", "stroke-width": 1.2, "stroke-dasharray": "6 4" }, g);
      const close = Math.abs(X(xH1) - X(xH2)) < 34;
      text(X(x), top - 6 + (close && i === 1 ? 18 : 0), lab, { "text-anchor": "middle", "font-size": 18, fill: "var(--optic)", "font-weight": 500 });
    });
    // focal and nodal points
    const dot = (x, lab, color, below) => {
      if (Math.abs(x) > LIM) return;
      el("circle", { cx: X(x), cy: Y(0), r: 5.5, fill: color }, g);
      text(X(x), Y(0) + (below ? 22 : -10), lab, { "text-anchor": "middle", "font-size": 17, fill: color });
    };
    dot(xF1, "f₁", "var(--ink)", true); dot(xF2, "f₂", "var(--ink)", true);
    dot(xN1, Math.abs(r.HN) > 1e-6 ? "N₁" : "N₁ (at H₁)", "var(--ray3)", false); dot(xN2, Math.abs(r.HN) > 1e-6 ? "N₂" : "N₂ (at H₂)", "var(--ray3)", false);

    // object arrow
    const arrow = (x, y, color, dashed) => {
      el("line", { x1: X(x), y1: Y(0), x2: X(x), y2: Y(y), stroke: color, "stroke-width": 3, "stroke-dasharray": dashed ? "6 4" : "none" }, g);
      const dir = y >= 0 ? 1 : -1;
      el("polygon", { points: `${X(x)},${Y(y)} ${X(x) - 7},${Y(y) + dir * 13} ${X(x) + 7},${Y(y) + dir * 13}`, fill: color }, g);
    };
    arrow(xo, r.h, "var(--ink)", false);
    text(X(xo), Y(r.h) + (r.h >= 0 ? -10 : 24), "object", { "text-anchor": "middle", "font-size": 16, fill: "var(--muted)" });

    // rays (equivalent-system model: refraction happens at H1 → H2)
    const rays = [];
    rays.push({ y: r.h, color: "var(--ray1)" });
    if (Math.abs(xo - xF1) > 1e-6) rays.push({ y: r.h * (xH1 - xF1) / (xo - xF1), color: "var(--ray2)" });
    { const yN = Math.abs(xo - xN1) > 1e-6 ? r.h * (xH1 - xN1) / (xo - xN1) : 0; const yP = nodalSlope !== null ? nodalSlope : yN; rays.push({ y: yP, color: "var(--ray3)" }); lastView.purpleY = yP; }
    const real = imgFinite && r.l2H2 > 0;
    const sInf = (0 - r.h) / (xF2 - xH2);
    rays.forEach(({ y, color }) => {
      if (!Number.isFinite(y) || Math.abs(y) > ymax * 4) return;
      el("line", { x1: X(xo), y1: Y(r.h), x2: X(xH1), y2: Y(y), stroke: color, "stroke-width": 2.4 }, g);
      el("line", { x1: X(xH1), y1: Y(y), x2: X(xH2), y2: Y(y), stroke: color, "stroke-width": 1.6, "stroke-dasharray": "5 3" }, g);
      let slope;
      if (!imgFinite) slope = sInf;
      else if (Math.abs(xi - xH2) < 1e-9) slope = 0;
      else slope = (yi - y) / (xi - xH2);
      const xEnd = xmax + 50;
      el("line", { x1: X(xH2), y1: Y(y), x2: X(xEnd), y2: Y(y + slope * (xEnd - xH2)), stroke: color, "stroke-width": 2.4 }, g);
      if (imgFinite && !real) el("line", { x1: X(xH2), y1: Y(y), x2: X(xi), y2: Y(yi), stroke: color, "stroke-width": 1.2, "stroke-dasharray": "5 4", opacity: 0.85 }, g);
    });

    if (showImg) {
      arrow(xi, yi, "var(--optic)", !real);
      text(X(xi), Y(yi) + (yi >= 0 ? -10 : 24), real ? "real image" : "virtual image", { "text-anchor": "middle", "font-size": 16, fill: "var(--optic)" });
    }
    // purple ray handle: on its path from the object tip to H1
    const yP = lastView.purpleY ?? 0, tK = 0.55;
    const xk = xo + tK * (xH1 - xo), yk = r.h + tK * (yP - r.h);
    Object.assign(lastView, { xo, xH1, h: r.h });
    // drag handles
    const sagAt = (rad, y) => Number.isFinite(rad) ? rad - Math.sign(rad) * Math.sqrt(Math.max(0, rad * rad - y * y)) : 0;
    const handle = (kind, x, y, label, shape) => {
      const hg = el("g", { class: "handle", "data-kind": kind, tabindex: 0, role: "button", "aria-label": label, transform: `translate(${X(x).toFixed(1)},${Y(y).toFixed(1)})` }, svg);
      el("circle", { r: 18, fill: "transparent" }, hg);
      if (shape === "diamond") el("rect", { x: -8, y: -8, width: 16, height: 16, transform: "rotate(45)", fill: "var(--panel)", stroke: "var(--optic)", "stroke-width": 2 }, hg);
      else el("circle", { r: 8, fill: "var(--panel)", stroke: shape === "img" ? "var(--optic)" : "var(--ink)", "stroke-width": 2 }, hg);
      return hg;
    };
    handle("object", xo, r.h, "Object: drag to move it, arrow keys to nudge");
    { const nh = handle("nodal", xk, yk, "Purple ray: drag to aim it from the object tip; it always reaches the image tip"); nh.querySelector("circle:last-child").setAttribute("stroke", "var(--ray3)"); }
    if (showImg) handle("image", xi, yi, "Image: drag sideways to move the object to match", "img");
    handle("thick", dcm, 0, "Back surface: drag sideways to change thickness", "diamond");
    if (mode === "radii") {
      handle("surf1", sagAt(r.r1, a), a, "Front surface: drag sideways to change its curvature", "img");
      handle("surf2", dcm + sagAt(r.r2, a), a, "Back surface: drag sideways to change its curvature", "img");
    }
  }

  function describe(r) {
    if (r.afocal) return `<span class="warn">F<sub>e</sub> = 0. Plane waves leave as plane waves, so there are no focal points to locate.</span>`;
    if (r.lcm >= 0) return `<span class="warn">Place the object to the left of A<sub>1</sub> (a negative l<sub>1</sub>) for a real object.</span>`;
    if (r.imgInf) return `The object sits at f<sub>1</sub>, so the image is at infinity (L<sub>2,H2</sub> = 0).`;
    const real = r.l2H2 > 0, up = r.m > 0, big = Math.abs(r.m) > 1;
    const far = Math.abs(cm(r.l2A2)) > 400 ? ` It falls outside the drawing.` : "";
    return `<strong>${real ? "Real" : "Virtual"}, ${up ? "upright" : "inverted"}, ${big ? "magnified" : "minified"}</strong> image ${Math.abs(cm(r.l2A2)).toFixed(2)} cm ${r.l2A2 >= 0 ? "to the right of" : "to the left of"} A<sub>2</sub>, m = ${sgn(r.m)}×.${far}`;
  }

  function readout(r) {
    const rows = [
      ["F<sub>1</sub> front surface", D(r.F1)], ["F<sub>2</sub> back surface", D(r.F2)],
      ["Reduced thickness d̂", `${(cm(r.dh)).toFixed(3)} cm`], ["Nominal F<sub>1</sub> + F<sub>2</sub>", D(r.F1 + r.F2)],
      ["Equivalent power F<sub>e</sub>", D(r.Fe)], ["Back vertex F<sub>v</sub>", D(r.Fv)], ["Neutralizing F<sub>n</sub>", D(r.Fn)],
    ];
    if (!r.afocal) rows.push(
      ["f<sub>1</sub> from H<sub>1</sub>", C(r.f1e)], ["f<sub>2</sub> from H<sub>2</sub>", C(r.f2e)],
      ["f<sub>n</sub> from A<sub>1</sub>", C(r.fn)], ["f<sub>v</sub> from A<sub>2</sub>", C(r.fv)],
      ["A<sub>1</sub>H<sub>1</sub>", C(r.A1H1)], ["A<sub>2</sub>H<sub>2</sub>", C(r.A2H2)],
      ["H<sub>1</sub>N<sub>1</sub> = H<sub>2</sub>N<sub>2</sub>", C(r.HN)],
      ["Object l<sub>1,H1</sub>", C(r.l1H1)], ["L<sub>1,H1</sub>", D(r.L1)], ["L<sub>2,H2</sub>", D(r.L2)],
      ["Image l<sub>2,H2</sub>", r.imgInf ? "∞" : C(r.l2H2)], ["Image from A<sub>2</sub>", r.imgInf ? "∞" : C(r.l2A2)],
      ["Magnification m<sub>t</sub>", r.imgInf ? "—" : `${sgn(r.m)}×`],
    );
    $("readout").innerHTML = rows.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join("");
  }

  function steps(r) {
    const f = (x, dp = 2) => sgn(x, dp);
    const L = [];
    if (mode === "radii") {
      L.push(`F₁ = (n − n<sub>o</sub>)/r₁ = (${r.nl} − ${r.no}) / ${Number.isFinite(r.r1) ? f(r.r1 / 100, 3) + " m" : "∞"} = ${D(r.F1)}`);
      L.push(`F₂ = (n<sub>i</sub> − n)/r₂ = (${r.ni} − ${r.nl}) / ${Number.isFinite(r.r2) ? f(r.r2 / 100, 3) + " m" : "∞"} = ${D(r.F2)}`);
    } else L.push(`Given F₁ = ${D(r.F1)} and F₂ = ${D(r.F2)}`);
    L.push(`d̂ = d/n = ${(r.d).toFixed(3)} m / ${r.nl} = ${r.dh.toFixed(4)} m`);
    L.push(`F<sub>e</sub> = F₁ + F₂ − d̂F₁F₂ = ${f(r.F1)} ${r.F2 < 0 ? "−" : "+"} ${Math.abs(r.F2).toFixed(2)} − (${r.dh.toFixed(4)})(${f(r.F1)})(${f(r.F2)}) = ${D(r.Fe)}`);
    if (r.afocal) { $("steps").innerHTML = L.map((s) => `<li>${s}</li>`).join(""); return; }
    L.push(`F<sub>v</sub> = F<sub>e</sub>/(1 − d̂F₁) = ${f(r.Fe)} / ${r.den1.toFixed(4)} = ${D(r.Fv)};&nbsp; F<sub>n</sub> = F<sub>e</sub>/(1 − d̂F₂) = ${f(r.Fe)} / ${r.den2.toFixed(4)} = ${D(r.Fn)}`);
    L.push(`f₁ = −n<sub>o</sub>/F<sub>e</sub> = ${C(r.f1e)};&nbsp; f₂ = n<sub>i</sub>/F<sub>e</sub> = ${C(r.f2e)};&nbsp; f<sub>n</sub> = ${C(r.fn)};&nbsp; f<sub>v</sub> = ${C(r.fv)}`);
    L.push(`A₁H₁ = f<sub>n</sub> − f₁ = ${C(r.A1H1)};&nbsp; A₂H₂ = f<sub>v</sub> − f₂ = ${C(r.A2H2)};&nbsp; HN = (n<sub>i</sub> − n<sub>o</sub>)/F<sub>e</sub> = ${C(r.HN)}`);
    if (r.lcm < 0) {
      L.push(`l<sub>1,H1</sub> = l<sub>1</sub> − A₁H₁ = ${f(r.lcm)} cm − (${f(cm(r.A1H1))} cm) = ${C(r.l1H1)};&nbsp; L<sub>1,H1</sub> = n<sub>o</sub>/l<sub>1,H1</sub> = ${D(r.L1)}`);
      if (r.imgInf) L.push(`L<sub>2,H2</sub> = L<sub>1,H1</sub> + F<sub>e</sub> = 0, so the image is at infinity`);
      else {
        L.push(`L<sub>2,H2</sub> = L<sub>1,H1</sub> + F<sub>e</sub> = ${D(r.L2)};&nbsp; l<sub>2,H2</sub> = n<sub>i</sub>/L<sub>2,H2</sub> = ${C(r.l2H2)}`);
        L.push(`Image from A₂: l<sub>2,H2</sub> + A₂H₂ = ${C(r.l2A2)};&nbsp; m<sub>t</sub> = L<sub>1,H1</sub>/L<sub>2,H2</sub> = ${sgn(r.m)}×`);
      }
    }
    $("steps").innerHTML = L.map((s) => `<li>${s}</li>`).join("");
  }

  function update(frozen) {
    const r = compute();
    draw(r, frozen); readout(r); steps(r);
    $("status").innerHTML = describe(r);
    if (!r.afocal && r.lcm < 0 && lastView && lastView.purpleY !== undefined) {
      const end = r.imgInf ? "leaves parallel to the other rays (image at infinity)" : (r.l2H2 > 0 ? "passes through the image tip" : "appears to come from the virtual image tip");
      $("nodal-status").innerHTML = nodalSlope === null
        ? `<span style="color:var(--ray3)">Purple ray:</span> starts at the object tip, aimed at N<sub>1</sub>. Drag its knob to aim it anywhere; it still ${end.replace("passes", "passes")}.`
        : `<span style="color:var(--ray3)">Purple ray:</span> starts at the object tip, crosses H<sub>1</sub> at ${sgn(lastView.purpleY)} cm, leaves H<sub>2</sub> at the same height, and ${end}.`;
    } else $("nodal-status").innerHTML = "";
    $("nodal-reset").hidden = nodalSlope === null;
    if (focusKind) { const h = svg.querySelector(`.handle[data-kind="${focusKind}"]`); if (h) h.focus({ preventScroll: true }); }
  }

  // ---- dragging ----
  const round = (v, step) => Math.round(v / step) * step;
  const fix = (v, dp) => Number(v.toFixed(dp));
  function toData(e, view) {
    const p = svg.createSVGPoint(); p.x = e.clientX; p.y = e.clientY;
    const q = p.matrixTransform(svg.getScreenCTM().inverse());
    return { x: view.xmin + (q.x - mx) / (W - 2 * mx) * (view.xmax - view.xmin), y: (H / 2 - q.y) / (H / 2 - my) * view.ymax };
  }
  function setObject(l, h) {
    l = fix(Math.min(-0.1, Math.max(-500, round(l, 0.1))), 1);
    $("l").value = l; $("l-range").value = Math.max(-120, l);
    if (h !== undefined) { h = fix(round(h, 0.05), 2); if (Math.abs(h) < 0.05) h = h < 0 ? -0.05 : 0.05; $("h").value = h; }
  }
  function apply(kind, x, y, view) {
    if (kind === "object") setObject(x, y);
    else if (kind === "nodal") { const dx = x - view.xo; if (Math.abs(dx) > 1e-6) { const yH = view.h + (y - view.h) * (view.xH1 - view.xo) / dx; nodalSlope = Math.max(-4 * view.ymax, Math.min(4 * view.ymax, yH)); } }
    else if (kind === "thick") { const d = fix(Math.min(30, Math.max(0, round(x, 0.05))), 2); $("d").value = d; $("d-range").value = d; }
    else if (kind === "image") {
      const r = compute(); if (r.afocal) return;
      const l2A2 = (x - r.dcm) / 100, l2H2 = l2A2 - r.A2H2;
      if (Math.abs(l2H2) < 1e-6) return;
      const L1 = r.ni / l2H2 - r.Fe;
      if (Math.abs(L1) < 1e-9) return;
      const l1 = (r.no / L1 + r.A1H1) * 100;
      if (l1 < 0) setObject(l1);
    } else if (kind === "surf1" || kind === "surf2") {
      const vertex = kind === "surf1" ? 0 : Math.max(0, num("d", 0));
      const a = view.a; let sg = x - vertex;
      sg = Math.max(-0.95 * a, Math.min(0.95 * a, sg));
      const id = kind === "surf1" ? "r1" : "r2";
      $(id).value = Math.abs(sg) < 0.02 * a ? "inf" : String(fix(round((sg * sg + a * a) / (2 * sg), 0.1), 1));
    }
  }
  svg.addEventListener("pointerdown", (e) => {
    const h = e.target.closest(".handle"); if (!h) return;
    e.preventDefault();
    drag = { kind: h.dataset.kind, view: lastView, id: e.pointerId };
    focusKind = drag.kind; svg.setPointerCapture(e.pointerId); svg.classList.add("dragging");
  });
  svg.addEventListener("pointermove", (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const p = toData(e, drag.view);
    apply(drag.kind, p.x, p.y, drag.view);
    update(drag.view);
  });
  const end = (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    drag = null; svg.classList.remove("dragging");
    try { svg.releasePointerCapture(e.pointerId); } catch (_) {}
    update();
  };
  svg.addEventListener("pointerup", end); svg.addEventListener("pointercancel", end);
  svg.addEventListener("focusin", (e) => { const h = e.target.closest(".handle"); if (h) focusKind = h.dataset.kind; });
  svg.addEventListener("focusout", () => { if (!drag) setTimeout(() => { if (!svg.contains(document.activeElement)) focusKind = null; }, 0); });
  svg.addEventListener("keydown", (e) => {
    const h = e.target.closest(".handle"); if (!h) return;
    const dx = { ArrowLeft: -1, ArrowRight: 1 }[e.key] || 0, dy = { ArrowUp: 1, ArrowDown: -1 }[e.key] || 0;
    if (!dx && !dy) return;
    e.preventDefault();
    const kind = h.dataset.kind, r = compute(), big = e.shiftKey ? 5 : 1;
    if (kind === "object") setObject(r.lcm + dx * 0.5 * big, r.h + dy * 0.1 * big);
    else if (kind === "nodal" && dy) { nodalSlope = (lastView.purpleY ?? 0) + dy * 0.05 * lastView.ymax * big; }
    else if (kind === "thick" && dx) apply("thick", r.dcm + dx * 0.1 * big, 0, lastView);
    else if (kind === "image" && dx && !r.imgInf) apply("image", r.dcm + cm(r.l2A2) + dx * 0.5 * big, 0, lastView);
    else if ((kind === "surf1" || kind === "surf2") && dx) {
      const rad = kind === "surf1" ? r.r1 : r.r2, a = lastView.a;
      const sg = Number.isFinite(rad) ? rad - Math.sign(rad) * Math.sqrt(Math.max(0, rad * rad - a * a)) : 0;
      apply(kind, (kind === "surf1" ? 0 : r.dcm) + sg + dx * 0.03 * a * big, 0, lastView);
    } else return;
    focusKind = kind; update();
  });

  sel.addEventListener("change", () => { nodalSlope = null; loadPreset(+sel.value); });
  $("nodal-reset").addEventListener("click", () => { nodalSlope = null; update(); });
  $("mode-radii").addEventListener("click", () => { if (mode !== "radii") { setMode("radii"); update(); } });
  $("mode-powers").addEventListener("click", () => {
    if (mode !== "powers") {
      const r = compute(); $("F1in").value = r.F1.toFixed(2); $("F2in").value = r.F2.toFixed(2);
      setMode("powers"); update();
    }
  });
  ["no", "nl", "ni", "r1", "r2", "F1in", "F2in", "h"].forEach((id) => $(id).addEventListener("input", () => update()));
  $("d").addEventListener("input", () => { $("d-range").value = $("d").value; update(); });
  $("d-range").addEventListener("input", () => { $("d").value = $("d-range").value; update(); });
  $("l").addEventListener("input", () => { $("l-range").value = $("l").value; update(); });
  $("l-range").addEventListener("input", () => { $("l").value = $("l-range").value; update(); });
  $("controls").addEventListener("submit", (e) => e.preventDefault());

  loadPreset(1);
  sel.value = 1;
})();
}
