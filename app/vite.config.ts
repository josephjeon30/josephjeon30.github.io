// The site is a set of separate pages, each with its own index.html here in app/.
// `npm run build` writes the built pages into the repository root, which is what
// GitHub Pages serves. Pages that have not been moved to React yet live in the
// root as plain HTML and are left untouched.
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
      },
    },
  },
})
