import { type JSX } from 'preact'
import { useEffect, useRef, useState } from 'preact/hooks'
import * as Tone from 'tone'
import {
  type ControlJack,
  createControlJack,
  createSampledControlJack,
  registerModuleAudio,
  type SampledControlJack,
  unregisterModuleAudio,
  useDrivenControlValue,
  useDrivenSteppedControlValue
} from '../../audio/index.js'
import {
  type ParameterDisplay,
  ParameterField,
  toggledParameterDisplay
} from '../ParameterField/index.js'
import {
  ControlPort,
  type ModuleFrameProps,
  ModuleRow,
  ModuleRowName,
  SynthModule
} from '../SynthModule/index.js'
import { OUTPUT_PORT_ID, OUTPUT_PORT_NAME } from '../../synth/index.js'
import { useLoadedModuleSettings, useModuleSettingsReader } from '../../patch/index.js'
import { type ControlScale } from '../../control-scale/index.js'

const INPUT_PORT_ID = 'input'
const DECAY_PORT_ID = 'decay'
const PRE_DELAY_PORT_ID = 'pre-delay'
const MIX_PORT_ID = 'mix'

/** A tenth of a second, a small room, to twenty, a cathedral. Past that the impulse is a
 * convolution long enough to cost real processor time on every channel. The step is
 * coarse on purpose: every new figure recomputes the impulse, so a cable moves it in
 * tenths rather than at every sample it reads. */
const DECAY_SCALE: ControlScale = {
  min: 0.1,
  max: 20,
  curve: 'exponential',
  step: 0.1,
  unit: 's'
}

/** How long the first reflection waits: the size of the room before its tail. */
const PRE_DELAY_SCALE: ControlScale = {
  min: 0,
  max: 0.5,
  curve: 'linear',
  step: 0.01,
  unit: 's'
}

/** Dry at zero, only the room at one. */
const MIX_SCALE: ControlScale = {
  min: 0,
  max: 1,
  curve: 'linear',
  step: 0.01
}

const DEFAULT_DECAY_SECONDS = 2
const DEFAULT_PRE_DELAY_SECONDS = 0.01
const DEFAULT_MIX = 0.3

type Settings = {
  decaySeconds: number
  preDelaySeconds: number
  mix: number
}

/** A room: the signal convolved with a burst of noise that dies over `decay`. **Decay and
 * pre-delay are not `Param`s** — each new figure renders a whole impulse again, offline —
 * so their jacks are sampled ones, landed on a coarse step so that a cable only asks for a
 * new impulse when it has moved by one. A fast modulation on them is still a heavy one.
 * `mix` is a real `Param` and takes a cable at audio rate. */
export function ReverbModule (frameProps: ModuleFrameProps): JSX.Element {
  const loaded = useLoadedModuleSettings<Settings>(frameProps.moduleId)
  const [decaySeconds, setDecaySeconds] = useState(loaded?.decaySeconds ?? DEFAULT_DECAY_SECONDS)
  const [preDelaySeconds, setPreDelaySeconds] = useState(loaded?.preDelaySeconds ?? DEFAULT_PRE_DELAY_SECONDS)
  const [mix, setMix] = useState(loaded?.mix ?? DEFAULT_MIX)
  const [decayDisplay, setDecayDisplay] = useState<ParameterDisplay>('range')
  const [preDelayDisplay, setPreDelayDisplay] = useState<ParameterDisplay>('range')
  const [mixDisplay, setMixDisplay] = useState<ParameterDisplay>('range')
  const reverbRef = useRef<Tone.Reverb | null>(null)
  const mixJackRef = useRef<ControlJack | null>(null)

  const { moduleId } = frameProps
  const isMixDriven = frameProps.isPortDriven(MIX_PORT_ID)
  const drivenDecay = useDrivenSteppedControlValue(
    moduleId,
    DECAY_PORT_ID,
    DECAY_SCALE,
    frameProps.isPortDriven(DECAY_PORT_ID)
  )
  const drivenPreDelay = useDrivenSteppedControlValue(
    moduleId,
    PRE_DELAY_PORT_ID,
    PRE_DELAY_SCALE,
    frameProps.isPortDriven(PRE_DELAY_PORT_ID)
  )
  const drivenMix = useDrivenControlValue(moduleId, MIX_PORT_ID, MIX_SCALE, isMixDriven)

  useEffect(() => {
    const reverb = new Tone.Reverb({
      decay: DEFAULT_DECAY_SECONDS,
      preDelay: DEFAULT_PRE_DELAY_SECONDS,
      wet: DEFAULT_MIX
    })
    const mixJack = createControlJack(MIX_SCALE)
    mixJack.gate.connect(reverb.wet)
    const sampledJacks: Record<string, SampledControlJack> = {
      [DECAY_PORT_ID]: createSampledControlJack(),
      [PRE_DELAY_PORT_ID]: createSampledControlJack()
    }
    reverbRef.current = reverb
    mixJackRef.current = mixJack
    registerModuleAudio(moduleId, {
      outputs: { [OUTPUT_PORT_ID]: reverb },
      inputs: {
        [INPUT_PORT_ID]: reverb,
        [MIX_PORT_ID]: mixJack.input,
        ...Object.fromEntries(Object.entries(sampledJacks)
          .map(([portId, sampledJack]) => [portId, sampledJack.input]))
      }
    })
    return () => {
      unregisterModuleAudio(moduleId)
      mixJack.dispose()
      Object.values(sampledJacks).forEach(sampledJack => sampledJack.dispose())
      reverb.dispose()
      reverbRef.current = null
      mixJackRef.current = null
    }
  }, [moduleId])

  // Written only when the figure moved, since each write renders a new impulse.
  const decayInUse = drivenDecay ?? decaySeconds
  const preDelayInUse = drivenPreDelay ?? preDelaySeconds
  useEffect(() => {
    const reverb = reverbRef.current
    if (reverb === null) return
    if (reverb.decay !== decayInUse) reverb.decay = decayInUse
    if (reverb.preDelay !== preDelayInUse) reverb.preDelay = preDelayInUse
  }, [decayInUse, preDelayInUse])

  useEffect(() => {
    const reverb = reverbRef.current
    const mixJack = mixJackRef.current
    if (reverb === null || mixJack === null) return
    mixJack.gate.gain.value = isMixDriven ? 1 : 0
    reverb.wet.value = isMixDriven ? 0 : mix
  }, [isMixDriven, mix])

  useModuleSettingsReader<Settings>(moduleId, { decaySeconds, preDelaySeconds, mix })

  return <SynthModule
    {...frameProps}
    title='Reverb'
    outBands={[{ ports: [{ id: OUTPUT_PORT_ID, name: OUTPUT_PORT_NAME, signalKind: 'signal' }] }]}
    inPorts={[{ id: INPUT_PORT_ID, name: 'input', accepts: ['signal'] }]}>
    <ModuleRow>
      <ControlPort portId={DECAY_PORT_ID} accepts={['signal']} />
      <ModuleRowName onClicked={() => setDecayDisplay(toggledParameterDisplay(decayDisplay))}>
        decay
      </ModuleRowName>
      <ParameterField
        controlScale={DECAY_SCALE}
        value={decaySeconds}
        display={decayDisplay}
        drivenValue={drivenDecay}
        unsetSliderValue={DEFAULT_DECAY_SECONDS}
        onChanged={value => setDecaySeconds(value ?? DEFAULT_DECAY_SECONDS)}
      />
    </ModuleRow>
    <ModuleRow>
      <ControlPort portId={PRE_DELAY_PORT_ID} accepts={['signal']} />
      <ModuleRowName onClicked={() => setPreDelayDisplay(toggledParameterDisplay(preDelayDisplay))}>
        pre-delay
      </ModuleRowName>
      <ParameterField
        controlScale={PRE_DELAY_SCALE}
        value={preDelaySeconds}
        display={preDelayDisplay}
        drivenValue={drivenPreDelay}
        unsetSliderValue={DEFAULT_PRE_DELAY_SECONDS}
        onChanged={value => setPreDelaySeconds(value ?? DEFAULT_PRE_DELAY_SECONDS)}
      />
    </ModuleRow>
    <ModuleRow>
      <ControlPort portId={MIX_PORT_ID} accepts={['signal']} />
      <ModuleRowName onClicked={() => setMixDisplay(toggledParameterDisplay(mixDisplay))}>
        mix
      </ModuleRowName>
      <ParameterField
        controlScale={MIX_SCALE}
        value={mix}
        display={mixDisplay}
        drivenValue={drivenMix}
        unsetSliderValue={DEFAULT_MIX}
        onChanged={value => setMix(value ?? DEFAULT_MIX)}
      />
    </ModuleRow>
  </SynthModule>
}
