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
  type ModuleFrameProps,
  type ModuleInBand,
  type ModuleOutBand,
  SynthModule
} from '../SynthModule/index.js'
import {
  createVcaParameterJacks,
  GAIN_SCALE,
  type VcaParameterJacks,
  type VcaSettings,
  useVcaParameters
} from '../VcaParameters/index.js'
import { OUTPUT_PORT_ID, OUTPUT_PORT_NAME } from '../../synth/index.js'
import { useModuleSettingsReader } from '../../patch/index.js'

function voiceInputPortId (voiceIndex: number): string {
  return `input-${voiceIndex}`
}

function voiceGainPortId (voiceIndex: number): string {
  return `gain-${voiceIndex}`
}

function voiceOutputPortId (voiceIndex: number): string {
  return `voice-${voiceIndex}`
}

/** One gain, several amplifiers. Every voice is its own signal in and out, scaled by the
 * same `VcaParameters` a `VCA` carries — unless the voice has a gain cable of its own,
 * which is what a `Poly Envelope`'s outs land on: that cable then takes the place of the
 * shared gain for that voice alone, the shared row going on setting the others.
 *
 * `output` is the voices summed, for the common case where a chord goes to one channel,
 * beside an out per voice. A voice grows the way a `Poly VCO`'s do: one free past the last
 * voice whose input or gain is in use. */
export function PolyVcaModule (frameProps: ModuleFrameProps): JSX.Element {
  const [voiceCount, setVoiceCount] = useState(1)
  const gainNodesRef = useRef<Tone.Gain[]>([])
  const voiceGainJacksRef = useRef<ControlJack[]>([])
  const parameterJacksRef = useRef<VcaParameterJacks | null>(null)
  const { moduleId } = frameProps

  const voiceIndexes = Array.from({ length: voiceCount }, (unusedValue, voiceIndex) => voiceIndex)
  const drivenGains = voiceIndexes.map(voiceIndex => frameProps.isPortDriven(voiceGainPortId(voiceIndex)))
  const usedVoices = voiceIndexes.map(voiceIndex => drivenGains[voiceIndex] === true
    || frameProps.isPortDriven(voiceInputPortId(voiceIndex)))
  const requiredVoiceCount = usedVoices.lastIndexOf(true) + 2

  useEffect(() => {
    if (requiredVoiceCount !== voiceCount) setVoiceCount(requiredVoiceCount)
  }, [requiredVoiceCount, voiceCount])

  useEffect(() => {
    const summingGain = new Tone.Gain(1)
    const gainNodes = voiceIndexes.map(() => {
      const gainNode = new Tone.Gain(1)
      gainNode.connect(summingGain)
      return gainNode
    })
    const voiceGainJacks = gainNodes.map(gainNode => {
      const voiceGainJack = createControlJack(GAIN_SCALE)
      voiceGainJack.gate.connect(gainNode.gain)
      return voiceGainJack
    })
    const parameterJacks = createVcaParameterJacks(gainNodes)
    gainNodesRef.current = gainNodes
    voiceGainJacksRef.current = voiceGainJacks
    parameterJacksRef.current = parameterJacks
    const outputs: Record<string, Tone.ToneAudioNode> = { [OUTPUT_PORT_ID]: summingGain }
    const inputs: Record<string, Tone.ToneAudioNode> = { ...parameterJacks.inputs }
    gainNodes.forEach((gainNode, voiceIndex) => {
      outputs[voiceOutputPortId(voiceIndex)] = gainNode
      inputs[voiceInputPortId(voiceIndex)] = gainNode
    })
    voiceGainJacks.forEach((voiceGainJack, voiceIndex) => {
      inputs[voiceGainPortId(voiceIndex)] = voiceGainJack.input
    })
    registerModuleAudio(moduleId, { outputs, inputs })
    return () => {
      unregisterModuleAudio(moduleId)
      voiceGainJacks.forEach(voiceGainJack => voiceGainJack.dispose())
      parameterJacks.dispose()
      gainNodes.forEach(gainNode => gainNode.dispose())
      summingGain.dispose()
      gainNodesRef.current = []
      voiceGainJacksRef.current = []
      parameterJacksRef.current = null
    }
  }, [moduleId, voiceCount])

  const { settings, rows } = useVcaParameters({
    moduleId,
    isPortDriven: frameProps.isPortDriven,
    gainNodesRef,
    jacksRef: parameterJacksRef,
    stagesWithOwnGain: drivenGains
  })

  const drivenGainsKey = drivenGains.map(isDriven => isDriven ? '1' : '0').join('')
  useEffect(() => {
    voiceGainJacksRef.current.forEach((voiceGainJack, voiceIndex) => {
      voiceGainJack.gate.gain.value = drivenGainsKey[voiceIndex] === '1' ? 1 : 0
    })
  }, [drivenGainsKey])

  useModuleSettingsReader<VcaSettings>(moduleId, settings)

  const outBands: ModuleOutBand[] = [
    { ports: [{ id: OUTPUT_PORT_ID, name: OUTPUT_PORT_NAME, signalKind: 'signal' }] },
    ...voiceIndexes.map(voiceIndex => ({
      ports: [{
        id: voiceOutputPortId(voiceIndex),
        name: `voice ${voiceIndex + 1}`,
        signalKind: 'signal' as const
      }]
    }))
  ]

  // A voice's two ins share its band, as a keyboard's pitch, gate and velocity outs do.
  const inPorts: ModuleInBand[] = voiceIndexes.map(voiceIndex => [
    { id: voiceInputPortId(voiceIndex), name: `input ${voiceIndex + 1}`, accepts: ['signal'] },
    { id: voiceGainPortId(voiceIndex), name: `gain ${voiceIndex + 1}`, accepts: ['signal'] }
  ])

  return <SynthModule
    {...frameProps}
    title='Poly VCA'
    outBands={outBands}
    inPorts={inPorts}>
    {rows}
  </SynthModule>
}
