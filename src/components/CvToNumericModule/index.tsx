import { type JSX } from 'preact'
import { useEffect, useRef, useState } from 'preact/hooks'
import * as Tone from 'tone'
import { clss } from '@design-edito/tools/agnostic/css/clss/index.js'
import { registerModuleAudio, unregisterModuleAudio } from '../../audio/index.js'
import {
  registerModuleNumeric,
  unregisterModuleNumeric,
  useNumericEmitter
} from '../../numeric/index.js'
import {
  type ExpressionProgram,
  IDENTITY_EXPRESSION_PROGRAM,
  isBlankStep,
  useExpressionProgram
} from '../../expression/index.js'
import { ExpressionEditor } from '../ExpressionEditor/index.js'
import { type ModuleFrameProps, SynthModule } from '../SynthModule/index.js'
import { useLoadedModuleSettings, useModuleSettingsReader } from '../../patch/index.js'
import { OUTPUT_PORT_ID } from '../../synth/index.js'
import './styles.css'

const c = clss('cv-to-numeric-module')

const INPUT_PORT_ID = 'input'
const SAMPLE_COUNT = 64

function meanOf (samples: Float32Array): number {
  if (samples.length === 0) return 0
  let total = 0
  samples.forEach(sample => { total += sample })
  return total / samples.length
}

/** Where a signal leaves Web Audio and becomes a number. A control voltage is sampled
 * once a frame and written out as it comes, which is why everything downstream of here
 * is a control rate and not an audio one — and why it can reach parameters no cable can,
 * since a number goes through a setter rather than into an `AudioParam`.
 *
 * It reads the signal as it finds it, ±1 being what a full-scale control voltage comes
 * to. Scaling it to whatever a destination wants is the next block's business. */
type Settings = {
  program: ExpressionProgram
}

export function CvToNumericModule (frameProps: ModuleFrameProps): JSX.Element {
  const loaded = useLoadedModuleSettings<Settings>(frameProps.moduleId)
  const expressionProgram = useExpressionProgram(loaded?.program ?? IDENTITY_EXPRESSION_PROGRAM)
  const { transform } = expressionProgram
  const transformRef = useRef(transform)
  transformRef.current = transform
  const [value, setValue] = useState(0)
  const [sampledValue, setSampledValue] = useState(0)
  const emitter = useNumericEmitter(0)
  const analyserRef = useRef<Tone.Analyser | null>(null)

  const { moduleId } = frameProps
  useEffect(() => {
    const gain = new Tone.Gain(1)
    const analyser = new Tone.Analyser({ type: 'waveform', size: SAMPLE_COUNT })
    gain.connect(analyser)
    analyserRef.current = analyser
    registerModuleAudio(moduleId, { outputs: {}, inputs: { [INPUT_PORT_ID]: gain } })
    registerModuleNumeric(moduleId, { emitters: { [OUTPUT_PORT_ID]: emitter }, listeners: {} })
    return () => {
      unregisterModuleAudio(moduleId)
      unregisterModuleNumeric(moduleId)
      gain.dispose()
      analyser.dispose()
      analyserRef.current = null
    }
  }, [moduleId, emitter])

  useEffect(() => {
    let frameRequest = requestAnimationFrame(function read (): void {
      const analyser = analyserRef.current
      if (analyser !== null) {
        const raw = meanOf(analyser.getValue() as Float32Array)
        const shaped = transformRef.current(raw)
        emitter.write(shaped)
        setSampledValue(previous => Math.abs(previous - raw) < 0.0001 ? previous : raw)
        setValue(previous => Math.abs(previous - shaped) < 0.0001 ? previous : shaped)
      }
      frameRequest = requestAnimationFrame(read)
    })
    return () => cancelAnimationFrame(frameRequest)
  }, [emitter])

  useModuleSettingsReader<Settings>(moduleId, {
    program: {
      steps: expressionProgram.program.steps.filter(step => !isBlankStep(step)),
      result: expressionProgram.program.result
    }
  })

  return <SynthModule
    {...frameProps}
    title='CV -> Numeric'
    outBands={[{ ports: [{ id: OUTPUT_PORT_ID, name: 'value', signalKind: 'numeric' }] }]}
    inPorts={[{ id: INPUT_PORT_ID, name: 'input', accepts: ['signal'] }]}>
    <div className={c()}>
      <ExpressionEditor
        state={expressionProgram}
        inputDescription='the sampled voltage, -1 to 1'
      />
      <div className={c('reading')}>
        <span className={c('reading-name')}>out</span>
        <span className={c('value')}>{value.toFixed(4)}</span>
      </div>
      <div className={c('reading')}>
        <span className={c('reading-name')}>in</span>
        <span className={c('value')}>{sampledValue.toFixed(4)}</span>
      </div>
    </div>
  </SynthModule>
}
