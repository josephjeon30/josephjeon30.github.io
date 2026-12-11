// A row of project cards on the home page that slides sideways: drag or scroll it,
// or use the two arrow buttons. Every project in projects.json gets a card, plus the
// extra cards in content/home.json for work that has no page on the site.

import { useEffect, useRef, useState } from 'react'

import { GlassButton } from '@/components/liquid-glass'

import { getAt, T, useContent } from './content'
import { PROJECTS } from './ProjectList'
import { Thumb } from './thumbs'

interface Project { slug: string; url: string }
interface Extra { slug: string }

const CARD = 'group block w-[260px] shrink-0 snap-start text-ink no-underline'

function Card({ slug, href, doc, k }: { slug: string; href?: string; doc: string; k: string }) {
  const inner = (
    <>
      <Thumb slug={slug} className="block aspect-[16/10] w-full rounded-lg border border-rule transition-colors group-hover:border-accent" />
      <T doc={doc} k={`${k}.group`} as="p" className="m-0 mt-2.5 text-[0.75rem] tracking-[0.08em] text-dim uppercase" />
      <T doc={doc} k={`${k}.title`} as="h3" className="m-0 text-[1.05rem] group-hover:text-accent" />
      <T doc={doc} k={`${k}.summary`} as="p" className="m-0 mt-0.5 line-clamp-2 text-[0.85rem] text-muted" />
    </>
  )
  return href ? <a href={href} className={CARD}>{inner}</a> : <div className={CARD}>{inner}</div>
}

export function Carousel({ doc, extrasKey }: { doc: string; extrasKey: string }) {
  const { docs } = useContent()
  const projects = (docs[PROJECTS] ?? []) as Project[]
  const extras = (getAt(docs[doc], extrasKey) ?? []) as Extra[]
  const track = useRef<HTMLDivElement>(null)
  const [ends, setEnds] = useState({ start: true, end: false })

  useEffect(() => {
    const el = track.current
    if (!el) return
    const update = () => setEnds({ start: el.scrollLeft < 4, end: el.scrollLeft + el.clientWidth > el.scrollWidth - 4 })
    update()
    el.addEventListener('scroll', update, { passive: true })
    window.addEventListener('resize', update)
    return () => { el.removeEventListener('scroll', update); window.removeEventListener('resize', update) }
  }, [projects.length, extras.length])

  const slide = (dir: 1 | -1) => {
    const el = track.current
    if (!el) return
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches
    el.scrollBy({ left: dir * Math.max(276, el.clientWidth - 276), behavior: calm ? 'auto' : 'smooth' })
  }

  return (
    <div>
      <div
        ref={track} role="group" aria-label="Projects" tabIndex={0}
        className="-mx-4 flex snap-x snap-mandatory scroll-px-4 gap-4 overflow-x-auto px-4 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {projects.map((p, i) => <Card key={p.slug} slug={p.slug} href={`/${p.url.replace(/^\//, '')}`} doc={PROJECTS} k={String(i)} />)}
        {extras.map((x, i) => <Card key={x.slug} slug={x.slug} doc={doc} k={`${extrasKey}.${i}`} />)}
      </div>
      <div className="mt-4 flex justify-end gap-2">
        <GlassButton size="sm" aria-label="Earlier projects" disabled={ends.start} onClick={() => slide(-1)}>←</GlassButton>
        <GlassButton size="sm" aria-label="More projects" disabled={ends.end} onClick={() => slide(1)}>→</GlassButton>
      </div>
    </div>
  )
}
