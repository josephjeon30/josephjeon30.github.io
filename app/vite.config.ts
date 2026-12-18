// The site is a set of separate pages, each with its own index.html here in app/.
// `npm run build` writes the built pages into the repository root, which is what
// GitHub Pages serves. Files the pages fetch at run time (posts, Python sources,
// the converter's worker) stay in the root and are left untouched.
import { resolve } from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

const here = import.meta.dirname

export default defineConfig({
  root: here,
  base: '/',
  plugins: [react(), tailwindcss()],
  resolve: { alias: { '@': resolve(here, 'src') } },
  server: { fs: { allow: [resolve(here, '..')] } },
  build: {
    outDir: resolve(here, '..'),
    emptyOutDir: false,
    assetsDir: 'assets',
    rollupOptions: {
      input: {
        home: resolve(here, 'index.html'),
        projects: resolve(here, 'projects/index.html'),
        vowels: resolve(here, 'vowels/index.html'),
        bot: resolve(here, 'bot/index.html'),
        features: resolve(here, 'features/index.html'),
        sha256: resolve(here, 'sha256/index.html'),
        thickLens: resolve(here, 'thick-lens/index.html'),
        modular: resolve(here, 'modular/index.html'),
        clt: resolve(here, 'clt/index.html'),
        engine: resolve(here, 'engine/index.html'),
        nki2sfz: resolve(here, 'nki2sfz/index.html'),
        chords: resolve(here, 'chords/index.html'),
        blog: resolve(here, 'blog/index.html'),
        post: resolve(here, 'blog/post.html'),
        write: resolve(here, 'write/index.html'),
        manage: resolve(here, 'write/manage/index.html'),
        pythia: resolve(here, 'pythia/index.html'),
        localize: resolve(here, 'localize/index.html'),
        chordinate: resolve(here, 'chordinate/index.html'),
      },
    },
  },
})
