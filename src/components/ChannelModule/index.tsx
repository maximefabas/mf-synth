import { type JSX } from 'preact'
import { useState } from 'preact/hooks'
import { clss } from '@design-edito/tools/agnostic/css/clss/index.js'
import {
  DEFAULT_STRIP_VOLUME_DECIBELS,
  MAX_STRIP_PAN,
  MAX_STRIP_VOLUME_DECIBELS,
  MIN_STRIP_PAN,
  MIN_STRIP_VOLUME_DECIBELS,
  STRIP_PAN_STEP,
  useChannelStrip
} from '../../audio/strip.js'
import { LevelMeter } from '../LevelMeter/index.js'
import {
  type ParameterDisplay,
  ParameterField,
  toggledParameterDisplay
} from '../ParameterField/index.js'
import { type ModuleFrameProps, SynthModule } from '../SynthModule/index.js'
import { MAIN_OUT_PORT_ID, MAIN_OUT_PORT_NAME } from '../../synth/index.js'
import './styles.css'

const c = clss('channel-module')


// [WIP] `volume` is a control and not a drivable in, where `pan` is the reverse: Tone's
// volume is a `Param<"decibels">` whose underlying AudioParam is a linear gain, so a
// cable and the control would not sum in the same units, where `pan` is a
// `Param<"audioRange">` and means the same -1..1 on both sides.
export function ChannelModule (frameProps: ModuleFrameProps): JSX.Element {
  const [volumeDecibels, setVolumeDecibels] = useState(DEFAULT_STRIP_VOLUME_DECIBELS)
  const [volumeDisplay, setVolumeDisplay] = useState<ParameterDisplay>('range')
  const [pan, setPan] = useState<number | null>(null)
  const [panDisplay, setPanDisplay] = useState<ParameterDisplay>('range')
  const [isMuted, setIsMuted] = useState(false)
  const { channelDecibels, contextState } = useChannelStrip({
    moduleId: frameProps.moduleId,
    reachesDestination: false,
    outPortId: MAIN_OUT_PORT_ID,
    volumeDecibels,
    pan,
    isMuted
  })

  return <SynthModule
    {...frameProps}
    title='Channel'
    outBands={[{
      ports: [{ id: MAIN_OUT_PORT_ID, name: MAIN_OUT_PORT_NAME, signalKind: 'signal' }],
      reading: <LevelMeter
        channelDecibels={channelDecibels}
        minDecibels={MIN_STRIP_VOLUME_DECIBELS}
        maxDecibels={MAX_STRIP_VOLUME_DECIBELS}
      />
    }]}
    inPorts={[
      {
        id: 'pan',
        name: 'pan',
        accepts: ['signal'],
        onNameClicked: () => setPanDisplay(toggledParameterDisplay(panDisplay)),
        control: <ParameterField
          value={pan}
          min={MIN_STRIP_PAN}
          max={MAX_STRIP_PAN}
          step={STRIP_PAN_STEP}
          unit='L..R'
          showsPositiveSign
          display={panDisplay}
          isDisabled={frameProps.isPortDriven('pan')}
          unsetSliderValue={0}
          onChanged={setPan}
        />
      },
      { id: 'input', name: 'input', accepts: ['signal'] }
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
          min={MIN_STRIP_VOLUME_DECIBELS}
          max={MAX_STRIP_VOLUME_DECIBELS}
          step={1}
          unit='dB'
          showsPositiveSign
          display={volumeDisplay}
          unsetSliderValue={DEFAULT_STRIP_VOLUME_DECIBELS}
          onChanged={value => setVolumeDecibels(value ?? DEFAULT_STRIP_VOLUME_DECIBELS)}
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
    </div>
  </SynthModule>
}
