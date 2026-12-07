import { type JSX } from 'preact'
import { clss } from '@design-edito/tools/agnostic/css/clss/index.js'
import { EXPRESSION_HELP, INPUT_VARIABLE_NAME } from '../../expression/index.js'
import './styles.css'

const c = clss('expression-field')

type Props = {
  expression: string
  isValid: boolean
  /** What `i` stands for here, since it is the sampled voltage in one block and the
   * number arriving in another. */
  inputDescription: string
  onChanged: (expression: string) => void
}

export function ExpressionField ({
  expression,
  isValid,
  inputDescription,
  onChanged
}: Props): JSX.Element {
  return <div className={c()}>
    <input
      className={c('input', { invalid: !isValid })}
      type='text'
      value={expression}
      spellcheck={false}
      onInput={e => onChanged(e.currentTarget.value)}
    />
    <div className={c('help')}>
      {`${INPUT_VARIABLE_NAME} is ${inputDescription}  |  ${EXPRESSION_HELP}`}
    </div>
  </div>
}
