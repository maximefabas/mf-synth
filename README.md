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
| 1 | synth | **Make it sound.** `tone` is not a dependency yet and every module is inert. This is where the real Tone.js graph gets built, and where the MIDI events stop being logged and start playing |
| 2 | modules | **Go up the chain** — oscillator, envelope, filter, LFO — built from Tone's *components* tier rather than `Tone.Synth`, so the modular metaphor is literal. Each designed when it is wanted, not ahead of it |
| 3 | mixer | **The `Mixer` block that should sit between the channels and `Master`.** Ignored while there is a single channel, and a gap to fill the moment there is a second |
| 4 | master | **The `Master` block, the last brick before the speakers.** Ignored for now and treated as always unmuted at +0 dB, so `Channel` talks straight to the destination |
| 5 | transport | **Replace the console with a network transport**, once `mf-cli` has a sequencer to send from. `midi/`'s `logMidiNoteEvent` is the single seam: the event shape is already the message |
| 6 | polyphony | Voice allocation. One chain is one voice, as in hardware, and `Tone.PolySynth` only wraps *instruments* — not a graph assembled by hand. Separate question from several instruments at once, which is also not asked yet |

## No Tone.js shorthands

**Tone objects are written out in full.** Its constructors accept both a positional
shorthand and an options object; only the second is used here, so what a value sets is
named at the call site:

```ts
new Tone.Oscillator({ frequency: 440, type: 'sine' })   // and never (440, 'sine')
new Tone.Filter({ frequency: 1000, type: 'lowpass', Q: 1 })
```

Same for routing: `connect(Tone.getDestination())` rather than `toDestination()`, and
successive `connect()` calls rather than `chain()`.

## The keyboard

A computer key maps to an absolute MIDI note number, and pressing it emits `note-on` /
`note-off`.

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

## The rack

`components/SynthModule/` is the one block every module is drawn in: 1px black border,
200px tall, `display: inline-flex` so modules accumulate left to right and wrap to the
next row. Three bands, divided by rules that run edge to edge:

```
+------------------------------+
| O out            Block name  |
+------------------------------+
|                              |
|           controls           |
|                              |
+------------------------------+
| O in                         |
+------------------------------+
```

**Both bands are drag handles.** Hovering either gives `cursor: grab`, `grabbing` while
held, and dragging moves the block anywhere on the page. The controls band between them
is not a handle, so a slider is still a slider.

**The ports are not.** `out` and `in` — circle and name together — swallow the press
that would otherwise start a drag, and carry `cursor: pointer`, because clicking a port
is what will make a connection. That behavior is not built; what is built is the band
not stealing the click.

Movement is a `transform: translate()` off the block's flow position, not absolute
positioning — which keeps the responsive column grid below intact, at the cost of a
dragged block leaving its slot empty behind it. That holds until blocks get real
coordinates, which is the same conversation as how they connect.

Both ports are drawn on every block, as the layout asks. A source has no input and the
master has no output, so which ports a block owns becomes a prop the day that matters;
parked as a `[WIP]` on the component.

**Width is a whole number of columns, and the breakpoints move the column count** — 5
columns above 1024px (the 20vw unit), 3 above 768px, 2 above 580px, 1 below. The unit is
derived as `100vw / count` rather than restated per breakpoint, and the span is clamped
to the count, so a module asking for more columns than the viewport has narrows instead
of overflowing. A module declares its span with the `columnSpan` prop; both current ones
take the default, 1.

The 20px that used to sit under a module's label is gone — the header band and its rule
do that work now.

### The chain, as it stands

Sources feed a **`Channel`**, which would feed a `Mixer`, which would feed **`Master`**,
which reaches the speakers. Only `Channel` is drawn: rows 3 and 4 above hold the two
blocks deliberately skipped, since one channel has nothing to mix and the master is
assumed open at +0 dB.

`components/ChannelModule/` carries the three controls that channel owes: a volume
slider in **decibels** (-60 to +6, unity at 0, because Tone's units are musical and
`Volume`/`Destination` both take dB), a `mute` checkbox, and a meter for what passes
through it. The reading carries a `+` only above unity, where the channel genuinely adds
gain, and its label is fixed at `6ch` — the longest value it can hold — so the slider
beside it never resizes under the pointer mid-drag.

**The meter reads silence**, and will until something upstream produces a signal. What
drives it then is a `Tone.Meter` fed by the channel's own gain and polled on
`requestAnimationFrame` — Web Audio analysis is pull-based, so there is no event to
subscribe to. That is parked as a `[WIP]` on the component.

`Oscillator` is still a native `<select>` over Tone's four basic oscillator types, six
lines of JSX in `App` — `synth/`'s `BASIC_OSCILLATOR_TYPES` restates Tone's
`BasicOscillatorType` until `tone` is actually a dependency. It becomes a component the
day it holds state.

One caveat left standing: the columns are `vw`-based as specified, so a viewport short
enough to raise a vertical scrollbar would overflow horizontally by its width. The page
is 440px tall, so that needs a very short window.
