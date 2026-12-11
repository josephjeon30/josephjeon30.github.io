// Glass controls for the pages whose logic is a plain script (lib/pages/*.js).
//
// Those scripts find a native <button> or <input> by id, listen to it, and change
// it (its label, its value, whether it is disabled). Each bridge keeps that native
// element in the page, out of sight, so the script works unchanged, and shows a
// glass control in its place:
//   glass control used   -> the native element gets the click or the new value,
//                           with the same events a person would have caused
//   script changes native -> the glass control redraws to match

import { useEffect, useRef, useState, type ReactNode } from 'react'

import { GlassButton, GlassTabs } from '@/components/liquid-glass'
import { RangeSlider } from '@/components/liquid-glass/controls/RangeSlider'
import { Switch } from '@/components/liquid-glass/controls/Switch'

import { themeColor } from './theme'

const OUT_OF_SIGHT = { display: 'none' } as const

/** The theme's blue as a plain color; the slider and switch cannot take a CSS variable. */
function useBlue() {
  const [blue, setBlue] = useState('#8FB8FF')
  useEffect(() => { setBlue(themeColor('sky') || '#8FB8FF') }, [])
  return blue
}

interface ButtonState { label: string; disabled: boolean; on: boolean; hidden: boolean }

const readButton = (el: HTMLElement): ButtonState => ({
  label: el.textContent ?? '',
  disabled: (el as HTMLButtonElement).disabled === true,
  on: el.getAttribute('aria-pressed') === 'true' || el.classList.contains('on'),
  hidden: el.hasAttribute('hidden'),
})

/** Follow a native button's label, disabled state, pressed state and visibility. */
function useButtonState(ref: React.RefObject<HTMLElement | null>, initial: string) {
  const [state, setState] = useState<ButtonState>({ label: initial, disabled: false, on: false, hidden: false })
  useEffect(() => {
    const el = ref.current!
    const sync = () => setState(readButton(el))
    sync()
    const seen = new MutationObserver(sync)
    seen.observe(el, { attributes: true, childList: true, characterData: true, subtree: true })
    return () => seen.disconnect()
  }, [ref])
  return state
}

interface BridgeButtonProps {
  id: string
  children: string
  /** The page's main action: filled with the accent color. */
  primary?: boolean
  size?: 'sm' | 'md'
  title?: string
  /** Set when the script uses aria-pressed, so the native button starts with it. */
  pressed?: boolean
}

/** A glass button for a native button the script drives. It is filled while the script marks it on. */
export function BridgeButton({ id, children, primary = false, size = 'sm', title, pressed }: BridgeButtonProps) {
  const native = useRef<HTMLButtonElement>(null)
  const s = useButtonState(native, children)
  const filled = primary || s.on
  return (
    <>
      <button ref={native} id={id} type="button" style={OUT_OF_SIGHT} aria-pressed={pressed}>{children}</button>
      {!s.hidden && (
        <GlassButton
          size={size} title={title} disabled={s.disabled} aria-pressed={pressed === undefined ? undefined : s.on}
          material={filled ? 'tinted' : 'clear'} className={filled ? 'bg-accent text-on-accent' : ''}
          onClick={() => native.current?.click()}
        >
          {s.label}
        </GlassButton>
      )}
    </>
  )
}

/** A glass button that opens a native file picker the script listens to. */
export function BridgeFileButton({ children, input }: { children: string; input: ReactNode }) {
  const holder = useRef<HTMLSpanElement>(null)
  const [disabled, setDisabled] = useState(false)
  useEffect(() => {
    const el = holder.current!.querySelector('input')!
    const seen = new MutationObserver(() => setDisabled(el.disabled))
    seen.observe(el, { attributes: true })
    return () => seen.disconnect()
  }, [])
  return (
    <>
      <span ref={holder} style={OUT_OF_SIGHT}>{input}</span>
      <GlassButton size="md" material="tinted" className="bg-accent text-on-accent" disabled={disabled} onClick={() => holder.current?.querySelector('input')?.click()}>
        {children}
      </GlassButton>
    </>
  )
}

/** Glass tabs for a set of native buttons of which the script marks one aria-pressed. */
export function BridgeTabs({ label, options }: { label: string; options: { id: string; label: string }[] }) {
  const holder = useRef<HTMLSpanElement>(null)
  const [value, setValue] = useState<string | null>(options[0].id)
  useEffect(() => {
    const el = holder.current!
    const sync = () => setValue(el.querySelector('[aria-pressed="true"]')?.id ?? null)
    sync()
    const seen = new MutationObserver(sync)
    seen.observe(el, { attributes: true, subtree: true })
    return () => seen.disconnect()
  }, [])
  return (
    <>
      <span ref={holder} style={OUT_OF_SIGHT}>
        {options.map((o, i) => <button key={o.id} id={o.id} type="button" aria-pressed={i === 0}>{o.label}</button>)}
      </span>
      <GlassTabs
        aria-label={label} value={value} options={options.map((o) => ({ value: o.id, label: o.label }))}
        onValueChange={(id: string) => document.getElementById(id)?.click()}
      />
    </>
  )
}

// A script that writes `input.value = x` changes a property, which nothing announces.
// So the property is replaced on this one element with a version that also tells us.
function announce<K extends 'value' | 'checked'>(el: HTMLInputElement, key: K, tell: () => void) {
  const original = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, key)!
  Object.defineProperty(el, key, {
    configurable: true,
    get() { return original.get!.call(el) },
    set(next) { original.set!.call(el, next); tell() },
  })
  return original
}

const fire = (el: HTMLElement) => {
  el.dispatchEvent(new Event('input', { bubbles: true }))
  el.dispatchEvent(new Event('change', { bubbles: true }))
}

interface BridgeRangeProps { id: string; min: number; max: number; step?: number; value?: number; label?: string; className?: string }

/** A glass slider for a native range input the script reads and sets. */
export function BridgeRange({ id, min, max, step = 1, value, label, className = 'w-[200px]' }: BridgeRangeProps) {
  const native = useRef<HTMLInputElement>(null)
  const set = useRef<(v: string) => void>(() => {})
  const blue = useBlue()
  const [s, setS] = useState({ value: value ?? (min + max) / 2, min, max, step })

  useEffect(() => {
    const el = native.current!
    const sync = () => setS({ value: el.valueAsNumber, min: Number(el.min), max: Number(el.max), step: Number(el.step) || 1 })
    const original = announce(el, 'value', sync)
    set.current = (v) => original.set!.call(el, v)
    sync()
    const seen = new MutationObserver(sync)
    seen.observe(el, { attributes: true, attributeFilter: ['min', 'max', 'step'] })
    el.addEventListener('input', sync)
    return () => { seen.disconnect(); el.removeEventListener('input', sync) }
  }, [])

  return (
    <>
      <input ref={native} type="range" id={id} min={min} max={max} step={step} defaultValue={value} aria-label={label} style={OUT_OF_SIGHT} />
      <span className={`inline-block align-middle ${className}`}>
        <RangeSlider
          min={s.min} max={s.max} step={s.step} value={s.value} size="sm" color={blue} theme="dark"
          label="" startIcon="none" endIcon="none" showValue={false}
          onChange={(v) => { if (v === native.current!.valueAsNumber) return; set.current(String(v)); fire(native.current!) }}
        />
      </span>
    </>
  )
}

/** A glass switch for a native checkbox the script reads. */
export function BridgeSwitch({ id }: { id: string }) {
  const native = useRef<HTMLInputElement>(null)
  const set = useRef<(v: boolean) => void>(() => {})
  const blue = useBlue()
  const [on, setOn] = useState(false)

  useEffect(() => {
    const el = native.current!
    const sync = () => setOn(el.checked)
    const original = announce(el, 'checked', sync)
    set.current = (v) => original.set!.call(el, v)
    sync()
    el.addEventListener('change', sync)   // a click on the surrounding label toggles the checkbox directly
    return () => el.removeEventListener('change', sync)
  }, [])

  return (
    <>
      <input ref={native} type="checkbox" id={id} style={OUT_OF_SIGHT} />
      <Switch
        label="" checked={on} size="sm" color={blue} theme="dark"
        onChange={(v) => { if (v === native.current!.checked) return; set.current(v); fire(native.current!) }}
      />
    </>
  )
}
