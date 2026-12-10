import { useState } from 'react'

import { GlassTabs } from '@/components/liquid-glass'

import { T, useContent } from './content'

export const PROJECTS = 'projects/projects.json'

interface Project { slug: string; title: string; summary: string; url: string; group?: string }

/** Every project as a plain row, with a glass control to show one group at a time. */
export function ProjectList() {
  const { docs } = useContent()
  const projects = (docs[PROJECTS] ?? []) as Project[]
  const groups = ['All', ...Array.from(new Set(projects.map((p) => p.group).filter(Boolean) as string[]))]
  const [group, setGroup] = useState('All')

  return (
    <div>
      <GlassTabs
        aria-label="Show projects in"
        value={group}
        onValueChange={(g: string | null) => setGroup(g ?? 'All')}
        options={groups.map((g) => ({ value: g, label: g }))}
      />
      <div className="mt-5 border-b border-rule">
        {projects.map((p, i) => (group === 'All' || p.group === group) && (
          <a key={p.slug} href={`/${p.url.replace(/^\//, '')}`} className="group block border-t border-rule py-3.5 text-ink no-underline">
            <T doc={PROJECTS} k={`${i}.title`} as="h3" className="m-0 text-[1.2rem] group-hover:text-accent" />
            <T doc={PROJECTS} k={`${i}.summary`} as="p" className="m-0 max-w-[62ch] text-[0.95rem] text-muted" />
          </a>
        ))}
      </div>
    </div>
  )
}
