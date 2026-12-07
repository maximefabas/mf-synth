import { type JSX } from 'preact'
import { useEffect, useRef, useState } from 'preact/hooks'
import * as Tone from 'tone'
import { clss } from '@design-edito/tools/agnostic/css/clss/index.js'
import { registerModuleAudio, unregisterModuleAudio } from '../../audio/index.js'
import {
  type ModuleFrameProps,
  type ModuleInPort,
  SynthModule
} from '../SynthModule/index.js'
import { MAIN_OUT_PORT_ID, MAIN_OUT_PORT_NAME } from '../../synth/index.js'
import './styles.css'

const c = clss('merger-module')

function inputPortId (inputIndex: number): string {
  return `input-${inputIndex}`
}

/** One jack takes one cable, here as on a rack, so summing is a module rather than a
 * property of a port. The block carries **one free input past the last one in use**: a
 * cable landing on the last free input grows another, and cutting one takes back the
 * free inputs behind it. A gap left in the middle stays a gap, so that cutting a cable
 * never shifts the ones below it onto other bands. */
export function MergerModule (frameProps: ModuleFrameProps): JSX.Element {
  const [inputCount, setInputCount] = useState(1)
  const gainRef = useRef<Tone.Gain | null>(null)

  const { moduleId } = frameProps
  useEffect(() => {
    const gain = new Tone.Gain(1)
    gainRef.current = gain
    return () => {
      unregisterModuleAudio(moduleId)
      gain.dispose()
      gainRef.current = null
    }
  }, [moduleId])

  const drivenInputs = Array.from(
    { length: inputCount },
    (unusedValue, inputIndex) => frameProps.isPortDriven(inputPortId(inputIndex))
  )
  const requiredInputCount = drivenInputs.lastIndexOf(true) + 2

  useEffect(() => {
    if (requiredInputCount !== inputCount) setInputCount(requiredInputCount)
  }, [requiredInputCount, inputCount])

  // Every input is the same gain node: Web Audio sums what reaches one input, which is
  // the whole of what a passive merge does.
  useEffect(() => {
    const gain = gainRef.current
    if (gain === null) return
    const inputs: Record<string, Tone.Gain> = {}
    for (let inputIndex = 0; inputIndex < inputCount; inputIndex += 1) {
      inputs[inputPortId(inputIndex)] = gain
    }
    registerModuleAudio(moduleId, { outputs: { [MAIN_OUT_PORT_ID]: gain }, inputs })
  }, [moduleId, inputCount])

  const inPorts: ModuleInPort[] = drivenInputs.map((unusedValue, inputIndex) => ({
    id: inputPortId(inputIndex),
    name: `input ${inputIndex + 1}`,
    accepts: ['signal']
  }))

  return <SynthModule
    {...frameProps}
    title='Merger'
    outBands={[{ ports: [{ id: MAIN_OUT_PORT_ID, name: MAIN_OUT_PORT_NAME, signalKind: 'signal' }] }]}
    inPorts={inPorts}>
    <div className={c()}>
      <div className={c('reading')}>
        <span className={c('reading-name')}>summing</span>
        <span>{drivenInputs.filter(isDriven => isDriven).length}</span>
      </div>
    </div>
  </SynthModule>
}
