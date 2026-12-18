// Chord notebook: a chord progression laid out like a Jupyter notebook.
//
// A notebook is a column of cells. A chord cell is one phrase on a timeline, the way a
// DAW lays out a clip: a grid of steps, chord blocks that show their fingering and start
// on a step, and a strum lane saying which steps get a down or an up strum. Running a
// cell plays it. A text cell holds a heading or a note, and a capo cell sets the capo for
// every chord cell below it. The sound comes from lib/chords/audio.ts and the chord names
// and shapes from lib/chords/theory.ts.

import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent, type ReactNode } from 'react'
import { marked } from 'marked'

import { GlassButton } from '@/components/liquid-glass'
import { Guitar, type SoundSet } from '@/lib/chords/audio'
import { STRING_NAMES, fingering, identify, noteName, notesOf, parseChord, raise, rootOf, transposeName, voicings, type Frets } from '@/lib/chords/theory'
import { T } from '@/site/content'
import { usePageAction } from '@/site/EditBar'
import { commitFiles } from '@/site/github'
import { Layout, mount } from '@/site/Layout'

import content from '../../../content/chords.json'
import publishedNotebook from '../../../content/chords-notebook.json'

const DOC = 'content/chords.json'
const STORE = 'chords.notebook.v1'
/** The notebook every visitor starts from. The owner's Save notebook button writes it. */
const PUBLISHED = 'content/chords-notebook.json'
const SOUND = 'chords.sound'
const REVERB = 'chords.reverb'

/** A chord on a cell's timeline: its fingering, and the step it starts on. It lasts until the next chord starts. */
interface Block { id: string; name: string; frets: Frets; at: number }
/**
 * One phrase: `measures` measures of 4/4 cut into `res` steps each. `strum[step]` is 'd' or
 * 'u' where the chord sounding at that step is strummed down or up.
 */
interface ChordCell { id: string; type: 'chords'; blocks: Block[]; measures: number; res: 8 | 16; strum: string[]; count?: number }
interface TextCell { id: string; type: 'text'; text: string }
/** Sets the capo for the cells after it, the way a notebook cell sets a variable. */
interface CapoCell { id: string; type: 'capo'; fret: number }
type Cell = ChordCell | TextCell | CapoCell
interface Notebook { cells: Cell[]; tempo: number }

const newId = () => Math.random().toString(36).slice(2, 10)
const block = (name: string, at = 0): Block => ({ id: newId(), name, frets: fingering(name) ?? [-1, -1, -1, -1, -1, -1], at })
/** A new chord cell: one chord a measure, each strummed once as it starts. */
function row(names: string[]): ChordCell {
  const measures = Math.max(2, names.length)
  return {
    id: newId(), type: 'chords', measures, res: 8,
    blocks: names.map((n, i) => block(n, i * 8)),
    strum: Array.from({ length: measures * 8 }, (_, i) => (i % 8 === 0 && i / 8 < names.length ? 'd' : '')),
  }
}
const note = (text: string): TextCell => ({ id: newId(), type: 'text', text })
const capoCell = (fret = 2): CapoCell => ({ id: newId(), type: 'capo', fret })

/** A cell's chords in the order they play. */
const inOrder = (blocks: Block[]) => [...blocks].sort((a, b) => a.at - b.at)
/** The chord sounding at a step: the last one that has started. */
const chordAt = (blocks: Block[], step: number) => inOrder(blocks).filter((b) => b.at <= step).pop() ?? null
/** The fewest measures that still hold every chord of a cell. */
const fewest = (cell: ChordCell) => Math.max(1, ...cell.blocks.map((b) => Math.floor(b.at / cell.res) + 1))

/** The same cell at another length or step size. Chords and strums keep their place in time. */
function resized(cell: ChordCell, measures: number, res: 8 | 16): ChordCell {
  const scale = res / cell.res, total = measures * res
  const strum = Array.from({ length: total }, (_, i) => (Number.isInteger(i / scale) ? cell.strum[i / scale] ?? '' : ''))
  const taken = new Set<number>()
  const blocks = inOrder(cell.blocks).map((b) => ({ ...b, at: Math.round(b.at * scale) })).filter((b) => b.at < total && !taken.has(b.at) && taken.add(b.at))
  return { ...cell, measures, res, strum, blocks }
}

/** The capo in force at each cell: the last capo cell above it, or none. */
function caposOf(cells: Cell[]): Map<string, number> {
  const at = new Map<string, number>()
  let capo = 0
  for (const c of cells) { if (c.type === 'capo') capo = c.fret; at.set(c.id, capo) }
  return at
}

/**
 * A notebook saved before chord cells had timelines, brought up to date. Chords used to carry
 * a number of beats and a way of playing, and separate pattern cells could set the strumming
 * for the cells below; both become each chord cell's own chord starts and strum lane.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function upgrade(raw: any): Notebook {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let pattern: any = null
  const cells: Cell[] = []
  for (const c of raw?.cells ?? []) {
    if (c.type === 'pattern') { pattern = c.on ? c : null; continue }
    if (c.type !== 'chords' || Array.isArray(c.strum)) { cells.push(c); continue }
    const res: 8 | 16 = pattern?.res ?? 8, perBeat = res / 4
    const length = pattern ? pattern.measures * pattern.res : 0
    const bounds: number[] | null = pattern?.splits?.length ? [0, ...pattern.splits, length] : null
    const blocks: Block[] = [], strum: string[] = []
    let at = 0
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    c.blocks.forEach((b: any, i: number) => {
      let from = at, steps = (b.beats ?? 4) * perBeat
      if (bounds) { const k = i % (bounds.length - 1); from = bounds[k]; steps = bounds[k + 1] - bounds[k] }
      blocks.push({ id: b.id, name: b.name, frets: b.frets, at })
      for (let j = 0; j < steps; j++) {
        strum[at + j] = pattern ? pattern.strum[(from + j) % length] ?? ''
          : b.strum === 'eighths' ? (j % 2 ? 'u' : 'd')
          : b.strum === 'beat' || b.strum === 'arp' ? (j % perBeat ? '' : 'd')
          : j ? '' : 'd'
      }
      at += steps
    })
    const measures = Math.max(1, Math.ceil(at / res))
    cells.push({ id: c.id, type: 'chords', blocks, measures, res, strum: Array.from({ length: measures * res }, (_, i) => strum[i] ?? ''), count: c.count })
  }
  return { tempo: raw?.tempo ?? 96, cells }
}

/** A notebook as it is saved: without the run counters, which belong to one visit. */
const plain = (nb: Notebook): Notebook => ({
  tempo: nb.tempo,
  cells: nb.cells.map((c) => (c.type === 'chords' ? { id: c.id, type: c.type, measures: c.measures, res: c.res, strum: c.strum, blocks: c.blocks } : c)),
})
const same = (a: Notebook, b: Notebook) => JSON.stringify(plain(a)) === JSON.stringify(plain(b))

const BUILT_IN = upgrade(publishedNotebook)

/** This visitor's own copy, kept in the browser once they change something. */
function ownCopy(): Notebook | null {
  try {
    const saved = JSON.parse(localStorage.getItem(STORE) ?? 'null')
    if (saved && Array.isArray(saved.cells)) return upgrade(saved)
  } catch { /* no copy */ }
  return null
}

// ---------- changing a notebook ----------

const mapCell = (nb: Notebook, id: string, f: (cell: ChordCell) => ChordCell): Notebook => (
  { ...nb, cells: nb.cells.map((c) => (c.id === id && c.type === 'chords' ? f(c) : c)) }
)
const mapBlocks = (nb: Notebook, f: (blocks: Block[]) => Block[]): Notebook => (
  { ...nb, cells: nb.cells.map((c) => (c.type === 'chords' ? { ...c, blocks: f(c.blocks) } : c)) }
)
const patchBlock = (nb: Notebook, id: string, patch: Partial<Block>) => mapBlocks(nb, (bs) => bs.map((b) => (b.id === id ? { ...b, ...patch } : b)))
const removeBlock = (nb: Notebook, id: string) => mapBlocks(nb, (bs) => bs.filter((b) => b.id !== id))

function findBlock(nb: Notebook, id: string | null): { cell: ChordCell; block: Block } | null {
  for (const cell of nb.cells) {
    if (cell.type !== 'chords') continue
    const found = cell.blocks.find((b) => b.id === id)
    if (found) return { cell, block: found }
  }
  return null
}

function moveCell(nb: Notebook, id: string, index: number): Notebook {
  const at = nb.cells.findIndex((c) => c.id === id)
  if (at < 0) return nb
  if (at < index) index -= 1
  const rest = nb.cells.filter((c) => c.id !== id)
  return { ...nb, cells: [...rest.slice(0, index), nb.cells[at], ...rest.slice(index)] }
}

// ---------- drawings ----------

/** The usual chord box: strings upright, low E on the left, five frets. Root notes are filled in the accent color. */
function ChordBox({ frets, root }: { frets: Frets; root: number | null }) {
  const held = frets.filter((f) => f > 0)
  const base = held.length && Math.max(...held) > 5 ? Math.min(...held) : 1
  const x = (s: number) => 16 + s * 12, y = (f: number) => 22 + f * 15
  const notes = notesOf(frets)
  return (
    <svg viewBox="0 0 92 104" className="block w-full" aria-hidden="true">
      {base > 1 && <text x={2} y={y(0.5) + 3.5} fontSize={9} className="fill-muted">{base}</text>}
      <rect x={x(0) - 0.5} y={y(0) - (base === 1 ? 3 : 0.5)} width={61} height={base === 1 ? 3.5 : 1} className="fill-ink" />
      {[1, 2, 3, 4, 5].map((f) => <line key={f} x1={x(0)} x2={x(5)} y1={y(f)} y2={y(f)} className="stroke-dim" strokeWidth={1} />)}
      {[0, 1, 2, 3, 4, 5].map((s) => <line key={s} x1={x(s)} x2={x(s)} y1={y(0)} y2={y(5)} className="stroke-dim" strokeWidth={1} />)}
      {frets.map((f, s) => {
        const isRoot = root !== null && notes[s] >= 0 && notes[s] % 12 === root
        if (f < 0) return <text key={s} x={x(s)} y={13} fontSize={10} textAnchor="middle" className="fill-dim">×</text>
        if (f === 0) return <circle key={s} cx={x(s)} cy={10} r={3.2} fill="none" strokeWidth={1.3} className={isRoot ? 'stroke-accent' : 'stroke-ink'} />
        return <circle key={s} cx={x(s)} cy={y(f - base + 0.5)} r={4.6} className={isRoot ? 'fill-accent' : 'fill-ink'} />
      })}
    </svg>
  )
}

const FRETS = 15
const INLAYS = [3, 5, 7, 9, 12, 15]

/** The neck lying on its side, high E on top as in tablature. Click a fret to hold it; click by the nut to mute or open a string. */
function Fretboard({ frets, root, onChange }: { frets: Frets; root: number | null; onChange: (frets: Frets, string: number) => void }) {
  const nut = 58, fw = 40, top = 16, gap = 22
  const fx = (f: number) => nut + f * fw, sy = (s: number) => top + (5 - s) * gap
  const notes = notesOf(frets)
  const set = (s: number, f: number) => { const next = [...frets] as Frets; next[s] = f; onChange(next, s) }
  return (
    <svg viewBox={`0 0 ${fx(FRETS) + 8} ${sy(0) + 30}`} className="block w-full min-w-[560px] select-none" role="group" aria-label="Fretboard">
      <rect x={nut} y={top - 9} width={FRETS * fw} height={5 * gap + 18} rx={3} className="fill-well" />
      {INLAYS.map((f) => (f === 12
        ? [1.5, 3.5].map((s) => <circle key={`${f}${s}`} cx={fx(f - 0.5)} cy={top + s * gap} r={4} className="fill-rule" />)
        : <circle key={f} cx={fx(f - 0.5)} cy={top + 2.5 * gap} r={4} className="fill-rule" />))}
      {Array.from({ length: FRETS }, (_, i) => i + 1).map((f) => (
        <g key={f}>
          <line x1={fx(f)} x2={fx(f)} y1={top - 9} y2={sy(0) + 9} className="stroke-dim" strokeWidth={1.5} />
          <text x={fx(f - 0.5)} y={sy(0) + 25} fontSize={10} textAnchor="middle" className="fill-dim">{f}</text>
        </g>
      ))}
      <rect x={nut - 4} y={top - 9} width={4} height={5 * gap + 18} className="fill-ink" />
      {frets.map((f, s) => {
        const isRoot = root !== null && notes[s] >= 0 && notes[s] % 12 === root
        return (
          <g key={s}>
            <line x1={nut} x2={fx(FRETS)} y1={sy(s)} y2={sy(s)} strokeWidth={0.8 + (5 - s) * 0.28} className={f < 0 ? 'stroke-rule' : 'stroke-muted'} />
            <text x={6} y={sy(s) + 3.5} fontSize={10} className="fill-dim">{STRING_NAMES[s]}</text>
            {/* By the nut: open, or muted. */}
            <g className="cursor-pointer" onClick={() => set(s, f === 0 ? -1 : 0)}>
              <title>{f === 0 ? `Mute the ${STRING_NAMES[s]} string` : `Open ${STRING_NAMES[s]} string`}</title>
              <rect x={18} y={sy(s) - gap / 2} width={nut - 22} height={gap} fill="transparent" />
              {f < 0 && <text x={36} y={sy(s) + 4.5} fontSize={14} textAnchor="middle" className="fill-dim">×</text>}
              {f === 0 && <circle cx={36} cy={sy(s)} r={7} fill="none" strokeWidth={1.5} className={isRoot ? 'stroke-accent' : 'stroke-ink'} />}
              {f === 0 && <text x={36} y={sy(s) + 3} fontSize={8} textAnchor="middle" className="fill-ink">{noteName(notes[s])}</text>}
              {f > 0 && <circle cx={36} cy={sy(s)} r={2} className="fill-rule" />}
            </g>
            {Array.from({ length: FRETS }, (_, i) => i + 1).map((n) => (
              <rect key={n} x={fx(n - 1)} y={sy(s) - gap / 2} width={fw} height={gap} fill="transparent" className="cursor-pointer hover:fill-ink/10" onClick={() => set(s, f === n ? 0 : n)}>
                <title>{`${STRING_NAMES[s]} string, fret ${n}`}</title>
              </rect>
            ))}
            {f > 0 && f <= FRETS && (
              <g className="pointer-events-none">
                <circle cx={fx(f - 0.5)} cy={sy(s)} r={9} className={isRoot ? 'fill-accent' : 'fill-ink'} />
                <text x={fx(f - 0.5)} y={sy(s) + 3.2} fontSize={9} fontWeight={600} textAnchor="middle" className="fill-on-accent">{noteName(notes[s])}</text>
              </g>
            )}
          </g>
        )
      })}
    </svg>
  )
}

// ---------- small controls ----------

const tool = 'rounded border border-rule bg-transparent px-2 py-0.5 text-[0.8rem] text-muted hover:border-dim hover:text-ink disabled:opacity-40 cursor-pointer disabled:cursor-default'
const field = 'rounded border border-rule bg-well px-2 py-1 text-ink outline-none focus:border-sky'

function Stepper({ value, min, max, onChange, label }: { value: number; min: number; max: number; onChange: (v: number) => void; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5" role="group" aria-label={label}>
      <button type="button" className={tool} disabled={value <= min} onClick={() => onChange(value - 1)} aria-label={`Fewer ${label}`}>−</button>
      <span className="min-w-[1.5ch] text-center font-mono text-[0.9rem]">{value}</span>
      <button type="button" className={tool} disabled={value >= max} onClick={() => onChange(value + 1)} aria-label={`More ${label}`}>+</button>
    </span>
  )
}

/** The tempo box. Anything can be typed; the 40 to 220 limits apply when Enter is pressed or the box is left. */
function TempoBox({ value, onChange }: { value: number; onChange: (tempo: number) => void }) {
  const [text, setText] = useState(String(value))
  useEffect(() => { setText(String(value)) }, [value])
  const apply = () => {
    const typed = Number(text)
    const tempo = text.trim() && Number.isFinite(typed) ? Math.min(220, Math.max(40, Math.round(typed))) : value
    setText(String(tempo))
    if (tempo !== value) onChange(tempo)
  }
  return (
    <input
      type="text" inputMode="numeric" value={text} aria-label="Tempo in beats per minute" className={`${field} w-[4.5rem] font-mono text-[0.9rem]`}
      onChange={(e) => setText(e.target.value)} onBlur={apply}
      onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); apply() } }}
    />
  )
}

/** A text cell: Markdown when it is left alone, a text box while it is being edited. */
function TextBody({ cell, onChange }: { cell: TextCell; onChange: (text: string) => void }) {
  const [editing, setEditing] = useState(cell.text === '')
  const html = useMemo(() => marked.parse(cell.text || '*Empty note. Click to write.*', { async: false }) as string, [cell.text])
  if (editing) {
    return (
      <textarea
        autoFocus value={cell.text} rows={Math.max(2, cell.text.split('\n').length)} placeholder="Markdown: a heading, lyrics, a note to yourself"
        className={`${field} block w-full resize-y font-mono text-[0.9rem]`}
        onChange={(e) => onChange(e.target.value)} onBlur={() => setEditing(false)}
        onKeyDown={(e) => { if (e.key === 'Escape' || (e.key === 'Enter' && e.shiftKey)) { e.preventDefault(); e.currentTarget.blur() } }}
      />
    )
  }
  return (
    <div
      role="button" tabIndex={0} title="Click to edit" data-no-edit=""
      className="chord-note cursor-text rounded px-1 text-[0.95rem] [&_h1]:m-0 [&_h1]:text-[1.5rem] [&_h2]:m-0 [&_h2]:text-[1.25rem] [&_h3]:m-0 [&_h3]:text-[1.05rem] [&_p]:my-1 [&_p]:text-muted"
      onClick={() => setEditing(true)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); setEditing(true) } }}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  )
}

// ---------- the timeline ----------

/** Where each step of a cell sits across its timeline, in pixels: wider gaps before beats and measures. */
function stepsOf(cell: ChordCell) {
  const total = cell.measures * cell.res, perBeat = cell.res / 4, w = cell.res === 8 ? 28 : 16
  const xs: number[] = []
  let x = 48
  for (let i = 0; i < total; i++) { x += i % cell.res === 0 ? (i ? 12 : 2) : i % perBeat === 0 ? 5 : 2; xs.push(x); x += w }
  return { total, perBeat, w, xs, width: x + 2 }
}

interface TimelineProps {
  cell: ChordCell
  capo: number
  selected: string | null
  playing: string | null
  onSelect: (b: Block) => void
  onChange: (cell: ChordCell) => void
  /** A tap on an empty step of the chord lane. */
  onAdd: (step: number) => void
}

/**
 * A chord cell's timeline. The chord cards stand on the step they start at, each with a line
 * down through two lanes: tap the chord lane to start a chord on a step, and tap the strum
 * lane to cycle a step through down, up and nothing. Drag a card sideways to move its start.
 */
function Timeline({ cell, capo, selected, playing, onSelect, onChange, onAdd }: TimelineProps) {
  const { total, perBeat, w, xs, width } = stepsOf(cell)
  const chords = inOrder(cell.blocks)
  const starts = new Map(chords.map((b) => [b.at, b]))
  const dragging = useRef<{ x: number; at: number; moved: boolean } | null>(null)
  const count = (i: number) => (i % perBeat === 0 ? String(((i / perBeat) % 4) + 1) : perBeat === 2 ? '&' : ['', 'e', '&', 'a'][i % 4])
  const cards = capo ? 186 : 172, lanes = cards + 22 + 28

  const dragTo = (b: Block, clientX: number) => {
    const d = dragging.current
    if (!d) return
    if (Math.abs(clientX - d.x) > 5) d.moved = true
    if (!d.moved) return
    const x = xs[d.at] + clientX - d.x
    let best = 0
    for (let i = 1; i < total; i++) if (Math.abs(xs[i] - x) < Math.abs(xs[best] - x)) best = i
    if (best !== b.at && !starts.has(best)) onChange({ ...cell, blocks: cell.blocks.map((o) => (o.id === b.id ? { ...o, at: best } : o)) })
  }
  const cycle = (i: number) => onChange({ ...cell, strum: cell.strum.map((v, j) => (j === i ? (v === '' ? 'd' : v === 'd' ? 'u' : '') : v)) })

  return (
    <div>
      <div className="mb-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[0.8rem] text-muted">
        <label className="flex items-center gap-1.5">
          Measures
          <Stepper label="measures" value={cell.measures} min={fewest(cell)} max={8} onChange={(m) => onChange(resized(cell, m, cell.res))} />
        </label>
        <label className="flex items-center gap-1.5">
          Steps
          <select className={`${field} py-0.5 text-[0.8rem]`} value={cell.res} onChange={(e) => onChange(resized(cell, cell.measures, Number(e.target.value) as 8 | 16))}>
            <option value={8}>eighth notes</option>
            <option value={16}>sixteenth notes</option>
          </select>
        </label>
      </div>
      <div className="overflow-x-auto pb-1">
        <div className="relative font-mono text-[0.7rem] text-dim select-none" style={{ width, height: lanes + 16 }}>
          {chords.map((b, k) => {
            const x = xs[b.at], on = playing === b.id, picked = selected === b.id
            const room = (chords[k + 1] ? xs[chords[k + 1].at] : width) - x - 6
            const full = room >= 84
            return (
              <div key={b.id}>
                {/* The line that marks where this chord starts. */}
                <div className={`absolute w-0.5 rounded ${on ? 'bg-accent' : picked ? 'bg-sky' : 'bg-dim'}`} style={{ left: x - 2, top: 0, height: lanes }} />
                <button
                  type="button" onClick={() => { const d = dragging.current; dragging.current = null; if (!d?.moved) onSelect(b) }}
                  onPointerDown={(e) => { dragging.current = { x: e.clientX, at: b.at, moved: false }; e.currentTarget.setPointerCapture(e.pointerId) }}
                  onPointerMove={(e) => { if (e.currentTarget.hasPointerCapture(e.pointerId)) dragTo(b, e.clientX) }}
                  aria-pressed={picked} aria-label={`${b.name}, starts on step ${b.at + 1}`} title={full ? undefined : b.name}
                  className={`absolute top-0 cursor-grab touch-none overflow-hidden rounded-md border bg-well px-1.5 pt-1.5 pb-1 text-left font-sans text-ink transition-colors active:cursor-grabbing ${on ? 'border-accent shadow-[0_0_0_2px_var(--color-accent)]' : picked ? 'border-sky' : 'border-rule hover:border-dim'}`}
                  style={{ left: x + 2, width: full ? Math.min(104, room) : Math.max(w, room) }}
                >
                  <span className={`block truncate font-head leading-tight font-semibold ${full ? 'text-center text-[1.15rem]' : 'text-[0.9rem]'}`}>{b.name || '?'}</span>
                  {full && (
                    <>
                      <ChordBox frets={b.frets} root={rootOf(b.name, b.frets)} />
                      <span className="block text-center font-mono text-[0.7rem] text-dim">{b.frets.map((f) => (f < 0 ? 'x' : f > 9 ? `(${f})` : f)).join('')}</span>
                      {capo > 0 && parseChord(b.name) && <span className="block truncate text-center text-[0.7rem] text-sky">sounds {transposeName(b.name, capo)}</span>}
                    </>
                  )}
                </button>
              </div>
            )
          })}

          <span className="absolute left-0" style={{ top: cards + 2 }}>chord</span>
          <span className="absolute left-0" style={{ top: cards + 28 }}>strum</span>
          {xs.map((x, i) => {
            const here = starts.get(i)
            return (
              <div key={i}>
                <button
                  type="button" onClick={() => (here ? onSelect(here) : onAdd(i))} aria-label={here ? `Step ${i + 1}: ${here.name} starts here` : `Step ${i + 1}: start a chord here`}
                  className={`absolute cursor-pointer rounded-sm border p-0 ${here ? (selected === here.id ? 'border-sky bg-sky' : 'border-dim bg-dim') : 'border-rule bg-well hover:border-dim'}`}
                  style={{ left: x, top: cards, width: w, height: 18 }}
                />
                <button
                  type="button" onClick={() => cycle(i)} aria-label={`Step ${i + 1}: ${cell.strum[i] === 'd' ? 'strum down' : cell.strum[i] === 'u' ? 'strum up' : 'no strum'}`}
                  className={`absolute cursor-pointer rounded-sm border p-0 text-[0.85rem] leading-none ${cell.strum[i] ? 'border-accent bg-accent text-on-accent' : 'border-rule bg-transparent hover:border-dim'}`}
                  style={{ left: x, top: cards + 22, width: w, height: 26 }}
                >{cell.strum[i] === 'd' ? '↓' : cell.strum[i] === 'u' ? '↑' : ''}</button>
                <span className={`absolute text-center ${i % perBeat === 0 ? 'text-muted' : ''}`} style={{ left: x, top: lanes + 1, width: w }}>{count(i)}</span>
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}

// ---------- the page ----------


function Chords() {
  const [published, setPublished] = useState<Notebook>(BUILT_IN)
  const [nb, setNb] = useState<Notebook>(() => ownCopy() ?? BUILT_IN)
  const [selected, setSelected] = useState<string | null>(null)
  const [playing, setPlaying] = useState<{ block: string; cell: string } | null>(null)
  const [running, setRunning] = useState(false)
  const [loop, setLoop] = useState(false)
  const [sets, setSets] = useState<SoundSet[]>([])
  const [sound, setSound] = useState<string | null>(() => { try { return localStorage.getItem(SOUND) } catch { return null } })
  const [loadingSound, setLoadingSound] = useState(false)
  const [reverb, setReverb] = useState(() => { try { const v = Number(localStorage.getItem(REVERB) ?? 'x'); return v >= 0 && v <= 100 ? v : 30 } catch { return 30 } })
  /** While a cell is being dragged: the place in the notebook it would land. */
  const [drop, setDrop] = useState<number | null>(null)

  const guitar = useRef<Guitar | null>(null)
  if (!guitar.current) guitar.current = new Guitar()
  const g = guitar.current
  const nbRef = useRef(nb); nbRef.current = nb
  const loopRef = useRef(loop); loopRef.current = loop
  const timer = useRef(0)
  const counter = useRef(nb.cells.reduce((m, c) => Math.max(m, c.type === 'chords' ? c.count ?? 0 : 0), 0))
  const drag = useRef<string | null>(null)
  const nameInput = useRef<HTMLInputElement>(null)

  // Undo and redo. Every change to the notebook is recorded here, whoever made it; a burst of
  // changes close together (typing a note, dragging a chord) counts as one step.
  const past = useRef<Notebook[]>([]), future = useRef<Notebook[]>([])
  const before = useRef(nb), lastChange = useRef(0), unrecorded = useRef(false)
  const [, redraw] = useState(0)
  useEffect(() => {
    const prev = before.current
    before.current = nb
    if (prev === nb) return
    if (unrecorded.current) { unrecorded.current = false; return }
    if (same(prev, nb)) return   // only a run counter changed
    const now = Date.now()
    if (now - lastChange.current > 600 || !past.current.length) past.current.push(prev)
    if (past.current.length > 200) past.current.shift()
    lastChange.current = now
    future.current = []
    redraw((n) => n + 1)
  }, [nb])
  const stepBack = useCallback((from: { current: Notebook[] }, to: { current: Notebook[] }) => {
    const target = from.current.pop()
    if (!target) return
    to.current.push(nbRef.current)
    unrecorded.current = true
    lastChange.current = 0
    setNb(target)
    redraw((n) => n + 1)
  }, [])
  const undo = useCallback(() => stepBack(past, future), [stepBack])
  const redo = useCallback(() => stepBack(future, past), [stepBack])

  // The visitor's copy is kept only while it differs from the published notebook.
  useEffect(() => {
    try {
      if (same(nb, published)) localStorage.removeItem(STORE)
      else localStorage.setItem(STORE, JSON.stringify(nb))
    } catch { /* private mode */ }
  }, [nb, published])

  // Pick up a notebook published since this page was built, unless the visitor has their own copy.
  useEffect(() => {
    fetch(`/${PUBLISHED}`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
      .then((raw) => {
        if (!Array.isArray(raw?.cells)) return
        const fresh = upgrade(raw)
        if (same(nbRef.current, BUILT_IN) && !same(fresh, BUILT_IN)) { unrecorded.current = true; setNb(fresh) }
        setPublished(fresh)
      })
      .catch(() => { /* offline: keep the built-in notebook */ })
  }, [])

  // For the owner: publish this notebook as the one every visitor starts from.
  const publish = useCallback(async (token: string) => {
    const saved = plain(nbRef.current)
    await commitFiles(token, [{ path: PUBLISHED, content: JSON.stringify(saved, null, 2) + '\n' }], 'Save the chord notebook')
    setPublished(saved)
    return 'Notebook saved. The live site updates in about a minute.'
  }, [])
  usePageAction('Save notebook', publish)

  useEffect(() => { void g.list().then(setSets) }, [g])
  useEffect(() => { g.setReverb(reverb / 100); try { localStorage.setItem(REVERB, String(reverb)) } catch { /* private mode */ } }, [g, reverb])
  const soundRef = useRef(sound); soundRef.current = sound

  /** Start the audio with the chosen sound set, loading it the first time. */
  const wake = useCallback(async (id: string | null = soundRef.current) => {
    if (g.current.id === (id ?? g.sets[0].id) && g.now() > 0) { await g.use(id); return }
    setLoadingSound(true)
    const set = await g.use(id)
    setLoadingSound(false)
    setSound(set.id)
  }, [g])

  const pickSound = async (id: string) => {
    try { localStorage.setItem(SOUND, id) } catch { /* private mode */ }
    setSound(id)
    await wake(id)
    if (!running) { const t = g.now() + 0.02; g.mute(t); g.strum(sel ? raise(sel.block.frets, capoOf(sel.block.id)) : [-1, 3, 2, 0, 1, 0], t, { spread: 0.03 }) }
  }

  // ----- playing -----

  const stop = useCallback((silence = true) => {
    clearInterval(timer.current)
    if (silence) g.stopAll()
    setPlaying(null); setRunning(false)
  }, [g])
  useEffect(() => () => { clearInterval(timer.current); g.stopAll() }, [g])

  const run = useCallback(async (cellIds: string[]) => {
    stop()
    const ids = cellIds.filter((id) => nbRef.current.cells.some((c) => c.id === id && c.type === 'chords' && c.blocks.length))
    if (!ids.length) return
    setRunning(true)
    setNb((n) => ({ ...n, cells: n.cells.map((c) => (ids.includes(c.id) && c.type === 'chords' ? { ...c, count: ++counter.current } : c)) }))
    await wake()
    let spans: { block: string; cell: string; start: number; end: number }[] = []
    let end = g.now() + 0.1
    /** Schedule every cell once more, each from where the one before it ends. */
    const pass = () => {
      const beat = 60 / nbRef.current.tempo
      const capos = caposOf(nbRef.current.cells)
      for (const id of ids) {
        const cell = nbRef.current.cells.find((c) => c.id === id)
        if (!cell || cell.type !== 'chords') continue
        const step = beat * 4 / cell.res, perBeat = cell.res / 4, total = cell.measures * cell.res
        const chords = inOrder(cell.blocks), from = end
        let sounding: Block | null = null, next = 0
        for (let i = 0; i < total; i++) {
          const t = from + i * step
          if (chords[next]?.at === i) {
            sounding = chords[next++]
            g.mute(t)   // the fretting hand lets go of the chord before
            spans.push({ block: sounding.id, cell: id, start: t, end: from + (chords[next]?.at ?? total) * step })
          }
          if (!sounding || !cell.strum[i]) continue
          const frets = raise(sounding.frets, capos.get(id) ?? 0), level = i % perBeat === 0 ? 1 : 0.85
          if (cell.strum[i] === 'd') g.strum(frets, t, { level })
          else g.strum(frets, t, { up: true, level: 0.75 * level, top: 4, spread: 0.012 })
        }
        end = from + total * step
      }
    }
    pass()
    clearInterval(timer.current)
    timer.current = window.setInterval(() => {
      const now = g.now()
      spans = spans.filter((s) => s.end > now)
      const cur = spans[0] && spans[0].start <= now ? spans[0] : null
      setPlaying((p) => (cur ? (p?.block === cur.block ? p : { block: cur.block, cell: cur.cell }) : p))
      if (now > end - 0.25) {
        const before = end
        if (loopRef.current) pass()
        if (end === before && now >= end) stop(false)   // nothing more to play: let the last chord ring
      }
    }, 30)
  }, [g, stop, wake])

  const chordCells = nb.cells.filter((c): c is ChordCell => c.type === 'chords')
  const runAll = () => run(chordCells.map((c) => c.id))

  const preview = useCallback(async (shape: Frets, capo: number, string?: number) => {
    if (running) return
    const frets = raise(shape, capo)
    await wake()
    const t = g.now() + 0.02
    if (string === undefined) { g.mute(t); g.strum(frets, t, { spread: 0.03 }) }
    else g.pluck(string, frets[string], t)
  }, [g, running, wake])

  // ----- editing -----

  const sel = findBlock(nb, selected)
  const capos = useMemo(() => caposOf(nb.cells), [nb.cells])
  const capoOf = (blockId: string) => capos.get(findBlock(nb, blockId)?.cell.id ?? '') ?? 0
  // Clicking the selected block again closes its editor.
  const select = (b: Block) => { if (selected === b.id) { setSelected(null); return } setSelected(b.id); void preview(b.frets, capoOf(b.id)) }

  const rename = (id: string, name: string) => {
    const frets = fingering(name)
    setNb((n) => patchBlock(n, id, frets ? { name, frets } : { name }))
    if (frets) void preview(frets, capoOf(id))
  }
  const refret = (b: Block, frets: Frets, string: number) => {
    setNb((n) => patchBlock(n, b.id, { frets, name: identify(frets) ?? b.name }))
    void preview(frets, capoOf(b.id), frets[string] >= 0 ? string : undefined)
  }
  /** Start a chord on a step: a copy of the chord sounding there, strummed down as it starts. */
  const addBlock = (cell: ChordCell, step: number) => {
    const before = chordAt(cell.blocks, step)
    const b: Block = before ? { ...before, id: newId(), at: step } : block('C', step)
    setNb((n) => mapCell(n, cell.id, (c) => ({ ...c, blocks: [...c.blocks, b], strum: c.strum.map((v, i) => (i === step && !v ? 'd' : v)) })))
    setSelected(b.id)
    void preview(b.frets, capos.get(cell.id) ?? 0)
    setTimeout(() => { nameInput.current?.focus(); nameInput.current?.select() }, 0)
  }
  /** Put a copy of the selected chord on the next free beat, adding a measure when there is none. */
  const copyBlock = () => {
    if (!sel) return
    const { cell, block: b } = sel
    const taken = new Set(cell.blocks.map((o) => o.at)), perBeat = cell.res / 4
    let at = (Math.floor(b.at / perBeat) + 1) * perBeat
    while (taken.has(at)) at += perBeat
    const copy = { ...b, id: newId(), at }
    setNb((n) => mapCell(n, cell.id, (c) => {
      const grown = at < c.measures * c.res ? c : resized(c, Math.floor(at / c.res) + 1, c.res)
      return { ...grown, blocks: [...grown.blocks, copy] }
    }))
    setSelected(copy.id)
  }
  /** Move the selected chord's start by one step, when that step is free. */
  const nudge = (by: number) => {
    if (!sel) return
    const at = sel.block.at + by
    if (at >= 0 && at < sel.cell.measures * sel.cell.res && !sel.cell.blocks.some((o) => o.at === at)) setNb((n) => patchBlock(n, sel.block.id, { at }))
  }
  const addCell = (cell: Cell, after?: string) => setNb((n) => {
    const at = after ? n.cells.findIndex((c) => c.id === after) + 1 : n.cells.length
    return { ...n, cells: [...n.cells.slice(0, at), cell, ...n.cells.slice(at)] }
  })

  // Keys, as in Jupyter: Shift+Enter runs the cell and moves on. Space plays or stops.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = (e.target as HTMLElement).closest?.('input, textarea, select, [contenteditable]')
      if (e.key === 'Enter' && e.shiftKey && !(e.target as HTMLElement).closest?.('textarea')) {
        const at = sel ? chordCells.findIndex((c) => c.id === sel.cell.id) : 0
        const cell = chordCells[at]
        if (!cell) return
        e.preventDefault()
        void run([cell.id])
        const next = chordCells[at + 1]
        const first = next && inOrder(next.blocks)[0]
        if (first) setSelected(first.id)
        return
      }
      if (typing) return
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); return }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); return }
      if (e.key === ' ') { e.preventDefault(); if (running) stop(); else void runAll() }
      else if (e.key === 'Escape') setSelected(null)
      else if (sel && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
        e.preventDefault()
        const by = e.key === 'ArrowLeft' ? -1 : 1
        if (e.altKey) nudge(by)
        else { const chords = inOrder(sel.cell.blocks), b = chords[chords.indexOf(sel.block) + by]; if (b) select(b) }
      } else if (sel && (e.key === 'Delete' || e.key === 'Backspace')) {
        e.preventDefault()
        setNb((n) => removeBlock(n, sel.block.id)); setSelected(null)
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  })

  // ----- dragging -----

  const startDrag = (e: DragEvent, id: string) => {
    drag.current = id
    e.dataTransfer.effectAllowed = 'move'
    e.dataTransfer.setData('text/plain', id)
  }
  const endDrag = () => { drag.current = null; setDrop(null) }
  const overCell = (e: DragEvent, index: number) => {
    if (!drag.current) return
    e.preventDefault()
    const r = e.currentTarget.getBoundingClientRect()
    setDrop(index + (e.clientY > r.top + r.height / 2 ? 1 : 0))
  }
  const onDrop = (e: DragEvent) => {
    e.preventDefault()
    const id = drag.current
    if (id && drop !== null) setNb((n) => moveCell(n, id, drop))
    endDrag()
  }

  const hint = loadingSound ? 'Loading the guitar…' : 'Shift+Enter runs a cell · Space plays or stops'

  const bar = (on: boolean) => <div className={`h-0.5 rounded ${on ? 'bg-sky' : 'bg-transparent'}`} />

  return (
    <Layout wide>
      <header className="pt-8 pb-2">
        <T doc={DOC} k="title" as="h1" className="m-0 mb-1.5 text-[2.1rem] leading-[1.2]" />
        <T doc={DOC} k="intro" as="p" className="m-0 max-w-[70ch] text-[0.9rem] text-muted" />
      </header>

      {/* The notebook's toolbar. */}
      <div className="sticky top-0 z-10 mt-4 flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-rule bg-page/95 py-2.5 backdrop-blur" data-no-edit="">
        <GlassButton onClick={() => (running ? stop() : void runAll())} material="tinted" className="bg-accent text-on-accent">
          {running ? '■ Stop' : '▶ Run all'}
        </GlassButton>
        <GlassButton aria-pressed={loop} onClick={() => setLoop((l) => !l)} material={loop ? 'tinted' : 'clear'} className={loop ? 'bg-sky text-on-accent' : ''}>
          Loop
        </GlassButton>
        <label className="flex items-center gap-2 text-[0.85rem] text-muted">
          Tempo
          <TempoBox value={nb.tempo} onChange={(tempo) => setNb((n) => ({ ...n, tempo }))} />
          bpm
        </label>
        <label className="flex items-center gap-2 text-[0.85rem] text-muted">
          Sound
          <select className={`${field} max-w-[15rem] text-[0.85rem]`} value={sound ?? sets[0]?.id ?? 'synth'} onChange={(e) => void pickSound(e.target.value)}>
            {sets.map((set) => <option key={set.id} value={set.id}>{set.name}</option>)}
          </select>
        </label>
        <label className="flex items-center gap-2 text-[0.85rem] text-muted">
          Reverb
          <input type="range" min={0} max={100} step={5} value={reverb} onChange={(e) => setReverb(Number(e.target.value))} className="w-24 accent-(--color-sky)" aria-valuetext={`${reverb}%`} />
        </label>
        <span className="ml-auto flex gap-2">
          <button type="button" className={tool} disabled={!past.current.length} onClick={undo} title="Undo (Ctrl or ⌘ Z)">↶ Undo</button>
          <button type="button" className={tool} disabled={!future.current.length} onClick={redo} title="Redo (Shift Ctrl or ⌘ Z)">↷ Redo</button>
          <button type="button" className={tool} onClick={() => addCell(row(['C']))}>+ Chords</button>
          <button type="button" className={tool} onClick={() => addCell(note(''))}>+ Text</button>
          <button type="button" className={tool} onClick={() => addCell(capoCell())}>+ Capo</button>
          <button type="button" className={tool} onClick={() => { if (confirm('Throw away your changes and go back to the saved notebook?')) { stop(); setSelected(null); setNb(published) } }}>Reset</button>
        </span>
        <span className="basis-full text-[0.8rem] text-dim">{hint}</span>
      </div>

      <div className="py-4" onDrop={onDrop} onDragOver={(e) => { if (drag.current) e.preventDefault() }} data-no-edit="">
        {nb.cells.map((cell, ci) => {
          const active = sel?.cell.id === cell.id
          const isPlaying = playing?.cell === cell.id
          return (
            <div key={cell.id} onDragOver={(e) => overCell(e, ci)}>
              {bar(drop === ci)}
              <div className={`group/cell my-1 grid grid-cols-[4.75rem_minmax(0,1fr)] gap-2 rounded border-l-[3px] py-2 pr-2 ${active ? 'border-sky bg-well/50' : 'border-transparent hover:bg-well/30'}`}>
                {/* The gutter: Jupyter's In [n], the run button, and the handle that drags the cell. */}
                <div className="flex flex-col items-end gap-1 pt-1 font-mono text-[0.8rem] text-dim">
                  {cell.type === 'chords' ? (
                    <>
                      <span className={isPlaying ? 'text-accent' : ''}>In [{isPlaying ? '*' : cell.count ?? ' '}]</span>
                      <button type="button" className={tool} onClick={() => (isPlaying ? stop() : void run([cell.id]))} aria-label={isPlaying ? 'Stop' : 'Run this cell'}>
                        {isPlaying ? '■' : '▶'}
                      </button>
                      {(capos.get(cell.id) ?? 0) > 0 && <span className="text-sky" title="Set by the capo cell above">capo {capos.get(cell.id)}</span>}
                    </>
                  ) : <span>{cell.type}</span>}
                  <span
                    draggable onDragStart={(e) => startDrag(e, cell.id)} onDragEnd={endDrag}
                    title="Drag to move this cell" className="cursor-grab px-1 text-[1rem] leading-none opacity-0 group-hover/cell:opacity-100"
                  >⠿</span>
                </div>

                <div className="min-w-0">
                  {cell.type === 'capo' ? (
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[0.95rem]">
                      <span><span className="text-sky">capo</span> =</span>
                      <Stepper label="capo fret" value={cell.fret} min={0} max={9} onChange={(fret) => setNb((n) => ({ ...n, cells: n.cells.map((c) => (c.id === cell.id ? { ...cell, fret } : c)) }))} />
                      <span className="text-[0.8rem] text-dim"># {cell.fret ? `every chord below sounds ${cell.fret} fret${cell.fret === 1 ? '' : 's'} higher` : 'no capo from here on'}, until the next capo cell</span>
                    </div>
                  ) : cell.type === 'text'
                    ? <TextBody cell={cell} onChange={(text) => setNb((n) => ({ ...n, cells: n.cells.map((c) => (c.id === cell.id ? { ...cell, text } : c)) }))} />
                    : (
                      <Timeline
                        cell={cell} capo={capos.get(cell.id) ?? 0} selected={selected} playing={playing?.block ?? null}
                        onSelect={select} onAdd={(step) => addBlock(cell, step)}
                        onChange={(next) => setNb((n) => mapCell(n, cell.id, () => next))}
                      />
                    )}

                  {/* The selected chord's editor sits where a notebook cell shows its output. */}
                  {cell.type === 'chords' && sel && active && (
                    <Editor
                      key={sel.block.id} b={sel.block} nameInput={nameInput} capo={capoOf(sel.block.id)}
                      onName={(name) => rename(sel.block.id, name)}
                      onFrets={(frets, s) => refret(sel.block, frets, s)}
                      onVoicing={(frets) => { setNb((n) => patchBlock(n, sel.block.id, { frets })); void preview(frets, capoOf(sel.block.id)) }}
                      onCopy={copyBlock}
                      onRemove={() => { setNb((n) => removeBlock(n, sel.block.id)); setSelected(null) }}
                      onHear={() => void preview(sel.block.frets, capoOf(sel.block.id))}
                    />
                  )}
                </div>
              </div>

              {/* Cell tools, shown on hover as Jupyter does between cells. */}
              <div className="-mt-1 flex h-5 justify-end gap-2 pr-2 opacity-0 focus-within:opacity-100 hover:opacity-100 [div:hover>&]:opacity-100">
                <button type="button" className={tool} disabled={ci === 0} onClick={() => setNb((n) => moveCell(n, cell.id, ci - 1))} aria-label="Move cell up">↑</button>
                <button type="button" className={tool} disabled={ci === nb.cells.length - 1} onClick={() => setNb((n) => moveCell(n, cell.id, ci + 2))} aria-label="Move cell down">↓</button>
                <button type="button" className={tool} onClick={() => addCell(row(['C']), cell.id)}>+ Chords below</button>
                <button type="button" className={tool} onClick={() => addCell(note(''), cell.id)}>+ Text below</button>
                <button type="button" className={tool} onClick={() => addCell(capoCell(), cell.id)}>+ Capo below</button>
                <button type="button" className={tool} onClick={() => { if (playing?.cell === cell.id) stop(); setNb((n) => ({ ...n, cells: n.cells.filter((c) => c.id !== cell.id) })) }} aria-label="Delete cell">Delete</button>
              </div>
              {ci === nb.cells.length - 1 && bar(drop === nb.cells.length)}
            </div>
          )
        })}
        {!nb.cells.length && <p className="text-muted">The notebook is empty. Add a chord cell from the toolbar.</p>}
      </div>

      <section className="max-w-[760px] pb-10">
        <T doc={DOC} k="how.heading" as="h2" className="m-0 mb-4 text-[1.3rem]" />
        <T doc={DOC} k="how.p1" as="p" className="mt-0 mb-4" />
        <T doc={DOC} k="how.p2" as="p" className="mt-0 mb-4" />
        <T doc={DOC} k="how.p3" as="p" className="m-0" />
        <p className="mt-8 mb-0 text-[0.9rem]"><a href="/projects/">← All projects</a></p>
      </section>
    </Layout>
  )
}

interface EditorProps {
  b: Block
  nameInput: React.RefObject<HTMLInputElement | null>
  capo: number
  onName: (name: string) => void
  onFrets: (frets: Frets, string: number) => void
  onVoicing: (frets: Frets) => void
  onCopy: () => void
  onRemove: () => void
  onHear: () => void
}

function Editor({ b, nameInput, capo, onName, onFrets, onVoicing, onCopy, onRemove, onHear }: EditorProps) {
  const chord = parseChord(b.name)
  const shapes = chord ? voicings(chord) : []
  const spelled = identify(b.frets)
  const tones = notesOf(raise(b.frets, capo)).filter((n) => n >= 0).map(noteName)
  const label = (text: string, child: ReactNode) => <label className="flex items-center gap-2 text-[0.85rem] text-muted">{text}{child}</label>
  return (
    <div className="mt-3 rounded-md border border-rule bg-page/60 p-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        {label('Chord', (
          <input
            ref={nameInput} value={b.name} spellCheck={false} autoComplete="off" aria-invalid={!chord}
            className={`${field} w-[7.5rem] font-head text-[1.05rem] font-semibold ${chord ? '' : 'border-dim'}`}
            onChange={(e) => onName(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) onHear() }}
          />
        ))}
        <span className="ml-auto flex gap-1.5">
          <button type="button" className={tool} onClick={onHear}>Hear</button>
          <button type="button" className={tool} onClick={onCopy}>Duplicate</button>
          <button type="button" className={tool} onClick={onRemove}>Delete</button>
        </span>
      </div>

      {shapes.length > 1 && (
        <div className="mt-2.5 flex flex-wrap items-center gap-1.5 text-[0.85rem] text-muted">
          Shapes
          {shapes.map((v) => {
            const on = v.frets.join() === b.frets.join()
            return (
              <button key={v.frets.join()} type="button" aria-pressed={on} onClick={() => onVoicing(v.frets)} className={`${tool} ${on ? 'border-sky text-ink' : ''}`}>
                {v.label} <span className="font-mono text-dim">{v.frets.map((f) => (f < 0 ? 'x' : f > 9 ? `(${f})` : f)).join('')}</span>
              </button>
            )
          })}
        </div>
      )}

      <div className="mt-3 overflow-x-auto">
        <Fretboard frets={b.frets} root={rootOf(b.name, b.frets)} onChange={onFrets} />
      </div>
      <p className="mt-2 mb-0 text-[0.8rem] text-dim">
        {tones.length ? `Notes${capo ? ` with capo ${capo}` : ''}, low to high: ${tones.join(' ')}` : 'Every string is muted.'}
        {spelled && spelled !== b.name ? ` · these notes spell ${spelled}` : ''}
        {!chord && b.name ? ' · I don’t know this chord name, so set the frets by hand' : ''}
      </p>
    </div>
  )
}

mount(<Chords />, { [DOC]: content })
