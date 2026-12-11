import type { ReactNode } from 'react'
import { createRoot } from 'react-dom/client'

import '@/styles.css'

import { ContentProvider, T, TEXT } from './content'
import { EditBar } from './EditBar'

import site from '../../../content/site.json'
import text from '../../../content/text.json'

/** Text shared by every page: the name, the two main links and the footer. */
const SITE = 'content/site.json'

interface LayoutProps {
  /** 1200 px instead of 760. */
  wide?: boolean
  /** A width class of the page's own, such as max-w-[1560px]. */
  maxWidth?: string
  /** Navigation links, when a page needs something other than Home and Projects. */
  links?: { href: string; label: string; k?: string }[]
  /** Something after the links, such as the Lock button on the writing pages. */
  navEnd?: ReactNode
  footer?: ReactNode
  children: ReactNode
}

const MAIN_LINKS = [{ href: '/', label: 'Home', k: 'nav.home' }, { href: '/projects/', label: 'Projects', k: 'nav.projects' }]

export function Layout({ wide = false, maxWidth, links = MAIN_LINKS, navEnd, footer, children }: LayoutProps) {
  return (
    <div className={`mx-auto px-4 ${maxWidth ?? (wide ? 'max-w-[1200px]' : 'max-w-[760px]')}`}>
      <nav className="flex items-center justify-between py-6">
        <a href="/" className="font-head text-[1.15rem] font-semibold text-ink no-underline"><T doc={SITE} k="name" /></a>
        <ul className="m-0 flex list-none gap-5 p-0">
          {links.map((l) => (
            <li key={l.href}><a href={l.href} className="text-muted no-underline hover:text-accent">{l.k ? <T doc={SITE} k={l.k} /> : l.label}</a></li>
          ))}
          {navEnd && <li>{navEnd}</li>}
        </ul>
      </nav>
      {children}
      <footer className="py-12 text-[0.9rem] text-muted">{footer ?? <T doc={SITE} k="footer" />}</footer>
    </div>
  )
}

/** Start a page: the text files it uses, then the page itself. */
export function mount(page: ReactNode, content: Record<string, unknown>) {
  const docs = { [SITE]: site, [TEXT]: text, ...content }
  createRoot(document.getElementById('root') as HTMLElement).render(
    <ContentProvider initial={docs}>
      {page}
      <EditBar />
    </ContentProvider>,
  )
}
