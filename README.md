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
| 1 | synth | **Make it sound.** `tone` is installed and nothing calls it yet: the modules are inert and the patching is state, not a graph. This is where the connections become real `connect()` calls and the MIDI events stop being logged and start playing |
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

**There is no on-screen piano.** A `Keyboard listener` module does the listening: it
binds the computer keyboard while it is on the canvas, emits `note-on` / `note-off`, and
lists the notes currently held, lowest first.

- `computer-keyboard/` holds the mapping, 20 keys, `C3` to `G4`. Each entry carries the
  AZERTY character the key prints *and* the physical `event.code` that character sits
  at, so the mapping keeps its shape under another layout. White keys are the home row
  `Q`..`` ` ``, accidentals the row above — `Z E T Y U O P $`. `W` shifts an octave
  down, `X` up, clamped to the shifts that keep every note inside MIDI 0-127, which
  works out to -4..+5.
- `midi/` holds the event type, the note-number-to-name conversion (scientific pitch
  notation, MIDI 60 being C4) and the logging that stands in for a transport.

A held key keeps the note it was pressed with, so shifting octave mid-press cannot leave
a `note-on` without its `note-off`; losing window focus, or deleting the module, releases
everything held, for the same reason.

**Each listener module binds the keyboard itself**, so two of them both answer the same
key — which is the modular reading, two devices listening to one input, rather than a
bug.

### Two kinds of cable

Tone carries **signals** through `connect()` and **note events** through method calls —
`triggerAttack` / `triggerRelease`. They are not the same substance, and there is no
`connect()` for the second. So a keyboard listener's `out` is an event wire, not an
audio one, and the patchboard will have to tell them apart. Nothing does yet: the
`[WIP]` on `canConnect` carries it.

In hardware the distinction does not exist — a keyboard emits CV and Gate as real
voltages, and the cable to a VCO's 1V/oct input is a genuine patch. The purist route
here is possible too: a `Tone.Signal` of frequency into `oscillator.frequency` plus a
gate into a gain. It buys fidelity and costs polyphony.

## The rack

The canvas below the keyboard is a **patchboard**: modules carry real coordinates, are
created where you click and deleted from their own header.

- **Hovering the background gives `cursor: cell`.** Clicking it opens a plain `<select>`
  at that exact point, listing the module kinds; choosing one drops a new module there.
  Only a press on the canvas itself opens it — a press that landed on a module bubbles
  up here too and is ignored.
- **A module is 200x200, fixed.** The responsive column grid is gone: a block that can
  be dragged anywhere has no use for a slot, and the two readings were fighting.
- **Each module's header carries an `x` button** right of its name, unstyled — no
  border, no background, inheriting the family and size — that removes it.

`components/SynthModule/` is the block every module is drawn in: 1px black border, three
bands divided by rules that run edge to edge.

```
+------------------------------+
| O out          Block name  x |
+------------------------------+
|                              |
|           controls           |
|                              |
+------------------------------+
| O in                         |
+------------------------------+
```

**Both bands are drag handles.** Hovering either gives `cursor: grab`, `grabbing` while
held, and dragging moves the block anywhere on the canvas. The controls band between
them is not a handle, so a slider is still a slider. A dragged block paints above its
neighbours.

**The ports are not handles.** `out` and `in` — circle and name together — swallow the
press that would otherwise start a drag, and carry `cursor: pointer`, because clicking a
port is what will make a connection. That behavior is not built; what is built is the
band not stealing the click. The `x` button swallows its press the same way.

Both ports are drawn on every block, as the layout asks. A source has no input and the
master has no output, so which ports a block owns becomes a prop the day that matters;
parked as a `[WIP]` on the component.

### Patching

**Clicking a module's `out` port pulls a cable.** It is drawn blue with a slight glow,
from that port to the pointer, and follows it until the gesture ends. While it is out,
every `in` port on the canvas says whether it will accept the cable: an available one
fills its jack blue, a refusing one shows `cursor: not-allowed`. Clicking an available
one fixes the connection; clicking the background, or pressing Escape, drops it.

**Two refusals today** — a module cannot feed itself, and the same pair cannot be
patched twice. A longer cycle, A into B into A, is still allowed, and Web Audio drops a
feedback loop holding no delay, so that one needs deciding; parked as a `[WIP]` on
`canConnect`. Deleting a module takes its cables with it.

A settled cable drops to `opacity: 0.2`; the one being pulled stays at full strength,
since that is the one being looked at. **Hovering a settled cable brings it back to
full, with `cursor: pointer`, and clicking it cuts the connection.**

Cables are an SVG overlay above the blocks, inert by default so they never intercept a
press — a settled one opts back in with `pointer-events: stroke`. Two pixels of stroke
is not a target anyone can hit, so each settled cable is two lines: a transparent 14px
one carrying the hit area, and the visible one over it. Their endpoints are computed, not measured: `SynthModule` declares
its geometry once — size, border, band height, band padding, jack size — hands it to its
own stylesheet as custom properties, and exports `moduleOutPortPosition` /
`moduleInPortPosition` from the same constants. The drawing and the layout cannot
disagree.

### What the blocks hold

`SynthModule` owns the chrome — position, size, drag, ports, title, deletion. Each kind
contributes only its **controls**, which is why they are `OscillatorControls` and
`ChannelControls` rather than whole modules, and why `synth/`'s `SYNTH_MODULE_KINDS` and
`SYNTH_MODULE_TITLES` drive both the placer's options and what gets rendered.

Sources feed a **`Channel`**, which would feed a `Mixer`, which would feed **`Master`**,
which reaches the speakers. Only the first is drawn: roadmap rows 3 and 4 hold the two
blocks deliberately skipped, since one channel has nothing to mix and the master is
assumed open at +0 dB.

- `KeyboardListenerControls` lists the held notes, one per line, and is the only source
  of note events on the canvas.
- `OscillatorControls` is a native `<select>` over Tone's four basic oscillator types.
  `synth/`'s `BasicOscillatorType` is `Extract`ed from Tone's own `ToneOscillatorType`,
  so dropping a shape on its side breaks the build here rather than drifting quietly.
- `ChannelControls` carries the three a channel owes: a volume slider in **decibels**
  (-60 to +6, unity at 0, because Tone's units are musical and `Volume`/`Destination`
  both take dB), a `mute` checkbox, and a meter. The reading carries a `+` only above
  unity, and its label is fixed at `6ch` so the slider never resizes mid-drag.

**The meter reads silence**, and will until something upstream produces a signal. What
drives it then is a `Tone.Meter` fed by the channel's own gain and polled on
`requestAnimationFrame` — Web Audio analysis is pull-based, so there is no event to
subscribe to. Parked as a `[WIP]` on the component.

The canvas opens with a keyboard listener, an oscillator and a channel already placed,
which is a convenience rather than a decision — `INITIAL_MODULES` in `App` is one line
to empty.
