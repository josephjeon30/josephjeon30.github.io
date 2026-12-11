import { useEffect, useRef } from 'react'

import { init } from '@/lib/pycells.js'

/** A runnable Python cell holding `code`. All cells on a page share their variables. */
export function PyCell({ code }: { code: string }) {
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const pre = document.createElement('pre')
    pre.dataset.executable = 'true'
    pre.dataset.language = 'python'
    pre.textContent = code
    box.current!.replaceChildren(pre)
    init(box.current)
  }, [code])
  return <div ref={box} />
}
