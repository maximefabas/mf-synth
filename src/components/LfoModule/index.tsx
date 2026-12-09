import { type JSX } from 'preact'
import { OscillatorModule } from '../OscillatorModule/index.js'
import { type ModuleFrameProps } from '../SynthModule/index.js'
import { type ControlScale } from '../../control-scale/index.js'

/** **A hundred seconds a cycle to a hundred cycles a second**, exponential, so the middle
 * of the travel is one hertz: the slow end sweeps a filter over minutes, the fast end
 * reaches into the low audible range where a modulation turns into a timbre. */
const LFO_FREQUENCY_SCALE: ControlScale = {
  min: 0.01,
  max: 100,
  curve: 'exponential',
  step: 0.01,
  unit: 'Hz'
}

const DEFAULT_FREQUENCY_HERTZ = 1

/** A low-frequency oscillator: an `OscillatorModule` below the audible range, there to
 * move something else — a cutoff, a pitch, a gain. Its out is full scale like any
 * oscillator's, so what it sweeps over is the destination jack's scale and nothing here. */
export function LfoModule (frameProps: ModuleFrameProps): JSX.Element {
  return <OscillatorModule
    {...frameProps}
    title='LFO'
    frequencyScale={LFO_FREQUENCY_SCALE}
    defaultFrequencyHertz={DEFAULT_FREQUENCY_HERTZ}
  />
}
