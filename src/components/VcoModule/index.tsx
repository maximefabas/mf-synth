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
import {
  OSCILLATOR_FREQUENCY_SCALE,
  OUTPUT_PORT_ID,
  OUTPUT_PORT_NAME
} from '../../synth/index.js'
import { useLoadedModuleSettings, useModuleSettingsReader } from '../../patch/index.js'

const DEFAULT_FREQUENCY_HERTZ = 440

export const FREQUENCY_PORT_ID = 'frequency'

type Settings = OscillatorSettings & {
  frequencyHertz: number
}

/** A voltage-controlled oscillator and nothing more: it makes a waveform at a frequency
 * and a patch moves that frequency three ways. It carries no level and no mute — an
 * attenuator is not something a rack VCO has, and what a signal is worth downstream is a
 * `VCA`'s business.
 *
 * **`frequency` is where a keyboard's pitch out lands**, in hertz. Everything else —
 * waveform, partials, `coarse`, `fine`, phase — is `OscillatorParameters`, the same rows
 * a `Poly VCO` carries, so the two cannot drift apart. */
export function VcoModule (frameProps: ModuleFrameProps): JSX.Element {
  const loaded = useLoadedModuleSettings<Settings>(frameProps.moduleId)
  const [frequencyHertz, setFrequencyHertz] = useState(loaded?.frequencyHertz ?? DEFAULT_FREQUENCY_HERTZ)
  const [frequencyDisplay, setFrequencyDisplay] = useState<ParameterDisplay>('range')
  const oscillatorsRef = useRef<Tone.Oscillator[]>([])
  const frequencyJackRef = useRef<ControlJack | null>(null)
  const parameterJacksRef = useRef<OscillatorParameterJacks | null>(null)

  const { moduleId } = frameProps
  const isFrequencyDriven = frameProps.isPortDriven(FREQUENCY_PORT_ID)
  const drivenFrequency = useDrivenControlValue(
    moduleId,
    FREQUENCY_PORT_ID,
    OSCILLATOR_FREQUENCY_SCALE,
    isFrequencyDriven
  )

  useEffect(() => {
    const oscillator = new Tone.Oscillator({ frequency: DEFAULT_FREQUENCY_HERTZ, type: 'sine' })
    oscillator.start()
    const frequencyJack = createControlJack(OSCILLATOR_FREQUENCY_SCALE)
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
    title='VCO'
    outBands={[{ ports: [{ id: OUTPUT_PORT_ID, name: OUTPUT_PORT_NAME, signalKind: 'signal' }] }]}
    inPorts={[
      {
        id: FREQUENCY_PORT_ID,
        name: 'frequency',
        accepts: ['signal'],
        onNameClicked: () => setFrequencyDisplay(toggledParameterDisplay(frequencyDisplay)),
        control: <ParameterField
          controlScale={OSCILLATOR_FREQUENCY_SCALE}
          value={frequencyHertz}
          display={frequencyDisplay}
          drivenValue={drivenFrequency}
          unsetSliderValue={DEFAULT_FREQUENCY_HERTZ}
          onChanged={value => setFrequencyHertz(value ?? DEFAULT_FREQUENCY_HERTZ)}
        />
      }
    ]}>
    {oscillatorRows}
  </SynthModule>
}
