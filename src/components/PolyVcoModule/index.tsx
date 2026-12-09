import { type JSX } from 'preact'
import { useEffect, useRef, useState } from 'preact/hooks'
import * as Tone from 'tone'
import {
  type ControlJack,
  createControlJack,
  registerModuleAudio,
  unregisterModuleAudio
} from '../../audio/index.js'
import {
  createOscillatorParameterJacks,
  type OscillatorParameterJacks,
  type OscillatorSettings,
  useOscillatorParameters
} from '../OscillatorParameters/index.js'
import {
  type ModuleFrameProps,
  type ModuleInPort,
  type ModuleOutBand,
  ModuleRow,
  ModuleRowName,
  SynthModule
} from '../SynthModule/index.js'
import {
  OSCILLATOR_FREQUENCY_SCALE,
  OUTPUT_PORT_ID,
  OUTPUT_PORT_NAME
} from '../../synth/index.js'
import { useModuleSettingsReader } from '../../patch/index.js'

function voiceFrequencyPortId (voiceIndex: number): string {
  return `frequency-${voiceIndex}`
}

function voiceOutputPortId (voiceIndex: number): string {
  return `voice-${voiceIndex}`
}

/** One set of controls, several oscillators. Every voice is the same waveform, the same
 * partials, the same tuning and the same phase — only its frequency differs — which is
 * the whole point: a chord is one instrument played several times over, not several
 * instruments that happen to agree. Those controls are `OscillatorParameters`, the very
 * rows a `VCO` carries, and each of their jacks reaches every voice at once.
 *
 * **Both kinds of out earn their place.** `output` is the voices summed, for the common
 * case where a chord goes to one channel; the per-voice outs are what a voice needs the
 * day it has its own envelope and gain. Nothing stops a patch using some of each.
 *
 * A frequency in grows the way a merger's inputs do: one free past the last in use. */
export function PolyVcoModule (frameProps: ModuleFrameProps): JSX.Element {
  const [voiceCount, setVoiceCount] = useState(1)
  const oscillatorsRef = useRef<Tone.Oscillator[]>([])
  const frequencyJacksRef = useRef<ControlJack[]>([])
  const parameterJacksRef = useRef<OscillatorParameterJacks | null>(null)
  const { moduleId } = frameProps

  const drivenFrequencies = Array.from(
    { length: voiceCount },
    (unusedValue, voiceIndex) => frameProps.isPortDriven(voiceFrequencyPortId(voiceIndex))
  )
  const requiredVoiceCount = drivenFrequencies.lastIndexOf(true) + 2

  useEffect(() => {
    if (requiredVoiceCount !== voiceCount) setVoiceCount(requiredVoiceCount)
  }, [requiredVoiceCount, voiceCount])

  useEffect(() => {
    const summingGain = new Tone.Gain(1)
    const oscillators = Array.from({ length: voiceCount }, () => {
      const oscillator = new Tone.Oscillator({ frequency: 0, type: 'sine' })
      oscillator.connect(summingGain)
      oscillator.start()
      return oscillator
    })
    // A voice's jack converts what lands on it exactly as a `VCO`'s does: full scale in,
    // the oscillator's own ten octaves out.
    const frequencyJacks = oscillators.map(oscillator => {
      const frequencyJack = createControlJack(OSCILLATOR_FREQUENCY_SCALE)
      frequencyJack.gate.connect(oscillator.frequency)
      return frequencyJack
    })
    const parameterJacks = createOscillatorParameterJacks(oscillators)
    oscillatorsRef.current = oscillators
    frequencyJacksRef.current = frequencyJacks
    parameterJacksRef.current = parameterJacks
    const outputs: Record<string, Tone.ToneAudioNode> = { [OUTPUT_PORT_ID]: summingGain }
    const inputs: Record<string, Tone.ToneAudioNode> = { ...parameterJacks.inputs }
    oscillators.forEach((oscillator, voiceIndex) => {
      outputs[voiceOutputPortId(voiceIndex)] = oscillator
    })
    frequencyJacks.forEach((frequencyJack, voiceIndex) => {
      inputs[voiceFrequencyPortId(voiceIndex)] = frequencyJack.input
    })
    registerModuleAudio(moduleId, { outputs, inputs })
    return () => {
      unregisterModuleAudio(moduleId)
      frequencyJacks.forEach(frequencyJack => frequencyJack.dispose())
      parameterJacks.dispose()
      oscillators.forEach(oscillator => oscillator.dispose())
      summingGain.dispose()
      oscillatorsRef.current = []
      frequencyJacksRef.current = []
      parameterJacksRef.current = null
    }
  }, [moduleId, voiceCount])

  const { settings: oscillatorSettings, rows: oscillatorRows } = useOscillatorParameters({
    moduleId,
    isPortDriven: frameProps.isPortDriven,
    oscillatorsRef,
    jacksRef: parameterJacksRef,
    oscillatorCount: voiceCount
  })

  // A voice carries no tuning control, so a jack with nothing in it leaves its
  // oscillator at nothing rather than at the middle of the scale.
  const drivenVoicesKey = drivenFrequencies.map(isDriven => isDriven ? '1' : '0').join('')
  useEffect(() => {
    frequencyJacksRef.current.forEach((frequencyJack, voiceIndex) => {
      frequencyJack.gate.gain.value = drivenVoicesKey[voiceIndex] === '1' ? 1 : 0
    })
  }, [drivenVoicesKey, voiceCount])

  useModuleSettingsReader<OscillatorSettings>(moduleId, oscillatorSettings)

  const outBands: ModuleOutBand[] = [
    { ports: [{ id: OUTPUT_PORT_ID, name: OUTPUT_PORT_NAME, signalKind: 'signal' }] },
    ...drivenFrequencies.map((unusedValue, voiceIndex) => ({
      ports: [{
        id: voiceOutputPortId(voiceIndex),
        name: `voice ${voiceIndex + 1}`,
        signalKind: 'signal' as const
      }]
    }))
  ]

  const inPorts: ModuleInPort[] = drivenFrequencies.map((unusedValue, voiceIndex) => ({
    id: voiceFrequencyPortId(voiceIndex),
    name: `frequency ${voiceIndex + 1}`,
    accepts: ['signal']
  }))

  return <SynthModule
    {...frameProps}
    title='Poly VCO'
    outBands={outBands}
    inPorts={inPorts}>
    {oscillatorRows}
    <ModuleRow>
      <ModuleRowName>voices</ModuleRowName>
      <span>{drivenFrequencies.filter(isDriven => isDriven).length}</span>
    </ModuleRow>
  </SynthModule>
}
