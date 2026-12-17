// chordinate: the shared music program. The prose is in content/chordinate.json;
// the drawing is here.

import { T } from '@/site/content'
import { Layout, mount } from '@/site/Layout'

import content from '../../../content/chordinate.json'

const DOC = 'content/chordinate.json'

const RED = '#FF8FA3'
const BLUE = '#8FB8FF'
const INK = '#F1F6FF'
const RULE = '#45297D'
const WELL = '#0F0324'
const MUTED = '#c9b8e6'
const LEAF = '#7fdca4'

const H2 = 'm-0 mb-3 text-[1.45rem]'
const P = 'm-0 mb-4'

// Drawings keep a readable size on a phone and scroll sideways there instead of shrinking.
const FRAME = 'block h-auto w-full min-w-[600px]'
const SCROLL = 'overflow-x-auto rounded-lg border border-rule'

/** Three computers around the server: edits go up, and come back down to everyone else. */
function SyncDiagram() {
  const people: [number, string, string][] = [[90, 'Your app', BLUE], [380, "A friend's app", RED], [670, "Another friend's", LEAF]]
  const server = { x: 300, y: 32, w: 160, h: 60 }
  const box = { w: 150, h: 70, y: 170 }
  return (
    <div className={SCROLL}><svg viewBox="0 0 760 270" className={FRAME} role="img"
      aria-label="Three copies of the app, each connected to one server that keeps the project and passes edits between them">
      <defs>
        <marker id="ch-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
          <path d="M0 0 L10 5 L0 10 z" fill={MUTED} />
        </marker>
      </defs>
      <rect width="760" height="270" fill={WELL} />
      <rect x={server.x} y={server.y} width={server.w} height={server.h} rx={10} fill={WELL} stroke={MUTED} strokeWidth={1.5} />
      <text x={380} y={server.y + 27} textAnchor="middle" fontSize={16} fontWeight={600} fill={INK}>Server</text>
      <text x={380} y={server.y + 47} textAnchor="middle" fontSize={12} fill={MUTED}>keeps the project</text>
      {people.map(([cx, name, color]) => {
        const x = cx - box.w / 2
        const top = box.y - 4, bottom = server.y + server.h + 4
        const sx = 380 + (cx - 380) * 0.35
        return (
          <g key={name}>
            <line x1={cx - 8} y1={top} x2={sx - 8} y2={bottom} stroke={color} strokeWidth={1.5} markerEnd="url(#ch-arrow)" />
            <line x1={sx + 8} y1={bottom} x2={cx + 8} y2={top} stroke={MUTED} strokeWidth={1.5} strokeDasharray="4 4" markerEnd="url(#ch-arrow)" />
            <rect x={x} y={box.y} width={box.w} height={box.h} rx={10} fill={WELL} stroke={color} strokeWidth={1.5} />
            <text x={cx} y={box.y + 28} textAnchor="middle" fontSize={15} fontWeight={600} fill={INK}>{name}</text>
            <text x={cx} y={box.y + 50} textAnchor="middle" fontSize={12} fill={MUTED}>engine + plugins</text>
          </g>
        )
      })}
      <text x={380} y={258} textAnchor="middle" fontSize={12} fill={MUTED}>solid: your edits going up · dashed: everyone else's coming back</text>
    </svg></div>
  )
}

function Chordinate() {
  return (
    <Layout>
      <header className="pt-8 pb-2">
        <T doc={DOC} k="title" as="h1" className="m-0 mb-2 text-[2.1rem] leading-[1.2]" />
        <T doc={DOC} k="intro" as="p" className="m-0 text-[1.05rem] text-muted" />
      </header>

      <section className="py-7">
        <T doc={DOC} k="how.heading" as="h2" className={H2} />
        <T doc={DOC} k="how.text" as="p" className={P} />
        <figure className="m-0">
          <SyncDiagram />
          <T doc={DOC} k="how.caption" as="figcaption" className="mt-2 text-[0.85rem] text-dim" />
        </figure>
      </section>

      <section className="py-7">
        <T doc={DOC} k="edits.heading" as="h2" className={H2} />
        <T doc={DOC} k="edits.text" as="p" className={P} />
      </section>

      <section className="py-7">
        <T doc={DOC} k="fl.heading" as="h2" className={H2} />
        <T doc={DOC} k="fl.text" as="p" className={P} />
      </section>
    </Layout>
  )
}

mount(<Chordinate />, { [DOC]: content })
