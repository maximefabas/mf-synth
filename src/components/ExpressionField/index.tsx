import { type JSX } from 'preact'
import { clss } from '@design-edito/tools/agnostic/css/clss/index.js'
import { EXPRESSION_HELP } from '../../expression/index.js'
import './styles.css'

const c = clss('expression-field')

type Props = {
  expression: string
  isValid: boolean
  /** What the expression may read here — the one input in a converter, or every name a
   * `Math` block has declared above it. */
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
      {`reads ${inputDescription}  |  ${EXPRESSION_HELP}`}
    </div>
  </div>
}
