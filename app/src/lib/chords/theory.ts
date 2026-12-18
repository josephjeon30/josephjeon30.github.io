// Chord names and guitar fingerings for the chord notebook.
//
// A fingering is six fret numbers, low E string first; -1 is a muted string and 0 an
// open one. Names are parsed into a root and a quality, fingerings come from a short
// list of open chords plus two movable barre shapes, and identify() goes the other
// way: from the notes of a fingering back to a name.

export type Frets = [number, number, number, number, number, number]

/** MIDI notes of the open strings, low E to high E. */
export const OPEN = [40, 45, 50, 55, 59, 64]
export const STRING_NAMES = ['E', 'A', 'D', 'G', 'B', 'e']

const NAMES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B']
const LETTERS: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }

export const noteName = (midi: number) => NAMES[((midi % 12) + 12) % 12]

/** quality -> the intervals above the root, and how the quality is written after the root. */
const QUALITIES: Record<string, { suffix: string; tones: number[] }> = {
  maj: { suffix: '', tones: [0, 4, 7] },
  m: { suffix: 'm', tones: [0, 3, 7] },
  '7': { suffix: '7', tones: [0, 4, 7, 10] },
  maj7: { suffix: 'maj7', tones: [0, 4, 7, 11] },
  m7: { suffix: 'm7', tones: [0, 3, 7, 10] },
  sus2: { suffix: 'sus2', tones: [0, 2, 7] },
  sus4: { suffix: 'sus4', tones: [0, 5, 7] },
  '5': { suffix: '5', tones: [0, 7] },
  '6': { suffix: '6', tones: [0, 4, 7, 9] },
  m6: { suffix: 'm6', tones: [0, 3, 7, 9] },
  add9: { suffix: 'add9', tones: [0, 2, 4, 7] },
  '9': { suffix: '9', tones: [0, 2, 4, 7, 10] },
  dim: { suffix: 'dim', tones: [0, 3, 6] },
  dim7: { suffix: 'dim7', tones: [0, 3, 6, 9] },
  m7b5: { suffix: 'm7b5', tones: [0, 3, 6, 10] },
  aug: { suffix: 'aug', tones: [0, 4, 8] },
}

/** Other spellings people type. "M" and "m" differ, so these are matched before lowercasing. */
const ALIASES: Record<string, string> = {
  '': 'maj', M: 'maj', maj: 'maj', major: 'maj',
  m: 'm', min: 'm', minor: 'm', '-': 'm',
  M7: 'maj7', maj7: 'maj7', 'Δ': 'maj7', 'Δ7': 'maj7',
  m7: 'm7', min7: 'm7', '-7': 'm7',
  sus: 'sus4', sus2: 'sus2', sus4: 'sus4',
  dim: 'dim', o: 'dim', '°': 'dim', dim7: 'dim7', o7: 'dim7', '°7': 'dim7',
  m7b5: 'm7b5', 'ø': 'm7b5', 'ø7': 'm7b5',
  aug: 'aug', '+': 'aug',
  '5': '5', '6': '6', m6: 'm6', min6: 'm6', '7': '7', dom7: '7', '9': '9', add9: 'add9',
}

export interface Chord { root: number; quality: string }

/** "F#m7" -> root 6, quality "m7". A slash bass ("C/G") is accepted and ignored. Null when not understood. */
export function parseChord(text: string): Chord | null {
  const m = /^\s*([A-Ga-g])([#♯b♭]?)([^/\s]*)(?:\/[A-Ga-g][#♯b♭]?)?\s*$/.exec(text)
  if (!m) return null
  const accidental = m[2] === '#' || m[2] === '♯' ? 1 : m[2] ? -1 : 0
  const root = (LETTERS[m[1].toUpperCase()] + accidental + 12) % 12
  const quality = ALIASES[m[3]] ?? ALIASES[m[3].toLowerCase()]
  return quality ? { root, quality } : null
}

export const chordName = (c: Chord) => NAMES[c.root] + QUALITIES[c.quality].suffix

/** A chord name moved up by semitones: "Am7/G" up 2 is "Bm7/A". Returned unchanged when it is not understood. */
export function transposeName(name: string, semitones: number): string {
  if (!parseChord(name)) return name
  return name.trim().replace(/(^|\/)([A-Ga-g])([#♯b♭]?)/g, (_, lead: string, letter: string, acc: string) => {
    const pitch = LETTERS[letter.toUpperCase()] + (acc === '#' || acc === '♯' ? 1 : acc ? -1 : 0)
    return lead + NAMES[(((pitch + semitones) % 12) + 12) % 12]
  })
}

/** A fingering with a capo on: every string that sounds is raised by the capo's fret. */
export const raise = (frets: Frets, capo: number) => frets.map((f) => (f < 0 ? f : f + capo)) as Frets

// ---------- fingerings ----------

const X = -1
const OPEN_CHORDS: Record<string, Frets> = {
  C: [X, 3, 2, 0, 1, 0], D: [X, X, 0, 2, 3, 2], E: [0, 2, 2, 1, 0, 0], G: [3, 2, 0, 0, 0, 3], A: [X, 0, 2, 2, 2, 0],
  Am: [X, 0, 2, 2, 1, 0], Em: [0, 2, 2, 0, 0, 0], Dm: [X, X, 0, 2, 3, 1],
  C7: [X, 3, 2, 3, 1, 0], D7: [X, X, 0, 2, 1, 2], E7: [0, 2, 0, 1, 0, 0], G7: [3, 2, 0, 0, 0, 1], A7: [X, 0, 2, 0, 2, 0], B7: [X, 2, 1, 2, 0, 2],
  Cmaj7: [X, 3, 2, 0, 0, 0], Dmaj7: [X, X, 0, 2, 2, 2], Emaj7: [0, 2, 1, 1, 0, 0], Fmaj7: [X, X, 3, 2, 1, 0], Gmaj7: [3, 2, 0, 0, 0, 2], Amaj7: [X, 0, 2, 1, 2, 0],
  Am7: [X, 0, 2, 0, 1, 0], Em7: [0, 2, 2, 0, 3, 0], Dm7: [X, X, 0, 2, 1, 1],
  Dsus2: [X, X, 0, 2, 3, 0], Dsus4: [X, X, 0, 2, 3, 3], Asus2: [X, 0, 2, 2, 0, 0], Asus4: [X, 0, 2, 2, 3, 0], Esus4: [0, 2, 2, 2, 0, 0],
  Cadd9: [X, 3, 2, 0, 3, 0], Gadd9: [3, 0, 0, 2, 0, 3], E5: [0, 2, 2, X, X, X], A5: [X, 0, 2, 2, X, X], D5: [X, X, 0, 2, 3, X],
}

/** Barre shapes as frets above the barre. E shapes have the root on the low E string, A shapes on the A string. */
const E_SHAPES: Record<string, number[]> = {
  maj: [0, 2, 2, 1, 0, 0], m: [0, 2, 2, 0, 0, 0], '7': [0, 2, 0, 1, 0, 0], maj7: [0, 2, 1, 1, 0, 0], m7: [0, 2, 0, 0, 0, 0],
  sus4: [0, 2, 2, 2, 0, 0], '5': [0, 2, 2, X, X, X], '6': [0, 2, 2, 1, 2, 0], m6: [0, 2, 2, 0, 2, 0], '9': [0, 2, 0, 1, 0, 2], aug: [0, 3, 2, 1, 1, 0],
}
const A_SHAPES: Record<string, number[]> = {
  maj: [X, 0, 2, 2, 2, 0], m: [X, 0, 2, 2, 1, 0], '7': [X, 0, 2, 0, 2, 0], maj7: [X, 0, 2, 1, 2, 0], m7: [X, 0, 2, 0, 1, 0],
  sus2: [X, 0, 2, 2, 0, 0], sus4: [X, 0, 2, 2, 3, 0], '5': [X, 0, 2, 2, X, X], '6': [X, 0, 2, 2, 2, 2], m6: [X, 0, 2, 2, 1, 2],
  add9: [X, 0, 2, 4, 2, 0], dim: [X, 0, 1, 2, 1, X], m7b5: [X, 0, 1, 0, 1, X], aug: [X, 0, 3, 2, 2, 1],
}
/** Shapes that reach below the root's fret, so they cannot sit at the nut. */
const A_SHAPES_LOW: Record<string, number[]> = { '9': [X, 0, -1, 0, 0, X], dim7: [X, 0, 1, -1, 1, X] }

export interface Voicing { label: string; frets: Frets }

function barre(shape: number[] | undefined, fret: number): Frets | null {
  if (!shape) return null
  const frets = shape.map((f) => (f === X ? X : f + fret))
  return frets.some((f) => f !== X && f < 0) ? null : (frets as Frets)
}

/** Ways to play a chord, easiest first: the open chord when there is one, then barre shapes by fret. */
export function voicings(chord: Chord): Voicing[] {
  const out: Voicing[] = []
  const open = OPEN_CHORDS[chordName(chord)]
  if (open) out.push({ label: 'open', frets: open })
  const onE = (chord.root - 4 + 12) % 12, onA = (chord.root - 9 + 12) % 12
  const shapes: [string, Frets | null, number][] = [
    ['E shape', barre(E_SHAPES[chord.quality], onE), onE],
    ['A shape', barre(A_SHAPES[chord.quality] ?? A_SHAPES_LOW[chord.quality], onA) ?? barre(A_SHAPES_LOW[chord.quality], onA + 12), onA],
    ['E shape', onE < 4 ? barre(E_SHAPES[chord.quality], onE + 12) : null, onE + 12],
  ]
  shapes.sort((a, b) => a[2] - b[2])
  for (const [label, frets] of shapes) {
    if (!frets || out.some((v) => v.frets.join() === frets.join())) continue
    const at = Math.min(...frets.filter((f) => f > 0), 99)
    out.push({ label: at === 99 || frets.includes(0) ? label : `${label}, fret ${at}`, frets })
  }
  return out
}

/** The fingering a typed name gets. Null when the name is not understood or has no shape here. */
export function fingering(name: string): Frets | null {
  const chord = parseChord(name)
  return chord ? voicings(chord)[0]?.frets ?? null : null
}

// ---------- naming a fingering ----------

export const notesOf = (frets: Frets) => frets.map((f, s) => (f < 0 ? -1 : OPEN[s] + f))

/** The chord a fingering spells, such as "Am7" or "C/G". Null when it is not one of the known qualities. */
export function identify(frets: Frets): string | null {
  const notes = notesOf(frets).filter((n) => n >= 0)
  if (notes.length < 2) return null
  const bass = Math.min(...notes) % 12
  const classes = Array.from(new Set(notes.map((n) => n % 12)))
  // The bass note is tried first as the root, so x02010 is Am7 rather than C6/A.
  const roots = [bass, ...classes.filter((c) => c !== bass)]
  for (const allowNoFifth of [false, true]) {
    for (const root of roots) {
      const have = classes.map((c) => (c - root + 12) % 12).sort((a, b) => a - b)
      for (const q of Object.values(QUALITIES)) {
        const want = allowNoFifth ? q.tones.filter((t) => t !== 7) : q.tones
        if (allowNoFifth && (want.length < 3 || want.length === q.tones.length)) continue
        if (want.length === have.length && want.every((t, i) => t === have[i])) {
          return NAMES[root] + q.suffix + (root === bass ? '' : `/${NAMES[bass]}`)
        }
      }
    }
  }
  return null
}

/** The root's pitch class for a block, from its name if that parses, else from its notes. */
export function rootOf(name: string, frets: Frets): number | null {
  const chord = parseChord(name) ?? parseChord(identify(frets) ?? '')
  return chord ? chord.root : null
}
