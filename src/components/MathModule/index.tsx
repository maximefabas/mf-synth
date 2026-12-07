import { type JSX } from 'preact'
import { useEffect, useMemo, useState } from 'preact/hooks'
import { clss } from '@design-edito/tools/agnostic/css/clss/index.js'
import {
  EXPRESSION_HELP,
  INPUT_VARIABLE_NAME,
  parseExpression
} from '../../expression/index.js'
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
  const [expression, setExpression] = useState(loaded?.expression ?? DEFAULT_EXPRESSION)
  const emitter = useNumericEmitter(0)
  const { value, listener } = useNumericInput(frameProps.isPortDriven(INPUT_PORT_ID))

  const compiled = useMemo(() => parseExpression(expression), [expression])

  const { moduleId } = frameProps
  useEffect(() => {
    registerModuleNumeric(moduleId, {
      emitters: { [OUTPUT_PORT_ID]: emitter },
      listeners: { [INPUT_PORT_ID]: listener }
    })
    return () => { unregisterModuleNumeric(moduleId) }
  }, [moduleId, emitter, listener])

  const result = value === null || compiled === null ? null : compiled(value)

  useEffect(() => {
    emitter.write(result === null || !Number.isFinite(result) ? 0 : result)
  }, [emitter, result])

  useModuleSettingsReader<Settings>(moduleId, { expression })

  return <SynthModule
    {...frameProps}
    title='Math'
    outBands={[{ ports: [{ id: OUTPUT_PORT_ID, name: 'value', signalKind: 'numeric' }] }]}
    inPorts={[{ id: INPUT_PORT_ID, name: 'input', accepts: ['numeric'] }]}>
    <div className={c()}>
      <input
        className={c('expression', { invalid: compiled === null })}
        type='text'
        value={expression}
        spellcheck={false}
        onInput={e => setExpression(e.currentTarget.value)}
      />
      <div className={c('help')}>{`${INPUT_VARIABLE_NAME} is the input  |  ${EXPRESSION_HELP}`}</div>
      <div className={c('reading')}>
        <span className={c('reading-name')}>in</span>
        <span className={c('value')}>{value === null ? '--' : value.toFixed(4)}</span>
      </div>
      <div className={c('reading')}>
        <span className={c('reading-name')}>out</span>
        <span className={c('value')}>
          {compiled === null ? 'does not parse' : result === null ? '--' : result.toFixed(4)}
        </span>
      </div>
    </div>
  </SynthModule>
}
