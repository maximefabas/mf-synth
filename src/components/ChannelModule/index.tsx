import { type JSX } from 'preact'
import { useState } from 'preact/hooks'
import { clss } from '@design-edito/tools/agnostic/css/clss/index.js'
import {
  DEFAULT_STRIP_VOLUME_DECIBELS,
  MAX_STRIP_VOLUME_DECIBELS,
  MIN_STRIP_VOLUME_DECIBELS,
  PAN_SCALE,
  useChannelStrip
} from '../../audio/strip.js'
import { LevelMeter } from '../LevelMeter/index.js'
import {
  type ParameterDisplay,
  ParameterField,
  toggledParameterDisplay
} from '../ParameterField/index.js'
import { useDrivenPortValue } from '../../audio/index.js'
import { ToggleField } from '../ToggleField/index.js'
import { ControlPort, type ModuleFrameProps, SynthModule } from '../SynthModule/index.js'
import { OUTPUT_PORT_ID, OUTPUT_PORT_NAME } from '../../synth/index.js'
import { useNumericControls } from '../../numeric/index.js'
import { useLoadedModuleSettings, useModuleSettingsReader } from '../../patch/index.js'
import { type ControlScale, valueAtFullScale } from '../../control-scale/index.js'
import './styles.css'

const c = clss('channel-module')

const VOLUME_SCALE: ControlScale = {
  min: MIN_STRIP_VOLUME_DECIBELS,
  max: MAX_STRIP_VOLUME_DECIBELS,
  curve: 'linear',
  step: 1,
  unit: 'dB'
}


// [WIP] `volume` is a control and not a drivable in, where `pan` is the reverse: Tone's
// volume is a `Param<"decibels">` whose underlying AudioParam is a linear gain, so a
// cable and the control would not sum in the same units, where `pan` is a
// `Param<"audioRange">` and means the same -1..1 on both sides.
type Settings = {
  volumeDecibels: number
  pan: number | null
  isMuted: boolean
}

export function ChannelModule (frameProps: ModuleFrameProps): JSX.Element {
  const loaded = useLoadedModuleSettings<Settings>(frameProps.moduleId)
  const [volumeDecibels, setVolumeDecibels] = useState(loaded?.volumeDecibels ?? DEFAULT_STRIP_VOLUME_DECIBELS)
  const [volumeDisplay, setVolumeDisplay] = useState<ParameterDisplay>('range')
  const [pan, setPan] = useState<number | null>(loaded?.pan ?? null)
  const [panDisplay, setPanDisplay] = useState<ParameterDisplay>('range')
  const [isMuted, setIsMuted] = useState(loaded?.isMuted ?? false)
  const numericValues = useNumericControls(frameProps.moduleId, {
    volume: {
      min: MIN_STRIP_VOLUME_DECIBELS,
      max: MAX_STRIP_VOLUME_DECIBELS,
      step: 1,
      apply: setVolumeDecibels
    },
    mute: { min: 0, max: 1, step: 1, apply: value => setIsMuted(value >= 1) }
  })
  const drivenPan = useDrivenPortValue(frameProps.moduleId, 'pan', frameProps.isPortDriven('pan'))
  const { channelDecibels } = useChannelStrip({
    moduleId: frameProps.moduleId,
    reachesDestination: false,
    outPortId: OUTPUT_PORT_ID,
    volumeDecibels,
    pan,
    isPanDriven: frameProps.isPortDriven('pan'),
    isMuted
  })

  useModuleSettingsReader<Settings>(frameProps.moduleId, { volumeDecibels, pan, isMuted })

  return <SynthModule
    {...frameProps}
    title='Channel'
    outBands={[{
      ports: [{ id: OUTPUT_PORT_ID, name: OUTPUT_PORT_NAME, signalKind: 'signal' }],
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
          controlScale={PAN_SCALE}
          value={pan}
          showsPositiveSign
          display={panDisplay}
          drivenValue={drivenPan === null ? null : valueAtFullScale(PAN_SCALE, drivenPan)}
          unsetSliderValue={0}
          onChanged={setPan}
        />
      },
      { id: 'input', name: 'input', accepts: ['signal'] }
    ]}>
    <div className={c()}>
      <div className={c('control')}>
        <ControlPort portId='volume' accepts={['numeric']} />
        <button
          className={c('control-name', 'toggle')}
          type='button'
          onClick={() => setVolumeDisplay(toggledParameterDisplay(volumeDisplay))}>
          volume
        </button>
        <ParameterField
          controlScale={VOLUME_SCALE}
          value={volumeDecibels}
          showsPositiveSign
          display={volumeDisplay}
          drivenValue={numericValues.volume ?? null}
          unsetSliderValue={DEFAULT_STRIP_VOLUME_DECIBELS}
          onChanged={value => setVolumeDecibels(value ?? DEFAULT_STRIP_VOLUME_DECIBELS)}
        />
      </div>
      <div className={c('control')}>
        <ControlPort portId='mute' accepts={['numeric']} />
        <span className={c('control-name')}>mute</span>
        <ToggleField
          isOn={isMuted}
          isDriven={frameProps.isPortDriven('mute')}
          onChanged={setIsMuted}
        />
      </div>
    </div>
  </SynthModule>
}
