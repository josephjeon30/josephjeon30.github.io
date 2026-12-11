// The post editor at /write/.
// The markup is here; lib/pages/editor.js wires it up, behind the lock screen in lib/admin.js.

import { memo, useEffect } from 'react'

import { init } from '@/lib/pages/editor.js'
import { Layout, mount } from '@/site/Layout'

import '@/legacy.css'

const LOCK = <button className="link-btn" id="lock" hidden>Lock</button>

// Never re-rendered: the script fills in and changes these elements itself.
const Body = memo(function Body() {
  return (
    <div className="legacy">
      <div id="auth" hidden />
      {/* Editor */}
      <section id="app" className="editor" hidden>
        <div className="editor-top">
          <label className="grow">
            {"Post "}
            <select id="existing">
              <option value="">+ New post</option>
            </select>
          </label>
          {" "}
          <span className="muted small" id="draft-msg" />
        </div>
        <label>
          {"Title "}
          <input type="text" id="title" placeholder="My new post" />
        </label>
        {" "}
        <label>
          {"Summary "}
          <span className="muted small">(optional, shown on the blog list)</span>
          {" "}
          <input type="text" id="summary" />
        </label>
        {" "}
        <label>
          {"Project "}
          <span className="muted small">(optional — the post is listed on that project's page)</span>
          {" "}
          <select id="project">
            <option value="">No project</option>
          </select>
        </label>
        <div className="muted small" id="slug-line" />
        <div className="editor-grid">
          <div>
            <div className="toolbar">
              <button className="py-run" id="insert-cell" type="button">+ Python cell</button>
              {" "}
              <button className="py-run" id="insert-image" type="button">+ Image</button>
              {" "}
              <input type="file" id="image-input" accept="image/*" multiple hidden />
              {" "}
              <span className="muted small">
                {"Markdown. "}
                <code>```python</code>
                {" blocks become runnable cells. Paste or drop images."}
              </span>
            </div>
            <textarea id="body" spellCheck="true" placeholder="Write in Markdown…" />
          </div>
          <div>
            <div className="toolbar">
              <strong className="small">Preview</strong>
              {" "}
              <button className="py-run" id="py-run-all" type="button">Run all</button>
              {" "}
              <span id="py-status" className="small" />
            </div>
            <div className="preview post-body" id="preview" />
          </div>
        </div>
        <div className="publish-bar">
          <button className="run-btn" id="publish">Publish</button>
          {" "}
          <span className="form-msg" id="publish-msg" />
        </div>
      </section>
    </div>
  )
})

function Write() {
  useEffect(() => { init() }, [])
  return (
    <Layout wide links={[{ href: '/blog/', label: 'Blog' }, { href: '/write/manage/', label: 'Manage posts' }]} navEnd={LOCK} footer="">
      <div data-no-edit="" className="contents"><Body /></div>
    </Layout>
  )
}

mount(<Write />, {})
