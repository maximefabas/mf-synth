import { type JSX } from 'preact'
import { OscillatorModule } from '../OscillatorModule/index.js'
import { type ModuleFrameProps } from '../SynthModule/index.js'
import { OSCILLATOR_FREQUENCY_SCALE } from '../../synth/index.js'

const DEFAULT_FREQUENCY_HERTZ = 440

/** A voltage-controlled oscillator: an `OscillatorModule` over the audible ten octaves,
 * so **`frequency` is where a keyboard's pitch out lands**, in hertz. */
export function VcoModule (frameProps: ModuleFrameProps): JSX.Element {
  return <OscillatorModule
    {...frameProps}
    title='VCO'
    frequencyScale={OSCILLATOR_FREQUENCY_SCALE}
    defaultFrequencyHertz={DEFAULT_FREQUENCY_HERTZ}
  />
}
