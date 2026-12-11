// The blog's two lists, read fresh from the site: posts and the projects they may belong to.

export interface Post { slug: string; title: string; date: string; summary?: string; project?: string }
export interface Project { slug: string; title: string; summary?: string; url?: string }

export const BLOG_LINKS = [
  { href: '/', label: 'Home' },
  { href: '/projects/', label: 'Projects' },
  { href: '/blog/', label: 'Blog' },
]

async function json<X>(url: string): Promise<X> {
  const r = await fetch(url, { cache: 'no-cache' })
  if (!r.ok) throw new Error(`Couldn't load ${url}`)
  return r.json()
}

export const loadPosts = () => json<Post[]>('/blog/posts.json')
export const loadProjects = () => json<Project[]>('/projects/projects.json')

export const postUrl = (post: Post) => `/blog/post.html?p=${encodeURIComponent(post.slug)}`
export const projectUrl = (project: Project) =>
  project.url ? `/${project.url.replace(/^\//, '')}` : `/projects/?p=${encodeURIComponent(project.slug)}`

export function formatDate(iso: string) {
  return new Date(`${iso}T00:00:00`).toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' })
}
