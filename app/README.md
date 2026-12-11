# Site source (React pages)

The pages that have been moved to React live here. GitHub Pages serves the
repository root, so the built pages are written there and committed.

    cd app
    npm install      # first time only
    npm run dev      # local preview with live reload
    npm run build    # writes the built pages and assets/ into the repo root

- `src/pages/` one file per page; each has a matching entry (`<name>/index.html`) in this folder.
- `src/site/` the shared layout, the project list, and edit mode.
- `src/lib/` the working parts that are not React: sound analysis, the Python cells, the
  blog's lock screen, and under `lib/pages/` the scripts of the pages that were moved
  over from plain HTML. Those pages keep their markup in React and let the script
  find elements by id.
- `src/legacy.css` the old site stylesheet, used by the pages moved from plain HTML.
- `src/components/liquid-glass/` the Liquid Glass UI components, copied unmodified
  (MIT, https://github.com/bilalgursen/liquid-glass). Customize through props and classes only.
- `../content/*.json` and `../projects/projects.json` hold the page text. Pages load
  them when they open, so text edits do not need a rebuild.

To add a page: add `src/pages/<name>.tsx`, an entry `<name>/index.html` here, and list
it under `input` in `vite.config.ts`.

Every page is built from here. What stays in the repository root as plain files is
what pages fetch while running: blog posts, the engine's Python and textures, and
the NKI converter's worker and Python.
