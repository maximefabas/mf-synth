import { type JSX } from 'preact'
import { useState } from 'preact/hooks'
import { useDrivenControlValue } from '../../audio/index.js'
import {
  BALANCE_PORT_ID,
  BALANCE_SCALE,
  DEFAULT_BALANCE,
  DEFAULT_STRIP_VOLUME_DECIBELS,
  MAX_STRIP_VOLUME_DECIBELS,
  MIN_STRIP_VOLUME_DECIBELS,
  STRIP_VOLUME_SCALE,
  useMasterStrip,
  VOLUME_PORT_ID
} from '../../audio/strip.js'
import { LevelMeter } from '../LevelMeter/index.js'
import {
  type ParameterDisplay,
  ParameterField,
  toggledParameterDisplay
} from '../ParameterField/index.js'
import { ToggleField } from '../ToggleField/index.js'
import {
  ControlPort,
  type ModuleFrameProps,
  ModuleRow,
  ModuleRowName,
  SynthModule
} from '../SynthModule/index.js'
import { useNumericControls } from '../../numeric/index.js'
import { useLoadedModuleSettings, useModuleSettingsReader } from '../../patch/index.js'

// [WIP] The last brick before the speakers: this is the module that will hold
// `Tone.getDestination()`, and the only one whose output leaves the patch. Nothing
// reaches the destination yet.
type Settings = {
  volumeDecibels: number
  balance: number
  isMuted: boolean
}

export function MasterModule (frameProps: ModuleFrameProps): JSX.Element {
  const loaded = useLoadedModuleSettings<Settings>(frameProps.moduleId)
  const [volumeDecibels, setVolumeDecibels] = useState(loaded?.volumeDecibels ?? DEFAULT_STRIP_VOLUME_DECIBELS)
  const [volumeDisplay, setVolumeDisplay] = useState<ParameterDisplay>('range')
  const [balance, setBalance] = useState(loaded?.balance ?? DEFAULT_BALANCE)
  const [balanceDisplay, setBalanceDisplay] = useState<ParameterDisplay>('range')
  const [isMuted, setIsMuted] = useState(loaded?.isMuted ?? false)
  useNumericControls(frameProps.moduleId, {
    mute: { min: 0, max: 1, step: 1, apply: value => setIsMuted(value >= 1) }
  })
  const isVolumeDriven = frameProps.isPortDriven(VOLUME_PORT_ID)
  const drivenVolume = useDrivenControlValue(
    frameProps.moduleId,
    VOLUME_PORT_ID,
    STRIP_VOLUME_SCALE,
    isVolumeDriven
  )
  const isBalanceDriven = frameProps.isPortDriven(BALANCE_PORT_ID)
  const drivenBalance = useDrivenControlValue(
    frameProps.moduleId,
    BALANCE_PORT_ID,
    BALANCE_SCALE,
    isBalanceDriven
  )
  const { channelDecibels, contextState } = useMasterStrip({
    moduleId: frameProps.moduleId,
    volumeDecibels,
    isVolumeDriven,
    balance,
    isBalanceDriven,
    isMuted
  })

  useModuleSettingsReader<Settings>(frameProps.moduleId, { volumeDecibels, balance, isMuted })

  return <SynthModule
    {...frameProps}
    title='Master'
    outBands={[]}
    inPorts={[{ id: 'input', name: 'input', accepts: ['signal'] }]}>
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
      <ControlPort portId={BALANCE_PORT_ID} accepts={['signal']} />
      <ModuleRowName onClicked={() => setBalanceDisplay(toggledParameterDisplay(balanceDisplay))}>
        balance
      </ModuleRowName>
      <ParameterField
        controlScale={BALANCE_SCALE}
        value={balance}
        showsPositiveSign
        display={balanceDisplay}
        drivenValue={drivenBalance}
        unsetSliderValue={DEFAULT_BALANCE}
        onChanged={value => setBalance(value ?? DEFAULT_BALANCE)}
      />
    </ModuleRow>
    <ModuleRow>
      <ControlPort portId='mute' accepts={['numeric']} />
      <ModuleRowName>mute</ModuleRowName>
      <ToggleField
        isOn={isMuted}
        isDriven={frameProps.isPortDriven('mute')}
        onChanged={setIsMuted}
      />
    </ModuleRow>
    {/* A browser keeps a page silent until someone has touched it, so this reads
        `suspended` until the first press anywhere on the artboard. */}
    <ModuleRow>
      <ModuleRowName>audio</ModuleRowName>
      <span>{contextState}</span>
    </ModuleRow>
    {/* The master has no out band to hang a meter from, so its own goes here. */}
    <ModuleRow>
      <ModuleRowName>out</ModuleRowName>
      <LevelMeter
        channelDecibels={channelDecibels}
        minDecibels={MIN_STRIP_VOLUME_DECIBELS}
        maxDecibels={MAX_STRIP_VOLUME_DECIBELS}
      />
    </ModuleRow>
  </SynthModule>
}
