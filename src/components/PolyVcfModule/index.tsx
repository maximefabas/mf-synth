import { type JSX } from 'preact'
import { useEffect, useRef } from 'preact/hooks'
import * as Tone from 'tone'
import {
  type ControlJack,
  createControlJack,
  registerModuleAudio,
  unregisterModuleAudio
} from '../../audio/index.js'
import {
  createFilter,
  createFilterParameterJacks,
  CUTOFF_SCALE,
  type FilterParameterJacks,
  type FilterSettings,
  useFilterParameters
} from '../FilterParameters/index.js'
import {
  type ModuleFrameProps,
  type ModuleInBand,
  type ModuleOutBand,
  SynthModule
} from '../SynthModule/index.js'
import { growingPortCountOf, OUTPUT_PORT_ID, OUTPUT_PORT_NAME } from '../../synth/index.js'
import { useModuleSettingsReader } from '../../patch/index.js'

export function voiceInputPortId (voiceIndex: number): string {
  return `input-${voiceIndex}`
}

export function voiceCutoffPortId (voiceIndex: number): string {
  return `cutoff-${voiceIndex}`
}

export function voiceOutputPortId (voiceIndex: number): string {
  return `voice-${voiceIndex}`
}

/** One set of filter controls, several filters. Every voice is its own signal in and out,
 * filtered by the same `FilterParameters` a `VCF` carries — unless the voice has a cutoff
 * cable of its own, which is where a voice's envelope or its pitch lands: that cable then
 * takes the place of the shared cutoff for that voice alone.
 *
 * `output` is the voices summed beside an out per voice, and a voice grows the way a
 * `Poly VCA`'s do: one free past the last voice whose input or cutoff is in use. */
export function PolyVcfModule (frameProps: ModuleFrameProps): JSX.Element {
  const filtersRef = useRef<Tone.Filter[]>([])
  const voiceCutoffJacksRef = useRef<ControlJack[]>([])
  const parameterJacksRef = useRef<FilterParameterJacks | null>(null)
  const { moduleId } = frameProps

  const voiceCount = growingPortCountOf(voiceIndex => frameProps.isPortDriven(voiceCutoffPortId(voiceIndex))
    || frameProps.isPortDriven(voiceInputPortId(voiceIndex)))
  const voiceIndexes = Array.from({ length: voiceCount }, (unusedValue, voiceIndex) => voiceIndex)
  const drivenCutoffs = voiceIndexes.map(voiceIndex => frameProps.isPortDriven(voiceCutoffPortId(voiceIndex)))

  useEffect(() => {
    const summingGain = new Tone.Gain(1)
    const filters = voiceIndexes.map(() => {
      const filter = createFilter()
      filter.connect(summingGain)
      return filter
    })
    const voiceCutoffJacks = filters.map(filter => {
      const voiceCutoffJack = createControlJack(CUTOFF_SCALE)
      voiceCutoffJack.gate.connect(filter.frequency)
      return voiceCutoffJack
    })
    const parameterJacks = createFilterParameterJacks(filters)
    filtersRef.current = filters
    voiceCutoffJacksRef.current = voiceCutoffJacks
    parameterJacksRef.current = parameterJacks
    const outputs: Record<string, Tone.ToneAudioNode> = { [OUTPUT_PORT_ID]: summingGain }
    const inputs: Record<string, Tone.ToneAudioNode> = { ...parameterJacks.inputs }
    filters.forEach((filter, voiceIndex) => {
      outputs[voiceOutputPortId(voiceIndex)] = filter
      inputs[voiceInputPortId(voiceIndex)] = filter
    })
    voiceCutoffJacks.forEach((voiceCutoffJack, voiceIndex) => {
      inputs[voiceCutoffPortId(voiceIndex)] = voiceCutoffJack.input
    })
    registerModuleAudio(moduleId, { outputs, inputs })
    return () => {
      unregisterModuleAudio(moduleId)
      voiceCutoffJacks.forEach(voiceCutoffJack => voiceCutoffJack.dispose())
      parameterJacks.dispose()
      filters.forEach(filter => filter.dispose())
      summingGain.dispose()
      filtersRef.current = []
      voiceCutoffJacksRef.current = []
      parameterJacksRef.current = null
    }
  }, [moduleId, voiceCount])

  const { settings, rows } = useFilterParameters({
    moduleId,
    isPortDriven: frameProps.isPortDriven,
    filtersRef,
    jacksRef: parameterJacksRef,
    filtersWithOwnCutoff: drivenCutoffs
  })

  const drivenCutoffsKey = drivenCutoffs.map(isDriven => isDriven ? '1' : '0').join('')
  useEffect(() => {
    voiceCutoffJacksRef.current.forEach((voiceCutoffJack, voiceIndex) => {
      voiceCutoffJack.gate.gain.value = drivenCutoffsKey[voiceIndex] === '1' ? 1 : 0
    })
  }, [drivenCutoffsKey])

  useModuleSettingsReader<FilterSettings>(moduleId, settings)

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

  // A voice's two ins share its band, as a `Poly VCA`'s input and gain do.
  const inPorts: ModuleInBand[] = voiceIndexes.map(voiceIndex => [
    { id: voiceInputPortId(voiceIndex), name: `input ${voiceIndex + 1}`, accepts: ['signal'] },
    { id: voiceCutoffPortId(voiceIndex), name: `cutoff ${voiceIndex + 1}`, accepts: ['signal'] }
  ])

  return <SynthModule
    {...frameProps}
    title='Poly VCF'
    outBands={outBands}
    inPorts={inPorts}>
    {rows}
  </SynthModule>
}
