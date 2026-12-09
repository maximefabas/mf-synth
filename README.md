# mf-synth

A modular synthesizer as a patchboard in the browser: modules are placed on an artboard,
cables are drawn between their jacks, and the graph is Tone.js underneath. A Preact app on
the same template as [`mf-ui`](../mf-ui) and [`dlbbm`](../dlbbm/dlbbm.github.io) — esbuild
bundles `src/` into `dist/`, `http-server` serves it.

**This is where `mf-tools/music`'s concepts get played.** The library is the descriptive
layer and stays relative — no `Note`, no `Pitch`, no absolute `C..B` naming, by an explicit
decision recorded in its own [`PLAN.md`](../mf-tools/src/agnostic/music/PLAN.md). What that
plan defers is « a minimal single reference-pitch anchor […] once something actually
plays », and that anchor lives here: `computer-keyboard/`'s `LOWEST_MIDI_NOTE_NUMBER`.

The eventual sequencer is an `mf-cli` command sending notes over the network, so the
computer itself is the sequencer and needs no DAW. `mf-synth` is the **destination** in
that arrangement, and for now it stands in for the transport by logging what one would
carry. One instrument at a time.

**[`CLAUDE.md`](./CLAUDE.md) holds the laws** — what a jack may do, how a discrete
parameter quantizes, what a gate is, what a cable's colour means, and why a module is a
stack of rows. Read it before touching a drivable parameter; this file says what the
project is and what is left to do.

## Running it

```
npm install
npm start
```

Serves `dist/` on `http://localhost:3000`, rebuilding on change.

### The link to `mf-tools`

`@mxfb/tools` is consumed from a local symlink during development
(`node_modules/@mxfb/tools` -> `../mf-tools/lib`), same as `mf-ui` and `dlbbm` do, so
`mf-synth` is expected to sit as a sibling of `mf-tools` on disk. The package is still
declared as a registry dependency, so **`npm install` overwrites the link** and it has to
be remade:

```
rm -rf node_modules/@mxfb/tools
ln -s ../../../mf-tools/lib node_modules/@mxfb/tools
```

Linking orphans the transitive dependencies npm installed for the published package; npm
marks them `extraneous` on its next run and repairs the tree by reinstalling
`@mxfb/tools`, which silently undoes the link. So the lockfile is committed **after** npm
has pruned those orphans, with no `extraneous` entry left in it.

That symlink points at **built** output, so a change in `mf-tools` is not visible here
until it has rebuilt. `@design-edito/tools` is declared directly and installed from the
registry rather than reached through `mf-tools`, since `scripts/build-src` imports its
`styles` log registry on its own account.

## How it is put together

- `src/index.html` is the shell, copied into `dist/` by the build; `src/index.tsx` renders
  `App` into its `#root`.
- `src/App/` is the artboard: `index.tsx` holds the component, `board.ts` what the board
  opens with and how it is laid out, `connecting.ts` what may be plugged into what,
  `cable-geometry.ts` where a cable is drawn and `modules.tsx` which component a kind is.
- `src/components/` holds the modules, a directory each with an `index.tsx` and a
  `styles.css` beside it only when the module has something of its own to style.
- `src/audio/` is **the only place this becomes sound**. Everywhere else is state: positions,
  port lists, a list of cables. One effect in `App` turns that list into `connect()` calls.
- `src/synth/` holds the module kinds and what a port may carry; `src/control-scale/` the
  conversion every jack and every slider reads; `src/patch/` the save and load.
- `src/gate/` is the gate law and imports nothing. `src/gate-detector/` is **a second bundle
  and not an import**: it runs in an `AudioWorkletGlobalScope`, so `scripts/build-src` gives
  it an entry point of its own landing at `dist/gate-detector.js`, which `audio/` hands to
  `addAudioWorkletModule`.
- `src/styles.css` holds the two colours left of the page's own palette and
  `--control-height`. There is no token bank and no theme here.
- `scripts/` holds the build, typechecked by `scripts/tsconfig.json` and emitted beside its
  source as `.js` — which is why `scripts/**/*.js` is ignored.
- Components from `@mxfb/tools` are written against React and run under Preact through the
  four aliases that `scripts/build-src` and `src/tsconfig.json` both declare.

## The full-scale ceiling

**Simulating the analog circuit is out of scope, decided rather than postponed**: no volt
as a unit, no ±5 V domain, no clipping at every jack. What replaces the rails is a rule —
**±1 is full scale and no module emits more than that**. A float32 graph clips nowhere on
its own, so the ceiling is about what a block is allowed to put on a cable rather than
something the engine enforces.

Three consequences: a `VCA` attenuates and never amplifies, louder than the source being
`Channel` and `Master`'s business; a `Merger` takes a level per input and clips at ±1,
since summing is the one place the ceiling breaks with nothing amplifying; and the
`Clipper` goes above unity *inside* the block, because pushing a signal into the ceiling
is where its harmonics come from. `clipping/` owns the curve both the clipper and every
safety clamp read.

## The rack

The artboard is a patchboard. Right-clicking the background opens a `<select>` of the
kinds at that point and drops one there; a module is **380px wide**, as tall as its rows,
dragged by its bands and deleted from the `x` in its header. The artboard sizes itself
around what it holds, keeping a 40px margin on every side, and it **opens as a four-voice
polyphonic synthesizer** — `Keyboard`, `Poly VCO`, `Poly Envelope`, `Poly VCA`, `Master`,
wired voice by voice, each at a fixed place, with the master at -12 dB and the keyboard at
four voices.

**A module is read downwards**, from what it puts out to what feeds it: out bands under
the header, control rows in the middle, in bands against the bottom edge. An out band
holds one port or several and can carry a reading in its last column; an in band holds
exactly one port and the control that sets its base value, which a cable takes away.

```
+--------------------------------------+
|                                VCO x |
+--------------------------------------+
| O <- output                          |
+--------------------------------------+
|  type        [ sine        v ]       |
|  partials    [--O-----] 0 all        |
+--------------------------------------+
| O -> frequency  [--O-----] 440 Hz    |
+--------------------------------------+
```

**Clicking a port pulls a cable**, from either end, drawn in its own colour and carrying
an arrowhead at the end it arrives by. While one is out, every port that will not take it
stops reacting. Clicking a settled cable cuts it; deleting a module takes its cables with
it.

**Three refusals**: a module cannot feed itself, an in port refuses a kind it does not
accept, and an audio cable cannot close a loop — Web Audio mutes a loop silently and
whole unless something on it delays by a render quantum, and a patch that stops sounding
with no cable looking wrong is worse than a cable that will not land. An in port holds one
cable at a time, but a second arriving **replaces** the first rather than being refused.
An out feeds as many destinations as it likes.

**`save` and `load` write the whole board as JSON** — what is on it, where, how it is
wired, and what each block holds. A module's settings stay where the module keeps them:
`patch/` holds a map of readers rather than values, and loading remounts every module so a
block is handed its settings once, at birth. A file off a disk is checked field by field
and refused whole rather than applied by halves.

**The `on` / `off` switch in the `Master`'s header, and space from anywhere, cut
everything the page plays.** It sets `Tone.getDestination().mute`, so it is one gate across the whole
graph — and it is the page's switch rather than a parameter of the patch: no jack reaches
it and no saved board carries it.

## The keyboard

**There is no on-screen piano.** A `Keyboard` module binds the computer keyboard while it
is on the artboard, allocates held notes across its voices, and puts out `pitch`, `gate`
and `velocity` per voice as three ordinary control voltages — which is what makes polyphony
N copies of a whole chain rather than one box. Its `notes` out is the one thing that is not
a voltage: a whole keyboard's worth of note events, left for the receiver to allocate.

- `computer-keyboard/` holds the mapping, 20 keys, `C3` to `G4`. Each entry carries the
  AZERTY character the key prints *and* the physical `event.code` it sits at, so the mapping
  keeps its shape under another layout. `W` shifts an octave down, `X` up.
- `midi/` holds the event type, the note-number-to-name conversion and the logging that
  stands in for a transport. `temperament/` holds the seven tuning tables and the one
  function that turns a note number into hertz.

**A key typed into a field is not a note.** The listeners sit on `window`, so a keydown
whose target is a text input, a textarea, a select or anything contenteditable is let
through untouched. Only keydown is guarded, never keyup, or a note held while focus moved
would never be released. `isTypingTarget` is what answers, and the sound switch's space
reads it too.

**A held key keeps the note it was pressed with**, so shifting octave mid-press cannot
leave a `note-on` without its `note-off`; losing focus or deleting the module releases
everything held. The listeners bind once and read what moves through a ref — listing the
octave as a dependency would rebind them, and rebinding releases, so dragging the octave
slider would have cut the chord under the fingers.

**A released voice keeps the pitch it was last given**, as a keyboard's CV out does: it is
the gate that says a note has ended. So a `VCO` wired straight to an output drones, and it
is an `Envelope` between the gate and a `VCA` that makes a note end.

## The modules

| | |
| --- | --- |
| **`Keyboard`** | the only source of notes, and the only module with more than one out. Every control is a plain JS value, so every one of its jacks is a sampled one |
| **`LFO`** | the `VCO`'s body over 0.01 to 100 Hz, there to move a cutoff, a pitch or a gain. Both are an `OscillatorModule` with a different frequency scale |
| **`Noise`** | white, pink or brown, its colour on a jack |
| **`VCF`** | a filter: type, slope (-12 to -96 dB/oct), cutoff on the oscillator's own scale so a pitch cable tracks the note, resonance |
| **`Poly VCF`** | an input, a cutoff jack and an out per voice, plus the voices summed. Its rows are the `VCF`'s, from `FilterParameters`; a voice's own cutoff cable replaces the shared one for that voice |
| **`VCO`** | one oscillator. `frequency` is the in a keyboard's pitch lands on; `coarse` and `fine` bend what it decides, in semitones and cents, and have jacks of their own |
| **`Poly VCO`** | one set of controls, several oscillators — every voice the same waveform, only its frequency differing. Both the summed out and a per-voice out. Its controls are the `VCO`'s, from one component, `OscillatorParameters` |
| **`VCA`** | one signal in, the same out, scaled between silence and unity. What an `Envelope` opens and closes |
| **`Poly VCA`** | an input, a gain jack and an out per voice, plus the voices summed. The gain row is the `VCA`'s, from `VcaParameters`; a voice's own gain cable replaces it for that voice |
| **`Envelope`** | the block that ends a note. A gate says when, this says how, and what comes out is full scale |
| **`Poly Envelope`** | a gate in and an out per voice. The four stages are the `Envelope`'s, from `EnvelopeParameters` |
| **`Delay`** | `FeedbackDelay`: time (1 ms to 10 s), feedback, mix. A cable on `time` bends the pitch of what is in the line |
| **`Reverb`** | `Reverb`: decay (0.1 to 20 s), pre-delay, mix. Decay and pre-delay render a new impulse each time they move, so their jacks are sampled and stepped |
| **`Compressor`** | `Compressor`: threshold, ratio, knee, attack, release, and the gain reduction read on its out band |
| **`Limiter`** | `Limiter`: a compressor at 20:1 reacting in 3 ms, with only its threshold to set. It follows the peak rather than flattening it, so a transient faster than its attack still gets through |
| **`Clipper`** | the ceiling as a block: an output stage driven past its supply. `drive` is the one place a block goes above unity |
| **`Math`** | a `WaveShaper` whose curve is an expression of `IN`, baked into 4096 points and run per sample. `abs(IN)` is a rectifier, `IN*IN*IN` a distortion |
| **`Merger`** | summing as a module, clipped at ±1: a row per input, and beneath it that input's level, which stays live under a cable |
| **`Splitter`** | one source to several destinations, a level per branch, which runs to -1 as well as +1 |
| **`Channel`** | a mixer strip: volume, pan, mute, level meter |
| **`Master`** | the last block before the speakers, and the only one that reaches `Tone.getDestination()`. Volume, balance, mute; its header carries the level meter and the page's sound switch. Fixed in the artboard's top-left corner, every other module below it or to its right |
| **`Scope`** | its out replicates its in exactly. An oscilloscope, a gate strip and a reading per hole, and an empty hole reads nothing at all |

# Roadmap

| | scope | what to do |
| --- | --- | --- |
| 1 | taxonomy | A visual style per kind of block — real, composed, shaping |
| 2 | modules | Go up the chain: `EQ3` next, then the hand-built tools, then the refinements — and a wet-only out on the `Delay`, the one way a loop could get through |
| 3 | transport | Replace the console with a network transport, once `mf-cli` has a sequencer to send from |
| 4 | polyphony | Every block a voice passes through needs its poly twin, parameters shared — `VCO`, `Envelope`, `VCA` and `VCF` have one |
| 5 | jacks | The parameters with no jack at all: `Splitter`'s levels, and `Merger`'s if they are ever wanted as CV |
| 6 | voices | Shrinking a keyboard's voice count deletes the cables of the voices that vanish, and growing it back does not restore them |
| 7 | resilience | One bad value freezes every effect in the rack. An error boundary is a small price |
| 8 | modules | A comparator — CV in, ±1 out, a threshold and a hysteresis |
| 9 | modules | A `Quantizer`, the musical block: CV in, CV out, snapped to a grid |
| 10 | fields | A number field still sends what was typed, unrounded and unclamped |
| 11 | transports | `note-stream` is the only thing left on `events/`, and both its readings throw away what makes it one |

## 1 — A visual style per kind of block

**Real** (`VCO`, `VCA`, `Master`…), **composed** (`PolyVco`), **shaping** (`Math`). A real
module takes a cable on any of its controls **without becoming something else**: a knob
being automated breaks nothing.

## 2 — Go up the chain

Each module designed when it is wanted rather than ahead of it, and each built from Tone's
*components* tier rather than `Tone.Synth`, so the modular metaphor stays literal. Filter
(`VCF`, `Poly VCF`), `LFO` and `Noise` were done on 2026-12-09. The order agreed then:

1. **After the voices**: `Delay`, `Reverb`, `Compressor` and `Limiter` were done on
   2026-12-09; `EQ3` is what is left.
2. **The tools built by hand**: the comparator (row 8), a sample and hold on the gate
   detector, a slew limiter, the `Quantizer` (row 9).
3. **Refinements**: the three colors below, a parametric EQ out of `BiquadFilter`s — whose
   gains are decibels, so a drivable band needs a gain stage of its own as `strip.ts`'s
   volume does — then `Gate`, `MultibandCompressor` and `MidSideCompressor`, and a clock or
   sequencer if row 3's does not come first.

**A loop still has nothing to break it.** `canConnect`'s `DELAYING_SYNTH_MODULE_KINDS` is
empty, so every audio loop is refused — and the `Delay` that exists does not belong in it:
its dry path runs straight from input to output, so a cable back into it closes a loop with
no delay on it, which Web Audio silences. What would belong is a wet-only out on it. **A sampled jack belongs in
that same list, and a gate jack with it**: both are dead ends — the voltage arrives and
nothing comes out the other side — so they break a loop as surely as a `Delay` does, and a
cable back into either is refused today.

The three colors the `Clipper` does not cover, each a
chosen component rather than a ceiling being hit: **`Overdrive`**, whose knee is a curve
because diodes conduct gradually; **`Saturator`**, which compresses peaks progressively from
well below full scale the way tape and a transformer do; **`Wavefolder`**, which reflects the
signal back down instead of flattening it, so one cycle comes out with several peaks.

## 4 — Polyphony

**Voice allocation is done**, in `voices/`, and the keyboard exposes one pitch/gate/velocity
band per voice. One chain is one voice, as in hardware; `Tone.PolySynth` sidesteps that by
wrapping an *instrument*, never a graph assembled by hand.

`Poly VCO`, `Poly Envelope`, `Poly VCA` and `Poly VCF` are the chain with one block of
parameters each, so N voices is one module and one cable per voice per hop rather than N
copies — the board opens on the first three. Every block a voice passes through from here
on needs its poly twin built the same way: the parameters as a shared component
(`OscillatorParameters`, `EnvelopeParameters`, `VcaParameters`, `FilterParameters`), the
voices as the module's own, their count read off the cables by `growingPortCountOf`.

## 6 — A shrinking voice count strands cables

`voiceCount` disposes every voice `Signal` and rewrites the out-port list, and the artboard
deletes the cables of every port that went — so shrinking the count and growing it back
leaves the returning voices unpatched. **A cable on `voices` makes this cheap to trigger**:
an LFO on that hole rebuilds the whole voice bank — and every one of the keyboard's own
jacks with it — each time it crosses a band, and loses cables on every way down.

## 7 — One bad value freezes every effect

A throw inside a `useEffect` leaves Preact's `afterPaintEffects` queue non-empty, so
`afterPaint` never schedules another flush and no effect anywhere runs again — which is how a
single `sine1.6` took the whole app down on 2026-12-09 — and, the same day, deleting a module
whose cable fed a tapped jack, until `disconnectUnlessDisposed` closed that path.

## 8 — A comparator

CV in, ±1 out, a threshold and **a hysteresis**, so a slow LFO crossing the line does not
chatter on it. Nothing needs it to reach a gate — every hole takes a voltage — so it is a
shaping block rather than an adapter, and **it cannot be a `Math` formula**: a hysteresis is
state, and a curve holds none.

## 9 — A `Quantizer`

Not the quantizing behind a discrete jack, which is done and lives in `control-scale/`. This
is the musical block: CV in, CV out, snapped to a grid, so an LFO into a `VCO`'s `coarse`
comes out an arpeggio instead of a glide. A chromatic grid first, then a scale, and it belongs
with the `mf-tools/music` conversation rather than ahead of it.

## 10 — A number field sends what was typed

Typing `1.6` into `partials` reaches Tone and throws the way the slider used to. Quantizing on
every keystroke is not the answer — on a control whose minimum is 20, the first `4` of `440`
becomes `20` and the field rewrites under the hand — so it wants normalising on commit rather
than on input.

## 11 — `note-stream`, and the name `notes`

Its two readings both throw away what makes it a stream: the `Envelope` opens once for a whole
chord and the `Scope` prints the last event, and that one bit is already on the voice gates. So
its future is row 4's — **`PolySynth` is the only consumer that would read it as a stream**,
and if polyphony becomes N copies of a chain fed by the voice bands instead, `events/`,
`PortEvent` and every `registerModuleEvents` call go with it.

Either way it should be renamed **`notes`**, which is what its own port is already called:
`midi` promises a protocol it does not speak, carrying a resolved frequency in hertz rather
than a tuning-agnostic note number, and that name is wanted free for a real Web MIDI device.
`CableKind` is a bijection with `SignalKind`, so it is a renaming and not a coarsening until a
second event kind exists.
