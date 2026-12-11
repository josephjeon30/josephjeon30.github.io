// Manage posts and projects at /write/manage/.
// The markup is here; lib/pages/manage.js wires it up, behind the lock screen in lib/admin.js.

import { memo, useEffect } from 'react'

import { init } from '@/lib/pages/manage.js'
import { Layout, mount } from '@/site/Layout'

import '@/legacy.css'

const LOCK = <button className="link-btn" id="lock" hidden>Lock</button>

// Never re-rendered: the script fills in and changes these elements itself.
const Body = memo(function Body() {
  return (
    <div className="legacy">
      <div id="auth" hidden />
      <div id="app" hidden>
        <p className="form-msg" id="manage-msg" />
        <section>
          <div className="manage-head">
            <h1>
              {"Posts "}
              <span className="muted" id="count" />
            </h1>
            <a className="run-btn as-link" href="../">+ New post</a>
          </div>
          <div className="manage-filters">
            <input type="search" id="search" placeholder="Search titles and summaries…" aria-label="Search posts" />
            {" "}
            <select id="project-filter" aria-label="Filter by project" />
          </div>
          <ul className="manage-list" id="list" />
        </section>
        <section>
          <div className="manage-head">
            <h1>
              {"Projects "}
              <span className="muted" id="project-count" />
            </h1>
          </div>
          <form className="project-form" id="project-form">
            <input type="text" id="project-title" placeholder="Project name" aria-label="Project name" required />
            {" "}
            <input type="text" id="project-summary" placeholder="Short description (optional)" aria-label="Project description" />
            {" "}
            <button className="run-btn" type="submit" id="project-save">Add project</button>
            {" "}
            <button className="py-run" type="button" id="project-cancel" hidden>Cancel</button>
          </form>
          <ul className="manage-list" id="project-list" />
        </section>
      </div>
    </div>
  )
})

function Manage() {
  useEffect(() => { init() }, [])
  return (
    <Layout links={[{ href: '/blog/', label: 'Blog' }, { href: '/write/', label: 'Write' }]} navEnd={LOCK} footer="">
      <div data-no-edit="" className="contents"><Body /></div>
    </Layout>
  )
}

mount(<Manage />, {})
