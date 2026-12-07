# test-synth

A Preact app, on the same template as [`mf-ui`](../mf-ui) and
[`dlbbm`](../dlbbm/dlbbm.github.io): esbuild bundles `src/` into `dist/`, `http-server`
serves it, and the interface rests on `@design-edito/tools`' token bank dressed by
`@mxfb/tools/styles/@mfui`.

**What the project does is not decided yet** — this is the base template and nothing more.

## Running it

```
npm install
npm start
```

Serves `dist/` on `http://localhost:3000`, rebuilding on change.

## How it is put together

- `src/index.html` is the shell, copied into `dist/` by the build; `src/index.tsx`
  renders `App` into its `#root`.
- `src/styles/index.css` loads the bank, `@mfui`'s dress and its light theme, then
  declares the font slots and the reset a site owes itself.
- `src/App/` is the app's own chrome, `.app__*`, with its stylesheet beside it. Each
  component gets a directory of the same shape.
- `scripts/` holds the build, typechecked by `scripts/tsconfig.json` and emitted beside
  its source as `.js` — which is why `scripts/**/*.js` is ignored.
- Components come from `@mxfb/tools`, written against React and run under Preact through
  the four aliases that `scripts/build-src` and `src/tsconfig.json` both declare.

# Roadmap

| | scope | what to do |
| --- | --- | --- |
| 1 | the project | Decide what this app is. Everything else waits on that |
