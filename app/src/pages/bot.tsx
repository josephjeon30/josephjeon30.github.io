// The project map: every part of the bot as a box, with arrows for how voice, mood and
// rewards flow between them. The words live in content/bot.json; the geometry lives here.

import { useEffect, useState } from 'react'

import { GlassTabs } from '@/components/liquid-glass'
import { T, useContent, useText } from '@/site/content'
import { Layout, mount } from '@/site/Layout'

import content from '../../../content/bot.json'

const DOC = 'content/bot.json'
type Status = 'built' | 'partly' | 'planned'

// x, y, w, h are in the SVG's 1000 x 600 coordinates.
const NODES: { id: string; x: number; y: number; w: number; h: number; status: Status; strip?: boolean; href?: string }[] = [
  { id: 'features', x: 170, y: 180, w: 140, h: 58, status: 'built', href: '/features/' },
  { id: 'recognize', x: 360, y: 180, w: 150, h: 58, status: 'planned' },
  { id: 'think', x: 560, y: 180, w: 150, h: 58, status: 'planned' },
  { id: 'speak', x: 760, y: 180, w: 140, h: 58, status: 'partly', href: '/vowels/' },
  { id: 'imitate', x: 360, y: 40, w: 150, h: 58, status: 'planned' },
  { id: 'learn', x: 360, y: 330, w: 150, h: 58, status: 'planned' },
  { id: 'mood', x: 560, y: 330, w: 150, h: 58, status: 'planned' },
  { id: 'sense', x: 360, y: 460, w: 150, h: 58, status: 'partly', href: '/vowels/' },
  { id: 'engine', x: 170, y: 548, w: 350, h: 34, status: 'built', strip: true },
  { id: 'memory', x: 550, y: 548, w: 350, h: 34, status: 'planned', strip: true },
]
const IO = [
  { id: 'voice', x: 20, y: 193, w: 100, h: 32 },
  { id: 'buttons', x: 225, y: 343, w: 110, h: 32 },
  { id: 'out', x: 925, y: 193, w: 60, h: 32 },
]
// from, to, path, then an optional label and where it sits
const EDGES: [string, string, string, string?, number?, number?][] = [
  ['voice', 'features', 'M120,209 L170,209'],
  ['features', 'recognize', 'M310,209 L360,209'],
  ['recognize', 'think', 'M510,209 L560,209'],
  ['think', 'speak', 'M710,209 L760,209'],
  ['speak', 'out', 'M900,209 L925,209'],
  ['features', 'imitate', 'M240,180 C240,69 300,69 360,69'],
  ['imitate', 'speak', 'M510,69 C700,69 830,90 830,180'],
  ['buttons', 'learn', 'M335,359 L360,359'],
  ['learn', 'mood', 'M510,359 L560,359', 'now', 535, 347],
  ['learn', 'think', 'M495,330 L580,238', 'later', 512, 282],
  ['mood', 'think', 'M635,330 L635,238', 'what it says', 678, 290],
  ['mood', 'speak', 'M700,330 L790,238', 'how it sounds', 800, 296],
  ['features', 'sense', 'M190,238 C190,489 250,489 360,489'],
  ['sense', 'mood', 'M510,489 C600,489 635,450 635,388', 'tone', 562, 508],
]

const LOOK: Record<Status, { stroke: string; fill: string; dash?: string }> = {
  built: { stroke: 'var(--color-leaf)', fill: 'color-mix(in srgb, var(--color-leaf) 18%, transparent)' },
  partly: { stroke: 'var(--color-accent)', fill: 'color-mix(in srgb, var(--color-accent) 20%, transparent)' },
  planned: { stroke: 'var(--color-muted)', fill: 'transparent', dash: '5 4' },
}

/** Filled = built, half = partly, hollow = planned, so status never relies on color alone. */
function Mark({ status, cx, cy }: { status: Status; cx: number; cy: number }) {
  const stroke = LOOK[status].stroke
  return (
    <>
      <circle cx={cx} cy={cy} r={5.5} strokeWidth={1.5} style={{ stroke, fill: status === 'built' ? stroke : 'var(--color-page)' }} />
      {status === 'partly' && <path d={`M${cx},${cy - 5.5} A5.5,5.5 0 0 0 ${cx},${cy + 5.5} z`} style={{ fill: stroke }} />}
    </>
  )
}

const sentence = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

function Bot() {
  const { docs, editing } = useContent()
  const text = docs[DOC] as typeof content
  const [selected, setSelected] = useState('mood')
  const [show, setShow] = useState<'all' | Status>('all')
  const legend = { built: useText(DOC, 'legend.built'), partly: useText(DOC, 'legend.partly'), planned: useText(DOC, 'legend.planned') }

  // The address can name a box: /bot/#speak opens with Speak selected.
  useEffect(() => {
    const id = location.hash.slice(1)
    if (NODES.some((n) => n.id === id)) setSelected(id)
  }, [])

  function select(id: string) {
    setSelected(id)
    history.replaceState(null, '', `#${id}`)
  }

  const node = NODES.find((n) => n.id === selected) ?? NODES[0]
  const nodeText = (id: string) => (text.nodes as Record<string, { title: string; sub: string; linkText?: string }>)[id]

  return (
    <Layout wide>
      <header className="pt-8 pb-2">
        <T doc={DOC} k="title" as="h1" className="m-0 mb-1.5 text-[2.1rem] leading-[1.2]" />
        <T doc={DOC} k="intro" as="p" className="m-0 max-w-[80ch] text-[0.9rem] text-muted" />
      </header>

      <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-3">
        <GlassTabs
          aria-label="Highlight parts by status"
          value={show}
          onValueChange={(v: string | null) => setShow((v ?? 'all') as 'all' | Status)}
          options={[
            { value: 'all', label: 'All parts' },
            { value: 'built', label: sentence(legend.built) },
            { value: 'partly', label: sentence(legend.partly) },
            { value: 'planned', label: sentence(legend.planned) },
          ]}
        />
        <div className="flex flex-wrap gap-x-5 gap-y-1 text-[0.9rem] text-muted">
          {(['built', 'partly', 'planned'] as Status[]).map((s) => (
            <span key={s} className="inline-flex items-center gap-1.5">
              <svg viewBox="0 0 14 14" className="size-3.5"><Mark status={s} cx={7} cy={7} /></svg>
              <T doc={DOC} k={`legend.${s}`} />
            </span>
          ))}
        </div>
      </div>

      <div className="mt-3 overflow-x-auto">
        <svg viewBox="0 0 1000 600" role="group" aria-label="Map of the bot's parts and how sound, mood and rewards flow between them"
             className="block h-auto w-full min-w-[720px] font-sans">
          <defs>
            <marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
              <path d="M0,0 L10,5 L0,10 z" fill="context-stroke" />
            </marker>
          </defs>
          {EDGES.map(([from, to, d, label, lx, ly]) => {
            const on = from === selected || to === selected
            return (
              <g key={`${from}-${to}`}>
                <path d={d} fill="none" markerEnd="url(#arrow)" strokeWidth={on ? 2.4 : 1.6} style={{ stroke: on ? 'var(--color-ink)' : 'var(--color-dim)' }} />
                {label && <text x={lx} y={ly} textAnchor="middle" fontSize={11.5} fontStyle="italic" style={{ fill: 'var(--color-muted)' }}>{label}</text>}
              </g>
            )
          })}
          {IO.map((n) => (
            <g key={n.id}>
              <rect x={n.x} y={n.y} width={n.w} height={n.h} rx={n.h / 2} strokeWidth={1.5} style={{ fill: 'var(--color-page)', stroke: 'var(--color-rule)' }} />
              <text x={n.x + n.w / 2} y={n.y + n.h / 2 + 4.5} textAnchor="middle" fontSize={12.5} style={{ fill: 'var(--color-muted)' }}>
                {(text.io as Record<string, string>)[n.id]}
              </text>
            </g>
          ))}
          {NODES.map((n) => {
            const look = LOOK[n.status], isSelected = n.id === selected, t = nodeText(n.id)
            return (
              <g
                key={n.id} role="button" tabIndex={0} aria-label={`${t.title}, ${legend[n.status]}`} aria-pressed={isSelected}
                className="cursor-pointer outline-none [&:focus-visible>rect]:[stroke-width:3] [&:hover>rect]:[stroke-width:3]"
                style={{ opacity: show === 'all' || show === n.status ? 1 : 0.28, transition: 'opacity 0.2s' }}
                onClick={() => select(n.id)}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); select(n.id) } }}
              >
                <rect
                  x={n.x} y={n.y} width={n.w} height={n.h} rx={9}
                  strokeWidth={isSelected ? 3 : 1.5} strokeDasharray={isSelected ? undefined : look.dash}
                  style={{ fill: look.fill, stroke: isSelected ? 'var(--color-ink)' : look.stroke }}
                />
                {n.strip ? (
                  <text x={n.x + 30} y={n.y + n.h / 2 + 4.5} fontSize={13} fontWeight={600} style={{ fill: 'var(--color-ink)' }}>{t.title}</text>
                ) : (
                  <>
                    <text x={n.x + 12} y={n.y + 25} fontSize={15} fontWeight={600} style={{ fill: 'var(--color-ink)' }}>{t.title}</text>
                    <text x={n.x + 12} y={n.y + 44} fontSize={12} style={{ fill: 'var(--color-muted)' }}>{t.sub}</text>
                  </>
                )}
                <Mark status={n.status} cx={n.strip ? n.x + 16 : n.x + n.w - 15} cy={n.strip ? n.y + n.h / 2 : n.y + 15} />
              </g>
            )
          })}
        </svg>
      </div>

      {/* Keyed by the selection so that editable text is rebuilt, not reused, when the box changes. */}
      <div key={node.id} className="mt-6 border-t border-rule pt-5" aria-live="polite">
        <h2 className="m-0 mb-1 flex flex-wrap items-center gap-2.5 text-[1.25rem]">
          <T doc={DOC} k={`nodes.${node.id}.title`} />
          <span
            className="rounded-full border px-2.5 py-px font-sans text-[0.8rem] font-medium tracking-normal"
            style={{ color: LOOK[node.status].stroke, borderColor: LOOK[node.status].stroke, background: LOOK[node.status].fill, borderStyle: node.status === 'planned' ? 'dashed' : 'solid' }}
          >
            {legend[node.status]}
          </span>
        </h2>
        {editing && !node.strip && (
          <p className="m-0 text-[0.9rem] text-muted">Line under the name on the map: <T doc={DOC} k={`nodes.${node.id}.sub`} /></p>
        )}
        <dl className="mt-2.5 mb-0 grid gap-x-3.5 gap-y-1.5 min-[561px]:grid-cols-[7.5em_1fr]">
          {(['does', 'how', 'state'] as const).map((row) => (
            <div key={row} className="contents">
              <T doc={DOC} k={`labels.${row}`} as="dt" className="pt-0.5 text-[0.9rem] text-muted" />
              <T doc={DOC} k={`nodes.${node.id}.${row}`} as="dd" className="m-0" />
            </div>
          ))}
          {node.href && (
            <div className="contents">
              <T doc={DOC} k="labels.demo" as="dt" className="pt-0.5 text-[0.9rem] text-muted" />
              <dd className="m-0"><a href={node.href}><T doc={DOC} k={`nodes.${node.id}.linkText`} /></a></dd>
            </div>
          )}
        </dl>
      </div>

      <section className="max-w-[760px] py-10">
        <T doc={DOC} k="order.heading" as="h2" className="m-0 mb-4 text-[1.3rem]" />
        <ol className="m-0 list-decimal pl-5">
          {text.order.steps.map((_, i) => (
            <li key={i} className="mb-2">
              <T doc={DOC} k={`order.steps.${i}.name`} className="font-semibold" />{' '}
              <T doc={DOC} k={`order.steps.${i}.text`} />
            </li>
          ))}
        </ol>
        <p className="mt-8 mb-0 text-[0.9rem]"><a href="/projects/">← All projects</a></p>
      </section>
    </Layout>
  )
}

mount(<Bot />, { [DOC]: content })
