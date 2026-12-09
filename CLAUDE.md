# mf-synth — conventions

Refines the conventions at the root of `maximefabas/`; it does not override them. What
this project is, how to run it and what is left to do live in [`README.md`](./README.md).

## No Tone.js shorthands

Tone's constructors accept a positional shorthand and an options object; **only the second
is used here**, so what a value sets is named at the call site.

```ts
new Tone.Oscillator({ frequency: 440, type: 'sine' })   // and never (440, 'sine')
```

Same for routing: `connect(Tone.getDestination())` rather than `toDestination()`, and
successive `connect()` calls rather than `chain()`.

## A jack and its control are one quantity

**This is the rule the whole patchboard rests on, and it was broken once already.** Read
it before touching any drivable parameter.

**A cable carries -1 to +1. Always, everywhere, whatever it is going to drive.** Full
scale is the only thing that travels on a signal wire, so any out can meet any in and the
two will mean the same thing. A cable never carries hertz, cents or decibels.

**The jack converts, not the cable.** Behind every jack sits a conversion stage, and
[`src/audio/`](./src/audio/index.ts) builds it two ways depending on what the parameter
is:

| | behind it | the conversion is |
| --- | --- | --- |
| `createControlJack` | a `Param` — a frequency, a gain, a detune | a `WaveShaper` whose curve comes from the `ControlScale`, summed into the `Param` |
| `createSampledControlJack` | a plain JS property — an envelope stage, a phase, a waveform, a count | a node that goes nowhere; `useDrivenControlValue` taps the cable's source once a frame and the number goes through the setter |

Neither can leave the scale: a shaper clamps its own input, and the sampled one clamps in
`valueAtFullScale`. What a sampled jack gives up is the rate, and that is all — nobody
modulates an attack time at audio rate, which is why the parameters with no `Param` are
also the ones that never needed one.

**The jack and the control beside it cover exactly the same amplitude**, because both are
read through that same `ControlScale`:

| reads the scale to | |
| --- | --- |
| the jack | build its conversion curve |
| the slider | place its handle, travelling in full scale like the cable |
| the number field | print the converted figure, and parse one back |

A slider does not travel in hertz. It travels from -1 to +1 and the conversion happens
after it, exactly as it does for the cable — which is why the two cannot drift apart. The
reading beside it, and a figure typed into it, are in the parameter's own terms.

**One speaks at a time, and never both.** Web Audio *adds* a connected signal to a
parameter's own value, so a jack that merely connected would sum with the slider beside
it. It does not: the jack's gate is open only while a cable is in, and the parameter's own
value is zeroed for as long as that lasts.

```ts
jack.gate.gain.value = isDriven ? 1 : 0
param.value = isDriven ? 0 : controlValue
```

A sampled jack has no gate to open, so the exclusion is the same thing said in JS: the
value in use is the cable's when a cable is in and the control's otherwise, never both
added.

```ts
const attackInUse = drivenAttack ?? attackSeconds
```

**Never a sum, never a modulation around a base, never an offset.** A cable and a control
are two ways of setting one thing. If a parameter is ever wanted as « the knob, plus what
a cable brings », that is **two parameters** and it needs two jacks, named as such — not
one jack quietly doing both.

### Two parameters on one `Param`

A `VCO`'s `coarse` and `fine` both land on `oscillator.detune`, and a `Master`'s `balance`
lands on two gains at once. That is allowed, and it is not an exception — **each parameter
speaks into the `Param` exactly once**, as a value while its own jack is empty and as a
signal while a cable is in. What the `Param` holds is the sum of the undriven ones:

```ts
detune.value = (isCoarseDriven ? 0 : coarseSemitones * CENTS_PER_SEMITONE)
  + (isFineDriven ? 0 : (detuneCents ?? 0))
```

Two consequences worth knowing before building another one. A parameter whose terms are
not the `Param`'s units converts **twice** — the shaper into semitones, then a `Gain` into
cents — rather than having its scale rewritten into the `Param`'s units, because the
slider reads that same scale. And a parameter that is not one quantity at all gets one
jack per law it drives: `balance` fans its hole out to a shaper per side, each built with
`controlCurveOf` from that side's own function.

**What a reading shows under a cable is the converted value** — 220 Hz, never 0.35. The
module samples full scale off the cable and puts it through `valueAtFullScale` before
handing it to the field, which is the same function the jack's curve was built from.

### What this costs, and why it is worth it

A control's range stops being free: it *is* what a full-scale cable reaches. An
oscillator's frequency covers ten octaves because that is the audible range and because a
fifth of full scale then lands on exactly one octave — it does not cover 1 Hz to 20 kHz
because that number looked generous. **Pick the range for what a cable should reach**, and
the slider follows.

### A discrete parameter, and the quantizer behind its jack

**A cable reaches a waveform, a note priority, a voice count — everything.** A parameter
being discrete changes what the jack converts by, and nothing else: the hole still takes
full scale, the sampled jack still reads it once a frame, and the control beside it still
covers exactly the same amplitude. **The quantizing is the jack's own**, in
`control-scale/`, which is why no module needs a quantizer upstream to be reachable.

**There are two laws, and picking the wrong one is the mistake to avoid.**

| | the law | why that one |
| --- | --- | --- |
| **a choice in a list** — a waveform, a curve kind, a priority, a temperament, a pitch class | `choiceIndexAtFullScale`: the *count* divides full scale into `n` equal bands | there is no distance between `square` and `sawtooth` to preserve, so what matters is that a sweep dwells as long on the first option as on any other |
| **a whole-numbered quantity** — a partial count, a voice count, an octave | `steppedValueAtFullScale`: the `ControlScale` read as usual, then landed on its own step | here `min` and `max` are real figures a slider has to reach, so the cable is read exactly as the handle is |

Reading a choice list as a scale from `0` to `n - 1` and rounding is the trap, and it was
the code until 2026-12-09: it gives the first and last option **half the band of the
rest**, so a triangle sweeping five waveforms spent half as long on `sine` as on `square`.

`audio/`'s `useDrivenSteppedControlValue`, `useDrivenChoiceIndex` and `useDrivenChoice`
are the three readings of those two laws, and a module takes the value the same way an
`Envelope` takes an attack — `const typeInUse = drivenType ?? oscillatorType`.

### A gate is a voltage, and the law is zero

**There is no gate cable and there is no gate kind.** A gate travels on an ordinary signal
cable at full scale, and what makes it a gate is only how the receiver reads it: **below
zero is shut, zero and above is open**. `gate/` holds that law, the values ±1 a gate out is
written with, and nothing else — it imports nothing, because the detector below has to
reach it without Tone coming along.

That is the hardware reading, and it is what lets a square oscillator, a comparator, a
sequencer and a keyboard's voice all open an envelope with no adapter between them. It was
not always so: a gate used to be a JS event on `events/`, which is why that file now
carries note streams alone.

**A gate out is scheduled, never assigned.** `audio/`'s `writeGate` clears the schedule
and sets the value at a time, because `writeGateRetrigger` books two events — and a
release arriving inside a dip would otherwise be overtaken by the reopening already on the
books. **A retrigger is a dip with a duration**: -1 and +1 written in one breath leave no
edge for anything to see, so `GATE_RETRIGGER_DIP_SECONDS` is real time on the wire.

**The time to write one at is `Tone.immediate()`, never `Tone.now()`.** The second is a
lookahead into the future, and a gate written there opens a hundred milliseconds after
the pitch beside it, which is assigned. Worse, the detector would faithfully report that
future crossing and `gateCrossingTime` would add a second lookahead on top of it.

**A gate in is watched in the audio thread, not read once a frame.** A gate's whole
substance is *when*, and `requestAnimationFrame` can only say which frame it crossed in —
sixteen milliseconds of slack, a different amount every time, heard as a loose attack.
So `createGateJack` puts an `AudioWorkletProcessor` behind the hole:
`gate-detector/` examines the voltage sample by sample and posts each crossing out
**with the moment it happened**. The receiver schedules against that moment plus Tone's
lookahead — `gateCrossingTime` — which lands ahead of the clock and so carries a constant
offset instead of a varying one.

Two things follow, and both are load-bearing:

- **A level has to hold to count.** `MINIMUM_GATE_HOLD_SECONDS` is what keeps an
  audio-rate cable out of a gate hole: a cable now fits every one of them, and a 440 Hz
  square alternates every 1.1ms, so a `VCO` patched into an envelope would otherwise ask
  for nine hundred attacks a second. Anything that fails to hold is never reported, so a
  fast signal reads as silence rather than as a flood — and the retrigger dip has to be
  longer than it.
- **`gate-detector/` is a bundle of its own and nothing imports it.** It runs in an
  `AudioWorkletGlobalScope`, so it is a second entry point in `scripts/build-src` landing
  at `dist/gate-detector.js`, which `audio/` hands to `addAudioWorkletModule`. Importing
  it from the page would be a mistake the type system cannot catch.

### Where the exceptions are, and they are not exceptions

**A volume is a gain stage of its own, not a `Channel`'s `volume`.** Tone's is a
`Param<'decibels'>`, so the parameter a cable actually reaches is the raw `GainNode.gain`
underneath and a shaper feeding it decibels would be feeding a linear gain. Worse, Tone
spells mute as `volume.value === -Infinity`, which is exactly the value that would zero a
decibel parameter — a driven volume would read as muted and be undone the next time
`mute` was touched. So `strip.ts` puts a plain `Gain` behind the `Channel` and drives
that: a linear parameter, zero is silence, and the decibels the slider reads are converted
on the way in. **A decibel `Param` is not drivable, and the way round it is a node of your
own rather than a cleverer curve.**

**A toggle takes a voltage read by the gate law.** A `Channel`'s and a `Master`'s `mute`
and a keyboard's `retrigger` each have a sampled jack, read by `useDrivenSwitch`: zero and
above is on, below zero is off — the same reading a gate gets, so a square or a keyboard's
gate can flip one with nothing in between. Under a cable `ToggleField` gives way to an
`on`/`off` reading, as a number field does.

**A `Param` whose range does not reach zero is held at its floor instead.** A
compressor's ratio starts at 1 and Tone refuses anything below a native node's range, so
emptying it for the cable would throw. `createFloorControlJack` holds the parameter at the
floor while a cable is in and its curve carries only what lies above it — the two add up to
the scale's figure, and the exclusion holds just as it does at zero.

An audio input is not a parameter: it carries full scale because that is what a signal is,
and there is nothing to convert.

### `numeric` is gone, and a curve is why

**There were three transports and there are two.** `numeric` carried a plain number in a
parameter's own units, which was how a parameter with no `Param` was reached before
`createSampledControlJack` existed. Once every parameter took a voltage it was carrying
nothing but the traffic between its own blocks, and on 2026-12-09 those blocks went with
it: `CV -> Numeric`, `Numeric -> CV`, `numeric/`, the `numeric` signal and cable kinds,
and the `Scope`'s numeric band and its two bounds.

**What replaced all of it is a `WaveShaper`.** An expression is a pure function of one
input, which is exactly what a curve is, so `Math` bakes the formula into 4096 points and
runs it **per sample** instead of once a frame. Three things fall out of that and all
three are gains: `abs(IN)` is a rectifier where it used to be a control-rate adapter, a
non-finite point is caught while baking rather than poisoning a live `Param`, and the
full-scale ceiling is applied to the curve once.

Two costs, and they are real. **Every value crossing a cable is clamped to ±1**, so a
calculation whose intermediate leaves full scale has to live inside one block's steps
rather than across two chained blocks. And a **discontinuous** formula has its jumps
interpolated over one curve step — the same compromise `clippingCurve('hard')` already
makes.

**A curve cannot hold state.** So what belongs in `Math` is anything answering one input
with one output, and nothing that remembers: a comparator with a hysteresis is a block of
its own for exactly that reason.

## A cable's colour is its own

**Every cable draws a colour at random when it is made**, out of
[`cable-color/`](./src/cable-color/index.ts), and carries it in the patch file so a board
looks the same the next time it is opened. It is **not** a colour per kind: with two
substances left, a voltage and a note stream, a colour per kind said almost nothing, where
a colour per cable says the thing a patch of thirty wires needs said — which end of this
is which.

Two consequences, and the first is the one to remember:

- **A jack's ring is black, every one of them.** It wore its kind's colour, and a ring
  matching a colour no cable has any more would be matching nothing. What a hole accepts
  is its name's business, and `portAvailabilityOf` says so the moment a cable is in hand.
- **A marker cannot inherit the stroke of the line it caps**, so the artboard declares one
  arrowhead per colour *on the board* and each line points at its own. One per colour and
  not one per cable, since two cables that drew the same colour can share one.

**The bank is split in two at CIE lightness 50** — `DARK_NAMED_COLORS` and
`LIGHT_NAMED_COLORS` — because a cable has to read against the board it is drawn on. A
light board draws from the dark bank; a dark one would draw from the light bank, and
`BOARD_GROUND` is the whole of that change when a dark mode arrives. Nothing straddles the
line: 48.3 is the lightest of the dark bank and 50.6 the darkest of the light one.

`--driven-gauge-color` and `--error-color` in [`src/styles.css`](./src/styles.css) are what
is left of the page's own palette, and neither is a cable's: the first is the gauge that
replaces a field under a cable, the second is an unparseable formula and a figure a block
could not answer for.

## A module is a stack of rows of one height

**Nothing inside a module carries a height of its own.** `MODULE_ROW_HEIGHT` in
[`SynthModule`](./src/components/SynthModule/index.tsx) is the only one there is, and the
header, every out band, every control row and every in band stand in it. A module's height
is its row count times that height, so **a module can only grow by a whole row** — which
is what keeps the module below it, and the cables drawn to both, where they were.

So a control row is **not** a `<div>` a module styles for itself. It is `ModuleRow`, and
what it holds comes from the frame too:

| | |
| --- | --- |
| `ModuleRow` | the row. `rowSpan` for something taller, `labelsItsField` for a row whose one field should take the press on its name |
| `ModuleRowName` | what the row is called, in the column every module's names share. Given `onClicked` it becomes the switch that swaps the field beside it for a slider |
| `ModuleRowValue` | the figure the row reads, pushed right so two rows line up on their last digit |

A module's own stylesheet exists only for what is **its** — a keyboard's voice columns, a
scope's canvas, an oscillator's partials field. Five modules have no stylesheet at all,
and that is the sign the row is doing its job: a rule declaring `display: flex`,
`align-items: center` or a name-column width is the frame's and has been written already.

**Anything taller than a row takes whole rows**, never a height of its own: a `rowSpan`,
and the content stretches to fill it. A scope's oscilloscope is three rows and its gate
strip is one. The one thing in the rack whose content genuinely does not fit — the
expression help, which wraps — gets two rows and a scrollbar rather than permission to
push past them.

`--control-height` in [`src/styles.css`](./src/styles.css) is a different quantity and
both are needed: it is the height of the *field* inside a row, so that a slider, a number
field, a select and the reading that replaces any of them under a cable all stand in one
box. The row's height is the frame's; the field's is that.
