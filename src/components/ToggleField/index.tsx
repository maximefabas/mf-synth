import { type JSX } from 'preact'
import { clss } from '@design-edito/tools/agnostic/css/clss/index.js'
import './styles.css'

const c = clss('toggle-field')

type Props = {
  isOn: boolean
  onChanged: (isOn: boolean) => void
}

/** **No cable reaches a toggle.** The three that carried one — two mutes and a
 * retrigger — lost their jacks with `numeric` on 2026-12-09, so this is a control and
 * never a reading, which is what lets it be one tag. */
export function ToggleField ({ isOn, onChanged }: Props): JSX.Element {
  return <input
    className={c()}
    type='checkbox'
    checked={isOn}
    onInput={e => onChanged(e.currentTarget.checked)}
  />
}
