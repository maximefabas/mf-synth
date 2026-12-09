export type ComputerKeyNote = {
  keyboardCode: string
  keyboardLabel: string
  semitonesFromLowest: number
}

/** C3, the anchor the whole mapping is read from — the absolute reference
 * `mf-tools/music` deliberately does not hold, since it stays relative. */
export const LOWEST_MIDI_NOTE_NUMBER = 48

// AZERTY W and X sit at the physical positions QWERTY calls Z and X, and AZERTY Z — a
// black key below — is physical W. Hence the codes reading shuffled against the labels.
export const OCTAVE_DOWN_KEYBOARD_CODE = 'KeyZ'
export const OCTAVE_UP_KEYBOARD_CODE = 'KeyX'

/** `keyboardLabel` is what an AZERTY keyboard prints on the key, `keyboardCode` the
 * physical position that label sits at — so the mapping keeps its shape under any
 * layout, and the on-screen keyboard has something to write on each key. */
export const COMPUTER_KEY_NOTES: ComputerKeyNote[] = [
  { keyboardCode: 'KeyA', keyboardLabel: 'Q', semitonesFromLowest: 0 },
  { keyboardCode: 'KeyW', keyboardLabel: 'Z', semitonesFromLowest: 1 },
  { keyboardCode: 'KeyS', keyboardLabel: 'S', semitonesFromLowest: 2 },
  { keyboardCode: 'KeyE', keyboardLabel: 'E', semitonesFromLowest: 3 },
  { keyboardCode: 'KeyD', keyboardLabel: 'D', semitonesFromLowest: 4 },
  { keyboardCode: 'KeyF', keyboardLabel: 'F', semitonesFromLowest: 5 },
  { keyboardCode: 'KeyT', keyboardLabel: 'T', semitonesFromLowest: 6 },
  { keyboardCode: 'KeyG', keyboardLabel: 'G', semitonesFromLowest: 7 },
  { keyboardCode: 'KeyY', keyboardLabel: 'Y', semitonesFromLowest: 8 },
  { keyboardCode: 'KeyH', keyboardLabel: 'H', semitonesFromLowest: 9 },
  { keyboardCode: 'KeyU', keyboardLabel: 'U', semitonesFromLowest: 10 },
  { keyboardCode: 'KeyJ', keyboardLabel: 'J', semitonesFromLowest: 11 },
  { keyboardCode: 'KeyK', keyboardLabel: 'K', semitonesFromLowest: 12 },
  { keyboardCode: 'KeyO', keyboardLabel: 'O', semitonesFromLowest: 13 },
  { keyboardCode: 'KeyL', keyboardLabel: 'L', semitonesFromLowest: 14 },
  { keyboardCode: 'KeyP', keyboardLabel: 'P', semitonesFromLowest: 15 },
  { keyboardCode: 'Semicolon', keyboardLabel: 'M', semitonesFromLowest: 16 },
  { keyboardCode: 'Quote', keyboardLabel: 'ù', semitonesFromLowest: 17 },
  { keyboardCode: 'BracketRight', keyboardLabel: '$', semitonesFromLowest: 18 },
  { keyboardCode: 'Backslash', keyboardLabel: '`', semitonesFromLowest: 19 }
]

const ACCIDENTAL_PITCH_CLASSES = [1, 3, 6, 8, 10]

// Reading the pitch class straight off the semitone count only holds because the lowest
// note is a C.
export function isAccidentalNote (semitonesFromLowest: number): boolean {
  return ACCIDENTAL_PITCH_CLASSES.includes(semitonesFromLowest % 12)
}

const HIGHEST_SEMITONES_FROM_LOWEST = Math.max(...COMPUTER_KEY_NOTES.map(keyNote => keyNote.semitonesFromLowest))

export const MIN_OCTAVE_SHIFT = -Math.floor(LOWEST_MIDI_NOTE_NUMBER / 12)
export const MAX_OCTAVE_SHIFT = Math.floor((127 - LOWEST_MIDI_NOTE_NUMBER - HIGHEST_SEMITONES_FROM_LOWEST) / 12)

export function computerKeyNoteToMidiNoteNumber (keyNote: ComputerKeyNote, octaveShift: number): number {
  return LOWEST_MIDI_NOTE_NUMBER + keyNote.semitonesFromLowest + (12 * octaveShift)
}

const TEXT_ENTRY_INPUT_TYPES = ['text', 'number', 'search', 'email', 'password', 'tel', 'url']

/** A key typed into a field is neither a note nor a shortcut. A range or a checkbox makes
 * nothing of a letter, so those keep playing — a slider that swallowed the keyboard until
 * it was clicked away would be worse than the bug this closes. */
export function isTypingTarget (target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  if (target.isContentEditable) return true
  if (target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement) return true
  return target instanceof HTMLInputElement && TEXT_ENTRY_INPUT_TYPES.includes(target.type)
}
