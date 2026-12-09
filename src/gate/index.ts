/** **A gate is a voltage and nothing else.** It travels on an ordinary signal cable at
 * full scale, and what makes it a gate is only how the receiver reads it: **below zero is
 * shut, zero and above is open**. So a square oscillator, a comparator and a keyboard's
 * voice all drive one, with nothing in between to convert.
 *
 * Nothing here imports anything. The gate detector runs in an `AudioWorkletGlobalScope`
 * and is bundled on its own, so the law it reads has to be reachable without pulling Tone
 * in behind it. */

export const GATE_OPEN_VALUE = 1
export const GATE_CLOSED_VALUE = -1

export function isGateOpenAtFullScale (fullScaleValue: number): boolean {
  return fullScaleValue >= 0
}

/** How long a level has to hold before it counts as a crossing. **It is what keeps an
 * audio-rate signal out of a gate hole**: a cable now fits every one of them, and a 440 Hz
 * square alternates every 1.1ms, so without this a `VCO` patched into an envelope would
 * ask for nine hundred attacks a second. Nothing that fails to hold is reported at all,
 * which is why a fast signal reads as silence rather than as a flood.
 *
 * The cost is that every crossing is confirmed this late — a constant two milliseconds,
 * and the crossing's own time is what gets reported, so the delay never reaches the
 * scheduling. */
export const MINIMUM_GATE_HOLD_SECONDS = 0.002

/** What a voice being handed a new note without being released comes to, now that a gate
 * is a voltage: a dip of real duration, since -1 and +1 written in one breath leave no
 * edge for anything to see. Longer than the hold above, or the detector would discard it
 * as a glitch. */
export const GATE_RETRIGGER_DIP_SECONDS = 0.005

export const GATE_DETECTOR_PROCESSOR_NAME = 'gate-detector'

/** What the detector posts out of the audio thread: the state it settled on, and **the
 * moment the voltage actually crossed** rather than the moment the message landed. The
 * second is what makes the reading jitter-free — the receiver schedules against the
 * crossing, not against its own frame. */
export type GateCrossing = {
  isOpen: boolean
  atSeconds: number
}
