import { type JSX } from 'preact'
import { useEffect, useMemo, useState } from 'preact/hooks'
import { clss } from '@design-edito/tools/agnostic/css/clss/index.js'
import {
  compileExpression,
  type ExpressionScope,
  INPUT_VARIABLE_NAME,
  isVariableName,
  useExpression
} from '../../expression/index.js'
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

type NamedStep = {
  name: string
  formula: string
}

function blankStep (): NamedStep {
  return { name: '', formula: '' }
}

function isBlankStep (step: NamedStep): boolean {
  return step.name === '' && step.formula === ''
}

function isFilledStep (step: NamedStep): boolean {
  return isVariableName(step.name) && step.formula !== ''
}

/** One blank line past the last one in use, as a merger's inputs are. */
function withTrailingBlankStep (steps: NamedStep[]): NamedStep[] {
  const kept = [...steps]
  while (kept.length > 0 && isBlankStep(kept[kept.length - 1] ?? blankStep())) kept.pop()
  return [...kept, blankStep()]
}

type Settings = {
  expression: string
  steps: NamedStep[]
}

/** An expression, and as many named steps above it as are wanted. Each step names a
 * value and says how to work it out; **every step can read the ones above it** and the
 * result can read them all, so a long calculation is written as a few legible lines
 * rather than one unreadable one.
 *
 * `IN` is what arrives at the port. A name is capitals, which is the whole of what tells
 * a variable from a function — there is no `sin` variable and no `RAMP` function. */
export function MathModule (frameProps: ModuleFrameProps): JSX.Element {
  const loaded = useLoadedModuleSettings<Settings>(frameProps.moduleId)
  const { expression, setExpression, isValid, transform } = useExpression(
    loaded?.expression ?? INPUT_VARIABLE_NAME
  )
  const [steps, setSteps] = useState<NamedStep[]>(
    withTrailingBlankStep(loaded?.steps ?? [])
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

  const stepsKey = steps.map(step => `${step.name}=${step.formula}`).join('\n')
  const compiledSteps = useMemo(
    () => steps.map(step => isFilledStep(step)
      ? { name: step.name, compiled: compileExpression(step.formula) }
      : null),
    [stepsKey]
  )

  /** Built top down, so a step reads what the steps above it named and nothing below. */
  function scopeFor (inputValue: number): ExpressionScope {
    const scope: ExpressionScope = { [INPUT_VARIABLE_NAME]: inputValue }
    compiledSteps.forEach(step => {
      if (step === null || step.compiled === null) return
      const stepValue = step.compiled.evaluate(scope)
      scope[step.name] = Number.isFinite(stepValue) ? stepValue : 0
    })
    return scope
  }

  const resultExpression = useMemo(() => compileExpression(expression), [expression])
  const result = value === null
    ? null
    : resultExpression === null
      ? transform(value)
      : (() => {
          const computed = resultExpression.evaluate(scopeFor(value))
          return Number.isFinite(computed) ? computed : 0
        })()

  useEffect(() => {
    emitter.write(result ?? 0)
  }, [emitter, result])

  useModuleSettingsReader<Settings>(moduleId, {
    expression,
    steps: steps.filter(step => !isBlankStep(step))
  })

  function changeStep (stepIndex: number, step: NamedStep): void {
    setSteps(current => withTrailingBlankStep(current.map((candidate, candidateIndex) =>
      candidateIndex === stepIndex ? step : candidate)))
  }

  const declaredNames = compiledSteps
    .filter(step => step !== null)
    .map(step => step.name)

  // A step may read `IN` and whatever was named above it, never itself or what is below.
  function unknownVariablesOf (formula: string, stepIndex: number): string[] {
    const compiled = compileExpression(formula)
    if (compiled === null) return []
    const available = [INPUT_VARIABLE_NAME, ...declaredNames.slice(0, stepIndex)]
    return compiled.variables.filter(variable => !available.includes(variable))
  }

  return <SynthModule
    {...frameProps}
    title='Math'
    outBands={[{ ports: [{ id: OUTPUT_PORT_ID, name: 'value', signalKind: 'numeric' }] }]}
    inPorts={[{ id: INPUT_PORT_ID, name: 'input', accepts: ['numeric'] }]}>
    <div className={c()}>
      {steps.map((step, stepIndex) => {
        const unknown = unknownVariablesOf(step.formula, stepIndex)
        const isNameWrong = step.name !== '' && !isVariableName(step.name)
        const isFormulaWrong = step.formula !== ''
          && (compileExpression(step.formula) === null || unknown.length > 0)
        return <div key={stepIndex} className={c('step')}>
          <input
            className={c('step-name', { invalid: isNameWrong })}
            type='text'
            value={step.name}
            placeholder='NAME'
            spellcheck={false}
            onInput={e => changeStep(stepIndex, { ...step, name: e.currentTarget.value.toUpperCase() })}
          />
          <input
            className={c('step-formula', { invalid: isFormulaWrong })}
            type='text'
            value={step.formula}
            placeholder={unknown.length > 0 ? `unknown: ${unknown.join(' ')}` : 'formula'}
            spellcheck={false}
            onInput={e => changeStep(stepIndex, { ...step, formula: e.currentTarget.value })}
          />
        </div>
      })}
      <ExpressionField
        expression={expression}
        isValid={isValid}
        inputDescription={[INPUT_VARIABLE_NAME, ...declaredNames].join(', ')}
        onChanged={setExpression}
      />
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
