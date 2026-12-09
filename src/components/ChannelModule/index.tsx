import { type JSX } from 'preact'
import { useState } from 'preact/hooks'
import {
  DEFAULT_STRIP_VOLUME_DECIBELS,
  MAIN_INPUT_PORT_ID,
  MAX_STRIP_VOLUME_DECIBELS,
  MIN_STRIP_VOLUME_DECIBELS,
  MUTE_PORT_ID,
  PAN_SCALE,
  STRIP_VOLUME_SCALE,
  useChannelStrip,
  VOLUME_PORT_ID
} from '../../audio/strip.js'
import { LevelMeter } from '../LevelMeter/index.js'
import {
  type ParameterDisplay,
  ParameterField,
  toggledParameterDisplay
} from '../ParameterField/index.js'
import { useDrivenControlValue, useDrivenSwitch } from '../../audio/index.js'
import { ToggleField } from '../ToggleField/index.js'
import {
  ControlPort,
  type ModuleFrameProps,
  ModuleRow,
  ModuleRowName,
  SynthModule
} from '../SynthModule/index.js'
import { OUTPUT_PORT_ID, OUTPUT_PORT_NAME } from '../../synth/index.js'
import { useLoadedModuleSettings, useModuleSettingsReader } from '../../patch/index.js'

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
  const isVolumeDriven = frameProps.isPortDriven(VOLUME_PORT_ID)
  const drivenVolume = useDrivenControlValue(
    frameProps.moduleId,
    VOLUME_PORT_ID,
    STRIP_VOLUME_SCALE,
    isVolumeDriven
  )
  const drivenPan = useDrivenControlValue(
    frameProps.moduleId,
    'pan',
    PAN_SCALE,
    frameProps.isPortDriven('pan')
  )
  const drivenIsMuted = useDrivenSwitch(
    frameProps.moduleId,
    MUTE_PORT_ID,
    frameProps.isPortDriven(MUTE_PORT_ID)
  )
  const { channelDecibels } = useChannelStrip({
    moduleId: frameProps.moduleId,
    reachesDestination: false,
    outPortId: OUTPUT_PORT_ID,
    volumeDecibels,
    isVolumeDriven,
    pan,
    isPanDriven: frameProps.isPortDriven('pan'),
    isMuted: drivenIsMuted ?? isMuted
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
          drivenValue={drivenPan}
          unsetSliderValue={0}
          onChanged={setPan}
        />
      },
      { id: MAIN_INPUT_PORT_ID, name: 'input', accepts: ['signal'] }
    ]}>
    <ModuleRow>
      <ControlPort portId={VOLUME_PORT_ID} accepts={['signal']} />
      <ModuleRowName onClicked={() => setVolumeDisplay(toggledParameterDisplay(volumeDisplay))}>
        volume
      </ModuleRowName>
      <ParameterField
        controlScale={STRIP_VOLUME_SCALE}
        value={volumeDecibels}
        showsPositiveSign
        display={volumeDisplay}
        drivenValue={drivenVolume}
        unsetSliderValue={DEFAULT_STRIP_VOLUME_DECIBELS}
        onChanged={value => setVolumeDecibels(value ?? DEFAULT_STRIP_VOLUME_DECIBELS)}
      />
    </ModuleRow>
    <ModuleRow>
      <ControlPort portId={MUTE_PORT_ID} accepts={['signal']} />
      <ModuleRowName>mute</ModuleRowName>
      <ToggleField
        isOn={isMuted}
        drivenIsOn={drivenIsMuted}
        onChanged={setIsMuted}
      />
    </ModuleRow>
  </SynthModule>
}
