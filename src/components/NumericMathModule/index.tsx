import { type JSX } from 'preact'
import { useEffect, useState } from 'preact/hooks'
import { clss } from '@design-edito/tools/agnostic/css/clss/index.js'
import {
  registerModuleNumeric,
  unregisterModuleNumeric,
  useNumericEmitter,
  useNumericInput
} from '../../numeric/index.js'
import {
  type ParameterDisplay,
  ParameterField,
  toggledParameterDisplay
} from '../ParameterField/index.js'
import { type ModuleFrameProps, SynthModule } from '../SynthModule/index.js'
import { OUTPUT_PORT_ID } from '../../synth/index.js'
import { useLoadedModuleSettings, useModuleSettingsReader } from '../../patch/index.js'
import './styles.css'

const c = clss('numeric-math-module')

const INPUT_PORT_ID = 'input'

export const NUMERIC_OPERATIONS = [
  'multiply',
  'add',
  'round',
  'floor',
  'ceil',
  'sine',
  'logarithm',
  'absolute'
] as const

export type NumericOperation = (typeof NUMERIC_OPERATIONS)[number]

/** Which operations read their operand, and which are a shape the operand says nothing
 * about. The field goes away for the second kind rather than sitting there inert. */
const OPERATIONS_TAKING_AN_OPERAND: NumericOperation[] = ['multiply', 'add']

const MIN_OPERAND = -20000
const MAX_OPERAND = 20000
const DEFAULT_OPERAND = 1
const OPERAND_STEP = 0.01

function isNumericOperation (value: string): value is NumericOperation {
  return (NUMERIC_OPERATIONS as readonly string[]).includes(value)
}

/** `logarithm` is the natural log of the magnitude, kept finite at zero so a chain never
 * produces a value nothing downstream can use. */
function applyOperation (operation: NumericOperation, value: number, operand: number): number {
  if (operation === 'multiply') return value * operand
  if (operation === 'add') return value + operand
  if (operation === 'round') return Math.round(value)
  if (operation === 'floor') return Math.floor(value)
  if (operation === 'ceil') return Math.ceil(value)
  if (operation === 'sine') return Math.sin(value)
  if (operation === 'absolute') return Math.abs(value)
  return value === 0 ? 0 : Math.log(Math.abs(value))
}

type Settings = {
  operation: NumericOperation
  operand: number
}

/** One operation, one number out. A chain of these is how a converted voltage is made
 * to fit whatever it is going to drive — scale it, shift it, round it — and keeping them
 * apart rather than stacking them inside one block is what lets a patch show its own
 * arithmetic on the board. */
export function NumericMathModule (frameProps: ModuleFrameProps): JSX.Element {
  const loaded = useLoadedModuleSettings<Settings>(frameProps.moduleId)
  const [operation, setOperation] = useState<NumericOperation>(loaded?.operation ?? 'multiply')
  const [operand, setOperand] = useState(loaded?.operand ?? DEFAULT_OPERAND)
  const [operandDisplay, setOperandDisplay] = useState<ParameterDisplay>('number')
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

  const result = value === null ? null : applyOperation(operation, value, operand)

  useEffect(() => {
    emitter.write(result ?? 0)
  }, [emitter, result])

  useModuleSettingsReader<Settings>(moduleId, { operation, operand })

  return <SynthModule
    {...frameProps}
    title='Numeric math'
    outBands={[{ ports: [{ id: OUTPUT_PORT_ID, name: 'value', signalKind: 'numeric' }] }]}
    inPorts={[{ id: INPUT_PORT_ID, name: 'input', accepts: ['numeric'] }]}>
    <div className={c()}>
      <label className={c('control')}>
        <span className={c('control-name')}>operation</span>
        <select
          value={operation}
          onChange={e => {
            const chosen = e.currentTarget.value
            if (isNumericOperation(chosen)) setOperation(chosen)
          }}>
          {NUMERIC_OPERATIONS.map(candidate => <option
            key={candidate}
            value={candidate}>
            {candidate}
          </option>)}
        </select>
      </label>
      {OPERATIONS_TAKING_AN_OPERAND.includes(operation) && <div className={c('control')}>
        <button
          className={c('control-name', 'toggle')}
          type='button'
          onClick={() => setOperandDisplay(toggledParameterDisplay(operandDisplay))}>
          by
        </button>
        <ParameterField
          value={operand}
          min={MIN_OPERAND}
          max={MAX_OPERAND}
          step={OPERAND_STEP}
          display={operandDisplay}
          unsetSliderValue={DEFAULT_OPERAND}
          onChanged={value => setOperand(value ?? DEFAULT_OPERAND)}
        />
      </div>}
      <div className={c('control')}>
        <span className={c('control-name')}>in</span>
        <span className={c('value')}>{value === null ? '--' : value.toFixed(4)}</span>
      </div>
      <div className={c('control')}>
        <span className={c('control-name')}>out</span>
        <span className={c('value')}>{result === null ? '--' : result.toFixed(4)}</span>
      </div>
    </div>
  </SynthModule>
}
