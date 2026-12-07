import { type JSX } from 'preact'
import { useState } from 'preact/hooks'
import { clss } from '@design-edito/tools/agnostic/css/clss/index.js'
import {
  type ParameterDisplay,
  ParameterField,
  toggledParameterDisplay
} from '../ParameterField/index.js'
import { type ModuleFrameProps, SynthModule } from '../SynthModule/index.js'
import { MAIN_OUT_PORT_ID, MAIN_OUT_PORT_NAME } from '../../synth/index.js'
import './styles.css'

const c = clss('channel-module')

const MIN_VOLUME_DECIBELS = -60
const MAX_VOLUME_DECIBELS = 6
const DEFAULT_VOLUME_DECIBELS = 0

const MIN_PAN = -1
const MAX_PAN = 1
const PAN_STEP = 0.01

// [WIP] `volume` is a control and not a drivable in, where `pan` is the reverse: Tone's
// volume is a `Param<"decibels">` whose underlying AudioParam is a linear gain, so a
// cable and the control would not sum in the same units, where `pan` is a
// `Param<"audioRange">` and means the same -1..1 on both sides.
// [WIP] The meter reads silence until something upstream produces a signal. What will
// drive it is a Tone.Meter the channel's own gain feeds, polled on requestAnimationFrame
// — Web Audio analysis is pull-based, so there is no event to subscribe to.
const SILENT_METER_DECIBELS = MIN_VOLUME_DECIBELS

function decibelsToMeterRatio (decibels: number): number {
  const ratio = (decibels - MIN_VOLUME_DECIBELS) / (MAX_VOLUME_DECIBELS - MIN_VOLUME_DECIBELS)
  return Math.min(1, Math.max(0, ratio))
}

export function ChannelModule (frameProps: ModuleFrameProps): JSX.Element {
  const [volumeDecibels, setVolumeDecibels] = useState(DEFAULT_VOLUME_DECIBELS)
  const [volumeDisplay, setVolumeDisplay] = useState<ParameterDisplay>('range')
  const [pan, setPan] = useState<number | null>(null)
  const [panDisplay, setPanDisplay] = useState<ParameterDisplay>('range')
  const [isMuted, setIsMuted] = useState(false)
  const meterDecibels = SILENT_METER_DECIBELS

  return <SynthModule
    {...frameProps}
    title='Channel'
    outPortBands={[[{ id: MAIN_OUT_PORT_ID, name: MAIN_OUT_PORT_NAME, signalKind: 'signal' }]]}
    inPorts={[
      { id: 'input', name: 'input', accepts: ['signal'] },
      {
        id: 'pan',
        name: 'pan',
        accepts: ['signal'],
        onNameClicked: () => setPanDisplay(toggledParameterDisplay(panDisplay)),
        control: <ParameterField
          value={pan}
          min={MIN_PAN}
          max={MAX_PAN}
          step={PAN_STEP}
          unit='L..R'
          showsPositiveSign
          display={panDisplay}
          isDisabled={frameProps.isPortDriven('pan')}
          unsetSliderValue={0}
          onChanged={setPan}
        />
      }
    ]}>
    <div className={c()}>
      <div className={c('control')}>
        <button
          className={c('control-name', 'toggle')}
          type='button'
          onClick={() => setVolumeDisplay(toggledParameterDisplay(volumeDisplay))}>
          volume
        </button>
        <ParameterField
          value={volumeDecibels}
          min={MIN_VOLUME_DECIBELS}
          max={MAX_VOLUME_DECIBELS}
          step={1}
          unit='dB'
          showsPositiveSign
          display={volumeDisplay}
          unsetSliderValue={DEFAULT_VOLUME_DECIBELS}
          onChanged={value => setVolumeDecibels(value ?? DEFAULT_VOLUME_DECIBELS)}
        />
      </div>
      <label className={c('control')}>
        <span className={c('control-name')}>mute</span>
        <input
          type='checkbox'
          checked={isMuted}
          onInput={e => setIsMuted(e.currentTarget.checked)}
        />
      </label>
      <div className={c('meter')}>
        <div
          className={c('meter-level')}
          style={{ '--PRV-meter-ratio': decibelsToMeterRatio(meterDecibels) }}
        />
      </div>
    </div>
  </SynthModule>
}
