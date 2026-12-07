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

## The link to `mf-tools`

`@mxfb/tools` is consumed from a local symlink during development
(`node_modules/@mxfb/tools` -> `../mf-tools/lib`), same as `mf-ui` and `dlbbm` do —
`test-synth` is expected to sit as a sibling of `mf-tools` on disk. The package is still
declared as a registry dependency, so **`npm install` overwrites the link with the
published version** and it has to be remade:

```
rm -rf node_modules/@mxfb/tools
ln -s ../../../mf-tools/lib node_modules/@mxfb/tools
```

Linking orphans the transitive dependencies npm installed for the published package, and
npm marks them `extraneous` in the lockfile on its next run, then repairs the tree by
reinstalling `@mxfb/tools` — which silently undoes the link. So the lockfile is committed
**after** npm has pruned those orphans, with no `extraneous` entry left in it; a lockfile
carrying any is a tree npm has not finished settling, and the link will not survive.

That symlink points at **built** output, so a change in `mf-tools` is not visible here
until it has rebuilt. For the stylesheet alone:

```
cd ../mf-tools && npm run build:styles
```

which runs in well under a second. A *new* stylesheet needs one full `mf-tools` build,
since the `exports` map is only regenerated then.

`@design-edito/tools` is declared directly and installed from the registry, not reached
through `mf-tools`: this app imports it on its own account — the token bank in
`src/styles/index.css`, `clss` in the components, the `styles` log registry in
`scripts/`. A transitive copy happens to be hoisted beside it, and depending on that
instead would break the moment the link does.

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
