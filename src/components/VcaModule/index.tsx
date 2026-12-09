import { type JSX } from 'preact'
import { useEffect, useRef } from 'preact/hooks'
import * as Tone from 'tone'
import { registerModuleAudio, unregisterModuleAudio } from '../../audio/index.js'
import { type ModuleFrameProps, SynthModule } from '../SynthModule/index.js'
import {
  createVcaParameterJacks,
  type VcaParameterJacks,
  type VcaSettings,
  useVcaParameters
} from '../VcaParameters/index.js'
import { OUTPUT_PORT_ID, OUTPUT_PORT_NAME } from '../../synth/index.js'
import { useModuleSettingsReader } from '../../patch/index.js'

export const INPUT_PORT_ID = 'input'

/** One signal in, the same signal out, scaled between silence and unity. It is what an
 * envelope opens and closes, and the gain knob needs nothing done to it for that: a cable
 * takes the place of the control it lands on.
 *
 * **Its gain is `VcaParameters`**, the same row a `Poly VCA` carries, so the two cannot
 * drift apart. */
export function VcaModule (frameProps: ModuleFrameProps): JSX.Element {
  const gainNodesRef = useRef<Tone.Gain[]>([])
  const parameterJacksRef = useRef<VcaParameterJacks | null>(null)
  const { moduleId } = frameProps

  useEffect(() => {
    const gainNode = new Tone.Gain(1)
    const parameterJacks = createVcaParameterJacks([gainNode])
    gainNodesRef.current = [gainNode]
    parameterJacksRef.current = parameterJacks
    registerModuleAudio(moduleId, {
      outputs: { [OUTPUT_PORT_ID]: gainNode },
      inputs: { [INPUT_PORT_ID]: gainNode, ...parameterJacks.inputs }
    })
    return () => {
      unregisterModuleAudio(moduleId)
      parameterJacks.dispose()
      gainNode.dispose()
      gainNodesRef.current = []
      parameterJacksRef.current = null
    }
  }, [moduleId])

  const { settings, rows } = useVcaParameters({
    moduleId,
    isPortDriven: frameProps.isPortDriven,
    gainNodesRef,
    jacksRef: parameterJacksRef,
    stagesWithOwnGain: [false]
  })

  useModuleSettingsReader<VcaSettings>(moduleId, settings)

  return <SynthModule
    {...frameProps}
    title='VCA'
    outBands={[{ ports: [{ id: OUTPUT_PORT_ID, name: OUTPUT_PORT_NAME, signalKind: 'signal' }] }]}
    inPorts={[{ id: INPUT_PORT_ID, name: 'input', accepts: ['signal'] }]}>
    {rows}
  </SynthModule>
}
