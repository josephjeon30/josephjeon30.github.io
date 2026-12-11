// A small drawing for each project, used in the home page carousel. Each one is a
// picture of what the project actually shows, drawn in the site's colors.

import type { ReactNode } from 'react'

const RED = '#FF8FA3'
const BLUE = '#8FB8FF'
const INK = '#F1F6FF'
const RULE = '#45297D'
const WELL = '#0F0324'
const MUTED = '#c9b8e6'
const LEAF = '#7fdca4'

const W = 320
const H = 200

/** The same "random" numbers every time, so a drawing never changes between visits. */
function noise(seed: number) {
  let s = seed
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296
    return s / 4294967296
  }
}

const path = (pts: [number, number][]) => pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ')

function Bot() {
  const nodes: [number, number, string, string][] = [
    [60, 60, 'hear', BLUE], [160, 40, 'feel', RED], [260, 60, 'learn', LEAF], [110, 140, 'voice', RED], [215, 140, 'say', BLUE],
  ]
  const links = [[0, 1], [1, 2], [0, 3], [1, 4], [3, 4], [2, 4]]
  return (
    <>
      {links.map(([a, b]) => (
        <line key={`${a}${b}`} x1={nodes[a][0]} y1={nodes[a][1]} x2={nodes[b][0]} y2={nodes[b][1]} stroke={RULE} strokeWidth={2} />
      ))}
      {nodes.map(([x, y, label, color]) => (
        <g key={label}>
          <rect x={x - 34} y={y - 16} width={68} height={32} rx={8} fill={WELL} stroke={color} strokeWidth={1.5} />
          <text x={x} y={y + 4.5} textAnchor="middle" fontSize={13} fill={INK}>{label}</text>
        </g>
      ))}
    </>
  )
}

function Features() {
  const cols = 32, rows = 14
  const cw = 280 / cols, ch = 150 / rows
  const cells: ReactNode[] = []
  for (let c = 0; c < cols; c++) {
    const t = c / (cols - 1)
    const f1 = 3 + 2 * Math.sin(t * 5)             // two bright bands that wander, like formants
    const f2 = 9 + 2.5 * Math.cos(t * 4 + 1)
    for (let r = 0; r < rows; r++) {
      const e = Math.exp(-((r - f1) ** 2) / 1.6) + 0.8 * Math.exp(-((r - f2) ** 2) / 2.2)
      const gap = c % 11 === 10 ? 0.15 : 1          // short silences between syllables
      const v = Math.min(1, e * gap + 0.06)
      cells.push(<rect key={`${c}-${r}`} x={20 + c * cw} y={175 - (r + 1) * ch} width={cw - 1} height={ch - 1} fill={v > 0.55 ? RED : BLUE} opacity={0.12 + 0.88 * v} />)
    }
  }
  return <>{cells}</>
}

function Vowels() {
  const pts: Record<string, [number, number]> = { i: [70, 50], u: [250, 55], a: [165, 160], e: [100, 100], o: [228, 108] }
  return (
    <>
      <polygon points="70,50 250,55 228,108 165,160 100,100" fill="none" stroke={RULE} strokeWidth={2} />
      {Object.entries(pts).map(([v, [x, y]]) => (
        <text key={v} x={x} y={y - 10} textAnchor="middle" fontSize={17} fontStyle="italic" fill={MUTED}>{v}</text>
      ))}
      {Object.entries(pts).map(([v, [x, y]]) => <circle key={v} cx={x} cy={y} r={4} fill={BLUE} />)}
      <path d="M100 100 Q 140 150 190 128" fill="none" stroke={RED} strokeWidth={2} strokeDasharray="4 5" />
      <circle cx={190} cy={128} r={11} fill={RED} />
      <circle cx={190} cy={128} r={19} fill="none" stroke={RED} strokeWidth={1.5} opacity={0.5} />
    </>
  )
}

function Sha() {
  const rnd = noise(256)
  const bits: ReactNode[] = []
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 32; c++) {
      const on = rnd() > 0.5
      bits.push(<rect key={`${r}-${c}`} x={24 + c * 8.5} y={22 + r * 11} width={6.5} height={9} rx={1} fill={on ? (c % 8 < 4 ? RED : BLUE) : RULE} opacity={on ? 1 : 0.55} />)
    }
  }
  return (
    <>
      {bits}
      {[0, 1, 2].map((i) => (
        <g key={i}>
          <rect x={30 + i * 95} y={132} width={70} height={42} rx={6} fill={WELL} stroke={i === 2 ? LEAF : RULE} strokeWidth={1.5} />
          <text x={65 + i * 95} y={158} textAnchor="middle" fontSize={12} fontFamily="ui-monospace, monospace" fill={i === 2 ? LEAF : MUTED}>{['0000a3', '00007f', '000019'][i]}</text>
          {i < 2 && <line x1={100 + i * 95} y1={153} x2={125 + i * 95} y2={153} stroke={MUTED} strokeWidth={1.5} />}
        </g>
      ))}
    </>
  )
}

function Lens() {
  const rays = [-48, -24, 24, 48]
  return (
    <>
      <line x1={10} y1={100} x2={310} y2={100} stroke={RULE} strokeWidth={1.5} strokeDasharray="5 5" />
      <path d="M120 25 Q 165 100 120 175 Q 85 100 120 25 Z" fill={BLUE} fillOpacity={0.18} stroke={BLUE} strokeWidth={2} />
      {rays.map((h) => (
        <path key={h} d={`M10 ${100 + h} L118 ${100 + h} L255 100 L310 ${100 - h * 0.4}`} fill="none" stroke={RED} strokeWidth={1.6} opacity={0.9} />
      ))}
      <circle cx={255} cy={100} r={4.5} fill={INK} />
      <text x={255} y={128} textAnchor="middle" fontSize={15} fontStyle="italic" fill={MUTED}>F</text>
    </>
  )
}

function Modular() {
  const n = 12, cx = 160, cy = 100, r = 72
  const at = (k: number): [number, number] => [cx + r * Math.sin((2 * Math.PI * k) / n), cy - r * Math.cos((2 * Math.PI * k) / n)]
  const star = Array.from({ length: n + 1 }, (_, k) => at((k * 5) % n))
  return (
    <>
      <circle cx={cx} cy={cy} r={r} fill="none" stroke={RULE} strokeWidth={2} />
      <path d={path(star)} fill="none" stroke={BLUE} strokeWidth={1.5} opacity={0.85} />
      {Array.from({ length: n }, (_, k) => {
        const [x, y] = at(k)
        return <circle key={k} cx={x} cy={y} r={k % 5 === 0 ? 6 : 4} fill={k % 5 === 0 ? RED : INK} />
      })}
      <text x={cx} y={cy + 6} textAnchor="middle" fontSize={17} fill={MUTED}>mod 12</text>
    </>
  )
}

function Clt() {
  const bars = 21
  const heights = Array.from({ length: bars }, (_, i) => Math.exp(-(((i - 10) / 3.6) ** 2)))
  const rnd = noise(7)
  const curve: [number, number][] = Array.from({ length: 61 }, (_, i) => {
    const x = i / 60
    return [25 + x * 270, 170 - 135 * Math.exp(-(((x * 20 - 10) / 3.6) ** 2))]
  })
  return (
    <>
      {heights.map((h, i) => {
        const v = Math.max(0.02, h * (0.82 + rnd() * 0.3))
        return <rect key={i} x={25 + i * (270 / bars)} y={170 - v * 135} width={270 / bars - 2} height={v * 135} fill={BLUE} opacity={0.75} />
      })}
      <path d={path(curve)} fill="none" stroke={RED} strokeWidth={2.5} />
      <line x1={20} y1={170} x2={300} y2={170} stroke={RULE} strokeWidth={2} />
    </>
  )
}

function Engine() {
  return (
    <>
      <defs>
        <radialGradient id="thumb-ball-a" cx="35%" cy="30%" r="75%">
          <stop offset="0" stopColor={INK} /><stop offset="0.35" stopColor={RED} /><stop offset="1" stopColor="#3a0b2a" />
        </radialGradient>
        <radialGradient id="thumb-ball-b" cx="35%" cy="30%" r="75%">
          <stop offset="0" stopColor={INK} /><stop offset="0.35" stopColor={BLUE} /><stop offset="1" stopColor="#0c1a4a" />
        </radialGradient>
      </defs>
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <line key={i} x1={160 - (i + 1) * 60} y1={200} x2={160 - (i + 1) * 12} y2={120} stroke={RULE} strokeWidth={1} />
      ))}
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <line key={`r${i}`} x1={160 + (i + 1) * 60} y1={200} x2={160 + (i + 1) * 12} y2={120} stroke={RULE} strokeWidth={1} />
      ))}
      {[120, 132, 150, 176].map((y) => <line key={y} x1={0} y1={y} x2={320} y2={y} stroke={RULE} strokeWidth={1} />)}
      <ellipse cx={128} cy={158} rx={50} ry={9} fill="#000" opacity={0.45} />
      <ellipse cx={222} cy={150} rx={32} ry={6} fill="#000" opacity={0.45} />
      <circle cx={125} cy={100} r={52} fill="url(#thumb-ball-a)" />
      <circle cx={220} cy={112} r={34} fill="url(#thumb-ball-b)" />
    </>
  )
}

function Nki() {
  const wave: [number, number][] = Array.from({ length: 80 }, (_, i) => {
    const t = i / 79
    return [25 + t * 270, 55 + 30 * Math.sin(t * 38) * Math.exp(-t * 2.6)]
  })
  const whites = 14
  const kw = 270 / whites
  return (
    <>
      <path d={path(wave)} fill="none" stroke={RED} strokeWidth={2} />
      {Array.from({ length: whites }, (_, i) => (
        <rect key={i} x={25 + i * kw} y={108} width={kw - 2} height={68} rx={2} fill={INK} opacity={0.92} />
      ))}
      {Array.from({ length: whites - 1 }, (_, i) => ![2, 6, 9].includes(i % 7) && (
        <rect key={`b${i}`} x={25 + (i + 1) * kw - 6} y={108} width={11} height={42} rx={2} fill={WELL} />
      ))}
      <rect x={25 + 4 * kw} y={108} width={kw - 2} height={68} rx={2} fill={BLUE} />
    </>
  )
}

function Demo() {
  const rows: [string, string][] = [['import numpy as np', MUTED], ['x = np.linspace(0, 4, 400)', INK], ['plot(x, np.sin(x**2))', INK]]
  const curve: [number, number][] = Array.from({ length: 70 }, (_, i) => {
    const x = (i / 69) * 4
    return [40 + (i / 69) * 240, 150 - 24 * Math.sin(x * x)]
  })
  return (
    <>
      <rect x={24} y={18} width={272} height={76} rx={8} fill={WELL} stroke={RULE} strokeWidth={1.5} />
      {rows.map(([text, color], i) => (
        <text key={i} x={38} y={42 + i * 20} fontSize={13} fontFamily="ui-monospace, monospace" fill={color}>{text}</text>
      ))}
      <circle cx={280} cy={34} r={6} fill={LEAF} />
      <path d={path(curve)} fill="none" stroke={BLUE} strokeWidth={2.2} />
      <line x1={36} y1={182} x2={284} y2={182} stroke={RULE} strokeWidth={1.5} />
    </>
  )
}

function Pythia() {
  const rnd = noise(42)
  let price = 120
  const candles = Array.from({ length: 26 }, (_, i) => {
    const open = price
    price += (rnd() - 0.52) * 46
    price = Math.max(45, Math.min(172, price))
    const hi = Math.min(open, price) - rnd() * 14
    const lo = Math.max(open, price) + rnd() * 14
    return { x: 26 + i * 10.6, open, close: price, hi, lo }
  })
  const split = 26 + 18 * 10.6 - 3
  return (
    <>
      <rect x={split} y={14} width={W - split - 14} height={172} fill={BLUE} opacity={0.08} />
      <line x1={split} y1={14} x2={split} y2={186} stroke={BLUE} strokeWidth={1.5} strokeDasharray="5 5" />
      <text x={split + 8} y={30} fontSize={11.5} fill={BLUE}>held out</text>
      {candles.map((c, i) => {
        const up = c.close < c.open
        return (
          <g key={i} stroke={up ? LEAF : RED} fill={up ? LEAF : RED}>
            <line x1={c.x + 3} y1={c.hi} x2={c.x + 3} y2={c.lo} strokeWidth={1.2} />
            <rect x={c.x} y={Math.min(c.open, c.close)} width={6} height={Math.max(2, Math.abs(c.close - c.open))} stroke="none" />
          </g>
        )
      })}
    </>
  )
}

const DRAWINGS: Record<string, () => ReactNode> = {
  'bot-from-scratch': Bot,
  'feature-pipeline': Features,
  'vowel-knobs': Vowels,
  sha256: Sha,
  'thick-lens': Lens,
  'modular-arithmetic': Modular,
  'central-limit-theorem': Clt,
  'graphics-engine': Engine,
  nki2sfz: Nki,
  'interactive-demo': Demo,
  pythia: Pythia,
}

/** The drawing for a project, or a plain panel when it has none yet. */
export function Thumb({ slug, className }: { slug: string; className?: string }) {
  const Drawing = DRAWINGS[slug]
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className={className} aria-hidden="true" data-no-edit="">
      <rect width={W} height={H} fill={WELL} />
      {Drawing && <Drawing />}
    </svg>
  )
}
