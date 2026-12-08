# mf-synth — conventions

Refines the conventions at the root of `maximefabas/`; it does not override them. What
this project is, how to run it and what is left to do live in [`README.md`](./README.md).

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
| `createSampledControlJack` | a plain JS property — an envelope stage, a phase | a node that goes nowhere; `useDrivenControlValue` taps the cable's source once a frame and the number goes through the setter |

**Both read the same `ControlScale`**, so the two kinds of jack promise exactly the same
amplitude and a reader never has to know which one a parameter got. A shaper clamps its
own input, so a cable cannot leave the scale however hard it is driven; the sampled one
clamps in `valueAtFullScale`.

A sampled jack is a **control rate** and that is the whole of what it gives up. Nobody
modulates an attack time at audio rate, which is why the parameters that have no `Param`
are also the parameters that never needed one.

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

### Where the exceptions are, and they are not exceptions

`numeric` cables are not signal cables: they carry a plain number in the parameter's own
units, clamped and rounded on the way in by `useNumericControls`, and they are **the only
place a real value travels down a wire**. What they are *for* changed on 2026-12-09, when
every continuous parameter that could take a cable took one:

- **The discrete parameters**, which is most of what is left — a waveform, a curve kind, a
  note priority, a pitch class, a voice count. A cable into a list of five choices is a
  quantizer's job, and the quantizer is a module rather than a property of a jack.
- **The two volumes**, which could perfectly well be CV and deliberately are not. Numeric
  is the awkward transport: nothing reaches a master volume without someone placing a
  `CvToNumeric` in the path on purpose, and that is the point of leaving them here.
- **The booleans** — two mutes and a retrigger — which are still numeric and should not
  stay that way. A gate already *is* a boolean here, so they are owed a gate jack rather
  than a CV one with a threshold baked in at 0. Not yet done.

So numeric is no longer « the transport for parameters no `Param` stands behind » — a
sampled jack covers those. It is the transport for what should be reached deliberately,
and for what is not a quantity.

An audio input is not a parameter: it carries full scale because that is what a signal is,
and there is nothing to convert.
