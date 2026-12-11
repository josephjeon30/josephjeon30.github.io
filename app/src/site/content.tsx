// Page text lives in JSON files in the repository (content/*.json, projects/projects.json),
// not in the components. Pages are built with the text as it was at build time, then
// fetch the current files when they load, so an edit shows up without a rebuild.
//
// Edit mode makes every <T> on the page editable in place, and any other text too
// (see freeEdit.ts; those edits are kept per page in content/text.json). Saving reads
// the latest files from GitHub, applies the changed strings, and commits them.

import { createContext, createElement, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'

import { setOverrides, startEditing, stopEditing } from './freeEdit'
import { commitFiles, readFile } from './github'

/** Edits to text that is not a <T>: page address -> the page's own text -> replacement. */
export const TEXT = 'content/text.json'
const PAGE = typeof location === 'undefined' ? '/' : location.pathname.replace(/index\.html$/, '')

type Json = any
type Docs = Record<string, Json>
/** doc path -> key path -> new text */
type Edits = Record<string, Record<string, string>>

/** Read `a.b.0.c` out of a JSON value. */
export function getAt(doc: Json, key: string): Json {
  return key.split('.').reduce((v, part) => (v == null ? v : v[part]), doc)
}

/** Write `a.b.0.c` into a JSON value, in place. */
export function setAt(doc: Json, key: string, value: Json): void {
  const parts = key.split('.')
  const last = parts.pop() as string
  const parent = parts.reduce((v, part) => v[part], doc)
  parent[last] = value
}

interface ContentState {
  docs: Docs
  edits: Edits
  editing: boolean
  changes: number
  setEditing: (on: boolean) => void
  edit: (doc: string, key: string, value: string) => void
  discard: () => void
  save: (token: string) => Promise<void>
}

const Ctx = createContext<ContentState | null>(null)

export function useContent(): ContentState {
  const c = useContext(Ctx)
  if (!c) throw new Error('useContent needs a ContentProvider')
  return c
}

export function ContentProvider({ initial, children }: { initial: Docs; children: ReactNode }) {
  const [docs, setDocs] = useState<Docs>(initial)
  const [edits, setEdits] = useState<Edits>({})
  const [editing, setEditing] = useState(false)
  /** Unsaved edits to other text: the page's own text -> replacement. */
  const [textEdits, setTextEdits] = useState<Record<string, string>>({})
  const savedText: Record<string, string> = useMemo(() => docs[TEXT]?.[PAGE] ?? {}, [docs])

  useEffect(() => { setOverrides({ ...savedText, ...textEdits }) }, [savedText, textEdits])

  useEffect(() => {
    if (!editing) return
    startEditing((src, value) => setTextEdits((t) => {
      const next = { ...t }
      if (value === (savedText[src] ?? src)) delete next[src]   // typed back to what is saved
      else next[src] = value
      return next
    }))
    return stopEditing
  }, [editing, savedText])

  // Pick up text edited since this page was built.
  useEffect(() => {
    for (const path of Object.keys(initial)) {
      fetch(`/${path}`, { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
        .then((fresh) => setDocs((d) => ({ ...d, [path]: fresh })))
        .catch(() => { /* offline or missing: keep the built-in text */ })
    }
  }, [initial])

  const edit = useCallback((doc: string, key: string, value: string) => {
    setEdits((all) => {
      const forDoc = { ...all[doc] }
      if (value === getAt(docs[doc], key)) delete forDoc[key]   // typed back to the original
      else forDoc[key] = value
      const next = { ...all, [doc]: forDoc }
      if (!Object.keys(forDoc).length) delete next[doc]
      return next
    })
  }, [docs])

  const discard = useCallback(() => { setEdits({}); setTextEdits({}); setEditing(false) }, [])

  const save = useCallback(async (token: string) => {
    const paths = Object.keys(edits)
    const updated: Docs = {}
    if (Object.keys(textEdits).length) {
      const fresh = JSON.parse(await readFile(token, TEXT))
      const page = { ...fresh[PAGE] }
      for (const [src, value] of Object.entries(textEdits)) {
        if (value === src) delete page[src]
        else page[src] = value
      }
      if (Object.keys(page).length) fresh[PAGE] = page
      else delete fresh[PAGE]
      updated[TEXT] = fresh
    }
    for (const path of paths) {
      const fresh = JSON.parse(await readFile(token, path))   // never overwrite with a stale copy
      for (const [key, value] of Object.entries(edits[path])) setAt(fresh, key, value)
      updated[path] = fresh
    }
    if (!Object.keys(updated).length) return
    await commitFiles(
      token,
      Object.keys(updated).map((path) => ({ path, content: JSON.stringify(updated[path], null, 2) + '\n' })),
      `Edit text on ${location.pathname}`,
    )
    setDocs((d) => ({ ...d, ...updated }))
    setEdits({})
    setTextEdits({})
    setEditing(false)
  }, [edits, textEdits])

  const changes = useMemo(
    () => Object.values(edits).reduce((n, e) => n + Object.keys(e).length, 0) + Object.keys(textEdits).length,
    [edits, textEdits],
  )
  const value = useMemo(
    () => ({ docs, edits, editing, changes, setEditing, edit, discard, save }),
    [docs, edits, editing, changes, edit, discard, save],
  )
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

/** The current text for a key, including an unsaved edit. */
export function useText(doc: string, k: string): string {
  const { docs, edits } = useContent()
  return edits[doc]?.[k] ?? String(getAt(docs[doc], k) ?? '')
}

/** A piece of page text. In edit mode it can be typed into directly. */
export function T({ doc, k, as = 'span', className }: { doc: string; k: string; as?: string; className?: string }) {
  const { editing, edit } = useContent()
  const value = useText(doc, k)
  if (!editing) return createElement(as, { className, 'data-t': '' }, value)
  return createElement(as, {
    className,
    'data-t': '',
    contentEditable: 'plaintext-only',
    suppressContentEditableWarning: true,
    spellCheck: true,
    'data-edit-key': `${doc}#${k}`,
    onBlur: (e: React.FocusEvent<HTMLElement>) => edit(doc, k, e.currentTarget.textContent ?? ''),
    // Editable text inside a link must not follow the link when clicked.
    onClick: (e: React.MouseEvent) => e.preventDefault(),
  }, value)
}
