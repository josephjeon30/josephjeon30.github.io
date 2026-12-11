// One blog post, chosen by ?p=<slug>. The post is Markdown; lib/blog.js turns it into
// HTML and makes its Python blocks runnable.

import { useEffect, useRef, useState } from 'react'

import { renderPost } from '@/lib/blog.js'
import { BLOG_LINKS, formatDate, loadPosts, loadProjects, projectUrl, type Post, type Project } from '@/site/blogData'
import { Layout, mount } from '@/site/Layout'

import '@/legacy.css'

function PostPage() {
  const body = useRef<HTMLDivElement>(null)
  const [post, setPost] = useState<Post | null>(null)
  const [project, setProject] = useState<Project | null>(null)
  const [error, setError] = useState('')
  const [hasCells, setHasCells] = useState(false)

  useEffect(() => {
    const slug = new URLSearchParams(location.search).get('p') ?? ''
    if (!/^[a-z0-9-]+$/.test(slug)) { setError('Post not found'); return }
    ;(async () => {
      const found = (await loadPosts()).find((p) => p.slug === slug)
      if (!found) throw new Error('Post not found')
      const r = await fetch(`/blog/posts/${slug}.md`, { cache: 'no-cache' })
      if (!r.ok) throw new Error('Post not found')
      const markdown = await r.text()
      document.title = found.title
      setPost(found)
      renderPost(body.current, markdown)
      setHasCells(!!body.current!.querySelector('.py-cell'))
      if (found.project) {
        loadProjects().then((list) => setProject(list.find((x) => x.slug === found.project) ?? null), () => {})
      }
    })().catch((err: Error) => setError(err.message))
  }, [])

  return (
    <Layout links={BLOG_LINKS} footer={<a href="/blog/">← All posts</a>}>
      <article className="legacy" data-no-edit="">
        <header className="post-header">
          <h1>{error || (post ? post.title : 'Loading…')}</h1>
          <div className="post-meta">
            {post && formatDate(post.date)}
            {project && <>{' · '}<a className="project-tag" href={projectUrl(project)}>{project.title}</a></>}
          </div>
        </header>
        <div className="post-tools" hidden={!hasCells}>
          <button className="run-btn" id="py-run-all">Run all cells</button>
          <span id="py-status" />
        </div>
        {/* Filled by renderPost; React leaves its contents alone. */}
        <div className="post-body" ref={body} />
      </article>
    </Layout>
  )
}

mount(<PostPage />, {})
