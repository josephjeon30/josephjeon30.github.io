// Pythia: how the strategy research loop works. All of the prose is in
// content/pythia.json; the drawings are here.

import { T } from '@/site/content'
import { Layout, mount } from '@/site/Layout'

import content from '../../../content/pythia.json'

const DOC = 'content/pythia.json'

const RED = '#FF8FA3'
const BLUE = '#8FB8FF'
const INK = '#F1F6FF'
const RULE = '#45297D'
const WELL = '#0F0324'
const MUTED = '#c9b8e6'
const LEAF = '#7fdca4'

// Drawings keep a readable size on a phone and scroll sideways there instead of shrinking.
const FRAME = 'block h-auto w-full min-w-[600px]'
const SCROLL = 'overflow-x-auto rounded-lg border border-rule'

/** The loop as boxes and arrows: the pass path runs left to right, failures go back. */
function LoopDiagram() {
  const boxes: [number, string, string, string][] = [
    [20, 'Idea', 'a written spec', BLUE],
    [168, 'Code', 'local model', RED],
    [316, 'Checks', 'is it honest?', BLUE],
    [464, 'Backtest', 'is it any good?', RED],
    [612, 'Gate', 'pass or fail', LEAF],
  ]
  const w = 128, y = 60, h = 64
  return (
    <div className={SCROLL}><svg viewBox="0 0 760 210" className={FRAME} role="img"
      aria-label="The loop: an idea becomes code, the code is checked and backtested, broken code goes back for repair, and each idea ends at the gate">
      <defs>
        <marker id="py-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
          <path d="M0 0 L10 5 L0 10 z" fill={MUTED} />
        </marker>
      </defs>
      <rect width="760" height="210" fill={WELL} />
      {boxes.map(([x, name, sub, color], i) => (
        <g key={name}>
          <rect x={x} y={y} width={w} height={h} rx={10} fill={WELL} stroke={color} strokeWidth={1.5} />
          <text x={x + w / 2} y={y + 28} textAnchor="middle" fontSize={16} fontWeight={600} fill={INK}>{name}</text>
          <text x={x + w / 2} y={y + 48} textAnchor="middle" fontSize={12} fill={MUTED}>{sub}</text>
          {i < boxes.length - 1 && <line x1={x + w + 3} y1={y + h / 2} x2={x + 148 - 4} y2={y + h / 2} stroke={MUTED} strokeWidth={1.5} markerEnd="url(#py-arrow)" />}
        </g>
      ))}
      {/* Broken code and failed checks go back to the model. */}
      <path d={`M380 ${y + h + 3} V 160 H 232 V ${y + h + 5}`} fill="none" stroke={RED} strokeWidth={1.5} strokeDasharray="5 5" markerEnd="url(#py-arrow)" />
      <text x={306} y={180} textAnchor="middle" fontSize={12} fill={RED}>errors go back for repair</text>
      {/* A dead idea is logged and the next one starts. */}
      <path d={`M676 ${y - 3} V 28 H 84 V ${y - 5}`} fill="none" stroke={MUTED} strokeWidth={1.5} strokeDasharray="5 5" markerEnd="url(#py-arrow)" />
      <text x={380} y={20} textAnchor="middle" fontSize={12} fill={MUTED}>verdict logged: take the next idea</text>
    </svg></div>
  )
}

/** The history as one bar: 70% to work with, 30% held out. */
function SplitFigure() {
  return (
    <div className={SCROLL}><svg viewBox="0 0 760 120" className={FRAME} role="img" aria-label="The price history split into a 70% working set and a 30% held-out set">
      <rect width="760" height="120" fill={WELL} />
      <rect x={30} y={38} width={490} height={36} rx={6} fill={BLUE} opacity={0.85} />
      <rect x={524} y={38} width={206} height={36} rx={6} fill={RED} opacity={0.85} />
      <text x={275} y={61} textAnchor="middle" fontSize={14} fontWeight={600} fill={WELL}>working set, 70%</text>
      <text x={627} y={61} textAnchor="middle" fontSize={14} fontWeight={600} fill={WELL}>held out, 30%</text>
      <text x={30} y={98} fontSize={12} fill={MUTED}>oldest bars</text>
      <text x={730} y={98} textAnchor="end" fontSize={12} fill={MUTED}>newest bars</text>
      <text x={275} y={26} textAnchor="middle" fontSize={12} fill={BLUE}>the model gets feedback from this</text>
      <text x={627} y={26} textAnchor="middle" fontSize={12} fill={RED}>scored once, never shown</text>
    </svg></div>
  )
}

/** An illustration of a permutation test: scores on shuffled prices, and one real score. */
function PermutationFigure() {
  const bars = 25
  const heights = Array.from({ length: bars }, (_, i) => Math.exp(-(((i - 9) / 3.4) ** 2)))
  const x0 = 40, bw = 22
  const real = x0 + 22.5 * bw
  return (
    <div className={SCROLL}><svg viewBox="0 0 760 230" className={FRAME} role="img"
      aria-label="Illustration: a histogram of scores on shuffled prices, with the score on real prices marked far to the right">
      <rect width="760" height="230" fill={WELL} />
      {heights.map((h, i) => (
        <rect key={i} x={x0 + i * bw} y={180 - Math.max(0.012, h) * 130} width={bw - 3} height={Math.max(0.012, h) * 130} fill={BLUE} opacity={0.75} />
      ))}
      <line x1={30} y1={180} x2={730} y2={180} stroke={RULE} strokeWidth={2} />
      <line x1={real} y1={40} x2={real} y2={180} stroke={LEAF} strokeWidth={2.5} />
      <circle cx={real} cy={40} r={5} fill={LEAF} />
      <text x={real + 12} y={45} fontSize={13} fill={LEAF}>score on real prices</text>
      <text x={x0 + 9.5 * bw} y={36} textAnchor="middle" fontSize={13} fill={BLUE}>scores on shuffled prices</text>
      <text x={30} y={204} fontSize={12} fill={MUTED}>worse</text>
      <text x={730} y={204} textAnchor="end" fontSize={12} fill={MUTED}>better</text>
      <text x={380} y={220} textAnchor="middle" fontSize={12} fill={MUTED}>illustration, not real results</text>
    </svg></div>
  )
}

const EXAMPLE = `def signals(df):
    # df: open, high, low, close for each 4-hour bar
    fast = df["close"].rolling(20).mean()
    slow = df["close"].rolling(100).mean()
    # +1 = long, -1 = short, 0 = out of the market
    return np.sign(fast - slow).fillna(0)`

const COLS = ['set', 'sharpe', 'p', 'perms'] as const

const H2 = 'm-0 mb-3 text-[1.45rem]'
const P = 'm-0 mb-4'

function Pythia() {
  return (
    <Layout>
      <header className="pt-8 pb-2">
        <T doc={DOC} k="title" as="h1" className="m-0 mb-2 text-[2.1rem] leading-[1.2]" />
        <T doc={DOC} k="intro" as="p" className="m-0 text-[1.05rem] text-muted" />
      </header>

      <section className="py-7">
        <T doc={DOC} k="loop.heading" as="h2" className={H2} />
        <T doc={DOC} k="loop.text" as="p" className={P} />
        <LoopDiagram />
        <ol className="mt-5 mb-0 list-decimal pl-5">
          {content.loop.steps.map((_, i) => (
            <li key={i} className="mb-2">
              <T doc={DOC} k={`loop.steps.${i}.name`} className="font-semibold" />{' '}
              <T doc={DOC} k={`loop.steps.${i}.text`} />
            </li>
          ))}
        </ol>
      </section>

      <section className="py-7">
        <T doc={DOC} k="contract.heading" as="h2" className={H2} />
        <T doc={DOC} k="contract.text" as="p" className={P} />
        <pre data-no-edit="" className="m-0 overflow-x-auto rounded-lg border border-rule bg-well p-4 font-mono text-[0.82rem] leading-[1.55]"><code>{EXAMPLE}</code></pre>
        <T doc={DOC} k="contract.note" as="p" className="m-0 mt-2 text-[0.85rem] text-dim" />
      </section>

      <section className="py-7">
        <T doc={DOC} k="checks.heading" as="h2" className={H2} />
        <T doc={DOC} k="checks.intro" as="p" className={P} />
        <dl className="m-0">
          {content.checks.items.map((_, i) => (
            <div key={i} className="border-t border-rule py-3">
              <T doc={DOC} k={`checks.items.${i}.name`} as="dt" className="font-head text-[1.05rem] font-semibold" />
              <T doc={DOC} k={`checks.items.${i}.text`} as="dd" className="m-0 text-muted" />
            </div>
          ))}
        </dl>
        <figure className="m-0 mt-2">
          <div className="overflow-x-auto rounded-lg border border-rule">
            <table className="w-full min-w-[520px] border-collapse text-left text-[0.92rem]">
              <thead>
                <tr className="bg-well">
                  {COLS.map((c) => <T key={c} doc={DOC} k={`gate.head.${c}`} as="th" className="px-3 py-2 font-semibold" />)}
                </tr>
              </thead>
              <tbody>
                {content.gate.rows.map((_, i) => (
                  <tr key={i} className="border-t border-rule">
                    {COLS.map((c) => <T key={c} doc={DOC} k={`gate.rows.${i}.${c}`} as="td" className={`px-3 py-2 ${c === 'set' ? '' : 'font-mono text-[0.86rem]'}`} />)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <T doc={DOC} k="gate.caption" as="figcaption" className="mt-2 text-[0.85rem] text-dim" />
        </figure>
        <figure className="m-0 mt-6">
          <SplitFigure />
          <T doc={DOC} k="figures.split" as="figcaption" className="mt-2 text-[0.85rem] text-dim" />
        </figure>
        <figure className="m-0 mt-6">
          <PermutationFigure />
          <T doc={DOC} k="figures.perm" as="figcaption" className="mt-2 text-[0.85rem] text-dim" />
        </figure>
      </section>

      <section className="py-7">
        <T doc={DOC} k="blind.heading" as="h2" className={H2} />
        <T doc={DOC} k="blind.text" as="p" className="m-0" />
      </section>

      <section className="py-7">
        <T doc={DOC} k="status.heading" as="h2" className={H2} />
        <ul className="m-0 list-disc pl-5">
          {content.status.items.map((_, i) => (
            <li key={i} className="mb-2"><T doc={DOC} k={`status.items.${i}`} /></li>
          ))}
        </ul>
        <p className="mt-8 mb-0 text-[0.9rem]"><a href="/projects/">← All projects</a></p>
      </section>
    </Layout>
  )
}

mount(<Pythia />, { [DOC]: content })
