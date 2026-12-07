import { type JSX } from 'preact'
import { useEffect } from 'preact/hooks'
import { clss } from '@design-edito/tools/agnostic/css/clss/index.js'
import {
  type ExpressionProgram,
  IDENTITY_EXPRESSION_PROGRAM,
  isBlankStep,
  useExpressionProgram
} from '../../expression/index.js'
import { ExpressionEditor } from '../ExpressionEditor/index.js'
import {
  registerModuleNumeric,
  unregisterModuleNumeric,
  useNumericEmitter,
  useNumericInput
} from '../../numeric/index.js'
import { type ModuleFrameProps, SynthModule } from '../SynthModule/index.js'
import { OUTPUT_PORT_ID } from '../../synth/index.js'
import { useLoadedModuleSettings, useModuleSettingsReader } from '../../patch/index.js'
import './styles.css'

const c = clss('math-module')

const INPUT_PORT_ID = 'input'

type Settings = {
  program: ExpressionProgram
}

/** A number in, the same number worked on, out. It computes nothing the converters
 * cannot — they carry the same editor — and earns its place by sitting **between**
 * conversions, and by letting a long calculation be a block of its own rather than
 * crowding the block that is already converting something. */
export function MathModule (frameProps: ModuleFrameProps): JSX.Element {
  const loaded = useLoadedModuleSettings<Settings>(frameProps.moduleId)
  const expressionProgram = useExpressionProgram(loaded?.program ?? IDENTITY_EXPRESSION_PROGRAM)
  const { transform, isResultValid } = expressionProgram
  const emitter = useNumericEmitter(0)
  const { value, listener } = useNumericInput(frameProps.isPortDriven(INPUT_PORT_ID))

  const { moduleId } = frameProps
  useEffect(() => {
    registerModuleNumeric(moduleId, {
      emitters: { [OUTPUT_PORT_ID]: emitter },
      listeners: { [INPUT_PORT_ID]: listener }
    })
    return () => { unregisterModuleNumeric(moduleId) }
  }, [moduleId, emitter, listener])

  const result = value === null ? null : transform(value)

  useEffect(() => {
    emitter.write(result ?? 0)
  }, [emitter, result])

  useModuleSettingsReader<Settings>(moduleId, {
    program: {
      steps: expressionProgram.program.steps.filter(step => !isBlankStep(step)),
      result: expressionProgram.program.result
    }
  })

  return <SynthModule
    {...frameProps}
    title='Math'
    outBands={[{ ports: [{ id: OUTPUT_PORT_ID, name: 'value', signalKind: 'numeric' }] }]}
    inPorts={[{ id: INPUT_PORT_ID, name: 'input', accepts: ['numeric'] }]}>
    <div className={c()}>
      <ExpressionEditor
        state={expressionProgram}
        inputDescription='the number arriving'
      />
      <div className={c('reading')}>
        <span className={c('reading-name')}>out</span>
        <span className={c('value')}>
          {!isResultValid ? 'does not parse' : result === null ? '--' : result.toFixed(4)}
        </span>
      </div>
      <div className={c('reading')}>
        <span className={c('reading-name')}>in</span>
        <span className={c('value')}>{value === null ? '--' : value.toFixed(4)}</span>
      </div>
    </div>
  </SynthModule>
}
