import { type JSX } from 'preact'
import { clss } from '@design-edito/tools/agnostic/css/clss/index.js'
import {
  EXPRESSION_HELP,
  type ExpressionProgramState,
  INPUT_VARIABLE_NAME
} from '../../expression/index.js'
import { ModuleRow } from '../SynthModule/index.js'
import './styles.css'

const c = clss('expression-editor')

type Props = {
  state: ExpressionProgramState
  /** What `IN` holds here, since it is the sampled voltage in one block and the number
   * arriving in another. */
  inputDescription: string
}

/** How many rows the help takes. It wraps, so it is the one thing in a module whose
 * content does not fit a row — and what it gets is whole rows and a scrollbar rather
 * than a height of its own. */
const HELP_ROW_SPAN = 2

/** The whole of a block's arithmetic, in one place so that no block can grow a way of
 * computing the others do not have. Named steps above, the result below, and what the
 * expression may read spelled out under it — a row each, like everything else in a
 * module. */
export function ExpressionEditor ({ state, inputDescription }: Props): JSX.Element {
  const { program, setStep, setResult, isResultValid, declaredNames, stepIssueOf } = state
  return <>
    {program.steps.map((step, stepIndex) => {
      const issue = stepIssueOf(stepIndex)
      return <ModuleRow key={stepIndex}>
        <input
          className={c('step-name', { invalid: issue.isNameInvalid })}
          type='text'
          value={step.name}
          placeholder='NAME'
          spellcheck={false}
          onInput={e => setStep(stepIndex, { ...step, name: e.currentTarget.value.toUpperCase() })}
        />
        <input
          className={c('step-formula', { invalid: issue.isFormulaInvalid })}
          type='text'
          value={step.formula}
          placeholder={issue.unknownVariables.length > 0
            ? `unknown: ${issue.unknownVariables.join(' ')}`
            : 'formula'}
          spellcheck={false}
          onInput={e => setStep(stepIndex, { ...step, formula: e.currentTarget.value })}
        />
      </ModuleRow>
    })}
    <ModuleRow>
      <input
        className={c('result', { invalid: !isResultValid })}
        type='text'
        value={program.result}
        spellcheck={false}
        onInput={e => setResult(e.currentTarget.value)}
      />
    </ModuleRow>
    <ModuleRow rowSpan={HELP_ROW_SPAN}>
      <div className={c('help')}>
        {`${INPUT_VARIABLE_NAME} is ${inputDescription}`}
        {declaredNames.length === 0 ? '' : `  |  also ${declaredNames.join(' ')}`}
        {`  |  ${EXPRESSION_HELP}`}
      </div>
    </ModuleRow>
  </>
}
