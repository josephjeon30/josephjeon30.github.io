// Feature pipeline: follow one sound from waveform to MFCCs.
// The six canvases are drawn by lib/featureView.js; this file is the page around them.

import { useEffect, useRef, useState } from 'react'

import { GlassButton, GlassTabs } from '@/components/liquid-glass'
import { RangeSlider } from '@/components/liquid-glass/controls/RangeSlider'
import { Switch } from '@/components/liquid-glass/controls/Switch'
import { createFeatureView } from '@/lib/featureView'
import { T, useContent } from '@/site/content'
import { Layout, mount } from '@/site/Layout'
import { themeColor } from '@/site/theme'

import content from '../../../content/features.json'

const DOC = 'content/features.json'
type View = ReturnType<typeof createFeatureView>
type Demo = 'vowels' | 'sibilants'

function Stage({ n, id, canvas, height, time = false }: { n: number; id: string; canvas: React.Ref<HTMLCanvasElement>; height: string; time?: boolean }) {
  return (
    <div className="min-w-0">
      <h3 className="m-0 mb-1.5 flex items-baseline gap-2 text-base">
        <span className="text-accent tabular-nums">{n}</span>
        <T doc={DOC} k={`stages.${id}.heading`} />
      </h3>
      <canvas ref={canvas} role="img" aria-label={`Stage ${n}`} className={`block w-full ${height} ${time ? 'cursor-crosshair touch-none' : ''}`} />
      <T doc={DOC} k={`stages.${id}.caption`} as="p" className="mt-2 mb-0 text-[0.85rem] text-muted" />
    </div>
  )
}

function Features() {
  const text = useContent().docs[DOC] as typeof content
  const wave = useRef<HTMLCanvasElement>(null), frame = useRef<HTMLCanvasElement>(null), spectrum = useRef<HTMLCanvasElement>(null)
  const bands = useRef<HTMLCanvasElement>(null), logmel = useRef<HTMLCanvasElement>(null), mfcc = useRef<HTMLCanvasElement>(null)
  const file = useRef<HTMLInputElement>(null)
  const view = useRef<View | null>(null)
  const [status, setStatus] = useState('')
  const [readout, setReadout] = useState('')
  const [recording, setRecording] = useState(false)
  const [demo, setDemo] = useState<Demo | null>(null)
  const [nMels, setNMels] = useState(40)
  const [nMfcc, setNMfcc] = useState(13)
  const [preemph, setPreemph] = useState(true)
  const [blue, setBlue] = useState('#8FB8FF')   // slider and switch fill; they need a plain color, not a CSS variable

  useEffect(() => {
    setBlue(themeColor('sky') || '#8FB8FF')
    const v = createFeatureView(
      { wave: wave.current!, frame: frame.current!, spectrum: spectrum.current!, bands: bands.current!, logmel: logmel.current!, mfcc: mfcc.current! },
      { onStatus: setStatus, onReadout: setReadout, onRecording: setRecording },
    )
    view.current = v
    const first: Demo = location.hash === '#sibilants' ? 'sibilants' : 'vowels'
    v.showDemo(first)
    setDemo(first)
    return () => v.destroy()
  }, [])

  useEffect(() => { view.current?.setOptions({ nMels, nMfcc: Math.min(nMfcc, nMels), preemph }) }, [nMels, nMfcc, preemph])

  function chooseDemo(which: Demo) { setDemo(which); view.current?.showDemo(which) }

  return (
    <Layout wide>
      <header className="pt-8 pb-2">
        <T doc={DOC} k="title" as="h1" className="m-0 mb-1.5 text-[2.1rem] leading-[1.2]" />
        <T doc={DOC} k="intro" as="p" className="m-0 text-[0.9rem] text-muted" />
      </header>

      {/* One 40 px row of glass: which demo, then the three actions. */}
      <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-3">
        <GlassTabs
          aria-label="Demo sound" size="lg" value={demo}
          onValueChange={(v: string | null) => { if (v) chooseDemo(v as Demo) }}
          options={[{ value: 'vowels', label: 'Vowels' }, { value: 'sibilants', label: 'Sibilants' }]}
        />
        <div className="flex flex-wrap items-center gap-2">
          <GlassButton disabled={recording} onClick={() => { setDemo(null); view.current?.record() }}>{recording ? 'Recording…' : 'Record 2.5 s'}</GlassButton>
          <GlassButton onClick={() => file.current?.click()}>Open a file</GlassButton>
          <GlassButton material="tinted" className="bg-accent text-on-accent" onClick={() => view.current?.play()}>Play</GlassButton>
        </div>
        <input
          ref={file} type="file" accept="audio/*" hidden
          onChange={(e) => {
            const f = e.target.files?.[0]
            if (f) f.arrayBuffer().then((bytes) => { setDemo(null); return view.current?.loadBytes(bytes, 'your file') })
            e.target.value = ''
          }}
        />
      </div>
      <p className="mt-3 mb-0 text-[0.85rem] text-muted"><span role="status">{status}</span>{' '}<T doc={DOC} k="privacy" /></p>

      <div className="mt-9"><Stage n={1} id="sound" canvas={wave} height="h-[120px]" time /></div>
      <div className="mt-9 grid gap-8 min-[800px]:grid-cols-3">
        <Stage n={2} id="frame" canvas={frame} height="h-[180px]" />
        <Stage n={3} id="spectrum" canvas={spectrum} height="h-[180px]" />
        <Stage n={4} id="bands" canvas={bands} height="h-[180px]" />
      </div>
      <div className="mt-9"><Stage n={5} id="logmel" canvas={logmel} height="h-[200px]" time /></div>
      <div className="mt-9"><Stage n={6} id="mfcc" canvas={mfcc} height="h-[150px]" time /></div>

      <div className="mt-10 grid items-end gap-x-9 gap-y-6 min-[800px]:grid-cols-3">
        <RangeSlider label="Mel bands" min={10} max={80} step={1} value={nMels} color={blue} theme="dark" onChange={setNMels} />
        <RangeSlider label="MFCCs kept" min={2} max={nMels} step={1} value={Math.min(nMfcc, nMels)} color={blue} theme="dark" onChange={setNMfcc} />
        <Switch label="Pre-emphasis" description="Boost high frequencies before analysis" checked={preemph} color={blue} theme="dark" onChange={setPreemph} />
      </div>
      <p className="mt-4 mb-0 font-mono text-[0.85rem] text-muted">{readout}</p>

      <section className="max-w-[760px] py-10">
        <T doc={DOC} k="how.heading" as="h2" className="m-0 mb-4 text-[1.3rem]" />
        <ol className="m-0 mb-4 list-decimal pl-5">
          {text.how.steps.map((_, i) => (
            <li key={i} className="mb-2">
              <T doc={DOC} k={`how.steps.${i}.name`} className="font-semibold" />{'. '}
              <T doc={DOC} k={`how.steps.${i}.text`} />
            </li>
          ))}
        </ol>
        <p className="mt-0 mb-4"><T doc={DOC} k="how.sibilantsName" className="font-semibold" />{'. '}<T doc={DOC} k="how.sibilants" /></p>
        <T doc={DOC} k="how.closing" as="p" className="m-0" />
        <p className="mt-8 mb-0 text-[0.9rem]">
          <a href="/projects/">← All projects</a> · <a href="/bot/#features"><T doc={DOC} k="mapLink" /></a>
        </p>
      </section>
    </Layout>
  )
}

mount(<Features />, { [DOC]: content })
