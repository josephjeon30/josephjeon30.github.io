// The working parts of the Graphics engine page. init() loads Pyodide (Python in the
// browser), copies the engine's Python files (listed in /engine/py/manifest.json) into
// its filesystem, then runs main.py, which builds the shader and drives the canvas.

const PYODIDE_URL = 'https://cdn.jsdelivr.net/pyodide/v314.0.7/full/pyodide.js'

function loadScript(src) {
  return new Promise((resolve, reject) => {
    const s = document.createElement('script')
    s.src = src
    s.onload = resolve
    s.onerror = () => reject(new Error('Failed to load ' + src))
    document.head.appendChild(s)
  })
}

function fetchText(url) {
  return fetch(url, { cache: 'no-cache' }).then((r) => {
    if (!r.ok) throw new Error("Couldn't load " + url + ' (' + r.status + ')')
    return r.text()
  })
}

export function init() {
  const overlay = document.getElementById('overlay')
  const errorEl = document.getElementById('error')

  // Called from here and from host.py when Python raises.
  window.engineError = (text) => {
    errorEl.textContent = text
    errorEl.style.display = 'block'
    overlay.textContent = 'Stopped — see the error below'
    overlay.style.display = 'flex'
  }
  window.engineReady = () => { overlay.style.display = 'none' }

  let py
  loadScript(PYODIDE_URL)
    .then(() => window.loadPyodide())
    .then((p) => {
      py = p
      overlay.textContent = 'Loading numpy…'
      return py.loadPackage('numpy')
    })
    .then(() => {
      overlay.textContent = 'Loading engine…'
      return fetchText('/engine/py/manifest.json')
    })
    .then((manifest) => Promise.all(JSON.parse(manifest).map((name) =>
      fetchText('/engine/py/' + name).then((src) => { py.FS.writeFile(name, src) }))))
    .then(() => py.runPythonAsync('import main'))
    .catch((err) => { window.engineError(String(err.message || err)) })
}
