// NKI to SFZ. The markup is here; what makes it work is in lib/pages/nki2sfz.js,
// which finds these elements by id once they are on screen.

import { memo, useEffect } from 'react'

import { init } from '@/lib/pages/nki2sfz.js'
import { BridgeButton, BridgeFileButton, BridgeSwitch } from '@/site/bridge'
import { T } from '@/site/content'
import { Layout, mount } from '@/site/Layout'

import './nki2sfz.css'

import content from '../../../content/nki2sfz.json'

const DOC = 'content/nki2sfz.json'

// Never re-rendered: the script fills in and changes these elements itself.
const Body = memo(function Body() {
  return (
    <>
      <section className="tool">
        <div className="step">
          <h2>1. Choose the library folder</h2>
          <p className="muted small" style={{ marginTop: "0" }}>
            {"Pick the folder that holds the library's "}
            <code>Instruments</code>
            {" and "}
            <code>Samples</code>
            {" folders."}
          </p>
          <div className="row">
            <BridgeFileButton input={<input type="file" id="folder" {...{ webkitdirectory: '', directory: '' }} multiple aria-label="Library folder" />}>Choose folder…</BridgeFileButton>
            {" "}
            <span id="picked" className="muted small" />
          </div>
        </div>
        <div className="step" id="step2" hidden>
          <h2>2. Pick instruments</h2>
          <div className="row">
            <input type="text" id="filter" placeholder="Filter by name, e.g. Dry" aria-label="Filter instruments" />
            {" "}
            <span>
              <button type="button" className="link-btn" id="all">Select shown</button>
              <button type="button" className="link-btn" id="none">Clear shown</button>
            </span>
          </div>
          <div id="instruments" />
          <p className="muted small" id="count" style={{ margin: "6px 0 0" }} />
          <h2 style={{ marginTop: "18px" }}>3. Convert</h2>
          <label>
            {"Output name "}
            <input type="text" id="name" placeholder="My Library SFZ" />
          </label>
          <p className="muted small" id="dest-hint" style={{ margin: "6px 0 4px" }} />
          <label className="inst" id="zip-choice" hidden>
            <BridgeSwitch id="as-zip" />
            {" Download as a .zip instead"}
          </label>
          <div style={{ height: "10px" }} />
          <div className="row">
            <BridgeButton id="convert" primary size="md">Convert</BridgeButton>
          </div>
          <progress id="progress" max="1" value="0" hidden style={{ marginTop: "14px" }} />
        </div>
        <p id="status" className="form-msg" role="status" />
        <pre id="log" hidden />
      </section>
      <section>
        <h2>Good to know</h2>
        <ul className="notes">
          <li>
            {"Works with Kontakt 5–7 instruments whose samples are separate files ("}
            <code>.ncw</code>
            {", "}
            <code>.wav</code>
            {", …). Samples get decoded to WAV."}
          </li>
          <li>Encrypted Kontakt Player libraries, single-file “monolith” instruments, and pre-Kontakt 5 files aren't supported.</li>
          <li>Mappings, velocity layers, tuning, volume, loops, crossfades, envelopes and release groups carry over. KSP script behavior can't, since SFZ has no scripting.</li>
          <li>Only convert libraries whose license lets you.</li>
          <li>
            {"There's also a command-line version, "}
            <a href="nki2sfz.py" download>nki2sfz.py</a>
            {" (Python 3 + numpy, and it can also write FLAC)."}
          </li>
        </ul>
      </section>
    </>
  )
})

function Nki2sfz() {
  useEffect(() => { init() }, [])
  return (
    <Layout footer={<>© 2026 Joseph Jeon · File format details from <a href="https://github.com/git-moss/ConvertWithMoss">ConvertWithMoss</a></>}>
      <div className="legacy">
        <header className="hero">
          <T doc={DOC} k="title" as="h1" />
          <T doc={DOC} k="intro" as="p" />
        </header>
        <Body />
      </div>
    </Layout>
  )
}

mount(<Nki2sfz />, { [DOC]: content })
