import { type JSX } from 'preact'
import { useEffect, useRef } from 'preact/hooks'
import * as Tone from 'tone'
import { clss } from '@design-edito/tools/agnostic/css/clss/index.js'
import { registerModuleAudio, unregisterModuleAudio } from '../../audio/index.js'
import {
  registerModuleNumeric,
  unregisterModuleNumeric,
  useNumericInput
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
import { OUTPUT_PORT_ID, OUTPUT_PORT_NAME } from '../../synth/index.js'
import './styles.css'

const c = clss('numeric-to-cv-module')

const INPUT_PORT_ID = 'input'

/** The way back into Web Audio: a number becomes a constant signal, which is what a
 * control voltage is between two changes. It moves at the rate numbers move — once a
 * frame — so it drives a parameter rather than shaping a sound. */
type Settings = {
  program: ExpressionProgram
}

export function NumericToCvModule (frameProps: ModuleFrameProps): JSX.Element {
  const loaded = useLoadedModuleSettings<Settings>(frameProps.moduleId)
  const expressionProgram = useExpressionProgram(loaded?.program ?? IDENTITY_EXPRESSION_PROGRAM)
  const { transform } = expressionProgram
  const signalRef = useRef<Tone.Signal<'number'> | null>(null)
  const { value, listener } = useNumericInput(frameProps.isPortDriven(INPUT_PORT_ID))

  const { moduleId } = frameProps
  useEffect(() => {
    const signal = new Tone.Signal({ value: 0, units: 'number' })
    signalRef.current = signal
    registerModuleAudio(moduleId, { outputs: { [OUTPUT_PORT_ID]: signal }, inputs: {} })
    registerModuleNumeric(moduleId, { emitters: {}, listeners: { [INPUT_PORT_ID]: listener } })
    return () => {
      unregisterModuleAudio(moduleId)
      unregisterModuleNumeric(moduleId)
      signal.dispose()
      signalRef.current = null
    }
  }, [moduleId, listener])

  useEffect(() => {
    const signal = signalRef.current
    if (signal === null) return
    signal.value = value === null ? 0 : transform(value)
  }, [value, transform])

  useModuleSettingsReader<Settings>(moduleId, {
    program: {
      steps: expressionProgram.program.steps.filter(step => !isBlankStep(step)),
      result: expressionProgram.program.result
    }
  })

  return <SynthModule
    {...frameProps}
    title='Numeric -> CV'
    outBands={[{ ports: [{ id: OUTPUT_PORT_ID, name: OUTPUT_PORT_NAME, signalKind: 'signal' }] }]}
    inPorts={[{ id: INPUT_PORT_ID, name: 'input', accepts: ['numeric'] }]}>
    <div className={c()}>
      <ExpressionEditor
        state={expressionProgram}
        inputDescription='the number arriving'
      />
      <div className={c('reading')}>
        <span className={c('reading-name')}>out</span>
        <span className={c('value')}>
          {value === null ? '--' : transform(value).toFixed(4)}
        </span>
      </div>
      <div className={c('reading')}>
        <span className={c('reading-name')}>in</span>
        <span className={c('value')}>{value === null ? '--' : value.toFixed(4)}</span>
      </div>
    </div>
  </SynthModule>
}
