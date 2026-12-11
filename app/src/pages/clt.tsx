// Central limit theorem. The markup is here; what makes it work is in lib/pages/clt.js,
// which finds these elements by id once they are on screen.

import { memo, useEffect } from 'react'

import { init } from '@/lib/pages/clt.js'
import { T } from '@/site/content'
import { Layout, mount } from '@/site/Layout'

import './clt.css'

import content from '../../../content/clt.json'

const DOC = 'content/clt.json'

// Never re-rendered: the script fills in and changes these elements itself.
const Body = memo(function Body() {
  return (
    <>
      {/* Population */}
      <div className="controls">
        <label>
          {"Population shape "}
          <select id="shape">
            <option value="uniform">Uniform (random 1–200)</option>
            <option value="skewed">Skewed</option>
            <option value="bimodal">Two humps</option>
          </select>
        </label>
        {" "}
        <button className="py-run" id="new-pop" type="button">New population</button>
      </div>
      <section className="chart-card" id="pop-card">
        <h2>Population: 1,000 numbers between 1 and 200</h2>
        <div className="chart-sub" id="pop-sub" />
        <div className="legend" id="pop-legend" hidden>
          <span>
            <i className="sw-mark" />
            {"Latest sample's mean (x̄), with its picked values as dots"}
          </span>
        </div>
        <svg className="chart" id="pop-chart" role="img" aria-label="Histogram of the population" />
      </section>
      {/* Sampling */}
      <div className="controls">
        <label>
          {"Sample size n "}
          <input type="range" id="n" min="1" max="100" defaultValue="5" aria-describedby="n-value" />
          {" "}
          <span className="n-value" id="n-value">5</span>
        </label>
        <div className="btn-row">
          <button className="py-run" id="draw1" type="button">Draw 1 sample</button>
          {" "}
          <button className="py-run" id="draw100" type="button">+100 samples</button>
          {" "}
          <button className="py-run" id="draw1000" type="button">+1,000 samples</button>
          {" "}
          <button className="run-btn" id="run" type="button" aria-pressed="false">Run</button>
          {" "}
          <button className="py-run" id="reset" type="button">Reset</button>
        </div>
      </div>
      <section className="chart-card" id="mean-card">
        <h2>Sampling distribution of the mean</h2>
        <div className="chart-sub">
          {"Each sample picks "}
          <b id="n-label">5</b>
          {" numbers from the population (with replacement) and records their average."}
        </div>
        <div className="legend">
          <span>
            <i className="sw-bar" />
            {"Sample means"}
          </span>
          {" "}
          <span>
            <i className="sw-line" />
            {"Normal curve the CLT predicts: mean μ, spread σ/√n"}
          </span>
          {" "}
          <span>
            <i className="sw-mark" />
            {"Latest sample mean"}
          </span>
        </div>
        <svg className="chart" id="mean-chart" role="img" aria-label="Histogram of sample means" />
        <div className="stats" id="stats" />
      </section>
      <section className="explain">
        <h2>What you're seeing</h2>
        <p>The top chart is the population. With the default setting it's flat: every number from 1 to 200 is about as likely as any other, so it looks nothing like a bell curve.</p>
        <p>
          {"Each sample takes "}
          <i>n</i>
          {" numbers at random from that population and averages them. The bottom chart collects those averages. As samples accumulate, they form a bell shape centered on the population mean μ. The curve narrows as "}
          <i>n</i>
          {" grows, and its width follows σ/√"}
          <i>n</i>
          {", where σ is the population's standard deviation."}
        </p>
        <p>
          {"Try "}
          <b>Two humps</b>
          {" or "}
          <b>Skewed</b>
          {": the population changes completely, but with "}
          <i>n</i>
          {" around 30 the averages still form a bell. That's the central limit theorem. Set "}
          <i>n</i>
          {" = 1 and the \"averages\" are single values, so the bottom chart just copies the population."}
        </p>
      </section>
    </>
  )
})

function Clt() {
  useEffect(() => { init() }, [])
  return (
    <Layout footer={<a href="/projects/">← All projects</a>}>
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

mount(<Clt />, { [DOC]: content })
