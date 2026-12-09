# mf-synth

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
computer itself is the sequencer and needs no DAW. `mf-synth` is the **destination**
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
`mf-synth` is expected to sit as a sibling of `mf-tools` on disk. The package is still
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
- `src/gate-detector/` is **a second bundle and not an import**: it runs in an
  `AudioWorkletGlobalScope` rather than in the page, so `scripts/build-src` gives it an
  entry point of its own and it lands at `dist/gate-detector.js`, which `audio/` hands to
  `addAudioWorkletModule`. `src/gate/` is the law it reads, and imports nothing so that
  the worklet's bundle stays a kilobyte rather than all of Tone.
- `scripts/` holds the build, typechecked by `scripts/tsconfig.json` and emitted beside
  its source as `.js` — which is why `scripts/**/*.js` is ignored.
- Components come from `@mxfb/tools`, written against React and run under Preact through
  the four aliases that `scripts/build-src` and `src/tsconfig.json` both declare.

## A jack and its control

**A cable carries -1 to +1, and the jack converts.** Behind each one sits a `WaveShaper`
whose curve is built from the parameter's own `ControlScale` — full scale in, hertz or
cents or a gain out — and the slider beside it travels in full scale too, converting
through that same scale. So a cable and a slider are one quantity rather than two kept in
agreement, and **only one of them ever reaches the parameter**: the jack's gate opens only
while a cable is in, and the parameter's own value is zeroed for as long as that lasts.
Never a sum, never a modulation around a base.

**A parameter with no `Param` behind it gets the same jack, sampled.** An envelope's four
stages, an oscillator's phase and waveform, a keyboard's reference pitch and voice count
are plain JS properties, so there is nothing for a signal to be summed into: the cable
lands on a terminator, `useDrivenControlValue` taps its source once a frame and the number
goes through the setter. It reads **the same `ControlScale`** a shaper jack would, so both
promise the same amplitude and only the rate differs — which costs nothing for a parameter
nobody modulates at audio rate.

**A discrete parameter is that same jack with the quantizing in it**, and the two laws it
quantizes by are the thing to get right. A **choice in a list** divides full scale by the
*count*, so five waveforms are five equal bands and a sweep dwells as long on the first as
on any other; a **whole-numbered quantity** is read through its `ControlScale` and landed
on its own step, because there `min` and `max` are figures a slider has to reach. Reading
a choice list as a scale from `0` to `n - 1` and rounding is the trap: it gives the first
and last option half the band of the rest, and it was the code until 2026-12-09.

**A volume is the one parameter that needed a node of its own.** Tone's is a
`Param<'decibels'>`, so a cable reaches the raw linear `GainNode.gain` underneath — and
Tone spells mute as `volume.value === -Infinity`, the very value that would zero a decibel
parameter. `strip.ts` therefore puts a plain `Gain` behind the `Channel` and drives that.

**Two parameters may land on one `Param`**, and that is not an exception either: a `VCO`'s
`coarse` and `fine` both reach `detune`, each speaking into it exactly once — as a value
while its own jack is empty, as a signal while a cable is in — so what the `Param` holds
is the sum of the undriven ones. A parameter that is not one quantity at all gets a curve
per law it drives: the master's `balance` fans its hole out to a shaper per side.

The rule, what it costs and where it does not apply are in
[`CLAUDE.md`](./CLAUDE.md). `control-scale/` holds the conversion, `audio/`'s
`createControlJack` and `createSampledControlJack` the two stages that do it.

**An oscillator's frequency covers ten octaves — 20 Hz to 20480** — because that is the
audible range, and because full scale spanning it makes **a fifth of the scale exactly one
octave**, under a finger as down a cable.

## The full-scale ceiling

**Simulating the analog circuit is out of scope, decided rather than postponed.** No volt as
a unit, no ±5 V domain, no clipping at every jack: they buy the symptom of power rails
this synth does not have, and a clipper on a cable would silently saturate CV and hide
bugs.

**What replaces the rails is a ceiling: ±1 is full scale, and no module emits more than
that.** A float32 graph clips nowhere on its own, so the ceiling is a rule about what a
block is allowed to put on a cable rather than something the engine enforces. A `VCA`
therefore attenuates and never amplifies — louder than the source is `Channel` and
`Master`'s business, as it is a rack's mixer and output stage — and the `Clipper` clips at
±1 and takes its harmonics from the clipping rather than exceeding it. Inversion is not a
`VCA`'s job either: that is an attenuverter.

**The `Clipper` owns the curve, and `clipping/` owns the shape.** One scalar function
defines it and two consumers read it: the `Float32Array` a `WaveShaper` runs on a signal,
and the clamp `Numeric -> CV` applies to a number. The default curve is the exact corner,
which is what a rail gives when an output stage is driven past its supply and what a
safety clamp wants since it alters nothing below full scale; the rounded knee beside it is
what a real op-amp does over the last tenth. **Drive goes above unity inside the block**,
since pushing a signal into the ceiling is where the harmonics come from — the rule is
about what *leaves* a block, and the shaper is the last stage. `oversample` is a control
rather than a constant: a corner folds harmonics back under Nyquist as grit, `4x` is where
the cost sits, and a safety clamp wants `none` where a driven clipper wants `4x`.

**`numeric` is the one domain outside the ceiling**, since an expression yields whatever
arithmetic gives it, so **`Numeric -> CV` is where the clamp belongs** — the single
boundary where an unbounded number becomes a signal. Nothing downstream would catch it:
a float32 graph clips nowhere, so an over-range CV travels intact and takes the whole mix
down at the DAC rather than announcing itself. A hard clamp, then, and a guard against
`NaN` and `Infinity`, which a `Param` written either of poisons without recovering — on
a bad value the converter holds its last and reddens its field, the way an unparseable
expression already does. Past that floor the converter **also offers to saturate** rather
than clamp, taking the `Clipper`'s own knee — which is what a real circuit's ceiling does
to a voltage, and what makes the block a clipper as much as a converter.

**Summing is the one place the ceiling breaks with nothing amplifying**: a `Merger` fed two
full-scale signals emits ±2 with every control at unity. A rack's answer is a level per
channel and the rail as a backstop — an active mixer sums at unity and saturates when
driven, and the ÷N of a passive mixer is a side-effect of its resistors, not a design. So
`Merger` takes a level per input and clips at ±1.

**A `VCO` needs no clip of its own.** Custom partials look as though they could sum past
full scale, but `Tone.Oscillator` builds its wave with `createPeriodicWave(real, imag)`
and no third argument, so `disableNormalization` stays false and the engine normalizes the
waveform to a peak of about 1 whatever the partials say. Losing `volume` leaves nothing
else on the block that could push it over.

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

**There is no on-screen piano.** A `Keyboard` module does the listening: it binds the
computer keyboard while it is on the artboard, emits `note-on` / `note-off`, allocates the
held notes across its voices, and lists what each voice carries.

- `computer-keyboard/` holds the mapping, 20 keys, `C3` to `G4`. Each entry carries the
  AZERTY character the key prints *and* the physical `event.code` that character sits
  at, so the mapping keeps its shape under another layout. White keys are the home row
  `Q`..`` ` ``, accidentals the row above — `Z E T Y U O P $`. `W` shifts an octave
  down, `X` up, clamped to the shifts that keep every note inside MIDI 0-127, which
  works out to -4..+5.
- `midi/` holds the event type, the note-number-to-name conversion (scientific pitch
  notation, MIDI 60 being C4) and the logging that stands in for a transport.
- `temperament/` holds the seven tuning tables and the one function that turns a note
  number into hertz — the absolute anchor `mf-tools/music` deliberately does not hold.

A held key keeps the note it was pressed with, so shifting octave mid-press cannot leave
a `note-on` without its `note-off`; losing window focus, or deleting the module, releases
everything held, for the same reason.

**A key typed into a field is not a note.** The listeners sit on `window`, so a keydown
whose target is a text input, a textarea, a select or anything contenteditable is let
through untouched — otherwise typing an oscillator's partials plays a chord. A range or
a checkbox makes nothing of a letter and so keeps playing: a slider that swallowed the
keyboard until it was clicked away would be worse than the bug. Only keydown is guarded,
never keyup, or a note held while focus moved would never be released.
`computer-keyboard/`'s `isTypingTarget` is what answers, and the sound switch's space
reads it too.

**The key listeners bind once and read what moves through a ref.** Listing the octave or
the tuning as a dependency would rebind them, and rebinding runs the release above — so
dragging the octave slider would have cut the chord under the fingers, one step at a
time.

**Each keyboard module binds the computer keyboard itself**, so two of them both answer
the same key — which is the modular reading, two devices listening to one input, rather
than a bug.

### A voice is voltages

In hardware a keyboard emits CV and Gate as real voltages, and the cable to a VCO's
1V/oct input is a genuine patch. **The keyboard takes exactly that route**: `pitch`,
`gate` and `velocity` are three control voltages on three jacks, patched separately —
which is also what makes polyphony N copies of the whole chain rather than one box.

**The gate is a voltage like the other two**, held high for as long as its voice has a
note, and what the receiver acts on is the crossing of zero. A voice handed a new note
without being released dips and comes back, which is what `retrigger` means; left high,
the same note bends to a new pitch, which is legato.

**The pitch voltage travels in full scale** like every other cable, read against the
`VCO`'s own frequency scale, so a cable into `frequency` replaces that control rather
than offsetting it — bending a note the keyboard is deciding is what `coarse` and `fine`
are for, and they have jacks of their own.

The one thing that is not a voltage is the `notes` out, a whole keyboard's worth of note
events left for the receiver to allocate. `SignalKind` is where the patchboard tells the
two substances apart, and `canConnect` refuses the crossings.

## The rack

The artboard is a **patchboard**: modules carry real coordinates, are created where you
click and deleted from their own header.

- **Right-clicking the background opens a plain `<select>` of the kinds** at that exact
  point, and picking one drops a module there. Left-clicking the background, or pressing
  Escape, dismisses it. Only a press on the artboard itself counts — a press that landed
  on a module bubbles up here too and is ignored.
- **The artboard sizes itself around what it holds**, and overflows the body rather
  than clipping — the viewport is only its floor. It keeps a **40px margin**: nothing is
  dragged closer than that to the top or left edge, and it grows to leave that much past
  the module furthest right and furthest down. So there is always somewhere to drop the
  next module, and never a module half off the edge.
- **A module is 380px wide, and as tall as its contents.** Height is measured with a
  `ResizeObserver` rather than assumed, because the artboard needs it to place the in
  bands — and a module with nothing in it really does collapse.
- **Each module's header carries an `x` button** right of its name, unstyled, that
  removes it.

### Saving a board

**`save` writes the whole board as JSON and `load` puts it back** — what is on it, where,
how it is wired, and what each block holds. The two buttons sit pinned to the viewport
rather than to the artboard, so scrolling a wide board never leaves them behind.

- **A module's settings stay where the module keeps them.** `patch/` holds a map of
  readers rather than the values: each block registers a closure over its own state, and
  the patch calls them when it is written. Nothing is lifted into the artboard for the
  sake of saving it, and the patch never reads what it carries — what a block holds is
  the block's own business.
- **Loading remounts every module.** A block is handed its settings once, at birth, and
  owns them from then on, so the artboard bumps a generation into the keys rather than
  pushing new values into live components. Nothing survives a load by accident.
- **A file off a disk is not trusted.** Every field is checked before it reaches state,
  and a malformed patch is refused whole rather than applied by halves.

### The sound switch

**`sound on` / `sound off`, right of the two patch buttons, cuts everything the page
plays**, and **space toggles it** from anywhere on the board. It sets
`Tone.getDestination().mute`, so it is one gate across the whole graph rather than a pass
over the modules — nothing has to be visited and nothing is left half-silent.

**It is the page's switch, not a parameter of the patch.** A `Master`'s own `mute` is a
control a cable reaches and a file remembers; this one sits outside the graph, no jack
can drive it, and a saved board carries no trace of it. A patch loaded while the sound is
off stays off, which is the point.

Space is read on `window` through the same guard the note keys use, so a space typed into
a field is a space. **Everywhere else it is taken** — including on a focused checkbox,
which would otherwise swallow it: a switch meant to cut everything cannot be one that
depends on what was clicked last.

### The numeric chain

**Some parameters are plain JS values and no cable reaches them** — a voice count, a
partial count, an octave, a channel's volume in decibels. `connect()` wants a `Param`,
and a decibel `Param` is a lie anyway, since a cable writes linear gain where the control
writes decibels. A number written **through the setter** has neither problem.

So a value leaves Web Audio and travels on its own:

- **`Converter`** samples a signal once a frame and writes it out as a number, ±1 being
  what a full-scale control voltage comes to. Everything past it is a control rate and
  never an audio one, which is the point rather than the price: the parameters it reaches
  are not continuous anyway.
- **`Math`** puts a number through an expression and passes the result on. `IN` is what
  arrives; the rest is ordinary arithmetic with twenty functions and two constants.
  Scaling a ±1 voltage onto `voices` is `round(IN * 3.5 + 4.5)`. It is parsed by hand
  rather than handed to `eval`: what is typed into a field is input, and input that
  becomes code is not something to ship. An expression that does not parse turns the
  field red and passes its input straight through, so a chain half-typed keeps working.

  **Above the result sit as many named steps as are wanted**, one blank line past the
  last in use. A step names a value and says how to work it out, and **reads everything
  named above it** — never itself, never what is below. So a long calculation is written
  as a few legible lines rather than one unreadable one:

  ```
  HALF      (IN + 1) / 2
  DEGREES   HALF * 360
            sin(DEGREES * pi / 180)
  ```

  **Case is the whole of what tells a variable from a function.** A name is capitals, a
  function is lowercase, so there is no `sin` variable and no `SIN` function and nothing
  to disambiguate. A step reading a name nothing has declared says which one in its own
  field rather than quietly reading it as zero.
- **Every converter carries the same editor**, not a reduced one. `CV -> Numeric` and
  `Numeric -> CV` hold an `ExpressionProgram` apiece — named steps and all — applied to
  the number on the way past, which is where the shaping is almost always wanted: a
  voltage reaching a parameter is a voltage that needed scaling. `IN` means what the
  block is reading: the sampled voltage in one, the number arriving in the other.

  **There were two more, and they went with the gate pass.** `Gate -> Numeric` and
  `Numeric -> Gate` were a threshold each, and a threshold is what these two write:
  `max(0, sign(IN))` is the first and `sign(IN - 0.5)` the second. What has no
  replacement is the path from a **note stream** to a number, which `Gate -> Numeric`
  alone carried — a number cannot express a whole keyboard, so nothing else could take
  it over.

  **`components/ExpressionEditor/` is the only place any of this is written.** A block
  that computes holds a program and renders that editor, so none of them can grow a way
  of computing the others do not have — which is exactly how `Math` came to have named
  steps while the converters had a bare field. Each reads **`out` over `in`**, as every
  block does.

  `Math` then earns its place not by computing more, but by sitting **between**
  conversions, and by letting a long calculation be a block of its own rather than
  crowding the block that is already converting something.
- **A numeric value only travels when it changes.** The emitter holds the number and
  notifies on write, so a chain standing still costs nothing.

### The audio graph

**`audio/` is the only place this becomes sound.** Everywhere else is state: positions,
port lists, a list of cables. One effect in `App` turns that list into `connect()` calls
and nothing else in the application touches Web Audio.

- **A module registers its own nodes**, one Tone object per port it declared, under the
  same id — `registerModuleAudio(moduleId, { outputs, inputs })` on mount,
  `unregisterModuleAudio` and `dispose()` on unmount. An out is anything that can be
  connected from, an in anything that can be connected to: a node, a `Param` or a
  `Signal`. **A port carrying an event has nothing here**, since no `connect()` call
  reaches a method.
- **Cables are applied by difference**, never torn down and rebuilt, so a cable that has
  not changed is never interrupted — reconnecting one mid-signal is audible.
- **An end that answers nothing is skipped.** A module unmounts before the artboard
  reaches its cables, and disposing a Tone node severs what it was connected to, so
  there is nothing left to undo.
- **A browser keeps a page silent until someone has touched it**, so `Tone.start()` is
  called from the first press on the artboard rather than on load. The master reads the
  context's state so the silence is never a mystery.
- **An emitter and a listener outlive their registration.** A module re-registers
  whenever its port list moves — a keyboard's voice count does it — and a subscription
  already made points at the object it was made on, not at whatever the record holds now.
  So a module builds them once, keyed by port, and hands the same ones back.

**An unset drivable parameter is zero**, not a default nobody picked — and zero is also
the right base under a cable, since Web Audio sums the two. **A `VCO`'s frequency is the
exception**: it holds 440 so that a block nobody has tuned still sounds.

**A released voice keeps the pitch it was last given**, as a keyboard's CV out does: it
is the gate that says a note has ended, not the pitch going anywhere. So **a `VCO` wired
straight to an output drones**, which is what one does on a rack: it is an `Envelope`
between the gate and a `VCA` that makes a note end.

`components/SynthModule/` is the block every module is drawn in: 1px black border, a
header band carrying only the name and the `x`, then **out bands stacked under it**, a
controls band, and **in bands stacked against the bottom edge**, all divided by rules
that run edge to edge.

```
+--------------------------------------+
|                                VCO x |
+--------------------------------------+
| O <- output                          |
+--------------------------------------+
|                                      |
|         non-drivable controls        |
|                                      |
+--------------------------------------+
| O -> frequency : [--O-----] 440 Hz   |
+--------------------------------------+
| O -> detune : [---O---] +0 cents     |
+--------------------------------------+
| O -> volume : [-----O-] +0 dB        |
+--------------------------------------+
```

Each port carries an arrow between its jack and its name, pointing the way the signal
travels across the module's edge: `→` into it for an input, `←` away from it for an
output.

**A module is read downwards, from what it puts out to what feeds it.** Outs are stacked
under the header, ins against the bottom edge, and anything in between that reports on
one or the other follows the same order — a block's own readings never run against its
bands.

**An out band holds one port or several; an in band holds exactly one.** That asymmetry
is the one the module already lives by: an in carries the control that sets its base
value, and a control needs the rest of the row, where an out has nothing to set. A band
divides its width into **equal columns** — one per port, plus one for its reading when
it has one — so a jack's place stays something the artboard computes rather than
measures. Three columns fit at 380px with about a character to spare, which is what sets
the ceiling; four would not.

**An out band's last column can carry a reading** of what its ports put out — the
channel's level meter sits beside its `output` rather than below, so the level and the
jack it leaves by are on one line. Only a band with room for it can hold one, which in
practice means a band of a single port.

```
+--------------------------------------+
| O <- pitch   O <- gate  O <- velocity |
+--------------------------------------+
```

**A port list is not fixed per kind.** A keyboard's voice count rewrites its own outs,
so a module reports its ports to the artboard — `ModulePortLayout`, out bands and in ports
with what each carries — rather than the artboard declaring them. A cable whose port
disappears is cut with it.

**A parameter band carries the control that sets its base value, and a cable takes it
away.** The moment something reaches the port, **the control stops being a control**: a
number field becomes plain text and a slider becomes a track and a gauge, two divs with
nothing to drag, and what they show is what is actually arriving.

**What arrives is sampled, not read back.** A driven `AudioParam` cannot be queried, so
the cable's own source is tapped with an analyser instead — which is exact, because an in
port holds one cable at a time and there is nothing else to sum. The source is
re-resolved each frame, so a cable swapped in the hole is followed without a dependency
saying so. **A reading that has not moved does not re-render**: the value is only taken
up when it has changed by more than a hair, so a control signal holding still costs
nothing and only a moving one costs frames.

**A parameter that no cable could otherwise reach gets a jack in front of its control.**
A red ring and an arrow at the head of the row, and the control becomes an input like any
other — same appearance, same discipline, same reading when a cable drives it.

**A select and a checkbox are no exception**, which is the whole of the rule rather than
an afterthought: an index is a number like any other, and so is nought-or-one. Driven,
they stop being controls the way a number field does — `components/ChoiceField/` shows
the chosen option as plain text, `components/ToggleField/` shows `on` or `off`. A box
nobody can tick is worse than no box.

**One height for all of them**, `--control-height` in `src/styles.css` beside the cable
colours and shared for the same kind of reason. A slider, a number field, a select and the
reading that replaces any of them under a cable occupy one slot, so a row that changed
height when a cable went in would move every module below it — and every jack, and every
cable drawn to one. The row carries the `min-height` and the widgets carry the height;
only a checkbox keeps its native size, the row holding the height around it.

**Every parameter but three takes a cable, as of 2026-12-09.** Ten continuous ones went
to CV first — a `VCO`'s `coarse`, `fine` and `phase`, an `Envelope`'s four stages, the
keyboard's `velocity` and `reference`, and the master's `balance` — and the remaining
twelve followed the same day, once it was settled that **a discrete parameter needs no
quantizer module in front of it**: the quantizing belongs behind the jack, in
`control-scale/`, and a `Quantizer` block is a musical thing for another day rather than a
prerequisite for reaching a waveform.

| | | |
| --- | --- | --- |
| **a choice in a list** | a `VCO`'s `type`, a `Clipper`'s `curve` and `oversampling`, the keyboard's `priority`, `overflow`, `temperament` and `root` | `choiceIndexAtFullScale` — the count divides full scale into equal bands |
| **a whole-numbered quantity** | a `VCO`'s `partials`, the keyboard's `voices` and `octave` | `steppedValueAtFullScale` — the scale read as usual, then landed on its step |
| **a gain stage of its own** | a channel's `volume`, the master's `volume` | a decibel `Param` is not drivable, so a plain `Gain` sits behind the `Channel` |
| **still numeric, owed a gate** | a channel's `mute`, the master's `mute`, the keyboard's `retrigger` | a gate already *is* a boolean here, so a gate jack is what these want rather than a CV one with a threshold baked in at 0. Not done |

**So numeric has stopped being a transport for parameters.** It was « the transport for
parameters no `Param` stands behind », then « what should be reached deliberately »; a
sampled jack covers the first and nothing is left of the second. What it still carries is
the traffic *between* the numeric blocks — `Math`, `Scope`'s reading and the four
converters — and those three booleans until a gate jack exists.

**A numeric value is still clamped and rounded to the control's own range on the way in**,
so a chain only has to get the shape roughly right.

**A control jack's place is measured, not counted.** A band's jack is a formula — band
height times band index — but a control row sits wherever the rows above it leave it, and
only the browser knows where that is. The module's own height is already measured for the
same reason, so this is that concession one level finer rather than a new one: each jack
reports its centre relative to the module, and the artboard adds the module's position.

**A drivable control reads two ways, and its name is the switch.** A slider is the
default — a value one drags is a value one hears moving — and clicking the name swaps it
for a number field, which is the only way to type an exact figure. The name of such a
port is a button, drawn with a dotted underline and swallowing the click that would
otherwise reach for a cable, so the jack beside it keeps its own meaning. In slider
form, the reading sits between the slider and the unit, fixed at the width of the
longest figure the bounds can produce so the slider never resizes mid-drag.
`components/ParameterField/` is that control, and it is the same one in a parameter band
and in a controls band — `frequency` on a `VCO`, its `coarse`, its `fine`, its `phase`
and its `partials` count, and the channel's `volume`. It takes no unit where the
figure stands on its own, or where what follows it belongs to the module: `partials`
reads `all` at 0, which is a meaning rather than a unit.

**A slider has no position for « unset ».** A drivable parameter starts without a value,
so the slider borrows a position — 440 Hz, 0 cents, 0 dB — and the reading beside it
says `—` until something is actually chosen. Dragging it chooses.

**An audio input carries no control at all** — there is nothing to set on it, only
something to plug into. `Channel`'s `input` band is just a jack and a name, which is how
the two kinds of input tell themselves apart on screen.

**The split is Tone's own.** A parameter that is a `Signal` or a `Param` can be reached
by a cable, so it gets a band with its live value beside it. A parameter that is a plain
JS value cannot, so it stays a control in the middle.

**Being a `Param` is necessary and not sufficient: the cable and the control have to
mean the same thing.** A cable reaches the native `AudioParam` underneath, where setting
`.value` goes through Tone's unit conversion first — so on a `Param<"decibels">` the
control sets decibels while the cable adds linear gain, and the two do not sum in the
same space. That breaks the rule every in band rests on, so **a `volume` is a control
here, never a port**, on the channel as on the master. Amplitude modulation belongs on a
`VCA`, whose gain is linear on both sides. A `Param<"audioRange">` like the
channel's `pan` has no conversion in the way, and is a port.

**Three things travel down a cable, and a port says which.** `synth/`'s `SignalKind` is
the whole of what makes two ports compatible:

| kind | what it is | who connects |
| --- | --- | --- |
| `signal` | a Web Audio stream `connect()` reaches, audio or control rate — **and a gate is one of these** | a `VCO`'s out, a keyboard's pitch, gate and velocity, an `Envelope`'s out → any parameter in, and a gate → an `Envelope`'s gate |
| `note-stream` | a whole keyboard's worth of notes, left for the receiver to allocate | a keyboard's `notes` → an `Envelope`, a `Scope`, a future `PolySynth` |
| `numeric` | a plain number in the parameter's own units, held rather than sampled and read whenever anyone asks | `Math`, the two converters, `Scope`'s numeric strip, and the three booleans still on it |

**A gate is not a kind of its own, and that is the point** — it is a voltage, read
against zero by whoever receives it, which is all a gate is in hardware. It used to be a
JS event here, because Tone's `Envelope` opens on `triggerAttack()` and no `connect()`
call carries a method call; what replaced that is a watch in the audio thread rather
than a second transport. See [`CLAUDE.md`](./CLAUDE.md), and « The gate » below.

**`numeric/` carries the third kind**, a transport beside `audio/` and `events/` and the
same shape as both. `events/` carries the note stream, and the note stream alone: a
module registers an emitter per event out and a listener per event in, the artboard
subscribes by difference, and one effect in `App` sends each cable to one half or the
other by what its out port carries.

**Three signal kinds, three cable kinds**, and since the gate pass they are in
bijection — `CableKind` is what gets drawn, **blue for a signal, yellow-orange for an
event, red for a numeric**, and it now differs from `SignalKind` in name only. A jack
lights up in the colour of the cable it would take, so what a port carries is legible
before anything reaches it; a port refusing the cable being pulled stays black, since
lighting it up would be an invitation. The colors live on `:root` because the cable and
the jack must not drift apart.

One in port accepts two kinds that are drawn apart — an `Envelope`'s gate takes a
voltage or a note stream — and it is listed signal first, so the hole is painted as what
it mostly carries. An in port declares what it `accepts`, and that is the only check.

**Both bands and header are drag handles.** Hovering gives `cursor: grab`, `grabbing`
while held. The controls band is not a handle, so a slider is still a slider. In an out
band a port takes the width of its own content rather than its column's, which is what
leaves the rest of the column grabbable.

**The last module touched paints above the others.** Any press on it raises it, caught
on the capture phase so a port swallowing the press for its own purposes still raises
the block it belongs to.

**Raising is painted, never ordered.** The modules are rendered in a fixed order and
stacked with `z-index` taken from their place in the list. Reordering the list instead —
which is the obvious way to do it, since paint order *is* stacking order — moves a DOM
node out from under the pointer between a press and its release, and the browser then
emits no `click` at all: every cable took two clicks to draw, one to swallow and one to
work. The cable overlay sits far above any module's index, which climbs from 1 to
however many are on the board.

**The ports are not handles.** A port — circle and name together — swallows the press
that would otherwise start a drag, and carries `cursor: pointer`. The `x` button does
the same. The one exception is a name that switches its control's display: that one
answers for the control, not for the connection, and stops the click before it reaches
the port.

### Patching

**A cable carries an arrowhead at the end it arrives by**, so which way a patch runs is
read off the board rather than worked out from the jacks. A cable being pulled from an in
port runs backwards, so its head sits at the other end.

**A jack wears the colour of the cable it takes** — a 2px ring, blue for a signal and
yellow-orange for an event — so what a port carries is legible before anything reaches it
and without hovering for the answer. Hovering fills the ring it is already outlined in.

**Clicking a port pulls a cable**, drawn in its own colour with a slight glow, from that
port to the pointer — **either end first**, since a patch has no direction until both
ends are in. While a cable is out, every port that will not take it shows
`cursor: not-allowed` and stops reacting: that is any port on the same side as the one
it left, an in that refuses what the out carries, and a pair already cabled together.
Clicking a port that will take it fixes the connection, which sorts itself into a source
and a destination on landing. Clicking the background, or pressing Escape, drops it.

A settled cable drops to `opacity: 0.6`; hovering it brings it back to full with
`cursor: pointer`, and clicking cuts it. Cables are an SVG overlay above the blocks,
inert by default — a settled one opts back in with `pointer-events: stroke`, and carries
a transparent 14px line for the hit area, since two pixels of stroke is not a target.

**Three refusals** — a module cannot feed itself, an in port refuses a kind it does not
accept, and an audio cable cannot close a loop. **An in port still holds one cable at a
time** — no jack anywhere takes two plugs, and summing is what a `Merger` is for — but a
second cable arriving **replaces** the one already there rather than being refused, which
is what a hand would do with one plug and one hole. Replugging the cable already in place
changes nothing, and must not, or the signal would be cut and remade for no reason.
Deleting a module takes its cables with it.

**A loop is refused because Web Audio mutes it**, silently and whole, unless something on
it delays by a render quantum — and a patch that stops sounding with no cable looking
wrong is worse than a cable that will not land. So a landing cable walks the audio cables
already on the board, and a path back to its own source refuses it unless a delaying
module sits on that path. **Only audio counts**: a `numeric` hop is a frame late by
construction and an event is not a stream at all, so neither can starve the engine, and
a numeric loop is left alone to iterate. **A sampled jack is still counted as audio**
though it breaks a loop as surely as a numeric hop does, so a cable back into one is
refused today — the same list a `Delay` is owed an entry in.

**An out feeds as many destinations as it likes**, and that is settled rather than
pending: a rack's one-plug-per-hole is a physical fact with nothing behind it here, and
restricting outs would need a splitter for every cable kind to buy nothing. A `Splitter`
exists for the thing a bare split cannot do on its own — a level per branch.

Cable endpoints are computed, not measured, from the geometry `SynthModule` declares
once — border, band height, band padding, jack size — and hands to its own stylesheet as
custom properties. Only the module's total height is measured, since it is free.

### What the blocks hold

Sources feed a **`Channel`**, several channels meet in a **`Merger`**, and that reaches
**`Master`**, which reaches the speakers. A `Splitter` runs the other way, one source to
several destinations at a level each; a `VCA` sits wherever a signal's level is something
else's to decide, and a `Clipper` wherever full scale is to be hit on purpose.

- **`KeyboardModule`** — the only source of notes on the artboard, and the only module
  with more than one out. Every control it carries is a plain JS value with no `Param`
  behind it, so **every one of its jacks is a sampled one**: `velocity` and `reference`
  read a continuous scale, `voices` and `octave` land on a step, and `priority`,
  `overflow`, `temperament` and `root` pick a band out of a list. Only `retrigger` is
  still numeric, being a boolean owed a CV jack read against zero.

  | out | kind | |
  | --- | --- | --- |
  | `notes` | `note-stream` | the raw, unallocated stream, for whatever allocates its own voices |
  | `pitch` | `signal` | one band per voice, three columns |
  | `gate` | `signal` | ±1, held high while the voice has a note |
  | `velocity` | `signal` | constant at 100 until a real MIDI keyboard exists to vary it |

  Out bands come to `1 + voices`, and turning `voices` rewrites them — cables on a band
  that goes away are cut.

  | control | | |
  | --- | --- | --- |
  | `voices` | 1-8 | how many voice bands exist |
  | `priority` | `last` / `low` / `high` | the ranking over held notes: newest press, the Moog rule, the ARP one |
  | `overflow` | `steal` / `ignore` | what a note arriving on a full keyboard does |
  | `octave` | −4 … +5 | a field like the others, and `W` / `X` still move it |
  | `velocity` | 1-127 | what every note is pressed at, since a computer keyboard senses nothing |
  | `retrigger` | boolean | whether a voice handed a different note dips its gate and comes back, or holds it high and bends |
  | `temperament` | seven tables | how a note number becomes hertz |
  | `root` | `C` … `B` | the note the temperament is built from; inert under `equal` |
  | `reference` | 380-500 Hz | where A4 sits |

  **`shortcuts/` holds the modifier combinations.** A row is a combination of
  `shift`/`opt`/`cmd`/`ctrl` and an action — `velocity 75%`, `velocity 50%`,
  `velocity 25%`, `octave +`, `octave -` — and one blank row sits past the last one in
  use, as a merger's inputs do. Fifteen combinations exist, so the block stops there.

  - **Matching is exact.** Holding `shift` and `opt` fires the row that spells
    `shift+opt` and neither the `shift` row nor the `opt` row. What should compose is
    written as its own row, which is more rows and no surprises.
  - **The alteration is sampled when the note is pressed**, off that keydown's own
    `shiftKey` / `altKey` / `metaKey` / `ctrlKey`. Nothing is tracked, so **a key already
    down keeps what it was pressed with** — pressing a modifier mid-chord alters the next
    note and none of the ones sounding.
  - **`octave +` does not move the `octave` control**, it reaches past it: the keyboard
    gets wider rather than shifting, and only the note it lands on is held inside MIDI's
    0-127.
  - **The field records what is held, not what is typed.** A combination another row
    already spells is refused, since exact matching would otherwise make two rows a coin
    toss; backspace clears a row.
  - **`cmd` is a trap on macOS**: `cmd+Q` and `cmd+W` are not preventable from a page, so
    a chord held under it can quit the browser. It is offered because it exists, not
    because it is wise.

  **`voices/` holds the allocation**, as one pure function over the held notes rather
  than as keyboard internals — the arpeggiator, the sequencer and `mf-cli`'s transport
  will all want the same rule, and a `VoiceAllocator` module should be able to take it
  over as a move rather than a rewrite. A note that already owns a voice keeps it, so a
  chord does not rearrange itself under the fingers. `steal` ranks every held note and
  keeps the best `voices` of them; `ignore` leaves a sounding note alone and fills only
  what is free, so the newcomer comes in when a voice is released.

  **`temperament/` holds the tuning.** A temperament is exactly a note-number-to-hertz
  map, which is what the keyboard does, so it belongs here rather than anywhere
  downstream. Seven tables, each twelve deviations from equal in cents, indexed by
  semitones above the root:

  | | |
  | --- | --- |
  | `equal` | 12-TET. The only one that sounds the same in every key, and so the only one with no root |
  | `just` | 5-limit just intonation — a pure 5/4 third and 3/2 fifth from the root, unusable far from it |
  | `pythagorean` | a chain of pure fifths, wide thirds |
  | `meantone` | quarter-comma, the Renaissance standard |
  | `werckmeister` | Werckmeister III, the first properly circulating one |
  | `kirnberger` | Kirnberger III |
  | `vallotti` | Vallotti/Young, the mild well temperament |

  **The root is not decoration.** Only `equal` is symmetric across the twelve notes;
  every other table is built from its root, and the further a key travels from it the
  more it detunes — quarter-comma meantone in C is lovely and the same meantone in F♯
  is the wolf. The `root` select goes `disabled` under `equal`, which is the honest way
  to say it decides nothing there.

  **The reference pins A4 exactly**, whatever the temperament, and the other eleven
  notes fall where the table puts them relative to it. 440 is standard, 442-443 most
  European orchestras, 432 the alternative one, 415 baroque, 392 French baroque, 466
  Venetian chorton — a continuum, so a field rather than a select of presets.

  **The tuning travels with the note.** `MidiNoteEvent` carries a `frequency` beside its
  `noteNumber`, which is not a MIDI message and is the point: the `pitch` out is already
  in hertz, but `notes` is a stream of note numbers, and a receiver allocating its own
  voices would otherwise assume equal temperament at 440 no matter what the keyboard
  says.

  **A temperament table is descriptive, not playback** — it says what a note *is*, not
  how it sounds — so by the split this repository rests on it is `mf-tools/music`
  material. Written here because here is where it is needed; owed upstream once settled,
  the way the pitch anchor is.

  **A gate is an edge, not a state.** It fires when a voice takes a note and when it
  gives one up, and nothing in between — and **`retrigger` is what it means for a voice
  to be handed a different note without being released**: closing and reopening says a
  new note started, leaving it open says the same note bent to a new pitch, which is what
  legato is. The `notes` jack carries the whole stream, unallocated, and the console
  still gets a copy until `mf-cli` has a transport to send it to instead.

  **The voice jacks carry no reading** — three to a band leaves no room — so what each
  voice holds is listed in the controls area, in the bands' own order, which shows the
  whole allocation at once — and under a temperament it doubles as a tuning readout,
  C3 at 130.81 in equal against 130.65 in meantone being visible.
- **`VcoModule`** — `frequency` (Hz, 20-20480) as the in a keyboard's pitch lands on, a
  slider that clicking its name turns into a number field, and that becomes a reading
  under a cable. **Frequency's scale is exponential**: a linear one spends four
  fifths of its travel above 4 kHz and leaves the octaves anyone plays in a few pixels
  wide, where ten octaves on full scale put exactly one octave on a fifth of the travel.
  **It holds 440 rather than
  starting unset**, so a block nobody has tuned still sounds. It has no audio input,
  being a source, and **no level and no mute**: a
  numeric-only attenuator is not something a rack VCO carries, and what a signal is worth
  downstream is a `VCA`'s business.

  **`coarse` and `fine` each take a cable of their own**, in whole semitones and a hundred
  cents each way, and both land on `detune` — which is how a note a keyboard is already
  deciding gets bent without `frequency` being touched. `coarse` converts twice on the way
  in, the shaper into semitones and then a gain into cents, because the slider reads that
  same semitone scale. `type` and `partials` take sampled jacks too, the first quantized
  as a choice in a list and the second as a count of whole partials.

  | | | |
  | --- | --- | --- |
  | `type` | `sine`/`square`/`sawtooth`/`triangle`/`custom` | decides the two below |
  | `partials` | 0-32, a slider, 0 reading as `all` | **only when type is not `custom`** |
  | `partials` | comma-separated amplitudes | **only when type is `custom`** |
  | `coarse` | ±24 semitones, a slider | always |
  | `fine` | ±100 cents, a slider | always |
  | `phase` | 0-360 degrees, a slider | always |

  **Tone holds one string where this holds two fields.** A partial count is spelled into
  the type itself — `"sine4"` — and `custom` means the shape is read off the `partials`
  array instead of a named curve, which is why setting `partials` forces the type to
  `custom` and makes the count read-only. Composing Tone's string back out of the two
  belongs with building the node; parked as a `[WIP]`.
- **`ChannelModule`** — a `volume` in **decibels** (-60 to +6, unity at 0) and a `mute`
  checkbox as controls, and two in ports: **`pan`** (−1 hard left to +1 hard right, in
  hundredths), which is drivable and carries its own field, and **`input`**, an audio
  input carrying no control and sitting at the very bottom of the block. **Its level
  meter is on the `output` line**, so what leaves the module and the jack it leaves by
  are read together. The volume reads two ways like a `VCO`'s parameters, its name
  being the switch, and its reading carries a `+` only above unity, where the channel
  genuinely adds gain.

  **`mute` is not drivable and cannot be made so** — Tone's is a plain boolean accessor,
  with no `Param` for a cable to reach. Its drivable equivalent is a
  gain going to zero, which is an `Envelope`'s and a `VCA`'s job rather than a
  checkbox's.

- **`ScopeModule`** — **its out replicates its in exactly**, a unity gain with an
  analyser tapped off it, so it reads a patch without altering it the way a scope's thru
  does. One pair, a signal in and out, plus two ins that have no out: a `note-stream` and
  a `numeric`, since an out port already feeds as many destinations as it likes and a thru
  buys an event nothing.

  **The signal in is read twice over**, which is the whole reason the gate strip survived
  the gate pass: the oscilloscope covers twenty milliseconds, where a gate's length is
  read in seconds. So the same voltage is also thresholded at zero and drawn as a **band
  six seconds wide**, newest at the right — open and closed as a word says nothing about
  a voice being stolen, and this does. **Both timelines are counted in seconds, never in
  frames** — a frame is 1/60 of a second on one screen, 1/120 on another and a tenth of
  one in a backgrounded tab, so a strip measured in frames covered a different span on
  every machine and said so nowhere. Each sample is stamped and leaves by age, a gate bar
  is as wide as the time it covered, and each strip states its span beside its reading. Three readings, **shown together rather than chosen between**, because they
  answer different signals: `value`, the mean of the waveform buffer, is the whole of a
  control signal where the buffer holds one number and averages to nothing on an audio
  one; the `scope` is what to read an audio signal by; the meter says how loud it is.
  The scope draws straight to its canvas rather than through state — sixty renders a
  second to move a line is work nobody needs done — and is sized in device pixels so a
  two-pixel line is not drawn blurred on a dense screen.
- **`VcaModule`** — one signal in, the same signal out, scaled between silence and unity.
  It is what an `Envelope` opens and closes, and the gain knob needs nothing done to it
  for that: a cable takes the place of the control it lands on.

  **Unity is the ceiling**, whatever the name says: a voltage-controlled amplifier
  attenuates, louder than the source is `Channel` and `Master`'s business the way it is a
  rack's mixer and output stage, and inversion is an attenuverter's. The wide range this
  block once carried belonged to the scaling that now lives at the destination jack.

  **Its `gain` is a drivable in and the units do not lie**: `Tone.Gain`'s is a
  `Param<"gain">`, linear on both sides, so a cable adds to the control in the same terms
  rather than through a conversion only one of them goes through. It is the one parameter
  of this kind that needed no numeric jack.
- **`ClipperModule`** — the ceiling as a block. A rail is what it models: an output stage
  driven past its supply flattens, and that flattening is the whole of the sound. `drive`
  is a drivable in and **the one place a block goes above unity**, since pushing a signal
  into the ceiling is where the harmonics come from and the shaper after it is what
  brings the output back under. `curve` picks the exact corner or a rounded knee;
  `oversampling` picks `none`, `2x` or `4x`, a corner folding harmonics back under
  Nyquist as grit and `4x` being where the cost sits. The curve itself lives in
  `clipping/`, which `Merger` and `Numeric -> CV` call with no drive at all.
- **`EnvelopeModule`** — the block that ends a note. A gate says when, this says how, and
  what comes out is **full scale**, so it drives a `VCA`'s gain, a filter's cutoff or a
  pitch and the patch says which. `Tone.Envelope` runs 0 to 1 and a cable carries -1 to
  +1, so a `GainToAudio` sits between the two: closed is the bottom of whatever it drives
  and the peak is the top. Without it an envelope at rest left a `VCA` at half gain, which
  is a note that never ends. **`Tone.Envelope` and not
  `Tone.AmplitudeEnvelope`**: the second is an envelope fused with its own gain stage,
  sitting in the audio path, which no rack has and which would make the `VCA` beside it
  redundant. Nothing audio passes through it. Its four stages are plain Tone properties
  rather than `Param`s, so each takes a **sampled** jack — nothing for a `connect()` call
  to reach, so the voltage is read once a frame and written through the setter.

  **Its `gate` in is a signal in**, and the crossings of zero are what it acts on: any
  voltage opens it, a keyboard's voice as much as a square oscillator. Tone's envelope
  opens on a method call rather than on a voltage, so something has to watch the wire,
  and that watch runs in the audio thread rather than once a frame — see « The gate »
  above. The same hole still takes a whole `note-stream`, which opens on the first note
  held and closes on the last released, so a second note under the first does not restart
  the attack.
- **`SplitterModule`** — one signal to several destinations, each **at its own depth**. A
  plain split would be ceremony, since an out port already feeds as many places as it
  likes; what earns the block is the level on every branch — one modulation source
  reaching three parameters by three different amounts, set here rather than through
  three blocks of arithmetic in the way. The level runs to −1 as well as +1, so a branch
  can be inverted: a rack calls that an attenuverter, and it is how one source makes a
  filter fall as a pitch rises. Outputs grow one past the last in use, as a merger's
  inputs do.

  **Its out bands carry a control**, which out bands otherwise never do — an out has
  nothing to set, except here, where what it puts out is exactly the thing being set.
- **`PolyVcoModule`** — one set of controls, several oscillators. Every voice is
  the same waveform, the same partials, the same phase and the same detune; only its
  pitch differs, which is the point — a chord is one instrument played several times
  over, not several instruments that happen to agree. **Both kinds of out earn their
  place**: `output` is the voices summed, for the common case where a chord goes to one
  channel, and the per-voice outs are what a voice needs the day it has its own envelope
  and gain. Nothing stops a patch using some of each. Its pitch ins grow the way a
  merger's inputs do, one free past the last in use, and each scales what lands on it the
  way a `VCO`'s does. **It carries no tuning of its own**, every voice being built at
  concert pitch with no control saying otherwise — parked as a `[WIP]` and owed.
- **`MergerModule`** — one jack, one cable, so summing is a module rather than a
  property of a port. It carries **one free input past the last one in use**: a cable
  landing on the last free input grows another, cutting one takes back the free inputs
  behind it, and a gap left in the middle stays a gap — so cutting a cable never shifts
  the ones below it onto other bands. Its input count is derived rather than held: the
  last input in use, plus one. **Each input carries its own level and the sum clips at
  full scale**, which is the active mixer: unity per channel, a knob to set it by, and the
  rail as the backstop, since two full-scale sources would otherwise reach ±2 with every
  control untouched. The level is a control rather than a jack because a
  voltage-controlled level is a `VCA`, which is its own block and belongs before this
  one.
- **`MasterModule`** — the last brick before the speakers: it is the module that holds
  `Tone.getDestination()`, so it has **no out port at all**, and its meter sits with its
  controls for want of an out band to hang it from. Fixed at the artboard's corner, never
  placed, never deleted, exactly one. It also reads the audio context's state, since a
  browser keeps a page silent until someone has touched it.

  **It carries a `balance`, not a pan, and the difference is not cosmetic.** A
  `StereoPannerNode` fed a *stereo* signal does not attenuate a side, it **moves** it —
  at hard right its output R is L+R and its L is silence — so a master panner would erase
  whatever the channels below it had placed. A balance attenuates the opposite side and
  leaves the image where it is, which is what the knob on a desk's master does: a `Split`
  into two gains moving against each other, back through a `Merge`. The `Channel` at the
  head of that chain is pinned centre and is there for its volume, its mute, and for
  making a mono source stereo before it is split in two.

  **Balance takes a cable all the same**, two gains being no obstacle: the hole fans out
  to a shaper per side, each carrying that side's own law, so one cable moves both gains
  the way the knob does. The two laws are one function each, read by both the number
  written to the gain and the curve a cable travels through.

**`components/LevelMeter/`** draws a level the way a desk does: twenty small rectangles,
green while there is headroom, amber over the last twelve decibels of it, red past unity
where the strip is adding gain it cannot give back. The colors are literal — a lit
segment's class says which of the three it is, rather than a value being computed into a
colour.

**It reads one row per channel, and the meters feeding it are built with
`channelCount: 2`.** Tone's `Meter` defaults to one channel, and its `Analyser` reaches
that channel through a `Split` wired to index 0 — so a one-channel meter reads the
**left** alone, and a signal panned hard right registers as silence. Two rows share one
fixed height, so a stereo pair reads as two thin bars without the band changing size.

**The meters read silence**, and will until something upstream produces a signal. What
drives them then is a `Tone.Meter` fed by the strip's own gain and polled on
`requestAnimationFrame` — Web Audio analysis is pull-based, so there is no event to
subscribe to.

**The artboard opens as a monophonic synthesizer**, which is the smallest patch that
plays a note: a `Keyboard` of one voice, a `VCO`, an `Envelope`, a `VCA` and the `Master`,
wired `pitch -> frequency`, `gate -> gate`, `VCO -> VCA`, `Envelope -> gain` and
`VCA -> input`. `INITIAL_MODULES` and `INITIAL_CONNECTIONS` in `App` are that board, and a
new module kind no longer appears on it for free — it is a chain rather than an inventory,
so a kind that belongs on it is put there. The board opened with one of every kind until
2026-12-09, which showed the whole rack and played nothing.

**No `Channel` on it**, deliberately: a channel is a mixer strip and there is one source
to mix. The `Master`'s own volume opens at **-12 dB** rather than unity, which is the room
a second voice needs when it is added.

The `y` of each module cannot be written down — a module's height is whatever its contents
come to, and only the browser knows it — so one effect runs when every module has answered
with a height and drops each into whichever column is then the shortest. It runs once: a
module's place is the user's from that point, and loading a patch closes it for good, a
patch carrying positions of its own.

# Roadmap

| | scope | what to do |
| --- | --- | --- |
| 1 | taxonomy | **Three kinds of block, a visual style each** — REAL (`VCO`, `VCA`, `Master`…), COMPOSED (`PolyVco`), NUMERIC (`Math`, the two converters). A real module takes numeric inputs **without becoming numeric**: a knob being automated breaks nothing |
| 2 | modules | **Go up the chain**, each designed when it is wanted rather than ahead of it, and each built from Tone's *components* tier rather than `Tone.Synth` so the modular metaphor stays literal. Filter, LFO and noise first. Then a **`Delay`**, which `canConnect`'s `DELAYING_SYNTH_MODULE_KINDS` is waiting for — the list is empty, so every audio loop is refused until one exists. **A sampled jack belongs in that same list**, and **a gate jack with it**: both are dead ends — the voltage arrives and nothing comes out the other side — so they break a loop as surely as a numeric hop does, and a cable back into either is refused today. Then a **`Limiter`**, the honest form of the fit-the-signal-in option: a static scale is `IN / peak` in a `Math` block already, so what is missing is the one that tracks the peak and reduces gain over an attack and a release. And the three colors the `Clipper` does not cover, each a chosen component rather than a ceiling being hit: **`Overdrive`**, whose knee is a curve because diodes conduct gradually, **`Saturator`**, which compresses peaks progressively from well below full scale the way tape and a transformer do, and **`Wavefolder`**, which reflects the signal back down instead of flattening it, so one cycle comes out with several peaks |
| 3 | transport | **Replace the console with a network transport**, once `mf-cli` has a sequencer to send from. `midi/`'s `logMidiNoteEvent` is the single seam: the event shape is already the message |
| 4 | polyphony | **Voice allocation is done**, in `voices/`, and the keyboard exposes one pitch/gate/velocity band per voice. What is left is the other half: one chain is one voice, as in hardware, so N voices means N copies of `VCO` + `Envelope` + `VCA`, and duplicating a subgraph by hand is miserable. `Tone.PolySynth` sidesteps it by wrapping an *instrument*, never a graph assembled by hand |
| 5 | jacks | **Parameters with no jack at all**, which look like oversights rather than decisions: `Merger`'s and `Splitter`'s per-input levels, and `PolyVco`'s `partials`, `phase` and `detune` — three continuous `Param`s with nothing on them. `Scope`'s two numeric bounds left this row on 2026-12-09, deleted with the numeric band rather than given jacks |
| 6 | voices | **Shrinking a keyboard's voice count strands the cables plugged into the voices that vanish.** `voiceCount` disposes every voice `Signal` and rewrites the out-port list, and nothing prunes the connections that pointed at what is gone. **A cable on `voices` since 2026-12-09 makes this cheap to trigger**: an LFO on that hole rebuilds the whole voice bank — and every one of the keyboard's own jacks with it — each time it crosses a band |
| 7 | resilience | **One bad value still freezes every effect in the rack.** A throw inside a `useEffect` leaves Preact's `afterPaintEffects` queue non-empty, so `afterPaint` never schedules another flush and no effect anywhere runs again — which is how a single `sine1.6` took the whole app down on 2026-12-09. An error boundary is a disproportionately small price for that |
| 8 | modules | **A comparator**, the one thing the deleted `Numeric -> Gate` was never replaced by: CV in, ±1 out, a threshold and **a hysteresis**, so a slow LFO crossing the line does not chatter on it. Nothing needs it to reach a gate — every hole takes a voltage now — so it is a shaping block rather than an adapter, and **it cannot be a `Math` formula**: a hysteresis is state, and a curve holds none |
| 9 | modules | **A `Quantizer`**, deferred on 2026-12-09 rather than dropped. Not the quantizing behind a discrete jack, which is done and lives in `control-scale/` — this is the musical block: CV in, CV out, snapped to a grid, so an LFO into a `VCO`'s `coarse` comes out an arpeggio instead of a glide. A chromatic grid first, then a scale, and it belongs with the `mf-tools/music` conversation rather than ahead of it |
| 10 | fields | **A number field still sends what was typed, unrounded and unclamped.** Typing `1.6` into `partials` reaches Tone and throws the way the slider used to. Quantizing on every keystroke is not the answer — on a control whose minimum is 20, the first `4` of `440` becomes `20` and the field rewrites under the hand — so it wants normalising on commit rather than on input |
| 11 | transports | **`note-stream` is the only thing left on `events/`, and its two readings both throw away what makes it one** — the `Envelope` opens once for a whole chord and the `Scope` prints the last event. That one bit is already on the voice gates. So its future is row 4's: **`PolySynth` is the only consumer that would read it as a stream**, and if polyphony becomes N copies of a chain fed by the voice bands instead, note-stream has no future consumer and `events/`, `PortEvent` and every `registerModuleEvents` call go with it. Either way it should be renamed **`notes`**, which is what its own port is already called — `midi` promises a protocol it does not speak, carrying a resolved frequency in hertz rather than a tuning-agnostic note number, and that name is wanted free for a real Web MIDI device. `CableKind` is a bijection with `SignalKind` and has been since the gate pass, so it is a renaming and not a coarsening until a second event kind exists. Raised on 2026-12-09, nothing decided |

**The modular pass closed on 2026-12-08**, and what it settled is described above rather
than here: the `Clipper` and the curve every ceiling calls, the `Envelope` that ends a
note, `Amplifier` → `VCA` at unity, `Oscillator` → `VCO` without level or mute,
`Visualizer` → `Scope`, coarse and fine tuning in semitones and cents, and the reference
narrowed to 400-480 Hz with a jack of its own. The scope's timelines became time-based
and `canConnect` stopped allowing audio loops in the same pass.

**What a jack may do was settled on 2026-12-08 and the whole app brought to it**, after a
first attempt had quietly made a cable sum with the control beside it: a cable carries
-1 to +1 and nothing else, the jack converts through the parameter's own `ControlScale`,
the slider travels in full scale and converts through the same one, and a cable and a
control never both reach a parameter. It is written in [`CLAUDE.md`](./CLAUDE.md), which
is the file to read before touching a drivable parameter.

**Ten parameters moved from numeric to CV on 2026-12-09**, which is every continuous one
that could go: a `VCO`'s `coarse`, `fine` and `phase`, an `Envelope`'s four stages, a
`Keyboard`'s `velocity` and `reference`, and the `Master`'s `balance`. Two things came out
of it and both are in `CLAUDE.md` — a **sampled jack** for the parameters no `Param`
stands behind, reading the same `ControlScale` a shaper jack would, and the rule for **two
parameters landing on one `Param`**, each speaking once. It also answered the question
this paragraph used to leave open: a `VCO` bends a note a keyboard is deciding through
`coarse` and `fine`, which now take cables of their own, and `frequency` is untouched.

**The remaining twelve followed the same day**, so every parameter but three is now CV.
What unlocked it was deciding that **a discrete jack quantizes for itself**: the two laws
sit in `control-scale/` — equal bands for a choice in a list, the scale's own step for a
whole-numbered quantity — and the second of those caught a live bug, since reading a choice
list as a scale from `0` to `n - 1` had been giving its first and last option half the
band of the rest. The two volumes went with them, which took a topology change rather than
a curve: a decibel `Param` is not drivable, so `strip.ts` drives a plain `Gain` behind the
`Channel` instead.

**A `Quantizer` module is row 9, and it is a separate thing** — the musical block that
snaps a CV to a grid upstream, not a preamble the discrete jacks need. Nothing has to go
through one to reach a waveform.

**Gate stopped being a substance on 2026-12-09**, and the reason is that it never was
one: a gate is a voltage, and what makes it a gate is the receiver reading it against
zero. So `SignalKind` lost `'gate'`, `events/` kept note streams alone, the keyboard's
voice gates became `Tone.Signal`s held at ±1, and `Gate -> Numeric` and
`Numeric -> Gate` were deleted — a threshold each, which the CV pair writes as
`max(0, sign(IN))` and `sign(IN - 0.5)`. What that bought is the thing the event design
made impossible: **a square LFO can open an envelope**, with nothing in between.

What it cost is that a voltage has to be *watched*, where an event was simply received,
and Tone's `Envelope` opens on a method call. Reading the level once a frame would have
put sixteen milliseconds of slack on every attack and a different amount each time, so
the watch went into the audio thread instead — `gate-detector/`, an
`AudioWorkletProcessor` of its own bundle, which finds the crossing sample by sample and
reports **the moment it happened**. Scheduling against that moment plus Tone's lookahead
lands ahead of the clock, so what is left is a constant offset — the same one
`triggerAttack()` already carried — and no jitter at all. Two things fell out of it: a
level must hold for two milliseconds to count, which is what keeps a `VCO` in a gate hole
from asking for nine hundred attacks a second, and a retrigger became a dip with a real
duration, since ±1 written in one breath leaves no edge to see.

Three parameters stayed numeric for the rest of that day, and then `numeric` itself went.

**A module became a stack of rows of one height on 2026-12-09**, which is written in
[`CLAUDE.md`](./CLAUDE.md) because it is a rule and not a feature. `MODULE_ROW_HEIGHT` is
the only height in a module now — the header, the out bands, the control rows and the in
bands all stand in it — so **a module can only grow by a whole row**, and nothing inside
one can move the module below it. What that cost is the twelve module stylesheets that
each said `display: flex`, `align-items: center` and a name-column width in their own
words: the row, its name column and its reading column are the frame's, as `ModuleRow`,
`ModuleRowName` and `ModuleRowValue`, and five modules now have no stylesheet at all.
Anything taller takes **whole rows** — a scope's oscilloscope is three and its gate strip
is one — and the expression help, the only content in the rack that genuinely wraps, gets
two rows and a scrollbar. The `Keyboard` was the case the rule was read off: a row per
control, a row saying `shortcuts`, a row per shortcut, a row per voice, and `held` last.
**`held` stays**, and not as a repeat of the voice rows: `steal` and `ignore` both leave a
key held that no voice is playing, and that row is the only place it shows.

**`numeric` was deleted on 2026-12-09, and a curve is what replaced it.** It had carried
a plain number in a parameter's own units — the way a parameter with no `Param` was reached
before `createSampledControlJack` existed — and once every parameter took a voltage it was
carrying nothing but the traffic between its own blocks. So `numeric/`, `CV -> Numeric`,
`Numeric -> CV`, the `numeric` signal and cable kinds and the `Scope`'s numeric band went
together, and **the `Scope`'s two bounds left the roadmap by deletion** rather than by
being given the jacks they were owed: a number has no natural range and needed to be told
one, where a voltage's range is ±1 and always was.

**What replaced the three blocks is one `WaveShaper`.** An expression is a pure function of
one input, which is exactly what a shaper's curve is, so `Math` bakes the formula into 4096
points and runs it **per sample** rather than once a frame. It stopped being a control-rate
adapter and became a shaping block: `abs(IN)` is a rectifier, `sign(IN)` a squarer,
`IN*IN*IN` a distortion — and it took the `ceiling` choice from the block it replaced, plus
an `oversampling` one, since a formula can now put a corner into audio. Two costs, both
real: every value crossing a cable is clamped to ±1, so a calculation whose intermediate
leaves full scale has to live inside one block's steps instead of across two chained
blocks; and a discontinuous formula has its jumps interpolated over one curve step. A third
thing follows and is worth knowing — **`Math` is an audio hop now**, so a loop through one
is refused where the numeric hop used to break the cycle. That is row 2's `Delay` to fix,
not a regression to chase.

**The three booleans lost their jacks rather than gaining CV ones**, which closed the
roadmap row that asked for the opposite. A mute is the page's own switch the way the
toolbar's `sound off` is, and a patch able to mute a channel through a cable can silence
itself in a way nothing on the board explains. `ToggleField` is a control and never a
reading now, which is what lets it be one tag.

**A cable's colour became its own on 2026-12-09.** Each one draws at random from
[`cable-color/`](./src/cable-color/index.ts) when it is made and carries the name in the
patch file, so a board looks the same the next time it is opened. With two substances left
a colour per kind said almost nothing; a colour per cable says what a patch of thirty wires
needs said, which is **which end of this is which**. The bank is **the CSS named colours
split in two at CIE lightness 50** — nothing straddles it, 48.3 against 50.6 — because a
cable has to read against the board it is drawn on: a light board draws from the dark bank,
and `BOARD_GROUND` is the whole of the change when a dark mode arrives. `black` and `white`
are out, being the page's own ink and ground, and of the two names CSS spells twice `aqua`
and `fuchsia` are kept.

**So a jack's ring is black again, every one of them.** It wore its kind's colour, and a
ring matching a colour no cable has any more matches nothing — what a hole accepts is its
name's business, and the board says so the moment a cable is in hand. What is left of the
page's own palette is `--driven-gauge-color` and `--error-color`, neither of which is a
cable's.

**The `Scope` stopped reading an empty hole on 2026-12-09.** An unconnected in port reads
zero, and zero is what `gate/`'s law calls open, so its gate strip painted a permanent
`on` for a cable nobody had plugged in. There is no reading to take at all until a cable
is in: every reading says `--`, the canvases hold nothing, and the histories are dropped
rather than drawn — each hole answering for its own, so a numeric cable alone still
plots.
