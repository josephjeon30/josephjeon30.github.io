// Chord notebook: a chord progression laid out like a Jupyter notebook.
//
// A notebook is a column of cells. A chord cell is one phrase: a row of chord blocks,
// each showing its fingering, that can be dragged to another place or another cell.
// Running a cell plays it. A text cell holds a heading or a note. A capo cell sets the
// capo for every chord cell below it, until the next capo cell. A pattern cell does the
// same for how chords are played: which steps of the measure get a down or an up strum. The sound comes from
// lib/chords/audio.ts and the chord names and shapes from lib/chords/theory.ts.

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

type Strum = 'once' | 'beat' | 'eighths' | 'arp'
const STRUMS: { value: Strum; label: string }[] = [
  { value: 'once', label: 'Strum once' },
  { value: 'beat', label: 'Strum each beat' },
  { value: 'eighths', label: 'Down-up eighths' },
  { value: 'arp', label: 'Arpeggio' },
]

interface Block { id: string; name: string; frets: Frets; beats: number; strum: Strum }
interface ChordCell { id: string; type: 'chords'; blocks: Block[]; count?: number }
interface TextCell { id: string; type: 'text'; text: string }
/** Sets the capo for the cells after it, the way a notebook cell sets a variable. */
interface CapoCell { id: string; type: 'capo'; fret: number }
/**
 * How the chords in the cells after it are strummed: a row of steps, one or more measures of
 * 4/4 long. `strum[step]` is 'd' or 'u' where the chord is strummed down or up. `splits` are
 * the steps where the chord changes: with any, each chord below takes one stretch of the
 * pattern instead of its own number of beats.
 */
interface PatternCell { id: string; type: 'pattern'; on: boolean; measures: number; res: 8 | 16; strum: string[]; splits?: number[] }
type Cell = ChordCell | TextCell | CapoCell | PatternCell
interface Notebook { cells: Cell[]; tempo: number }

const newId = () => Math.random().toString(36).slice(2, 10)
const block = (name: string, beats = 4, strum: Strum = 'once'): Block => (
  { id: newId(), name, frets: fingering(name) ?? [-1, -1, -1, -1, -1, -1], beats, strum }
)
const row = (names: string[], strum: Strum = 'once'): ChordCell => ({ id: newId(), type: 'chords', blocks: names.map((n) => block(n, 4, strum)) })
const note = (text: string): TextCell => ({ id: newId(), type: 'text', text })
const capoCell = (fret = 2): CapoCell => ({ id: newId(), type: 'capo', fret })

/** Named one-measure strums in eighths: 'd' down, 'u' up, '-' nothing. */
const PRESETS: Record<string, string> = {
  'D DU UDU': 'd-du-udu',
  'Down on each beat': 'd-d-d-d-',
  'Down-up eighths': 'dududududu'.slice(0, 8),
  'Empty': '--------',
}

/** A preset repeated to fill a pattern of the given length. */
function fromPreset(name: string, measures: number, res: 8 | 16): Pick<PatternCell, 'measures' | 'res' | 'strum'> {
  const preset = PRESETS[name], every = res / 8
  const strum = Array.from({ length: measures * res }, (_, i) => (i % every ? '' : preset[(i / every) % preset.length].replace('-', '')))
  return { measures, res, strum }
}

/** The same pattern at another length or step size: repeated to fill more measures, cut to fit fewer. */
function resized(p: PatternCell, measures: number, res: 8 | 16): PatternCell {
  const old = p.measures * p.res, scale = res / p.res
  const at = <V,>(line: V[], empty: V) => Array.from({ length: measures * res }, (_, i) => {
    const from = i / scale
    return Number.isInteger(from) ? line[from % old] : empty
  })
  const splits = Array.from(new Set((p.splits ?? []).map((step) => Math.round(step * scale)))).filter((step) => step > 0 && step < measures * res)
  return { ...p, measures, res, strum: at(p.strum, ''), splits }
}

/** Where each chord's stretch of a pattern starts and ends, in steps: [0, ...splits, the end]. */
const boundsOf = (p: PatternCell) => [0, ...(p.splits ?? []), p.measures * p.res]

/** A pattern cut into `chords` stretches of about equal length, each starting on a beat. */
function evenSplits(p: PatternCell, chords: number): number[] {
  const total = p.measures * p.res, perBeat = p.res / 4
  const splits = Array.from({ length: chords - 1 }, (_, k) => Math.round(((k + 1) * total) / chords / perBeat) * perBeat)
  return Array.from(new Set(splits)).filter((step) => step > 0 && step < total)
}

/**
 * The steps of a pattern that the chord at `index` of a cell plays: where it starts and how many.
 * With dividers, chords take the stretches in turn. Without, each chord lasts its own beats and
 * the pattern carries on from where the chord before it stopped.
 */
function stretchOf(p: PatternCell, blocks: Block[], index: number): { from: number; steps: number } {
  const perBeat = p.res / 4
  if (p.splits?.length) {
    const bounds = boundsOf(p), k = index % (bounds.length - 1)
    return { from: bounds[k], steps: bounds[k + 1] - bounds[k] }
  }
  return { from: blocks.slice(0, index).reduce((n, b) => n + b.beats, 0) * perBeat, steps: blocks[index].beats * perBeat }
}

/** How many beats a chord lasts where it sits: its own, or its stretch of the pattern above. */
const beatsOf = (p: PatternCell | null | undefined, blocks: Block[], index: number) => (p ? stretchOf(p, blocks, index).steps / (p.res / 4) : blocks[index].beats)

const patternCell = (): PatternCell => ({ id: newId(), type: 'pattern', on: true, ...fromPreset('D DU UDU', 1, 8) })

/** The pattern in force at each cell: the last pattern cell above it, unless that one is switched off. */
function patternsOf(cells: Cell[]): Map<string, PatternCell | null> {
  const at = new Map<string, PatternCell | null>()
  let pattern: PatternCell | null = null
  for (const c of cells) { if (c.type === 'pattern') pattern = c.on ? c : null; at.set(c.id, pattern) }
  return at
}

/** The capo in force at each cell: the last capo cell above it, or none. */
function caposOf(cells: Cell[]): Map<string, number> {
  const at = new Map<string, number>()
  let capo = 0
  for (const c of cells) { if (c.type === 'capo') capo = c.fret; at.set(c.id, capo) }
  return at
}

/** A notebook as it is saved: without the run counters, which belong to one visit. */
const plain = (nb: Notebook): Notebook => ({ tempo: nb.tempo, cells: nb.cells.map((c) => (c.type === 'chords' ? { id: c.id, type: c.type, blocks: c.blocks } : c.type === 'pattern' ? { ...c, rows: undefined } : c)) })
const same = (a: Notebook, b: Notebook) => JSON.stringify(plain(a)) === JSON.stringify(plain(b))

const BUILT_IN = publishedNotebook as unknown as Notebook

/** This visitor's own copy, kept in the browser once they change something. */
function ownCopy(): Notebook | null {
  try {
    const saved = JSON.parse(localStorage.getItem(STORE) ?? 'null') as Notebook | null
    if (saved && Array.isArray(saved.cells)) return saved
  } catch { /* no copy */ }
  return null
}

// ---------- changing a notebook ----------

const mapBlocks = (nb: Notebook, f: (blocks: Block[], cell: ChordCell) => Block[]): Notebook => (
  { ...nb, cells: nb.cells.map((c) => (c.type === 'chords' ? { ...c, blocks: f(c.blocks, c) } : c)) }
)
const patchBlock = (nb: Notebook, id: string, patch: Partial<Block>) => mapBlocks(nb, (bs) => bs.map((b) => (b.id === id ? { ...b, ...patch } : b)))
const removeBlock = (nb: Notebook, id: string) => mapBlocks(nb, (bs) => bs.filter((b) => b.id !== id))

function findBlock(nb: Notebook, id: string | null): { cell: ChordCell; index: number; block: Block } | null {
  for (const cell of nb.cells) {
    if (cell.type !== 'chords') continue
    const index = cell.blocks.findIndex((b) => b.id === id)
    if (index >= 0) return { cell, index, block: cell.blocks[index] }
  }
  return null
}

/** Put a block at `index` of a cell, taking it out of wherever it was. */
function moveBlock(nb: Notebook, id: string, cellId: string, index: number): Notebook {
  const from = findBlock(nb, id)
  if (!from) return nb
  if (from.cell.id === cellId && from.index < index) index -= 1
  return mapBlocks(removeBlock(nb, id), (bs, cell) => (cell.id === cellId ? [...bs.slice(0, index), from.block, ...bs.slice(index)] : bs))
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

/** A pattern cell: its length, and the row of steps to strum on. */
function PatternBody({ cell, onChange }: { cell: PatternCell; onChange: (cell: PatternCell) => void }) {
  const total = cell.measures * cell.res, perBeat = cell.res / 4
  const count = (i: number) => (i % perBeat === 0 ? String(((i / perBeat) % 4) + 1) : perBeat === 2 ? '&' : ['', 'e', '&', 'a'][i % 4])
  const edge = (i: number) => (i % cell.res === 0 ? 'ml-2' : i % perBeat === 0 ? 'ml-1' : '')
  const cycle = (step: number) => onChange({ ...cell, strum: cell.strum.map((v, i) => (i === step ? (v === '' ? 'd' : v === 'd' ? 'u' : '') : v)) })
  const steps = Array.from({ length: total }, (_, i) => i)

  // Where things sit across the grid, in pixels: a 48 px label, then 24 px boxes 2 px apart,
  // with 4 px more before each beat and 8 px before each measure (the classes in edge()).
  const margin = (i: number) => (i % cell.res === 0 ? 8 : i % perBeat === 0 ? 4 : 0)
  const left = (i: number) => 50 + i * 26 + steps.slice(0, i + 1).reduce((m, j) => m + margin(j), 0)
  const boundary = (i: number) => (i >= total ? left(total - 1) + 25 : left(i) - margin(i) / 2 - 1)
  const splits = cell.splits ?? [], bounds = boundsOf(cell)
  const wrap = useRef<HTMLDivElement>(null)
  /** Move divider `k` to the step boundary nearest the pointer, kept between its neighbours. */
  const dragTo = (k: number, clientX: number) => {
    const x = clientX - (wrap.current as HTMLDivElement).getBoundingClientRect().left
    let best = bounds[k] + 1
    for (let i = bounds[k] + 1; i < bounds[k + 2]; i++) if (Math.abs(boundary(i) - x) < Math.abs(boundary(best) - x)) best = i
    if (best !== splits[k]) onChange({ ...cell, splits: splits.map((v, j) => (j === k ? best : v)) })
  }
  const nudge = (k: number, by: number) => {
    const to = splits[k] + by
    if (to > bounds[k] && to < bounds[k + 2]) onChange({ ...cell, splits: splits.map((v, j) => (j === k ? to : v)) })
  }
  const box = 'size-6 shrink-0 cursor-pointer rounded-sm border text-[0.8rem] leading-none'
  return (
    <div className={cell.on ? '' : 'opacity-60'}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 font-mono text-[0.95rem]">
        <span><span className="text-sky">pattern</span> =</span>
        <label className="flex items-center gap-1.5 font-sans text-[0.85rem] text-muted">
          Spans
          <select className={`${field} text-[0.85rem]`} value={cell.measures} onChange={(e) => onChange(resized(cell, Number(e.target.value), cell.res))}>
            {[1, 2, 4].map((m) => <option key={m} value={m}>{m === 1 ? 'one measure' : m === 2 ? 'two measures' : 'four measures'}</option>)}
          </select>
        </label>
        <label className="flex items-center gap-1.5 font-sans text-[0.85rem] text-muted">
          Steps
          <select className={`${field} text-[0.85rem]`} value={cell.res} onChange={(e) => onChange(resized(cell, cell.measures, Number(e.target.value) as 8 | 16))}>
            <option value={8}>eighth notes</option>
            <option value={16}>sixteenth notes</option>
          </select>
        </label>
        <label className="flex items-center gap-1.5 font-sans text-[0.85rem] text-muted">
          Fill with
          <select className={`${field} text-[0.85rem]`} value="" onChange={(e) => { if (e.target.value) onChange({ ...cell, ...fromPreset(e.target.value, cell.measures, cell.res) }) }}>
            <option value="">choose…</option>
            {Object.keys(PRESETS).map((name) => <option key={name} value={name}>{name}</option>)}
          </select>
        </label>
        <label className="flex items-center gap-1.5 font-sans text-[0.85rem] text-muted">
          Chords
          <Stepper label="chords in the pattern" value={splits.length + 1} min={1} max={Math.min(4, cell.measures * 4)} onChange={(n) => onChange({ ...cell, splits: evenSplits(cell, n) })} />
        </label>
        <button type="button" className={tool} aria-pressed={cell.on} onClick={() => onChange({ ...cell, on: !cell.on })}>{cell.on ? 'On' : 'Off'}</button>
      </div>
      <div className="mt-2.5 overflow-x-auto pb-1">
        <div ref={wrap} className="relative inline-grid gap-y-0.5 font-mono text-[0.75rem] text-dim">
          {/* Which chord plays each stretch, and the lines between them. Drag a line to move the change. */}
          {splits.length > 0 && (
            <div className="relative h-4">
              {bounds.slice(0, -1).map((step, k) => <span key={k} className="absolute top-0 text-[0.7rem] whitespace-nowrap text-sky" style={{ left: left(step) }}>chord {k + 1}</span>)}
            </div>
          )}
          {splits.map((step, k) => (
            <div
              key={k} role="slider" tabIndex={0} aria-orientation="horizontal" aria-label={`Where chord ${k + 2} starts`}
              aria-valuemin={bounds[k] + 1} aria-valuemax={bounds[k + 2] - 1} aria-valuenow={step}
              className="group/split absolute top-0 bottom-0 z-[1] w-3 -translate-x-1/2 cursor-col-resize touch-none outline-none"
              style={{ left: boundary(step) }}
              onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); e.preventDefault() }}
              onPointerMove={(e) => { if (e.currentTarget.hasPointerCapture(e.pointerId)) dragTo(k, e.clientX) }}
              onKeyDown={(e) => { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); e.stopPropagation(); nudge(k, e.key === 'ArrowLeft' ? -1 : 1) } }}
            >
              <div className="mx-auto h-full w-0.5 rounded bg-sky group-hover/split:w-1 group-focus-visible/split:w-1 group-active/split:w-1" />
            </div>
          ))}
          <div className="flex items-center gap-0.5">
            <span className="w-12 shrink-0" />
            {steps.map((i) => <span key={i} className={`w-6 shrink-0 text-center ${edge(i)} ${i % perBeat === 0 ? 'text-muted' : ''}`}>{count(i)}</span>)}
          </div>
          <div className="flex items-center gap-0.5">
            <span className="w-12 shrink-0">strum</span>
            {steps.map((i) => (
              <button
                key={i} type="button" onClick={() => cycle(i)} aria-label={`Step ${i + 1}: ${cell.strum[i] === 'd' ? 'strum down' : cell.strum[i] === 'u' ? 'strum up' : 'no strum'}`}
                className={`${box} ${edge(i)} ${cell.strum[i] ? 'border-accent bg-accent text-on-accent' : 'border-rule bg-transparent text-dim hover:border-dim'}`}
              >{cell.strum[i] === 'd' ? '↓' : cell.strum[i] === 'u' ? '↑' : ''}</button>
            ))}
          </div>
        </div>
      </div>
      <p className="mt-1.5 mb-0 text-[0.8rem] text-dim">
        # {cell.on ? 'every chord below is played this way' : 'off: chords below go back to their own setting'}, until the next pattern cell.{splits.length ? ` Each chord takes one stretch between the blue lines, whatever its own beats say; drag a line to move the change.` : ''} Click a step for a down strum, again for an up strum.
      </p>
    </div>
  )
}

// ---------- the page ----------

type Drag = { kind: 'block' | 'cell'; id: string }
type Drop = { kind: 'block'; cell: string; index: number } | { kind: 'cell'; index: number }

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
  const [drop, setDrop] = useState<Drop | null>(null)

  const guitar = useRef<Guitar | null>(null)
  if (!guitar.current) guitar.current = new Guitar()
  const g = guitar.current
  const nbRef = useRef(nb); nbRef.current = nb
  const loopRef = useRef(loop); loopRef.current = loop
  const timer = useRef(0)
  const counter = useRef(nb.cells.reduce((m, c) => Math.max(m, c.type === 'chords' ? c.count ?? 0 : 0), 0))
  const drag = useRef<Drag | null>(null)
  const nameInput = useRef<HTMLInputElement>(null)

  // Undo and redo. Every change to the notebook is recorded here, whoever made it; a burst of
  // changes close together (typing a note, dragging a divider) counts as one step.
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
      .then((fresh: Notebook) => {
        if (!Array.isArray(fresh.cells)) return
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

  /** Schedule one chord block starting at `t`. Returns how long it lasts. */
  const schedule = useCallback((b: Block, t: number, beat: number, capo: number) => {
    const frets = raise(b.frets, capo)
    g.mute(t)
    const sounding = frets.map((f, s) => (f < 0 ? -1 : s)).filter((s) => s >= 0)
    if (!sounding.length) return b.beats * beat
    if (b.strum === 'once') g.strum(frets, t, { spread: 0.022 })
    else if (b.strum === 'beat') for (let i = 0; i < b.beats; i++) g.strum(frets, t + i * beat, { level: i ? 0.8 : 1 })
    else if (b.strum === 'eighths') {
      for (let i = 0; i < b.beats * 2; i++) {
        if (i % 2) g.strum(frets, t + i * beat / 2, { up: true, level: 0.65, top: 4, spread: 0.012 })
        else g.strum(frets, t + i * beat / 2, { level: i ? 0.85 : 1 })
      }
    } else {
      // Bass note, then up and back down through the highest strings.
      const upper = sounding.slice(1).slice(-3)
      const order = upper.length ? [sounding[0], ...upper, ...upper.slice(1, -1).reverse()] : sounding
      for (let i = 0; i < b.beats * 2; i++) {
        const s = order[i % order.length]
        g.pluck(s, frets[s], t + i * beat / 2, i % order.length ? 0.85 : 1)
      }
    }
    return b.beats * beat
  }, [g])

  /** Schedule one chord block through a pattern: `steps` steps of it, starting at step `from`. */
  const schedulePattern = useCallback((b: Block, t: number, beat: number, capo: number, p: PatternCell, from: number, steps: number) => {
    g.mute(t)
    const frets = raise(b.frets, capo)
    const perBeat = p.res / 4, total = p.measures * p.res
    if (frets.every((f) => f < 0)) return steps * beat / perBeat
    for (let i = 0; i < steps; i++) {
      const step = (from + i) % total, at = t + i * beat / perBeat
      const level = step % perBeat === 0 ? 1 : 0.85
      if (p.strum[step] === 'd') g.strum(frets, at, { level })
      else if (p.strum[step] === 'u') g.strum(frets, at, { up: true, level: 0.75 * level, top: 4, spread: 0.012 })
    }
    return steps * beat / perBeat
  }, [g])

  const run = useCallback(async (cellIds: string[]) => {
    stop()
    const ids = cellIds.filter((id) => nbRef.current.cells.some((c) => c.id === id && c.type === 'chords' && c.blocks.length))
    if (!ids.length) return
    setRunning(true)
    setNb((n) => ({ ...n, cells: n.cells.map((c) => (ids.includes(c.id) && c.type === 'chords' ? { ...c, count: ++counter.current } : c)) }))
    await wake()
    let spans: { block: string; cell: string; start: number; end: number }[] = []
    let end = g.now() + 0.1
    const pass = () => {
      const beat = 60 / nbRef.current.tempo
      const capos = caposOf(nbRef.current.cells), patterns = patternsOf(nbRef.current.cells)
      for (const id of ids) {
        const cell = nbRef.current.cells.find((c) => c.id === id)
        if (!cell || cell.type !== 'chords') continue
        const pattern = patterns.get(id)
        for (const [index, b] of cell.blocks.entries()) {
          const start = end
          if (pattern) {
            const { from, steps } = stretchOf(pattern, cell.blocks, index)   // each cell starts the pattern from its first step
            end += schedulePattern(b, start, beat, capos.get(id) ?? 0, pattern, from, steps)
          } else end += schedule(b, start, beat, capos.get(id) ?? 0)
          spans.push({ block: b.id, cell: id, start, end })
        }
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
  }, [g, schedule, schedulePattern, stop, wake])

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
  const patterns = useMemo(() => patternsOf(nb.cells), [nb.cells])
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
  const addBlock = (cell: ChordCell) => {
    const last = cell.blocks[cell.blocks.length - 1]
    const b = block(last?.name ?? 'C', last?.beats ?? 4, last?.strum ?? 'once')
    setNb((n) => mapBlocks(n, (bs, c) => (c.id === cell.id ? [...bs, b] : bs)))
    setSelected(b.id)
    setTimeout(() => { nameInput.current?.focus(); nameInput.current?.select() }, 0)
  }
  const addCell = (cell: Cell, after?: string) => setNb((n) => {
    const at = after ? n.cells.findIndex((c) => c.id === after) + 1 : n.cells.length
    return { ...n, cells: [...n.cells.slice(0, at), cell, ...n.cells.slice(at)] }
  })
  const shift = (by: number) => { if (sel) setNb((n) => moveBlock(n, sel.block.id, sel.cell.id, sel.index + (by > 0 ? 2 : -1))) }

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
        if (next?.blocks[0]) setSelected(next.blocks[0].id)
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
        if (e.altKey) { if (sel.cell.blocks[sel.index + by]) shift(by) }
        else { const b = sel.cell.blocks[sel.index + by]; if (b) select(b) }
      } else if (sel && (e.key === 'Delete' || e.key === 'Backspace')) {
        e.preventDefault()
        setNb((n) => removeBlock(n, sel.block.id)); setSelected(null)
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  })

  // ----- dragging -----

  const startDrag = (e: DragEvent, d: Drag) => {
    e.stopPropagation()
    drag.current = d
    e.dataTransfer.effectAllowed = 'move'
    e.dataTransfer.setData('text/plain', d.id)
  }
  const endDrag = () => { drag.current = null; setDrop(null) }
  const overBlock = (e: DragEvent, cell: ChordCell, index: number) => {
    if (drag.current?.kind !== 'block') return
    e.preventDefault(); e.stopPropagation()
    const r = e.currentTarget.getBoundingClientRect()
    const at = index + (e.clientX > r.left + r.width / 2 ? 1 : 0)
    setDrop((d) => (d?.kind === 'block' && d.cell === cell.id && d.index === at ? d : { kind: 'block', cell: cell.id, index: at }))
  }
  const overCell = (e: DragEvent, cell: Cell, index: number) => {
    const d = drag.current
    if (!d) return
    e.preventDefault()
    if (d.kind === 'block') {
      if (cell.type !== 'chords') return
      const at = cell.blocks.length
      setDrop((p) => (p?.kind === 'block' && p.cell === cell.id && p.index === at ? p : { kind: 'block', cell: cell.id, index: at }))
    } else {
      const r = e.currentTarget.getBoundingClientRect()
      const at = index + (e.clientY > r.top + r.height / 2 ? 1 : 0)
      setDrop((p) => (p?.kind === 'cell' && p.index === at ? p : { kind: 'cell', index: at }))
    }
  }
  const onDrop = (e: DragEvent) => {
    e.preventDefault()
    const d = drag.current
    if (d && drop && d.kind === drop.kind) {
      setNb((n) => (drop.kind === 'block' ? moveBlock(n, d.id, drop.cell, drop.index) : moveCell(n, d.id, drop.index)))
    }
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
        <span className="ml-auto flex gap-2">
          <button type="button" className={tool} disabled={!past.current.length} onClick={undo} title="Undo (Ctrl or ⌘ Z)">↶ Undo</button>
          <button type="button" className={tool} disabled={!future.current.length} onClick={redo} title="Redo (Shift Ctrl or ⌘ Z)">↷ Redo</button>
          <button type="button" className={tool} onClick={() => addCell(row(['C']))}>+ Chords</button>
          <button type="button" className={tool} onClick={() => addCell(note(''))}>+ Text</button>
          <button type="button" className={tool} onClick={() => addCell(capoCell())}>+ Capo</button>
          <button type="button" className={tool} onClick={() => addCell(patternCell())}>+ Pattern</button>
          <button type="button" className={tool} onClick={() => { if (confirm('Throw away your changes and go back to the saved notebook?')) { stop(); setSelected(null); setNb(published) } }}>Reset</button>
        </span>
        <span className="basis-full text-[0.8rem] text-dim">{hint}</span>
      </div>

      <div className="py-4" onDrop={onDrop} onDragOver={(e) => { if (drag.current) e.preventDefault() }} data-no-edit="">
        {nb.cells.map((cell, ci) => {
          const active = sel?.cell.id === cell.id
          const isPlaying = playing?.cell === cell.id
          return (
            <div key={cell.id} onDragOver={(e) => overCell(e, cell, ci)}>
              {bar(drop?.kind === 'cell' && drop.index === ci)}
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
                      {patterns.get(cell.id) && <span className="text-sky" title="Played with the pattern cell above">pattern</span>}
                    </>
                  ) : <span>{cell.type}</span>}
                  <span
                    draggable onDragStart={(e) => startDrag(e, { kind: 'cell', id: cell.id })} onDragEnd={endDrag}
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
                  ) : cell.type === 'pattern' ? (
                    <PatternBody cell={cell} onChange={(next) => setNb((n) => ({ ...n, cells: n.cells.map((c) => (c.id === cell.id ? next : c)) }))} />
                  ) : cell.type === 'text'
                    ? <TextBody cell={cell} onChange={(text) => setNb((n) => ({ ...n, cells: n.cells.map((c) => (c.id === cell.id ? { ...cell, text } : c)) }))} />
                    : (
                      <div className="flex flex-wrap items-stretch gap-y-3">
                        {cell.blocks.map((b, bi) => {
                          const on = playing?.block === b.id, picked = selected === b.id
                          const before = drop?.kind === 'block' && drop.cell === cell.id && drop.index === bi
                          const after = drop?.kind === 'block' && drop.cell === cell.id && drop.index === bi + 1 && bi === cell.blocks.length - 1
                          return (
                            <div key={b.id} className="flex" onDragOver={(e) => overBlock(e, cell, bi)}>
                              <div className={`mx-1 w-0.5 rounded ${before ? 'bg-sky' : 'bg-transparent'}`} />
                              <button
                                type="button" draggable onDragStart={(e) => startDrag(e, { kind: 'block', id: b.id })} onDragEnd={endDrag}
                                onClick={() => select(b)} aria-pressed={picked} aria-label={`${b.name}, ${beatsOf(patterns.get(cell.id), cell.blocks, bi)} beats`}
                                className={`w-[104px] cursor-grab rounded-md border bg-well px-1.5 pt-1.5 pb-1 text-ink transition-colors active:cursor-grabbing ${on ? 'border-accent shadow-[0_0_0_2px_var(--color-accent)]' : picked ? 'border-sky' : 'border-rule hover:border-dim'}`}
                              >
                                <span className="block truncate font-head text-[1.15rem] leading-tight font-semibold">{b.name || '?'}</span>
                                <ChordBox frets={b.frets} root={rootOf(b.name, b.frets)} />
                                <span className="block font-mono text-[0.7rem] text-dim">{b.frets.map((f) => (f < 0 ? 'x' : f > 9 ? `(${f})` : f)).join('')} · {beatsOf(patterns.get(cell.id), cell.blocks, bi)}♩</span>
                                {(capos.get(cell.id) ?? 0) > 0 && parseChord(b.name) && <span className="block truncate text-[0.7rem] text-sky">sounds {transposeName(b.name, capos.get(cell.id) ?? 0)}</span>}
                              </button>
                              <div className={`mx-1 w-0.5 rounded ${after ? 'bg-sky' : 'bg-transparent'}`} />
                            </div>
                          )
                        })}
                        <button type="button" onClick={() => addBlock(cell)} className="ml-2 min-h-[60px] w-11 cursor-pointer rounded-md border border-dashed border-rule bg-transparent text-[1.3rem] text-dim hover:border-dim hover:text-ink" aria-label="Add a chord">+</button>
                      </div>
                    )}

                  {/* The selected chord's editor sits where a notebook cell shows its output. */}
                  {cell.type === 'chords' && sel && active && (
                    <Editor
                      key={sel.block.id} b={sel.block} nameInput={nameInput} canLeft={sel.index > 0} canRight={sel.index < cell.blocks.length - 1}
                      onName={(name) => rename(sel.block.id, name)}
                      onFrets={(frets, s) => refret(sel.block, frets, s)}
                      onVoicing={(frets) => { setNb((n) => patchBlock(n, sel.block.id, { frets })); void preview(frets, capoOf(sel.block.id)) }}
                      onPatch={(patch) => setNb((n) => patchBlock(n, sel.block.id, patch))}
                      onShift={shift}
                      onCopy={() => { const copy = { ...sel.block, id: newId() }; setNb((n) => mapBlocks(n, (bs) => bs.flatMap((x) => (x.id === sel.block.id ? [x, copy] : [x])))); setSelected(copy.id) }}
                      onRemove={() => { setNb((n) => removeBlock(n, sel.block.id)); setSelected(null) }}
                      onHear={() => void preview(sel.block.frets, capoOf(sel.block.id))}
                      capo={capoOf(sel.block.id)} patterned={!!patterns.get(cell.id)} split={!!patterns.get(cell.id)?.splits?.length}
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
                <button type="button" className={tool} onClick={() => addCell(patternCell(), cell.id)}>+ Pattern below</button>
                <button type="button" className={tool} onClick={() => { if (playing?.cell === cell.id) stop(); setNb((n) => ({ ...n, cells: n.cells.filter((c) => c.id !== cell.id) })) }} aria-label="Delete cell">Delete</button>
              </div>
              {ci === nb.cells.length - 1 && bar(drop?.kind === 'cell' && drop.index === nb.cells.length)}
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
  canLeft: boolean
  canRight: boolean
  onName: (name: string) => void
  onFrets: (frets: Frets, string: number) => void
  onVoicing: (frets: Frets) => void
  onPatch: (patch: Partial<Block>) => void
  onShift: (by: number) => void
  onCopy: () => void
  onRemove: () => void
  onHear: () => void
  capo: number
  /** A pattern cell above decides how this chord is played. */
  patterned: boolean
  /** That pattern has dividers, so it also decides how long this chord lasts. */
  split: boolean
}

function Editor({ b, nameInput, canLeft, canRight, onName, onFrets, onVoicing, onPatch, onShift, onCopy, onRemove, onHear, capo, patterned, split }: EditorProps) {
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
        {label('Beats', split ? <span className="text-sky">the pattern's dividers</span> : <Stepper label="beats" value={b.beats} min={1} max={8} onChange={(beats) => onPatch({ beats })} />)}
        {label('Play as', (
          patterned
            ? <span className="text-sky">the pattern above</span>
            : (
              <select className={`${field} text-[0.85rem]`} value={b.strum} onChange={(e) => onPatch({ strum: e.target.value as Strum })}>
                {STRUMS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
              </select>
            )
        ))}
        <span className="ml-auto flex gap-1.5">
          <button type="button" className={tool} onClick={onHear}>Hear</button>
          <button type="button" className={tool} disabled={!canLeft} onClick={() => onShift(-1)} aria-label="Move chord left">←</button>
          <button type="button" className={tool} disabled={!canRight} onClick={() => onShift(1)} aria-label="Move chord right">→</button>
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
