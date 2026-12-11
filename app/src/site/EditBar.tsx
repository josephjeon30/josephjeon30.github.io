// The edit-mode controls, fixed to the bottom corner. Only shown in a browser that
// holds the site's saved token (the owner's), or when the address ends in ?edit.

import { useState } from 'react'

import { GlassButton } from '@/components/liquid-glass'

import { useContent } from './content'
import { hasSavedToken, unlock, unlockedToken } from './github'

export function EditBar() {
  const { editing, setEditing, changes, discard, save } = useContent()
  const [password, setPassword] = useState('')
  const [needsPassword, setNeedsPassword] = useState(false)
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState('')

  const allowed = typeof window !== 'undefined' && (hasSavedToken() || new URLSearchParams(location.search).has('edit'))
  if (!allowed) return null

  async function onSave() {
    setNote('')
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
      await save(token)
      setPassword(''); setNeedsPassword(false)
      setNote('Saved. The live site updates in about a minute.')
    } catch (err) {
      setNote(`Not saved: ${(err as Error).message}`)
    } finally { setBusy(false) }
  }

  return (
    <div data-edit-ui="" className="fixed right-4 bottom-4 z-50 flex max-w-[calc(100vw-2rem)] flex-wrap items-center justify-end gap-2 text-sm">
      {note && <span role="status" className="rounded bg-well px-3 py-1.5 text-muted">{note}</span>}
      {!editing && (
        <GlassButton material="tinted" className="bg-accent text-on-accent" onClick={() => { setNote(''); setEditing(true) }}>
          Edit text
        </GlassButton>
      )}
      {editing && (
        <>
          <span className="rounded bg-well px-3 py-1.5 text-muted">
            {changes === 0 ? 'Click any text to change it' : `${changes} change${changes === 1 ? '' : 's'}`}
          </span>
          {needsPassword && (
            <input
              type="password" autoFocus value={password} placeholder="Editor password" aria-label="Editor password"
              onChange={(e) => setPassword(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') onSave() }}
              className="h-10 w-44 rounded border border-rule bg-well px-3 text-ink"
            />
          )}
          <GlassButton onClick={discard} disabled={busy}>Cancel</GlassButton>
          <GlassButton material="tinted" className="bg-accent text-on-accent" onClick={onSave} disabled={busy || changes === 0}>
            {busy ? 'Saving…' : needsPassword ? 'Unlock and save' : 'Save'}
          </GlassButton>
        </>
      )}
    </div>
  )
}
