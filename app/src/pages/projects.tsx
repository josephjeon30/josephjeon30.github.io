import { T } from '@/site/content'
import { Layout, mount } from '@/site/Layout'
import { ProjectList, PROJECTS } from '@/site/ProjectList'

import content from '../../../content/projects.json'
import projects from '../../../projects/projects.json'

const DOC = 'content/projects.json'

function Projects() {
  return (
    <Layout>
      <header className="pt-12 pb-6">
        <T doc={DOC} k="title" as="h1" className="m-0 mb-3 text-[2.4rem] leading-[1.2]" />
        <T doc={DOC} k="intro" as="p" className="m-0 text-[1.15rem] text-muted" />
      </header>
      <section className="py-6"><ProjectList /></section>
    </Layout>
  )
}

mount(<Projects />, { [DOC]: content, [PROJECTS]: projects })
