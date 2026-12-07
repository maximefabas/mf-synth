import { type JSX } from 'preact'
import { useState } from 'preact/hooks'
import { clss } from '@design-edito/tools/agnostic/css/clss/index.js'
import {
  type ModuleFrameProps,
  SynthModule
} from '../SynthModule/index.js'
import {
  isOscillatorTypeChoice,
  MAIN_OUT_PORT_NAME,
  MAX_PARTIAL_COUNT,
  OSCILLATOR_TYPE_CHOICES,
  type OscillatorTypeChoice
} from '../../synth/index.js'
import './styles.css'

const c = clss('oscillator-module')

const DEFAULT_OSCILLATOR_TYPE: OscillatorTypeChoice = 'sine'
const DEFAULT_PARTIAL_COUNT = 0
const DEFAULT_PARTIALS = '1, 0.5, 0.25'
const DEFAULT_PHASE_DEGREES = 0

/** A drivable parameter starts unset: nothing has chosen a base value and no cable
 * drives it yet, so an empty field says more than a number nobody picked. */
function readOptionalNumber (value: string): number | null {
  return value === '' ? null : Number(value)
}

// [WIP] Tone holds one `type` string where this holds two fields: the waveform and the
// partial count are spelled into it together ("sine4"), and `custom` reads the shape off
// `partials` instead. Composing the string belongs with building the node.
export function OscillatorModule (frameProps: ModuleFrameProps): JSX.Element {
  const [oscillatorType, setOscillatorType] = useState(DEFAULT_OSCILLATOR_TYPE)
  const [partialCount, setPartialCount] = useState(DEFAULT_PARTIAL_COUNT)
  const [partials, setPartials] = useState(DEFAULT_PARTIALS)
  const [phaseDegrees, setPhaseDegrees] = useState(DEFAULT_PHASE_DEGREES)
  const [isMuted, setIsMuted] = useState(false)
  const [frequencyHertz, setFrequencyHertz] = useState<number | null>(null)
  const [detuneCents, setDetuneCents] = useState<number | null>(null)
  const [volumeDecibels, setVolumeDecibels] = useState<number | null>(null)

  return <SynthModule
    {...frameProps}
    title='Oscillator'
    outPortName={MAIN_OUT_PORT_NAME}
    inPorts={[
      {
        id: 'frequency',
        name: 'frequency',
        control: <>
          <input
            className={c('port-field')}
            type='number'
            min={0}
            max={20000}
            step={1}
            value={frequencyHertz ?? ''}
            disabled={frameProps.isPortDriven('frequency')}
            onInput={e => setFrequencyHertz(readOptionalNumber(e.currentTarget.value))}
          />
          <span className={c('port-unit')}>Hz</span>
        </>
      },
      {
        id: 'detune',
        name: 'detune',
        control: <>
          <input
            className={c('port-field')}
            type='number'
            min={-1200}
            max={1200}
            step={1}
            value={detuneCents ?? ''}
            disabled={frameProps.isPortDriven('detune')}
            onInput={e => setDetuneCents(readOptionalNumber(e.currentTarget.value))}
          />
          <span className={c('port-unit')}>cents</span>
        </>
      },
      {
        id: 'volume',
        name: 'volume',
        control: <>
          <input
            className={c('port-field')}
            type='number'
            min={-60}
            max={6}
            step={1}
            value={volumeDecibels ?? ''}
            disabled={frameProps.isPortDriven('volume')}
            onInput={e => setVolumeDecibels(readOptionalNumber(e.currentTarget.value))}
          />
          <span className={c('port-unit')}>dB</span>
        </>
      }
    ]}>
    <div className={c()}>
      <label className={c('control')}>
        <span className={c('control-name')}>type</span>
        <select
          value={oscillatorType}
          onChange={e => {
            const chosen = e.currentTarget.value
            if (isOscillatorTypeChoice(chosen)) setOscillatorType(chosen)
          }}>
          {OSCILLATOR_TYPE_CHOICES.map(candidateType => <option
            key={candidateType}
            value={candidateType}>
            {candidateType}
          </option>)}
        </select>
      </label>
      {oscillatorType !== 'custom' && <label className={c('control')}>
        <span className={c('control-name')}>partials</span>
        <input
          className={c('control-field')}
          type='number'
          min={0}
          max={MAX_PARTIAL_COUNT}
          step={1}
          value={partialCount}
          onInput={e => setPartialCount(Number(e.currentTarget.value))}
        />
        <span className={c('control-hint')}>{partialCount === 0 ? 'all' : ''}</span>
      </label>}
      {oscillatorType === 'custom' && <label className={c('control')}>
        <span className={c('control-name')}>partials</span>
        <input
          className={c('control-wide-field')}
          type='text'
          value={partials}
          onInput={e => setPartials(e.currentTarget.value)}
        />
      </label>}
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
        <span className={c('control-hint')}>deg</span>
      </label>
      <label className={c('control')}>
        <span className={c('control-name')}>mute</span>
        <input
          type='checkbox'
          checked={isMuted}
          onInput={e => setIsMuted(e.currentTarget.checked)}
        />
      </label>
    </div>
  </SynthModule>
}
