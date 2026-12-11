// Thick lens bench. The markup is here; what makes it work is in lib/pages/thickLens.js,
// which finds these elements by id once they are on screen.

import { memo, useEffect } from 'react'

import { init } from '@/lib/pages/thickLens.js'
import { T } from '@/site/content'
import { Layout, mount } from '@/site/Layout'

import './thick-lens.css'

import content from '../../../content/thick-lens.json'

const DOC = 'content/thick-lens.json'

// Never re-rendered: the script fills in and changes these elements itself.
const Body = memo(function Body() {
  return (
    <>
      <div className="lens-page">
        <section className="bench" aria-label="Simulation">
          <div className="card diagram">
            <svg id="bench" viewBox="0 0 1200 640" role="img" aria-label="Ray diagram of the thick lens" />
            <div className="legend">
              <span>
                <i style={{ background: "var(--ray1)" }} />
                {"enters parallel, leaves through f"}
                <sub>2</sub>
              </span>
              {" "}
              <span>
                <i style={{ background: "var(--ray2)" }} />
                {"enters through f"}
                <sub>1</sub>
                {", leaves parallel"}
              </span>
              {" "}
              <span>
                <i style={{ background: "var(--ray3)" }} />
                {"from the object tip, drag its knob to aim it (starts aimed at N"}
                <sub>1</sub>
                {")"}
              </span>
              {" "}
              <span>
                <i style={{ background: "repeating-linear-gradient(90deg,var(--muted) 0 5px,transparent 5px 8px)" }} />
                {"dashes: the jump from H"}
                <sub>1</sub>
                {" to H"}
                <sub>2</sub>
                {" at the same height"}
              </span>
            </div>
            <p className="hint" style={{ margin: "6px 6px 0" }}>Drag the object, the image, the back surface (A₂) or the round knob at the top edge of either surface. Handles also move with the arrow keys.</p>
            <p className="status" id="status" />
            <p className="status" id="nodal-status" style={{ marginTop: "2px" }} />
            <p style={{ margin: "2px 6px 0" }}>
              <button type="button" id="nodal-reset" className="link-btn" style={{ background: "none", border: "0", padding: "0", color: "var(--ray3)", font: "inherit", fontSize: "0.9em", cursor: "pointer", textDecoration: "underline" }} hidden>Aim the purple ray back at N₁</button>
            </p>
          </div>
          <form className="card" id="controls" autoComplete="off">
            <label>
              {"Preset "}
              <select id="preset" />
            </label>
            <fieldset>
              <legend>Specify the lens by</legend>
              <div className="seg" role="group" aria-label="Input mode">
                <button type="button" id="mode-radii" aria-pressed="true">Surface radii</button>
                {" "}
                <button type="button" id="mode-powers" aria-pressed="false">Surface powers</button>
              </div>
            </fieldset>
            <fieldset>
              <legend>Media</legend>
              <div className="row3">
                <label>
                  <b>
                    {"n"}
                    <sub>o</sub>
                  </b>
                  {" object side"}
                  <input type="number" id="no" step="0.01" min="1" />
                </label>
                {" "}
                <label>
                  <b>n</b>
                  {" lens"}
                  <input type="number" id="nl" step="0.001" min="1" />
                </label>
                {" "}
                <label>
                  <b>
                    {"n"}
                    <sub>i</sub>
                  </b>
                  {" image side"}
                  <input type="number" id="ni" step="0.01" min="1" />
                </label>
              </div>
            </fieldset>
            <fieldset id="radii-set">
              <legend>Surfaces</legend>
              <div className="row">
                <label>
                  <b>
                    {"r"}
                    <sub>1</sub>
                  </b>
                  {" front (cm)"}
                  <input type="text" id="r1" inputMode="decimal" />
                </label>
                {" "}
                <label>
                  <b>
                    {"r"}
                    <sub>2</sub>
                  </b>
                  {" back (cm)"}
                  <input type="text" id="r2" inputMode="decimal" />
                </label>
              </div>
              <p className="hint">Positive when the center of curvature is to the right. Type ∞ or “inf” for a plano surface.</p>
            </fieldset>
            <fieldset id="powers-set" hidden>
              <legend>Surfaces</legend>
              <div className="row">
                <label>
                  <b>
                    {"F"}
                    <sub>1</sub>
                  </b>
                  {" front (D)"}
                  <input type="number" id="F1in" step="0.25" />
                </label>
                {" "}
                <label>
                  <b>
                    {"F"}
                    <sub>2</sub>
                  </b>
                  {" back (D)"}
                  <input type="number" id="F2in" step="0.25" />
                </label>
              </div>
              <p className="hint">The middle index n is used only for the reduced thickness d/n.</p>
            </fieldset>
            <fieldset>
              <legend>Thickness</legend>
              <label>
                <b>d</b>
                {" center thickness (cm)"}
                <input type="number" id="d" step="0.1" min="0" />
              </label>
              {" "}
              <input type="range" id="d-range" min="0" max="12" step="0.1" aria-label="Center thickness slider" />
            </fieldset>
            <fieldset>
              <legend>Object</legend>
              <div className="row">
                <label>
                  <b>
                    {"l"}
                    <sub>1</sub>
                  </b>
                  {" from A"}
                  <sub>1</sub>
                  {" (cm)"}
                  <input type="number" id="l" step="0.5" max="-0.1" />
                </label>
                {" "}
                <label>
                  <b>h</b>
                  {" height (cm)"}
                  <input type="number" id="h" step="0.1" />
                </label>
              </div>
              <input type="range" id="l-range" min="-120" max="-0.5" step="0.5" aria-label="Object distance slider" />
            </fieldset>
          </form>
        </section>
        <section aria-label="Cardinal points and image">
          <div className="section-head">
            <h2>Readout</h2>
            <span className="hint">
              {"Locations of H, f and N are measured from the nearer vertex: A"}
              <sub>1</sub>
              {" for primary points, A"}
              <sub>2</sub>
              {" for secondary points."}
            </span>
          </div>
          <dl className="readout" id="readout" />
        </section>
        <section className="card" aria-label="Worked solution">
          <div className="section-head">
            <h2>This lens, step by step</h2>
            <span className="hint">Recomputed from the current settings</span>
          </div>
          <ol className="steps mono" id="steps" />
        </section>
        <section style={{ display: "grid", gap: "16px" }} aria-label="Equations">
          <div className="section-head">
            <h2>Pertinent equations</h2>
            <span className="hint">Distances in meters inside each equation; vergence and power in diopters</span>
          </div>
          <div className="eq-grid">
            <div className="card eq-card">
              <h3>Single refracting surface</h3>
              <div className="eq">
                {"F = (n"}
                <sub>2</sub>
                {" − n"}
                <sub>1</sub>
                {") / r"}
              </div>
              <div className="eq">
                {"F = n"}
                <sub>2</sub>
                {" / f"}
                <sub>2</sub>
                {" = −n"}
                <sub>1</sub>
                {" / f"}
                <sub>1</sub>
              </div>
              <p>
                {"Each face of the lens is one surface. For the front, n"}
                <sub>1</sub>
                {" = n"}
                <sub>o</sub>
                {" and n"}
                <sub>2</sub>
                {" = n. For the back, n"}
                <sub>1</sub>
                {" = n and n"}
                <sub>2</sub>
                {" = n"}
                <sub>i</sub>
                {"."}
              </p>
            </div>
            <div className="card eq-card">
              <h3>Vergence</h3>
              <div className="eq">
                {"L"}
                <sub>1</sub>
                {" = n"}
                <sub>1</sub>
                {" / l"}
                <sub>1</sub>
                {" L"}
                <sub>2</sub>
                {" = n"}
                <sub>2</sub>
                {" / l"}
                <sub>2</sub>
              </div>
              <div className="eq">
                {"L"}
                <sub>2</sub>
                {" = L"}
                <sub>1</sub>
                {" + F m = L"}
                <sub>1</sub>
                {" / L"}
                <sub>2</sub>
                {" = n"}
                <sub>1</sub>
                {"l"}
                <sub>2</sub>
                {" / n"}
                <sub>2</sub>
                {"l"}
                <sub>1</sub>
              </div>
              <p>Light travels left to right. A real object has a negative distance and negative vergence; a real image has a positive distance.</p>
            </div>
            <div className="card eq-card">
              <h3>Reduced thickness and equivalent power</h3>
              <div className="eq">d̂ = d / n</div>
              <div className="eq">
                {"F"}
                <sub>e</sub>
                {" = F"}
                <sub>1</sub>
                {" + F"}
                <sub>2</sub>
                {" − d̂ F"}
                <sub>1</sub>
                {"F"}
                <sub>2</sub>
              </div>
              <p>
                {"F"}
                <sub>e</sub>
                {" is one imaginary power that does all the refracting at two planes, H"}
                <sub>1</sub>
                {" and H"}
                <sub>2</sub>
                {". The nominal power F"}
                <sub>1</sub>
                {" + F"}
                <sub>2</sub>
                {" is the thin-lens shortcut, and it fails when d̂F"}
                <sub>1</sub>
                {"F"}
                <sub>2</sub>
                {" is not small."}
              </p>
            </div>
            <div className="card eq-card">
              <h3>Back vertex power</h3>
              <div className="eq">
                {"F"}
                <sub>v</sub>
                {" = F"}
                <sub>1</sub>
                {" / (1 − d̂F"}
                <sub>1</sub>
                {") + F"}
                <sub>2</sub>
                {" = F"}
                <sub>e</sub>
                {" / (1 − d̂F"}
                <sub>1</sub>
                {")"}
              </div>
              <div className="eq">
                {"f"}
                <sub>v</sub>
                {" = n"}
                <sub>i</sub>
                {" / F"}
                <sub>v</sub>
                {" (from A"}
                <sub>2</sub>
                {" to f"}
                <sub>2</sub>
                {")"}
              </div>
              <p>The vergence leaving the back surface when plane waves enter the front. This is the power written on a spectacle prescription.</p>
            </div>
            <div className="card eq-card">
              <h3>Front vertex (neutralizing) power</h3>
              <div className="eq">
                {"F"}
                <sub>n</sub>
                {" = F"}
                <sub>2</sub>
                {" / (1 − d̂F"}
                <sub>2</sub>
                {") + F"}
                <sub>1</sub>
                {" = F"}
                <sub>e</sub>
                {" / (1 − d̂F"}
                <sub>2</sub>
                {")"}
              </div>
              <div className="eq">
                {"f"}
                <sub>n</sub>
                {" = −n"}
                <sub>o</sub>
                {" / F"}
                <sub>n</sub>
                {" (from A"}
                <sub>1</sub>
                {" to f"}
                <sub>1</sub>
                {")"}
              </div>
              <p>
                {"The vergence that must arrive at the front surface for plane waves to leave the back: the same formula with F"}
                <sub>1</sub>
                {" and F"}
                <sub>2</sub>
                {" swapped."}
              </p>
            </div>
            <div className="card eq-card">
              <h3>Equivalent focal lengths and principal planes</h3>
              <div className="eq">
                {"f"}
                <sub>1</sub>
                {" = −n"}
                <sub>o</sub>
                {" / F"}
                <sub>e</sub>
                {" f"}
                <sub>2</sub>
                {" = n"}
                <sub>i</sub>
                {" / F"}
                <sub>e</sub>
                {" (from H"}
                <sub>1</sub>
                {", H"}
                <sub>2</sub>
                {")"}
              </div>
              <div className="eq">
                {"A"}
                <sub>1</sub>
                {"H"}
                <sub>1</sub>
                {" = f"}
                <sub>n</sub>
                {" − f"}
                <sub>1</sub>
                {" A"}
                <sub>2</sub>
                {"H"}
                <sub>2</sub>
                {" = f"}
                <sub>v</sub>
                {" − f"}
                <sub>2</sub>
              </div>
              <p>Vertex focal lengths are measured from the lens surfaces; equivalent focal lengths are measured from the principal planes. Their difference places each plane.</p>
            </div>
            <div className="card eq-card">
              <h3>Imaging with the equivalent system</h3>
              <div className="eq">
                {"L"}
                <sub>1,H1</sub>
                {" = n"}
                <sub>o</sub>
                {" / l"}
                <sub>1,H1</sub>
                {" L"}
                <sub>2,H2</sub>
                {" = n"}
                <sub>i</sub>
                {" / l"}
                <sub>2,H2</sub>
              </div>
              <div className="eq">
                {"L"}
                <sub>2,H2</sub>
                {" = L"}
                <sub>1,H1</sub>
                {" + F"}
                <sub>e</sub>
                {" m"}
                <sub>t</sub>
                {" = L"}
                <sub>1,H1</sub>
                {" / L"}
                <sub>2,H2</sub>
              </div>
              <p>
                {"Measure the object from H"}
                <sub>1</sub>
                {" and the image from H"}
                <sub>2</sub>
                {", then use the ordinary vergence equation with F"}
                <sub>e</sub>
                {"."}
              </p>
            </div>
            <div className="card eq-card">
              <h3>Nodal points</h3>
              <div className="eq">
                {"H"}
                <sub>1</sub>
                {"N"}
                <sub>1</sub>
                {" = H"}
                <sub>2</sub>
                {"N"}
                <sub>2</sub>
                {" = f"}
                <sub>1</sub>
                {" + f"}
                <sub>2</sub>
                {" = (n"}
                <sub>i</sub>
                {" − n"}
                <sub>o</sub>
                {") / F"}
                <sub>e</sub>
              </div>
              <p>
                {"A ray aimed at N"}
                <sub>1</sub>
                {" leaves from N"}
                <sub>2</sub>
                {" at the same angle. The nodal points sit on the principal planes only when n"}
                <sub>o</sub>
                {" = n"}
                <sub>i</sub>
                {"."}
              </p>
            </div>
            <div className="card eq-card">
              <h3>Vergence effectivity</h3>
              <div className="eq">
                {"V"}
                <sub>2</sub>
                {" = V"}
                <sub>1</sub>
                {" / (1 − dV"}
                <sub>1</sub>
                {") V"}
                <sub>1</sub>
                {" = V"}
                <sub>2</sub>
                {" / (1 + dV"}
                <sub>2</sub>
                {")"}
              </div>
              <p>How vergence changes as light travels a distance d (in meters, reduced by the index inside a medium). The back and front vertex power formulas are this step applied inside the lens.</p>
            </div>
          </div>
          <div className="card eq-card">
            <h3>Things to remember</h3>
            <ul className="plain">
              <li>
                <b>Principal planes are planes of unit magnification.</b>
                {" An object at H"}
                <sub>1</sub>
                {" images at H"}
                <sub>2</sub>
                {" with m = +1, and a ray reaching H"}
                <sub>1</sub>
                {" at some height leaves H"}
                <sub>2</sub>
                {" at that same height."}
              </li>
              <li>
                <b>Symmetry points.</b>
                {" An object at 2f"}
                <sub>1</sub>
                {" (from H"}
                <sub>1</sub>
                {") images at 2f"}
                <sub>2</sub>
                {" (from H"}
                <sub>2</sub>
                {"), even when n"}
                <sub>o</sub>
                {" ≠ n"}
                <sub>i</sub>
                {"."}
              </li>
              <li>
                <b>The cardinal points</b>
                {" (focal, principal, nodal and symmetry points) are fixed properties of the lens. They do not move with the object."}
              </li>
              <li>
                <b>The principal planes can sit outside the lens</b>
                {" and can cross, as in strongly bent menisci and the two-surface example below."}
              </li>
              <li>
                <b>Sign check from the lecture:</b>
                {" Keating equations 15.7 and 15.8 are missing minus signs. Use F"}
                <sub>e</sub>
                {" = −n"}
                <sub>o</sub>
                {"/f"}
                <sub>1</sub>
                {" and F"}
                <sub>n</sub>
                {" = −n"}
                <sub>o</sub>
                {"/f"}
                <sub>f</sub>
                {"."}
              </li>
            </ul>
          </div>
        </section>
      </div>
    </>
  )
})

function ThickLens() {
  useEffect(() => { init() }, [])
  return (
    <Layout maxWidth="max-w-[1560px]" footer={<a href="/projects/">← All projects</a>}>
      <div className="legacy">
        <header className="post-header">
          <T doc={DOC} k="title" as="h1" />
          <T doc={DOC} k="intro" as="div" className="post-meta" />
        </header>
        <Body />
      </div>
    </Layout>
  )
}

mount(<ThickLens />, { [DOC]: content })
