// The list of blog posts, newest first as blog/posts.json keeps them.

import { useEffect, useState } from 'react'

import { BLOG_LINKS, formatDate, loadPosts, loadProjects, postUrl, projectUrl, type Post, type Project } from '@/site/blogData'
import { T } from '@/site/content'
import { Layout, mount } from '@/site/Layout'

import '@/legacy.css'

import content from '../../../content/blog.json'

const DOC = 'content/blog.json'

function Blog() {
  const [posts, setPosts] = useState<Post[] | null>(null)
  const [projects, setProjects] = useState<Project[]>([])
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    loadPosts().then(setPosts, () => setFailed(true))
    loadProjects().then(setProjects, () => {})   // posts still list without their project tags
  }, [])

  return (
    <Layout links={BLOG_LINKS}>
      <div className="legacy">
        <header className="hero">
          <T doc={DOC} k="title" as="h1" />
          <T doc={DOC} k="intro" as="p" />
        </header>
        <section>
          {failed ? <p className="muted">Couldn't load posts.</p>
            : !posts ? <p className="muted">Loading…</p>
            : !posts.length ? <p className="muted">No posts yet.</p>
            : (
              <ul className="post-list" data-no-edit="">
                {posts.map((p) => {
                  const project = projects.find((x) => x.slug === p.project)
                  return (
                    <li key={p.slug}>
                      <a href={postUrl(p)}>{p.title}</a>
                      <div className="post-meta">
                        {formatDate(p.date)}
                        {project && <>{' · '}<a className="project-tag" href={projectUrl(project)}>{project.title}</a></>}
                      </div>
                      {p.summary && <p>{p.summary}</p>}
                    </li>
                  )
                })}
              </ul>
            )}
        </section>
      </div>
    </Layout>
  )
}

mount(<Blog />, { [DOC]: content })
