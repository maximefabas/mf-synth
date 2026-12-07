import { type JSX } from 'preact'
import { clss } from '@design-edito/tools/agnostic/css/clss/index.js'
import './styles.css'

const c = clss('choice-field')

type Props = {
  value: string
  options: readonly string[]
  labelOf?: (option: string) => string
  /** Driven, it stops being a control and becomes a reading, exactly as a number field
   * does — what is chosen is no longer anyone's to choose. */
  isDriven: boolean
  onChanged: (value: string) => void
}

export function ChoiceField ({ value, options, labelOf, isDriven, onChanged }: Props): JSX.Element {
  const label = labelOf === undefined ? value : labelOf(value)
  if (isDriven) return <span className={c('reading')}>{label}</span>
  return <select
    className={c()}
    value={value}
    onChange={e => onChanged(e.currentTarget.value)}>
    {options.map(option => <option
      key={option}
      value={option}>
      {labelOf === undefined ? option : labelOf(option)}
    </option>)}
  </select>
}
