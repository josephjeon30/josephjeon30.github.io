// Modular arithmetic. The markup is here; what makes it work is in lib/pages/modular.js,
// which finds these elements by id once they are on screen.

import { memo, useEffect } from 'react'

import { init } from '@/lib/pages/modular.js'
import { BridgeButton, BridgeRange } from '@/site/bridge'
import { T } from '@/site/content'
import { Layout, mount } from '@/site/Layout'

import './modular.css'

import content from '../../../content/modular.json'

const DOC = 'content/modular.json'

// Never re-rendered: the script fills in and changes these elements itself.
const Body = memo(function Body() {
  return (
    <>
      <p className="toc">
        <a href="#unit1">1. Congruence</a>
        {" · "}
        <a href="#unit2">2. GCD and Euclid</a>
        {" · "}
        <a href="#unit3">3. Modular inverses</a>
      </p>
      {/* Unit 1 */}
      <section className="unit" id="unit1">
        <h2>1. Congruence and clock arithmetic</h2>
        <p>
          <b>a ≡ b (mod n)</b>
          {" just means n divides a − b. Every integer has exactly one representative in {0, 1, …, n−1}, which you get by writing a = qn + r with 0 ≤ r < n. Congruence respects + and ×, so you can reduce mod n at any step of a calculation. For example 2³ = 8 ≡ 1 (mod 7), so 2¹⁰⁰ = (2³)³³·2 ≡ 2."}
        </p>
        <p>
          {"Watch out with negatives. −7 mod 5 is 3, since −7 = (−2)·5 + 3, but JavaScript's "}
          <code>-7 % 5</code>
          {" gives −2."}
        </p>
        <div className="card-box">
          <div className="controls">
            <label>
              {"Modulus n "}
              <BridgeRange id="u1n" min={2} max={16} value={12} />
              {" "}
              <span className="num" id="u1nOut">12</span>
            </label>
            {" "}
            <label>
              {"Number a "}
              <BridgeRange id="u1a" min={-40} max={60} value={38} />
              {" "}
              <span className="num" id="u1aOut">38</span>
            </label>
          </div>
          <div className="clock-row">
            <svg id="u1clock" width="260" height="260" viewBox="0 0 260 260" role="img" aria-label="Modular clock" />
            <div style={{ flex: "1", minWidth: "200px" }}>
              <p className="big mono" id="u1eq" />
              <p className="muted mono" id="u1div" style={{ margin: "0 0 10px" }} />
              <p className="muted small" style={{ margin: "0" }}>Other numbers in the same class:</p>
              <p className="mono" id="u1cls" style={{ margin: "0" }} />
            </div>
          </div>
        </div>
      </section>
      {/* Unit 2 */}
      <section className="unit" id="unit2">
        <h2>2. GCD and the Euclidean algorithm</h2>
        <p>
          <b>The key lemma</b>
          {" is gcd(a, b) = gcd(b, a mod b). If a = qb + r, any common divisor of a and b also divides r = a − qb, and any common divisor of b and r divides a. Keep going until the remainder is 0, and the last nonzero remainder is the gcd. The remainders at least halve every two steps, so this is fast even on huge numbers."}
        </p>
        <p>You can also see it as a picture. Tile an a×b rectangle with the largest squares that fit, then do the same on the leftover strip. The last square's side is the gcd.</p>
        <div className="card-box">
          <div className="controls">
            <label>
              {"a "}
              <input type="text" id="u2a" defaultValue="1071" />
            </label>
            {" "}
            <label>
              {"b "}
              <input type="text" id="u2b" defaultValue="462" />
            </label>
            {" "}
            <BridgeButton id="u2run">Run</BridgeButton>
            {" "}
            <BridgeButton id="u2step">Next step</BridgeButton>
            {" "}
            <BridgeButton id="u2all">Show all</BridgeButton>
            {" "}
            <span className="err" id="u2err" />
          </div>
          <svg id="u2rect" width="100%" viewBox="0 0 700 240" role="img" aria-label="Euclid rectangle tiling" />
          <div className="steps" id="u2steps" />
          <p className="big" id="u2res" style={{ fontSize: "1.1rem", marginTop: "8px" }} />
          <p className="muted small" style={{ margin: "0" }}>Try consecutive Fibonacci numbers (89, 55) for the worst case, or 96 and 24 for a one-step finish.</p>
        </div>
      </section>
      {/* Unit 3 */}
      <section className="unit" id="unit3">
        <h2>3. Bézout and modular inverses</h2>
        <p>
          <b>Bézout's identity</b>
          {" says there are integers s, t with a·s + n·t = gcd(a, n). If gcd(a, n) = 1, reducing mod n kills the n·t term, so a·s ≡ 1 and s is the inverse a⁻¹. If gcd(a, n) = d > 1, then d divides every a·x − (multiple of n), so a·x ≡ 1 is impossible. So "}
          <b>a⁻¹ mod n exists exactly when gcd(a, n) = 1</b>
          {"."}
        </p>
        <p>Extended Euclid keeps track of the coefficients as it goes. Every row keeps r = a·s + n·t, and each new row is the row two above minus q times the row above. In RSA the private key is d = e⁻¹ mod φ(n), and this is how it gets computed.</p>
        <div className="card-box">
          <div className="controls">
            <label>
              {"Inverse of a "}
              <input type="text" id="u3a" defaultValue="17" />
            </label>
            {" "}
            <label>
              {"mod n "}
              <input type="text" id="u3n" defaultValue="3120" />
            </label>
            {" "}
            <BridgeButton id="u3go">Compute</BridgeButton>
            {" "}
            <span className="err" id="u3err" />
          </div>
          <div className="scroll">
            <table className="t" id="u3tab" />
          </div>
          <p className="big" id="u3res" style={{ fontSize: "1.1rem", margin: "10px 0 2px" }} />
          <p className="muted mono small" id="u3chk" style={{ margin: "0" }} />
        </div>
        <div className="card-box">
          <div className="controls">
            <label>
              {"Multiplication table mod "}
              <BridgeRange id="u3g" min={2} max={16} value={10} />
              {" "}
              <span className="num" id="u3gOut">10</span>
            </label>
          </div>
          <p className="muted small" style={{ margin: "0 0 8px" }}>
            {"Cells equal to 1 are highlighted. Rows with no 1 have no inverse. "}
            <span id="u3units" />
          </p>
          <div className="scroll" id="u3grid" />
        </div>
      </section>
    </>
  )
})

function Modular() {
  useEffect(() => { init() }, [])
  return (
    <Layout>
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

mount(<Modular />, { [DOC]: content })
