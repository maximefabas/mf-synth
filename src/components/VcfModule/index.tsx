import { type JSX } from 'preact'
import { useEffect, useRef } from 'preact/hooks'
import * as Tone from 'tone'
import { registerModuleAudio, unregisterModuleAudio } from '../../audio/index.js'
import {
  createFilter,
  createFilterParameterJacks,
  type FilterParameterJacks,
  type FilterSettings,
  useFilterParameters
} from '../FilterParameters/index.js'
import { type ModuleFrameProps, SynthModule } from '../SynthModule/index.js'
import { OUTPUT_PORT_ID, OUTPUT_PORT_NAME } from '../../synth/index.js'
import { useModuleSettingsReader } from '../../patch/index.js'

const INPUT_PORT_ID = 'input'

/** A voltage-controlled filter: one signal in, the same signal with part of its spectrum
 * taken away, out. What it takes is the cutoff's business, how steeply the slope's, and
 * how much it rings at the edge the resonance's — all four `FilterParameters`, the same
 * rows a `Poly VCF` carries, so the two cannot drift apart.
 *
 * **The cutoff reads in hertz on the oscillator's own scale**, so a keyboard's pitch cable
 * plugged into it tracks the note exactly. */
export function VcfModule (frameProps: ModuleFrameProps): JSX.Element {
  const filtersRef = useRef<Tone.Filter[]>([])
  const parameterJacksRef = useRef<FilterParameterJacks | null>(null)
  const { moduleId } = frameProps

  useEffect(() => {
    const filter = createFilter()
    const parameterJacks = createFilterParameterJacks([filter])
    filtersRef.current = [filter]
    parameterJacksRef.current = parameterJacks
    registerModuleAudio(moduleId, {
      outputs: { [OUTPUT_PORT_ID]: filter },
      inputs: { [INPUT_PORT_ID]: filter, ...parameterJacks.inputs }
    })
    return () => {
      unregisterModuleAudio(moduleId)
      parameterJacks.dispose()
      filter.dispose()
      filtersRef.current = []
      parameterJacksRef.current = null
    }
  }, [moduleId])

  const { settings, rows } = useFilterParameters({
    moduleId,
    isPortDriven: frameProps.isPortDriven,
    filtersRef,
    jacksRef: parameterJacksRef,
    filtersWithOwnCutoff: [false]
  })

  useModuleSettingsReader<FilterSettings>(moduleId, settings)

  return <SynthModule
    {...frameProps}
    title='VCF'
    outBands={[{ ports: [{ id: OUTPUT_PORT_ID, name: OUTPUT_PORT_NAME, signalKind: 'signal' }] }]}
    inPorts={[{ id: INPUT_PORT_ID, name: 'input', accepts: ['signal'] }]}>
    {rows}
  </SynthModule>
}
