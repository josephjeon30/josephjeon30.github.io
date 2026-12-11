// Saving to the site's GitHub repository from the browser.
//
// The same scheme as the post editor (app/src/lib/admin.js), so one setup serves both: a
// fine-grained token limited to this repository, encrypted with a password and kept
// in this browser's localStorage. Once unlocked, the token stays in sessionStorage
// until the tab closes.

const OWNER = 'josephjeon30'
const REPO = 'josephjeon30.github.io'
const BRANCH = 'main'
const API = `https://api.github.com/repos/${OWNER}/${REPO}`
const TOKEN_KEY = 'blog-editor-token'
const SESSION_KEY = 'blog-editor-session'

const enc = new TextEncoder()
const dec = new TextDecoder()
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0))

function read(key: string, session = false): string | null {
  try { return (session ? sessionStorage : localStorage).getItem(key) } catch { return null }
}

/** True when this browser has a saved (encrypted) token, i.e. it is the owner's. */
export const hasSavedToken = () => read(TOKEN_KEY) !== null
/** The token, if it has already been unlocked in this tab. */
export const unlockedToken = () => read(SESSION_KEY, true)

/** Decrypt the saved token with the password. Rejects with OperationError when it is wrong. */
export async function unlock(password: string): Promise<string> {
  const blob = read(TOKEN_KEY)
  if (!blob) throw new Error('No saved token in this browser. Set one up at /write/ first.')
  const d = JSON.parse(blob)
  const base = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveKey'])
  const key = await crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: unb64(d.salt), iterations: 310000, hash: 'SHA-256' },
    base, { name: 'AES-GCM', length: 256 }, false, ['decrypt'])
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(d.iv) }, key, unb64(d.ct))
  const token = dec.decode(plain)
  try { sessionStorage.setItem(SESSION_KEY, token) } catch { /* private mode: stay unlocked for this page only */ }
  return token
}

async function gh(token: string, path: string, opts: { method?: string; body?: unknown } = {}) {
  const r = await fetch(API + path, {
    method: opts.method ?? 'GET',
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' },
    body: opts.body ? JSON.stringify(opts.body) : undefined,
    cache: 'no-store',
  })
  if (!r.ok) {
    const j = await r.json().catch(() => ({}))
    throw Object.assign(new Error(j.message || `GitHub API error ${r.status}`), { status: r.status })
  }
  return r.status === 204 ? null : r.json()
}

/** The current text of a file on the branch. */
export async function readFile(token: string, path: string): Promise<string> {
  const f = await gh(token, `/contents/${path}?ref=${BRANCH}`)
  return dec.decode(unb64(f.content.replace(/\n/g, '')))
}

/** Write several files in one commit. Retries if another commit lands on the branch meanwhile. */
export async function commitFiles(token: string, files: { path: string; content: string }[], message: string, attempt = 1): Promise<void> {
  try {
    const ref = await gh(token, `/git/ref/heads/${BRANCH}`)
    const parent = ref.object.sha
    const commit = await gh(token, `/git/commits/${parent}`)
    const tree = await gh(token, '/git/trees', {
      method: 'POST',
      body: { base_tree: commit.tree.sha, tree: files.map((f) => ({ path: f.path, mode: '100644', type: 'blob', content: f.content })) },
    })
    const made = await gh(token, '/git/commits', { method: 'POST', body: { message, tree: tree.sha, parents: [parent] } })
    await gh(token, `/git/refs/heads/${BRANCH}`, { method: 'PATCH', body: { sha: made.sha } })
  } catch (err) {
    if ((err as { status?: number }).status === 422 && attempt < 3) return commitFiles(token, files, message, attempt + 1)
    throw err
  }
}
