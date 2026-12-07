import { type JSX } from 'preact'
import { useState } from 'preact/hooks'
import { clss } from '@design-edito/tools/agnostic/css/clss/index.js'
import {
  type ModuleFrameProps,
  SynthModule
} from '../SynthModule/index.js'
import {
  BASIC_OSCILLATOR_TYPES,
  type BasicOscillatorType,
  isBasicOscillatorType,
  MAIN_OUT_PORT_NAME
} from '../../synth/index.js'
import './styles.css'

const c = clss('oscillator-module')

const DEFAULT_OSCILLATOR_TYPE: BasicOscillatorType = 'sine'
const DEFAULT_FREQUENCY_HERTZ = 440
const DEFAULT_DETUNE_CENTS = 0
const DEFAULT_VOLUME_DECIBELS = 0
const DEFAULT_PHASE_DEGREES = 0

// [WIP] `partials` and `partialCount` are left out: setting either forces `type` to
// "custom", and Tone also spells a partial count into the type itself ("sine4"), so the
// three are one control rather than three.
export function OscillatorModule (frameProps: ModuleFrameProps): JSX.Element {
  const [oscillatorType, setOscillatorType] = useState(DEFAULT_OSCILLATOR_TYPE)
  const [phaseDegrees, setPhaseDegrees] = useState(DEFAULT_PHASE_DEGREES)

  // [WIP] Read-only until a cable or a base-value control sets them. They are Signals
  // and Params on Tone's side, which is exactly what makes them drivable.
  const frequencyHertz = DEFAULT_FREQUENCY_HERTZ
  const detuneCents = DEFAULT_DETUNE_CENTS
  const volumeDecibels = DEFAULT_VOLUME_DECIBELS

  return <SynthModule
    {...frameProps}
    title='Oscillator'
    outPortName={MAIN_OUT_PORT_NAME}
    inPorts={[
      { id: 'frequency', name: 'frequency', value: `${frequencyHertz} Hz` },
      { id: 'detune', name: 'detune', value: `${detuneCents} cents` },
      { id: 'volume', name: 'volume', value: `${volumeDecibels} dB` }
    ]}>
    <div className={c()}>
      <label className={c('control')}>
        <span className={c('control-name')}>type</span>
        <select
          value={oscillatorType}
          onChange={e => {
            const chosen = e.currentTarget.value
            if (isBasicOscillatorType(chosen)) setOscillatorType(chosen)
          }}>
          {BASIC_OSCILLATOR_TYPES.map(candidateType => <option
            key={candidateType}
            value={candidateType}>
            {candidateType}
          </option>)}
        </select>
      </label>
      <label className={c('control')}>
        <span className={c('control-name')}>phase</span>
        <input
          className={c('control-field')}
          type='number'
          min={0}
          max={360}
          step={1}
          value={phaseDegrees}
          onInput={e => setPhaseDegrees(Number(e.currentTarget.value))}
        />
      </label>
    </div>
  </SynthModule>
}
