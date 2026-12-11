import { Carousel } from '@/site/Carousel'
import { T } from '@/site/content'
import { Layout, mount } from '@/site/Layout'
import { ProjectList, PROJECTS } from '@/site/ProjectList'

import content from '../../../content/home.json'
import projects from '../../../projects/projects.json'

const DOC = 'content/home.json'

function Home() {
  return (
    <Layout>
      <header className="pt-12 pb-6">
        <T doc={DOC} k="hero.title" as="h1" className="m-0 mb-3 text-[2.4rem] leading-[1.2]" />
        <T doc={DOC} k="hero.blurb" as="p" className="m-0 text-[1.15rem] text-muted" />
      </header>
      <section className="py-6">
        <T doc={DOC} k="featured.heading" as="h2" className="m-0 mb-4 text-[1.3rem]" />
        <Carousel doc={DOC} extrasKey="featured.extras" />
      </section>
      <section className="py-6">
        <T doc={DOC} k="projects.heading" as="h2" className="m-0 mb-4 text-[1.3rem]" />
        <ProjectList />
      </section>
      <section id="contact" className="py-6">
        <T doc={DOC} k="contact.heading" as="h2" className="m-0 mb-4 text-[1.3rem]" />
        <p className="m-0">
          <a href="https://github.com/josephjeon30">GitHub</a> · <a href="mailto:jeonjoseph2005@gmail.com">Email</a>
        </p>
      </section>
    </Layout>
  )
}

mount(<Home />, { [DOC]: content, [PROJECTS]: projects })
