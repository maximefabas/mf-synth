import { type JSX } from 'preact'
import { useState } from 'preact/hooks'
import {
  BASIC_OSCILLATOR_TYPES,
  type BasicOscillatorType,
  isBasicOscillatorType
} from '../../synth/index.js'

const DEFAULT_OSCILLATOR_TYPE: BasicOscillatorType = 'sine'

export function OscillatorControls (): JSX.Element {
  const [oscillatorType, setOscillatorType] = useState(DEFAULT_OSCILLATOR_TYPE)
  return <select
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
}
