// Editing any text on a page, not only the pieces a component marked with <T>.
//
// The unit is a text node. An edit is remembered as "this text, as the page wrote
// it" -> "the text to show instead", per page, in content/text.json. On load every
// text node on the page is checked against that list and swapped, and a watcher
// repeats the check for text a script or React writes later. The same text
// appearing twice on a page therefore changes in both places.
//
// Only the characters of existing text nodes ever change. No element is added,
// removed or moved, so React and the page scripts keep working on the nodes they
// know about.

const source = new WeakMap<Text, string>()   // the text as the page wrote it
const shown = new WeakMap<Text, string>()    // what it was swapped for
let map = new Map<string, string>()
let watcher: MutationObserver | null = null

const SKIP = '[data-t],[data-edit-ui],[data-no-edit],script,style,noscript,textarea,.CodeMirror'
const ZW = '​'   // keeps a text node alive while it is being typed into and is empty

function skipped(n: Text): boolean {
  const p = n.parentElement
  return !p || !!p.closest(SKIP) || !!p.closest('[data-free-edit]')
}

/** The text the page itself put in this node. */
function sourceOf(n: Text): string {
  return shown.get(n) === n.data ? (source.get(n) as string) : n.data
}

function fix(n: Text) {
  if (skipped(n)) return
  const src = sourceOf(n)
  const want = map.get(src) ?? src
  if (want === n.data) return
  source.set(n, src)
  shown.set(n, want)
  n.data = want
}

function fixAll(root: Node) {
  if (root.nodeType === Node.TEXT_NODE) { fix(root as Text); return }
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  const nodes: Text[] = []
  while (walk.nextNode()) nodes.push(walk.currentNode as Text)
  nodes.forEach(fix)
}

/** Set the list of swaps for this page and apply it. */
export function setOverrides(list: Record<string, string>) {
  map = new Map(Object.entries(list).filter(([from, to]) => from !== to))
  fixAll(document.body)
  if (!watcher) {
    watcher = new MutationObserver((records) => {
      if (!map.size) return
      for (const r of records) {
        if (r.type === 'characterData') fix(r.target as Text)
        else r.addedNodes.forEach(fixAll)
      }
    })
    watcher.observe(document.body, { subtree: true, childList: true, characterData: true })
  }
}

// ---- edit mode ----

type OnEdit = (source: string, value: string) => void

interface Active {
  el: Element
  nodes: Map<Text, { src: string; before: string }>
  off: () => void
}

let onEdit: OnEdit | null = null
let active: Active | null = null
let hovered: Element | null = null

const hasLetters = (s: string) => /\p{L}/u.test(s)

/** The text node directly inside `el` that is drawn under the point, if any. */
function textAt(el: Element, x: number, y: number): Text | null {
  if (el.closest(SKIP)) return null
  for (const n of el.childNodes) {
    if (n.nodeType !== Node.TEXT_NODE || !hasLetters((n as Text).data)) continue
    const range = document.createRange()
    range.selectNodeContents(n)
    for (const r of range.getClientRects()) {
      if (x >= r.left - 2 && x <= r.right + 2 && y >= r.top - 2 && y <= r.bottom + 2) return n as Text
    }
  }
  return null
}

function record(n: Text, src: string, value: string) {
  source.set(n, src)
  shown.set(n, value)
  if (n.data !== value) n.data = value
  onEdit?.(src, value)
}

function finish() {
  if (!active) return
  const { el, nodes, off } = active
  active = null
  off()
  el.removeAttribute('contenteditable')
  el.removeAttribute('data-free-edit')
  for (const [n, { src, before }] of nodes) {
    const value = n.data.replaceAll(ZW, '')
    if (n.data !== value) n.data = value
    if (value !== before) record(n, src, value)
  }
}

/** A one-line box laid over a piece of text, for text that cannot be edited where it stands. */
function ask(n: Text) {
  const src = sourceOf(n)
  const range = document.createRange()
  range.selectNodeContents(n)
  const r = range.getBoundingClientRect()
  const box = document.createElement('input')
  box.value = n.data
  box.setAttribute('data-edit-ui', '')
  box.setAttribute('aria-label', 'Edit text')
  const width = Math.min(Math.max(r.width + 32, 180), innerWidth - 16)
  Object.assign(box.style, {
    position: 'fixed', zIndex: '60', boxSizing: 'border-box', width: `${width}px`, height: '32px',
    left: `${Math.max(8, Math.min(r.left + r.width / 2 - width / 2, innerWidth - width - 8))}px`,
    top: `${Math.max(8, r.top + r.height / 2 - 16)}px`,
    padding: '0 10px', font: '14px/1 var(--font-body, system-ui)', textAlign: 'center',
    color: 'var(--color-ink)', background: 'var(--color-well)',
    border: '1px solid var(--color-accent)', borderRadius: '6px', outline: 'none',
  })
  let done = false
  const close = (keep: boolean) => {
    if (done) return
    done = true
    const value = box.value
    box.remove()
    if (keep && value !== n.data) record(n, src, value)
  }
  box.addEventListener('keydown', (e) => {
    e.stopPropagation()
    if (e.key === 'Enter') close(true)
    else if (e.key === 'Escape') close(false)
  })
  box.addEventListener('blur', () => close(true))
  document.body.append(box)
  box.focus()
  box.select()
}

function begin(n: Text, x: number, y: number) {
  finish()
  const el = n.parentElement as Element

  // Text in a drawing or on a button cannot be typed into in place: a small box over it instead.
  if (!(el instanceof HTMLElement) || el.closest('button,[role="button"],[role="radio"],[role="tab"],summary,option')
    || getComputedStyle(el).userSelect === 'none') {
    ask(n)
    return
  }

  const nodes = new Map<Text, { src: string; before: string }>()
  for (const c of el.childNodes) {
    if (c.nodeType === Node.TEXT_NODE) nodes.set(c as Text, { src: sourceOf(c as Text), before: (c as Text).data })
  }

  const place = (node: Text, offset: number) => {
    const sel = getSelection()
    sel?.removeAllRanges()
    const r = document.createRange()
    r.setStart(node, Math.min(offset, node.length))
    r.collapse(true)
    sel?.addRange(r)
  }

  // Every change is made here by hand and stays inside one text node, so typing can
  // never delete a link, a bold run or anything else the page relies on.
  const beforeInput = (e: InputEvent) => {
    const type = e.inputType
    if (type === 'insertCompositionText') return
    e.preventDefault()
    if (!/^(insert(Text|FromPaste|FromDrop|ReplacementText)|delete)/.test(type)) return
    // Browsers do not always say which characters an input covers; then the selection does.
    const given = e.getTargetRanges()[0]
    const sel = getSelection()
    const cur = sel && sel.rangeCount ? sel.getRangeAt(0) : null
    const at = given ?? cur
    if (!at) return
    // A selection made with Select All is given in terms of the element, not its text.
    const point = (c: Node, o: number, end: boolean): [Text, number] | null => {
      if (nodes.has(c as Text)) return [c as Text, o]
      if (c !== el) return null
      const a = el.childNodes[o], b = el.childNodes[o - 1]
      const pick = end ? [b, a] : [a, b]
      for (const n of pick) if (n && nodes.has(n as Text)) return [n as Text, n === a ? 0 : (n as Text).length]
      return null
    }
    const start = point(at.startContainer, at.startOffset, false)
    const stop = point(at.endContainer, at.endOffset, true)
    if (!start || !stop || start[0] !== stop[0]) return
    const node = start[0]
    let from = start[1]
    let to = stop[1]
    if (!given && from === to && type.startsWith('delete')) {
      const d = node.data
      const back = type.endsWith('Backward')
      if (/Line|Block/.test(type)) { if (back) from = 0; else to = d.length }
      else if (type.includes('Word')) {
        if (back) from -= (d.slice(0, from).match(/\S*\s*$/) as RegExpMatchArray)[0].length
        else to += (d.slice(to).match(/^\s*\S*/) as RegExpMatchArray)[0].length
      } else if (back) from = Math.max(0, from - (/[\uDC00-\uDFFF]/.test(d[from - 1] ?? '') ? 2 : 1))
      else to = Math.min(d.length, to + (/[\uD800-\uDBFF]/.test(d[to] ?? '') ? 2 : 1))
    }
    const typed = (e.dataTransfer?.getData('text/plain') ?? e.data ?? '').replace(/[\r\n]+/g, ' ')
    let text = node.data.slice(0, from) + typed + node.data.slice(to)
    let caret = from + typed.length
    const zw = text.indexOf(ZW)
    if (zw >= 0 && text.length > 1) { text = text.replace(ZW, ''); if (zw < caret) caret-- }
    if (text === '') { text = ZW; caret = 1 }
    node.data = text
    place(node, caret)
  }
  const keyDown = (e: KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === 'Escape') { e.preventDefault(); (el as HTMLElement).blur() }
    e.stopPropagation()   // page shortcuts must not fire while typing
  }
  const quiet = (e: Event) => e.stopPropagation()

  el.addEventListener('beforeinput', beforeInput as EventListener)
  el.addEventListener('keydown', keyDown as EventListener)
  el.addEventListener('keyup', quiet)
  el.addEventListener('keypress', quiet)
  el.addEventListener('blur', finish)
  active = {
    el, nodes,
    off: () => {
      el.removeEventListener('beforeinput', beforeInput as EventListener)
      el.removeEventListener('keydown', keyDown as EventListener)
      el.removeEventListener('keyup', quiet)
      el.removeEventListener('keypress', quiet)
      el.removeEventListener('blur', finish)
    },
  }

  el.setAttribute('contenteditable', 'plaintext-only')
  el.setAttribute('data-free-edit', '')
  el.focus()
  const at = document.caretRangeFromPoint?.(x, y)
  if (at && nodes.has(at.startContainer as Text)) place(at.startContainer as Text, at.startOffset)
  else place(n, n.length)
}

function onPointer(e: Event) {
  const m = e as MouseEvent
  const target = m.target as Element | null
  if (!target || !(target instanceof Element)) return
  if (target.closest('[data-edit-ui],[data-t]')) return

  if (active && active.el.contains(target)) {
    // Inside the text being edited: the caret moves, but a button or link must not fire.
    if (e.type === 'click') { e.preventDefault(); e.stopPropagation() }
    else if (e.type !== 'mousedown') e.stopPropagation()
    return
  }

  const node = textAt(target, m.clientX, m.clientY)
  if (!node) return
  // Clicking text edits it and does nothing else: no link, no button press.
  e.stopPropagation()
  if (e.type === 'click') { e.preventDefault(); begin(node, m.clientX, m.clientY) }
}

function onMove(e: MouseEvent) {
  const target = e.target instanceof Element ? e.target : null
  const over = target && !target.closest('[data-edit-ui],[data-t]') && textAt(target, e.clientX, e.clientY) ? target : null
  if (over === hovered) return
  hovered?.removeAttribute('data-edit-hover')
  hovered = over
  hovered?.setAttribute('data-edit-hover', '')
}

const POINTER = ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click'] as const

/** Turn click-to-edit on. `changed` is told the page's own text and its replacement. */
export function startEditing(changed: OnEdit) {
  onEdit = changed
  POINTER.forEach((t) => window.addEventListener(t, onPointer, true))
  window.addEventListener('mousemove', onMove, true)
}

export function stopEditing() {
  finish()
  onEdit = null
  POINTER.forEach((t) => window.removeEventListener(t, onPointer, true))
  window.removeEventListener('mousemove', onMove, true)
  hovered?.removeAttribute('data-edit-hover')
  hovered = null
}
