# Site source (React pages)

The pages that have been moved to React live here. GitHub Pages serves the
repository root, so the built pages are written there and committed.

    cd app
    npm install      # first time only
    npm run dev      # local preview with live reload
    npm run build    # writes index.html, projects/, vowels/ and assets/ into the repo root

- `src/pages/` one file per page; each has a matching `index.html` entry in this folder.
- `src/site/` the shared layout, the project list, and edit mode.
- `src/components/liquid-glass/` the Liquid Glass UI components, copied unmodified
  (MIT, https://github.com/bilalgursen/liquid-glass). Customize through props and classes only.
- `../content/*.json` and `../projects/projects.json` hold the page text. Pages load
  them when they open, so text edits do not need a rebuild.

To move another page over: add `src/pages/<name>.tsx`, an entry `<name>/index.html`
here, and list it under `input` in `vite.config.ts`.

Pages not listed there (bot, features, sha256, ...) are still plain HTML in the
repository root and are not touched by the build.
