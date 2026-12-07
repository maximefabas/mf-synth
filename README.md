# test-synth

A Preact app, on the same template as [`mf-ui`](../mf-ui) and
[`dlbbm`](../dlbbm/dlbbm.github.io): esbuild bundles `src/` into `dist/`, and
`http-server` serves it.

**This is where `mf-tools/music`' concepts get played.** The library is the descriptive
layer and stays relative — no `Note`, no `Pitch`, no absolute `C..B` naming, by an
explicit decision recorded in its own
[`PLAN.md`](../mf-tools/src/agnostic/music/PLAN.md). What that plan defers is « a
minimal single reference-pitch anchor […] once something actually plays », and that
anchor lives here: `computer-keyboard/`'s `LOWEST_MIDI_NOTE_NUMBER`.

The eventual sequencer is a `mf-cli` command sending MIDI over the network, so the
computer itself is the sequencer and needs no DAW. `test-synth` is the **destination**
in that arrangement — the Tone.js end — and for now it simulates one: it produces the
MIDI events a transport would carry, and logs them where that transport will go.

One instrument at a time. Several simultaneous instruments are not a question being
asked yet.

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
until it has rebuilt.

`@design-edito/tools` is declared directly and installed from the registry, not reached
through `mf-tools`: `scripts/build-src` imports its `styles` log registry on its own
account. A transitive copy happens to be hoisted beside it, and depending on that instead
would break the moment the link does.

## How it is put together

- `src/index.html` is the shell, copied into `dist/` by the build; `src/index.tsx`
  renders `App` into its `#root`.
- `src/App/` wires the computer keyboard to the on-screen one; `src/components/` holds
  the components, a directory each with `index.tsx` and a `styles.css` beside it.
- `src/styles.css` is one rule on `body`: no margin, so the keyboard reaches the edges,
  and `monospace` as the base family. There is no token bank and no theme here — the CSS
  is what makes a piano a piano and nothing more.
- `scripts/` holds the build, typechecked by `scripts/tsconfig.json` and emitted beside
  its source as `.js` — which is why `scripts/**/*.js` is ignored.
- Components come from `@mxfb/tools`, written against React and run under Preact through
  the four aliases that `scripts/build-src` and `src/tsconfig.json` both declare.

# Roadmap

| | scope | what to do |
| --- | --- | --- |
| 1 | synth | **The browser synth**, and the step that needs designing rather than building: a chain of modules — oscillator, LFO, filter, volume — fed by the MIDI events the keyboard already emits. Tone.js is not a dependency yet, and nothing sounds |
| 2 | transport | **Replace the console with a network transport**, once `mf-cli` has a sequencer to send from. `midi/`'s `logMidiNoteEvent` is the single seam: the event shape is already the message |
| 3 | instruments | Several instruments at once — deliberately not a question yet |

## What step 1 built

A computer key maps to an absolute MIDI note number, and pressing it emits `note-on` /
`note-off`. That is all it does — nothing sounds.

- `computer-keyboard/` holds the mapping, 20 keys, `C3` to `G4`. Each entry carries the
  AZERTY character the key prints *and* the physical `event.code` that character sits
  at, so the mapping keeps its shape under another layout and the on-screen keyboard has
  something to write on each key. White keys are the home row `Q`..`` ` ``, accidentals
  the row above — `Z E T Y U O P $`. `W` shifts an octave down, `X` up, clamped to the
  shifts that keep every note inside MIDI 0-127, which works out to -4..+5.
- `midi/` holds the event type, the note-number-to-name conversion (scientific pitch
  notation, MIDI 60 being C4) and the logging that stands in for a transport.
- `components/PianoKeyboard/` draws the 20 keys across the full width, 200px tall, each
  carrying its AZERTY character and, in bold, the note it currently plays — which is how
  the octave shift is read. It marks whichever keys are held and emits the same events on
  click and release.

A held key keeps the note it was pressed with, so shifting octave mid-press cannot leave
a `note-on` without its `note-off`; losing window focus releases everything held, for
the same reason.
