# mf-synth — conventions

Refines the conventions at the root of `maximefabas/`; it does not override them. What
this project is, how to run it and what is left to do live in [`README.md`](./README.md).

## A jack and its control are one quantity

**This is the rule the whole patchboard rests on, and it was broken once already.** Read
it before touching any drivable parameter.

**A cable carries -1 to +1. Always, everywhere, whatever it is going to drive.** Full
scale is the only thing that travels on a signal wire, so any out can meet any in and the
two will mean the same thing. A cable never carries hertz, cents or decibels.

**The jack converts, not the cable.** Behind every jack sits a conversion stage —
`createControlJack` in [`src/audio/`](./src/audio/index.ts), a `WaveShaper` whose curve is
built from the parameter's own `ControlScale`. Full scale in, hertz or cents or a gain
out. The shaper clamps its own input, so a cable cannot leave the scale however hard it is
driven.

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

**Never a sum, never a modulation around a base, never an offset.** A cable and a control
are two ways of setting one thing. If a parameter is ever wanted as « the knob, plus what
a cable brings », that is **two parameters** and it needs two jacks, named as such — not
one jack quietly doing both.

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
units, clamped and rounded on the way in by `useNumericControls`. That is a different
transport for parameters no `Param` stands behind — a voice count, an octave, a choice in
a list — and it is **the only place a real value travels down a wire**. Whether it should
also move to full scale is open, and nothing is to be decided about it in passing.

An audio input is not a parameter: it carries full scale because that is what a signal is,
and there is nothing to convert.
