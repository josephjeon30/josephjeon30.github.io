// Page text lives in JSON files in the repository (content/*.json, projects/projects.json),
// not in the components. Pages are built with the text as it was at build time, then
// fetch the current files when they load, so an edit shows up without a rebuild.
//
// Edit mode makes every <T> on the page editable in place. Saving reads the latest
// files from GitHub, applies the changed strings, and commits them.

import { createContext, createElement, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'

import { commitFiles, readFile } from './github'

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

  const discard = useCallback(() => { setEdits({}); setEditing(false) }, [])

  const save = useCallback(async (token: string) => {
    const paths = Object.keys(edits)
    if (!paths.length) return
    const updated: Docs = {}
    for (const path of paths) {
      const fresh = JSON.parse(await readFile(token, path))   // never overwrite with a stale copy
      for (const [key, value] of Object.entries(edits[path])) setAt(fresh, key, value)
      updated[path] = fresh
    }
    await commitFiles(
      token,
      paths.map((path) => ({ path, content: JSON.stringify(updated[path], null, 2) + '\n' })),
      `Edit text on ${location.pathname}`,
    )
    setDocs((d) => ({ ...d, ...updated }))
    setEdits({})
    setEditing(false)
  }, [edits])

  const changes = useMemo(() => Object.values(edits).reduce((n, e) => n + Object.keys(e).length, 0), [edits])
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
  if (!editing) return createElement(as, { className }, value)
  return createElement(as, {
    className,
    contentEditable: 'plaintext-only',
    suppressContentEditableWarning: true,
    spellCheck: true,
    'data-edit-key': `${doc}#${k}`,
    onBlur: (e: React.FocusEvent<HTMLElement>) => edit(doc, k, e.currentTarget.textContent ?? ''),
    // Editable text inside a link must not follow the link when clicked.
    onClick: (e: React.MouseEvent) => e.preventDefault(),
  }, value)
}
