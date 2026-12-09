import { type JSX } from 'preact'
import { useEffect, useRef, useState } from 'preact/hooks'
import * as Tone from 'tone'
import {
  type ControlJack,
  createControlJack,
  registerModuleAudio,
  unregisterModuleAudio,
  useDrivenControlValue
} from '../../audio/index.js'
import {
  createOscillatorParameterJacks,
  type OscillatorParameterJacks,
  type OscillatorSettings,
  useOscillatorParameters
} from '../OscillatorParameters/index.js'
import {
  type ParameterDisplay,
  ParameterField,
  toggledParameterDisplay
} from '../ParameterField/index.js'
import { type ModuleFrameProps, SynthModule } from '../SynthModule/index.js'
import { OUTPUT_PORT_ID, OUTPUT_PORT_NAME } from '../../synth/index.js'
import { useLoadedModuleSettings, useModuleSettingsReader } from '../../patch/index.js'
import { type ControlScale } from '../../control-scale/index.js'

export const FREQUENCY_PORT_ID = 'frequency'

type Settings = OscillatorSettings & {
  frequencyHertz: number
}

type Props = ModuleFrameProps & {
  title: string
  /** What the frequency covers, and so what a full-scale cable on it reaches. */
  frequencyScale: ControlScale
  defaultFrequencyHertz: number
}

/** **One oscillator, at whatever speed**: a `VCO` and an `LFO` are this with a different
 * frequency scale. It carries no level and no mute — an attenuator is not something a
 * rack oscillator has, and what a signal is worth downstream is a `VCA`'s business.
 *
 * `frequency` is the in band. Everything else — waveform, partials, `coarse`, `fine`,
 * phase — is `OscillatorParameters`, the same rows a `Poly VCO` carries, so none of them
 * can drift apart. */
export function OscillatorModule ({
  title,
  frequencyScale,
  defaultFrequencyHertz,
  ...frameProps
}: Props): JSX.Element {
  const loaded = useLoadedModuleSettings<Settings>(frameProps.moduleId)
  const [frequencyHertz, setFrequencyHertz] = useState(loaded?.frequencyHertz ?? defaultFrequencyHertz)
  const [frequencyDisplay, setFrequencyDisplay] = useState<ParameterDisplay>('range')
  const oscillatorsRef = useRef<Tone.Oscillator[]>([])
  const frequencyJackRef = useRef<ControlJack | null>(null)
  const parameterJacksRef = useRef<OscillatorParameterJacks | null>(null)

  const { moduleId } = frameProps
  const isFrequencyDriven = frameProps.isPortDriven(FREQUENCY_PORT_ID)
  const drivenFrequency = useDrivenControlValue(moduleId, FREQUENCY_PORT_ID, frequencyScale, isFrequencyDriven)

  useEffect(() => {
    const oscillator = new Tone.Oscillator({ frequency: defaultFrequencyHertz, type: 'sine' })
    oscillator.start()
    const frequencyJack = createControlJack(frequencyScale)
    frequencyJack.gate.connect(oscillator.frequency)
    const parameterJacks = createOscillatorParameterJacks([oscillator])
    oscillatorsRef.current = [oscillator]
    frequencyJackRef.current = frequencyJack
    parameterJacksRef.current = parameterJacks
    registerModuleAudio(moduleId, {
      outputs: { [OUTPUT_PORT_ID]: oscillator },
      inputs: { [FREQUENCY_PORT_ID]: frequencyJack.input, ...parameterJacks.inputs }
    })
    return () => {
      unregisterModuleAudio(moduleId)
      frequencyJack.dispose()
      parameterJacks.dispose()
      oscillator.dispose()
      oscillatorsRef.current = []
      frequencyJackRef.current = null
      parameterJacksRef.current = null
    }
  }, [moduleId])

  const { settings: oscillatorSettings, rows: oscillatorRows } = useOscillatorParameters({
    moduleId,
    isPortDriven: frameProps.isPortDriven,
    oscillatorsRef,
    jacksRef: parameterJacksRef,
    oscillatorCount: 1
  })

  // A cable and a control are the same quantity, so only one of them ever reaches the
  // parameter: the jack opens and the control's own value goes to zero, or the reverse.
  useEffect(() => {
    const oscillator = oscillatorsRef.current[0]
    const frequencyJack = frequencyJackRef.current
    if (oscillator === undefined || frequencyJack === null) return
    frequencyJack.gate.gain.value = isFrequencyDriven ? 1 : 0
    oscillator.frequency.value = isFrequencyDriven ? 0 : frequencyHertz
  }, [isFrequencyDriven, frequencyHertz])

  useModuleSettingsReader<Settings>(moduleId, { ...oscillatorSettings, frequencyHertz })

  return <SynthModule
    {...frameProps}
    title={title}
    outBands={[{ ports: [{ id: OUTPUT_PORT_ID, name: OUTPUT_PORT_NAME, signalKind: 'signal' }] }]}
    inPorts={[
      {
        id: FREQUENCY_PORT_ID,
        name: 'frequency',
        accepts: ['signal'],
        onNameClicked: () => setFrequencyDisplay(toggledParameterDisplay(frequencyDisplay)),
        control: <ParameterField
          controlScale={frequencyScale}
          value={frequencyHertz}
          display={frequencyDisplay}
          drivenValue={drivenFrequency}
          unsetSliderValue={defaultFrequencyHertz}
          onChanged={value => setFrequencyHertz(value ?? defaultFrequencyHertz)}
        />
      }
    ]}>
    {oscillatorRows}
  </SynthModule>
}
