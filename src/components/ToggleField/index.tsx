import { type JSX } from 'preact'
import { clss } from '@design-edito/tools/agnostic/css/clss/index.js'
import './styles.css'

const c = clss('toggle-field')

type Props = {
  isOn: boolean
  /** What a cable is setting the switch to, read through the gate law. Driven, the
   * checkbox gives way to a reading, exactly as a number field does. */
  drivenIsOn?: boolean | null
  onChanged: (isOn: boolean) => void
}

export function ToggleField ({ isOn, drivenIsOn = null, onChanged }: Props): JSX.Element {
  if (drivenIsOn !== null) return <span className={c('reading')}>{drivenIsOn ? 'on' : 'off'}</span>
  return <input
    className={c()}
    type='checkbox'
    checked={isOn}
    onInput={e => onChanged(e.currentTarget.checked)}
  />
}
