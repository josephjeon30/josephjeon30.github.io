// A small notebook: three Python cells that run in the browser.

import { T } from '@/site/content'
import { Layout, mount } from '@/site/Layout'
import { PyCell } from '@/site/PyCell'

import '@/legacy.css'

import content from '../../../content/demo.json'

const DOC = 'content/demo.json'

const CELLS = [
  `import sys
print("Running Python", sys.version.split()[0])`,
  `import numpy as np
import matplotlib.pyplot as plt

x = np.linspace(0, 4 * np.pi, 400)
plt.plot(x, np.sin(x) * np.exp(-x / 8))
plt.title("Damped sine")
plt.show()`,
  `# x was defined in the cell above — the last expression is displayed
f"x has {len(x)} points, max {x.max():.2f}"`,
]

function Demo() {
  return (
    <Layout links={[{ href: '/', label: 'Home' }]} footer={<a href="/">← Back home</a>}>
      <div className="legacy">
        <header className="hero">
          <T doc={DOC} k="title" as="h1" />
          <T doc={DOC} k="intro" as="p" />
        </header>
        <section>
          <button className="run-btn" id="py-run-all">Run all</button>
          <span id="py-status" />
        </section>
        {CELLS.map((code, i) => (
          <section key={i}>
            <T doc={DOC} k={`cells.${i}.heading`} as="h2" />
            <PyCell code={code} />
          </section>
        ))}
      </div>
    </Layout>
  )
}

mount(<Demo />, { [DOC]: content })
