import { type JSX } from 'preact'
import { useState } from 'preact/hooks'
import { clss } from '@design-edito/tools/agnostic/css/clss/index.js'
import { useDrivenControlValue, useDrivenSwitch } from '../../audio/index.js'
import {
  BALANCE_PORT_ID,
  BALANCE_SCALE,
  DEFAULT_BALANCE,
  DEFAULT_MASTER_VOLUME_DECIBELS,
  MAIN_INPUT_PORT_ID,
  MAX_STRIP_VOLUME_DECIBELS,
  MIN_STRIP_VOLUME_DECIBELS,
  MUTE_PORT_ID,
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
import { useLoadedModuleSettings, useModuleSettingsReader } from '../../patch/index.js'
import './styles.css'

const c = clss('master-module')

// [WIP] The last brick before the speakers: this is the module that will hold
// `Tone.getDestination()`, and the only one whose output leaves the patch. Nothing
// reaches the destination yet.
type Settings = {
  volumeDecibels: number
  balance: number
  isMuted: boolean
}

type Props = ModuleFrameProps & {
  /** The page's own sound switch, the one the toolbar and the space bar flip too. */
  isSoundOn: boolean
  onSoundSwitched: (isSoundOn: boolean) => void
}

export function MasterModule ({ isSoundOn, onSoundSwitched, ...frameProps }: Props): JSX.Element {
  const loaded = useLoadedModuleSettings<Settings>(frameProps.moduleId)
  const [volumeDecibels, setVolumeDecibels] = useState(loaded?.volumeDecibels ?? DEFAULT_MASTER_VOLUME_DECIBELS)
  const [volumeDisplay, setVolumeDisplay] = useState<ParameterDisplay>('range')
  const [balance, setBalance] = useState(loaded?.balance ?? DEFAULT_BALANCE)
  const [balanceDisplay, setBalanceDisplay] = useState<ParameterDisplay>('range')
  const [isMuted, setIsMuted] = useState(loaded?.isMuted ?? false)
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
  const drivenIsMuted = useDrivenSwitch(
    frameProps.moduleId,
    MUTE_PORT_ID,
    frameProps.isPortDriven(MUTE_PORT_ID)
  )
  const { channelDecibels, contextState } = useMasterStrip({
    moduleId: frameProps.moduleId,
    volumeDecibels,
    isVolumeDriven,
    balance,
    isBalanceDriven,
    isMuted: drivenIsMuted ?? isMuted
  })
  // A browser keeps a page silent until someone has touched it, so the switch reads off
  // until the context is running, whatever the page's own switch says.
  const isSoundAudible = isSoundOn && contextState === 'running'

  useModuleSettingsReader<Settings>(frameProps.moduleId, { volumeDecibels, balance, isMuted })

  return <SynthModule
    {...frameProps}
    title='Master'
    headerContent={<>
      <LevelMeter
        channelDecibels={channelDecibels}
        minDecibels={MIN_STRIP_VOLUME_DECIBELS}
        maxDecibels={MAX_STRIP_VOLUME_DECIBELS}
      />
      <button
        className={c('sound-switch', { off: !isSoundAudible })}
        type='button'
        aria-pressed={isSoundAudible}
        onClick={() => onSoundSwitched(!isSoundAudible)}>
        {isSoundAudible ? 'on' : 'off'}
      </button>
    </>}
    outBands={[]}
    inPorts={[{ id: MAIN_INPUT_PORT_ID, name: 'input', accepts: ['signal'] }]}>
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
        unsetSliderValue={DEFAULT_MASTER_VOLUME_DECIBELS}
        onChanged={value => setVolumeDecibels(value ?? DEFAULT_MASTER_VOLUME_DECIBELS)}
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
