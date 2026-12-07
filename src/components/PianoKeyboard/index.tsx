import { type JSX } from 'preact'
import { clss } from '@design-edito/tools/agnostic/css/clss/index.js'
import {
  COMPUTER_KEY_NOTES,
  computerKeyNoteToMidiNoteNumber,
  isAccidentalNote
} from '../../computer-keyboard/index.js'
import { midiNoteNumberToName } from '../../midi/index.js'
import './styles.css'

const c = clss('piano-keyboard')

const WHITE_KEY_NOTES = COMPUTER_KEY_NOTES.filter(keyNote => !isAccidentalNote(keyNote.semitonesFromLowest))

function countWhiteKeysBelow (semitonesFromLowest: number): number {
  return WHITE_KEY_NOTES.filter(keyNote => keyNote.semitonesFromLowest < semitonesFromLowest).length
}

type Props = {
  octaveShift: number
  pressedNoteNumbers: ReadonlySet<number>
  onNotePressed: (noteNumber: number) => void
  onNoteReleased: (noteNumber: number) => void
}

export function PianoKeyboard ({
  octaveShift,
  pressedNoteNumbers,
  onNotePressed,
  onNoteReleased
}: Props): JSX.Element {
  return <div
    className={c()}
    style={{ '--PRV-white-key-count': WHITE_KEY_NOTES.length }}>
    {COMPUTER_KEY_NOTES.map(keyNote => {
      const noteNumber = computerKeyNoteToMidiNoteNumber(keyNote, octaveShift)
      const isAccidental = isAccidentalNote(keyNote.semitonesFromLowest)
      const isPressed = pressedNoteNumbers.has(noteNumber)
      const eltName = isAccidental ? 'accidental-key' : 'white-key'
      return <button
        key={keyNote.keyboardCode}
        type='button'
        className={c(eltName, { pressed: isPressed })}
        style={isAccidental
          ? { '--PRV-white-keys-below': countWhiteKeysBelow(keyNote.semitonesFromLowest) }
          : undefined}
        onPointerDown={() => onNotePressed(noteNumber)}
        onPointerUp={() => onNoteReleased(noteNumber)}
        onPointerLeave={() => onNoteReleased(noteNumber)}>
        <span className={c('key-label')}>{keyNote.keyboardLabel}</span>
        <span className={c('note-name')}>{midiNoteNumberToName(noteNumber)}</span>
      </button>
    })}
  </div>
}
