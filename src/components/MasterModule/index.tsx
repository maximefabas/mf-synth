import { type JSX } from 'preact'
import { useState } from 'preact/hooks'
import { clss } from '@design-edito/tools/agnostic/css/clss/index.js'
import {
  BALANCE_STEP,
  DEFAULT_BALANCE,
  DEFAULT_STRIP_VOLUME_DECIBELS,
  MAX_BALANCE,
  MAX_STRIP_VOLUME_DECIBELS,
  MIN_BALANCE,
  MIN_STRIP_VOLUME_DECIBELS,
  useMasterStrip
} from '../../audio/strip.js'
import { LevelMeter } from '../LevelMeter/index.js'
import {
  type ParameterDisplay,
  ParameterField,
  toggledParameterDisplay
} from '../ParameterField/index.js'
import { ToggleField } from '../ToggleField/index.js'
import { ControlPort, type ModuleFrameProps, SynthModule } from '../SynthModule/index.js'
import { useNumericControls } from '../../numeric/index.js'
import { useLoadedModuleSettings, useModuleSettingsReader } from '../../patch/index.js'
import { type ControlScale } from '../../control-scale/index.js'
import './styles.css'

const c = clss('master-module')

const VOLUME_SCALE: ControlScale = {
  min: MIN_STRIP_VOLUME_DECIBELS,
  max: MAX_STRIP_VOLUME_DECIBELS,
  curve: 'linear',
  step: 1,
  unit: 'dB'
}

const BALANCE_SCALE: ControlScale = {
  min: MIN_BALANCE,
  max: MAX_BALANCE,
  curve: 'linear',
  step: BALANCE_STEP,
  unit: 'L..R'
}


// [WIP] `balance` is a control and not a port: it is two gains moving against each
// other, not one Param, so there is nothing for a cable to reach.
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
  const numericValues = useNumericControls(frameProps.moduleId, {
    volume: {
      min: MIN_STRIP_VOLUME_DECIBELS,
      max: MAX_STRIP_VOLUME_DECIBELS,
      step: 1,
      apply: setVolumeDecibels
    },
    balance: { min: MIN_BALANCE, max: MAX_BALANCE, step: BALANCE_STEP, apply: setBalance },
    mute: { min: 0, max: 1, step: 1, apply: value => setIsMuted(value >= 1) }
  })
  const { channelDecibels, contextState } = useMasterStrip({
    moduleId: frameProps.moduleId,
    volumeDecibels,
    balance,
    isMuted
  })

  useModuleSettingsReader<Settings>(frameProps.moduleId, { volumeDecibels, balance, isMuted })

  return <SynthModule
    {...frameProps}
    title='Master'
    outBands={[]}
    inPorts={[{ id: 'input', name: 'input', accepts: ['signal'] }]}>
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
        <ControlPort portId='balance' accepts={['numeric']} />
        <button
          className={c('control-name', 'toggle')}
          type='button'
          onClick={() => setBalanceDisplay(toggledParameterDisplay(balanceDisplay))}>
          balance
        </button>
        <ParameterField
          controlScale={BALANCE_SCALE}
          value={balance}
          showsPositiveSign
          display={balanceDisplay}
          drivenValue={numericValues.balance ?? null}
          unsetSliderValue={DEFAULT_BALANCE}
          onChanged={value => setBalance(value ?? DEFAULT_BALANCE)}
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
      {/* A browser keeps a page silent until someone has touched it, so this reads
          `suspended` until the first press anywhere on the artboard. */}
      <label className={c('control')}>
        <span className={c('control-name')}>audio</span>
        <span>{contextState}</span>
      </label>
      {/* The master has no out band to hang a meter from, so its own goes here. */}
      <div className={c('control')}>
        <span className={c('control-name')}>out</span>
        <LevelMeter
          channelDecibels={channelDecibels}
          minDecibels={MIN_STRIP_VOLUME_DECIBELS}
          maxDecibels={MAX_STRIP_VOLUME_DECIBELS}
        />
      </div>
    </div>
  </SynthModule>
}
