// Graphics engine. The markup is here; what makes it work is in lib/pages/engine.js,
// which finds these elements by id once they are on screen.

import { memo, useEffect } from 'react'

import { init } from '@/lib/pages/engine.js'
import { T } from '@/site/content'
import { Layout, mount } from '@/site/Layout'

import './engine.css'

import content from '../../../content/engine.json'

const DOC = 'content/engine.json'

// Never re-rendered: the script fills in and changes these elements itself.
const Body = memo(function Body() {
  return (
    <>
      <section>
        <div className="screen-wrap">
          <canvas id="screen" tabIndex={0} />
          <div id="overlay">Loading Python…</div>
        </div>
        <div className="engine-bar">
          <span>Drag to orbit · scroll to zoom · click the canvas, then WASD to move the box</span>
          {" "}
          <span id="fps" />
        </div>
        <div className="engine-controls">
          <button className="py-run toggle" id="edge-toggle" type="button" aria-pressed="false">Edges only</button>
          {" "}
          <button className="py-run toggle" id="tone-toggle" type="button" aria-pressed="false" title="Applies in Edges only mode">One-tone shade</button>
          {" "}
          <button className="py-run toggle" id="scribble-toggle" type="button" aria-pressed="false" title="Applies in Edges only mode, with One-tone shade on">Scribble</button>
          {" "}
          <button className="py-run toggle" id="hires-toggle" type="button" aria-pressed="false" title="Double resolution, marching extra rays only near edges">Hi-res (adaptive)</button>
          {" "}
          <button className="py-run toggle" id="refined-toggle" type="button" aria-pressed="false" title="Tint the pixels that got their own ray in Hi-res mode">Show refined pixels</button>
        </div>
        <pre id="error" />
        <p className="muted small">
          {"Pencil texture: “"}
          <a href="https://commons.wikimedia.org/wiki/File:Kritzelschraffur.png">Kritzelschraffur</a>
          {"” by FriedeWie, "}
          <a href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a>
          {", cropped and converted to grayscale."}
        </p>
      </section>
    </>
  )
})

function Engine() {
  useEffect(() => { init() }, [])
  return (
    <Layout wide footer={<a href="/projects/">← All projects</a>}>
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

mount(<Engine />, { [DOC]: content })
