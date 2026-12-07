import { type JSX } from 'preact'
import { useEffect, useRef, useState } from 'preact/hooks'
import * as Tone from 'tone'
import { clss } from '@design-edito/tools/agnostic/css/clss/index.js'
import { registerModuleAudio, unregisterModuleAudio } from '../../audio/index.js'
import {
  type ModuleFrameProps,
  type ModuleOutBand,
  SynthModule
} from '../SynthModule/index.js'
import './styles.css'

const c = clss('splitter-module')

const INPUT_PORT_ID = 'input'

function outputPortId (outputIndex: number): string {
  return `output-${outputIndex}`
}

/** The merger read backwards. One jack takes one cable here as everywhere, so a signal
 * reaching several destinations needs a block to split it — what a rack calls a mult,
 * and the one thing a patchboard could do without and a rack cannot.
 *
 * It carries **one free output past the last one in use**, and a gap left in the middle
 * stays a gap, exactly as the merger's inputs do. Every output is the same gain node:
 * Web Audio lets one output feed many destinations, so splitting costs nothing and the
 * separate jacks are there to keep the discipline rather than the signal. */
export function SplitterModule (frameProps: ModuleFrameProps): JSX.Element {
  const [outputCount, setOutputCount] = useState(1)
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

  const cabledOutputs = Array.from(
    { length: outputCount },
    (unusedValue, outputIndex) => frameProps.isOutPortCabled(outputPortId(outputIndex))
  )
  const requiredOutputCount = cabledOutputs.lastIndexOf(true) + 2

  useEffect(() => {
    if (requiredOutputCount !== outputCount) setOutputCount(requiredOutputCount)
  }, [requiredOutputCount, outputCount])

  useEffect(() => {
    const gain = gainRef.current
    if (gain === null) return
    const outputs: Record<string, Tone.Gain> = {}
    for (let outputIndex = 0; outputIndex < outputCount; outputIndex += 1) {
      outputs[outputPortId(outputIndex)] = gain
    }
    registerModuleAudio(moduleId, { outputs, inputs: { [INPUT_PORT_ID]: gain } })
  }, [moduleId, outputCount])

  const outBands: ModuleOutBand[] = cabledOutputs.map((unusedValue, outputIndex) => ({
    ports: [{
      id: outputPortId(outputIndex),
      name: `output ${outputIndex + 1}`,
      signalKind: 'signal'
    }]
  }))

  return <SynthModule
    {...frameProps}
    title='Splitter'
    outBands={outBands}
    inPorts={[{ id: INPUT_PORT_ID, name: 'input', accepts: ['signal'] }]}>
    <div className={c()}>
      <div className={c('reading')}>
        <span className={c('reading-name')}>splitting</span>
        <span>{cabledOutputs.filter(isCabled => isCabled).length}</span>
      </div>
    </div>
  </SynthModule>
}
