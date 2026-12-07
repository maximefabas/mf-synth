import { type JSX } from 'preact'
import { clss } from '@design-edito/tools/agnostic/css/clss/index.js'
import './styles.css'

const c = clss('toggle-field')

type Props = {
  isOn: boolean
  /** Driven, it stops being a control and becomes a reading, exactly as a number field
   * does — a box nobody can tick is worse than no box. */
  isDriven: boolean
  onChanged: (isOn: boolean) => void
}

export function ToggleField ({ isOn, isDriven, onChanged }: Props): JSX.Element {
  if (isDriven) return <span className={c('reading')}>{isOn ? 'on' : 'off'}</span>
  return <input
    className={c()}
    type='checkbox'
    checked={isOn}
    onInput={e => onChanged(e.currentTarget.checked)}
  />
}
