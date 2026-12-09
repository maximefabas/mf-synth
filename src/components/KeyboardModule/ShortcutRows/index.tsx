import { type JSX } from 'preact'
import { clss } from '@design-edito/tools/agnostic/css/clss/index.js'
import {
  formatModifiers,
  isModifierCombinationTaken,
  isShortcutAction,
  type KeyboardShortcut,
  modifiersOfEvent,
  SHORTCUT_ACTION_LABELS,
  SHORTCUT_ACTIONS,
  withTrailingBlankShortcut
} from '../../../shortcuts/index.js'
import { ModuleRow, ModuleRowName } from '../../SynthModule/index.js'
import './styles.css'

const c = clss('shortcut-rows')

type Props = {
  shortcuts: KeyboardShortcut[]
  onChanged: (shortcuts: KeyboardShortcut[]) => void
}

/** The keyboard's shortcut table: a row naming the section, then a row per shortcut —
 * a combination held down and an action chosen. A row of its own each, because a
 * combination spelled out and an action named together need the whole width. */
export function ShortcutRows ({ shortcuts, onChanged }: Props): JSX.Element {
  function changeShortcut (shortcutIndex: number, shortcut: KeyboardShortcut): void {
    onChanged(withTrailingBlankShortcut(shortcuts.map((candidate, candidateIndex) =>
      candidateIndex === shortcutIndex ? shortcut : candidate)))
  }

  /** The field records what is held rather than what is typed, so the keystroke never
   * reaches it as text. A combination another row already spells is refused outright,
   * since matching is exact and two rows claiming one combination would be a coin toss. */
  function captureModifiers (
    shortcutIndex: number,
    shortcut: KeyboardShortcut,
    event: JSX.TargetedKeyboardEvent<HTMLInputElement>
  ): void {
    event.preventDefault()
    if (event.key === 'Backspace' || event.key === 'Delete') {
      changeShortcut(shortcutIndex, { ...shortcut, modifiers: [] })
      return
    }
    const modifiers = modifiersOfEvent(event)
    if (modifiers.length === 0) return
    if (isModifierCombinationTaken(shortcuts, modifiers, shortcutIndex)) return
    changeShortcut(shortcutIndex, { ...shortcut, modifiers })
  }

  return <>
    <ModuleRow>
      <ModuleRowName>shortcuts</ModuleRowName>
    </ModuleRow>
    {shortcuts.map((shortcut, shortcutIndex) => <ModuleRow key={shortcutIndex}>
      <input
        className={c('modifiers')}
        type='text'
        value={formatModifiers(shortcut.modifiers)}
        placeholder='hold keys'
        onKeyDown={e => captureModifiers(shortcutIndex, shortcut, e)}
      />
      <select
        value={shortcut.action ?? ''}
        onChange={e => {
          const chosen = e.currentTarget.value
          changeShortcut(shortcutIndex, {
            ...shortcut,
            action: isShortcutAction(chosen) ? chosen : null
          })
        }}>
        <option value=''>no action</option>
        {SHORTCUT_ACTIONS.map(candidate => <option
          key={candidate}
          value={candidate}>
          {SHORTCUT_ACTION_LABELS[candidate]}
        </option>)}
      </select>
    </ModuleRow>)}
  </>
}
