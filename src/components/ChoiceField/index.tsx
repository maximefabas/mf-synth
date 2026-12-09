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
  /** Which option the cable is picking, for the reading to show in place of the held
   * one — the same thing a number field does with 220 Hz. A control driven for a reason
   * other than a cable has none, and reads what it holds. */
  drivenValue?: string | null
  onChanged: (value: string) => void
}

export function ChoiceField ({
  value,
  options,
  labelOf,
  isDriven,
  drivenValue = null,
  onChanged
}: Props): JSX.Element {
  const shown = drivenValue ?? value
  const label = labelOf === undefined ? shown : labelOf(shown)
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
