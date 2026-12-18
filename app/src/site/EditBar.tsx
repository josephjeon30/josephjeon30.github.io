// The edit-mode controls, fixed to the bottom corner. Only shown in a browser that
// holds the site's saved token (the owner's), or when the address ends in ?edit.

import { useEffect, useState, useSyncExternalStore } from 'react'

import { GlassButton } from '@/components/liquid-glass'

import { useContent } from './content'
import { hasSavedToken, unlock, unlockedToken } from './github'

/** Something a page lets the owner save to the repository, such as the chord notebook. */
export interface PageAction { label: string; run: (token: string) => Promise<string> }

let pageAction: PageAction | null = null
const listeners = new Set<() => void>()

/** Put a page's own save button beside "Edit text". It is shown to the owner only, and `run` gets the unlocked token. */
export function usePageAction(label: string, run: (token: string) => Promise<string>) {
  useEffect(() => {
    pageAction = { label, run }
    listeners.forEach((l) => l())
    return () => { pageAction = null; listeners.forEach((l) => l()) }
  }, [label, run])
}

export function EditBar() {
  const action = useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l) }, () => pageAction, () => null)
  const [pending, setPending] = useState<'text' | 'page'>('text')
  const { editing, setEditing, changes, discard, save } = useContent()
  const [password, setPassword] = useState('')
  const [needsPassword, setNeedsPassword] = useState(false)
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState('')

  const allowed = typeof window !== 'undefined' && (hasSavedToken() || new URLSearchParams(location.search).has('edit'))
  if (!allowed) return null

  /** Save the edited text ('text') or run the page's own save ('page'), asking for the password first if the token is locked. */
  async function onSave(what: 'text' | 'page' = pending) {
    setNote(''); setPending(what)
    let token = unlockedToken()
    if (!token) {
      if (!hasSavedToken()) { setNote('No saved token in this browser. Set one up at /write/ first.'); return }
      if (!password) { setNeedsPassword(true); return }
      try { token = await unlock(password) } catch (err) {
        setNote((err as Error).name === 'OperationError' ? 'Wrong password.' : (err as Error).message)
        return
      }
    }
    setBusy(true)
    try {
      const done = what === 'page' && action ? await action.run(token) : (await save(token), 'Saved. The live site updates in about a minute.')
      setPassword(''); setNeedsPassword(false)
      setNote(done)
    } catch (err) {
      setNote(`Not saved: ${(err as Error).message}`)
    } finally { setBusy(false) }
  }

  const passwordBox = needsPassword && (
    <input
      type="password" autoFocus value={password} placeholder="Editor password" aria-label="Editor password"
      onChange={(e) => setPassword(e.target.value)}
      onKeyDown={(e) => { if (e.key === 'Enter') void onSave() }}
      className="h-10 w-44 rounded border border-rule bg-well px-3 text-ink"
    />
  )

  return (
    <div data-edit-ui="" className="fixed right-4 bottom-4 z-50 flex max-w-[calc(100vw-2rem)] flex-wrap items-center justify-end gap-2 text-sm">
      {note && <span role="status" className="rounded bg-well px-3 py-1.5 text-muted">{note}</span>}
      {!editing && action && (
        <>
          {pending === 'page' && passwordBox}
          <GlassButton onClick={() => void onSave('page')} disabled={busy}>
            {busy ? 'Saving…' : needsPassword && pending === 'page' ? 'Unlock and save' : action.label}
          </GlassButton>
        </>
      )}
      {!editing && (
        <GlassButton material="tinted" className="bg-accent text-on-accent" onClick={() => { setNote(''); setNeedsPassword(false); setPending('text'); setEditing(true) }}>
          Edit text
        </GlassButton>
      )}
      {editing && (
        <>
          <span className="rounded bg-well px-3 py-1.5 text-muted">
            {changes === 0 ? 'Click any text to change it' : `${changes} change${changes === 1 ? '' : 's'}`}
          </span>
          {passwordBox}
          <GlassButton onClick={discard} disabled={busy}>Cancel</GlassButton>
          <GlassButton material="tinted" className="bg-accent text-on-accent" onClick={() => void onSave('text')} disabled={busy || changes === 0}>
            {busy ? 'Saving…' : needsPassword ? 'Unlock and save' : 'Save'}
          </GlassButton>
        </>
      )}
    </div>
  )
}
