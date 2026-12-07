import { type JSX } from 'preact'
import { useEffect } from 'preact/hooks'
import { clss } from '@design-edito/tools/agnostic/css/clss/index.js'
import { INPUT_VARIABLE_NAME, useExpression } from '../../expression/index.js'
import { ExpressionField } from '../ExpressionField/index.js'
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
const DEFAULT_EXPRESSION = INPUT_VARIABLE_NAME

type Settings = {
  expression: string
}

/** One expression, written rather than assembled. A stack of blocks each doing one
 * operation says the same thing as `round(i * 3.5 + 4.5)` and says it across half a
 * screen, so the arithmetic lives in a field and the board keeps its cables for what
 * actually travels.
 *
 * It is parsed by hand rather than handed to `eval`: what is typed into a field is
 * input, and input that becomes code is not something to ship. */
export function MathModule (frameProps: ModuleFrameProps): JSX.Element {
  const loaded = useLoadedModuleSettings<Settings>(frameProps.moduleId)
  const { expression, setExpression, isValid, transform } = useExpression(
    loaded?.expression ?? DEFAULT_EXPRESSION
  )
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

  useModuleSettingsReader<Settings>(moduleId, { expression })

  return <SynthModule
    {...frameProps}
    title='Math'
    outBands={[{ ports: [{ id: OUTPUT_PORT_ID, name: 'value', signalKind: 'numeric' }] }]}
    inPorts={[{ id: INPUT_PORT_ID, name: 'input', accepts: ['numeric'] }]}>
    <div className={c()}>
      <ExpressionField
        expression={expression}
        isValid={isValid}
        inputDescription='the number arriving'
        onChanged={setExpression}
      />
      {/* Out above in, as the bands are: a module is read from its output down to what
          feeds it, and a reading that ran the other way would fight its own block. */}
      <div className={c('reading')}>
        <span className={c('reading-name')}>out</span>
        <span className={c('value')}>
          {!isValid ? 'does not parse' : result === null ? '--' : result.toFixed(4)}
        </span>
      </div>
      <div className={c('reading')}>
        <span className={c('reading-name')}>in</span>
        <span className={c('value')}>{value === null ? '--' : value.toFixed(4)}</span>
      </div>
    </div>
  </SynthModule>
}
