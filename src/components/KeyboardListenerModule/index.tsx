import { type JSX } from 'preact'
import { useEffect, useRef, useState } from 'preact/hooks'
import { clss } from '@design-edito/tools/agnostic/css/clss/index.js'
import {
  COMPUTER_KEY_NOTES,
  computerKeyNoteToMidiNoteNumber,
  MAX_OCTAVE_SHIFT,
  MIN_OCTAVE_SHIFT,
  OCTAVE_DOWN_KEYBOARD_CODE,
  OCTAVE_UP_KEYBOARD_CODE
} from '../../computer-keyboard/index.js'
import { type ModuleFrameProps, SynthModule } from '../SynthModule/index.js'
import { logMidiNoteEvent, midiNoteNumberToName } from '../../midi/index.js'
import { MAIN_OUT_PORT_NAME } from '../../synth/index.js'
import './styles.css'

const c = clss('keyboard-listener-module')

const NOTE_ON_VELOCITY = 100
const NOTE_OFF_VELOCITY = 0

// [WIP] The events go to the console. Where they should go is whatever this module's
// out port reaches — and that cable carries note events, not a signal, so it is not the
// same kind of cable as the one between two audio modules.
export function KeyboardListenerModule (frameProps: ModuleFrameProps): JSX.Element {
  const [octaveShift, setOctaveShift] = useState(0)
  const [pressedNoteNumbers, setPressedNoteNumbers] = useState<number[]>([])

  // A held key keeps the note it was pressed with, so shifting octave mid-press cannot
  // leave a note-on without its matching note-off.
  const heldNotes = useRef(new Map<string, number>())

  useEffect(() => {
    function refreshPressedNoteNumbers (): void {
      setPressedNoteNumbers([...heldNotes.current.values()]
        .sort((firstNoteNumber, secondNoteNumber) => firstNoteNumber - secondNoteNumber))
    }

    function handleKeyDown (event: KeyboardEvent): void {
      if (event.repeat) return
      if (event.code === OCTAVE_DOWN_KEYBOARD_CODE) {
        event.preventDefault()
        setOctaveShift(current => Math.max(MIN_OCTAVE_SHIFT, current - 1))
        return
      }
      if (event.code === OCTAVE_UP_KEYBOARD_CODE) {
        event.preventDefault()
        setOctaveShift(current => Math.min(MAX_OCTAVE_SHIFT, current + 1))
        return
      }
      const keyNote = COMPUTER_KEY_NOTES.find(candidate => candidate.keyboardCode === event.code)
      if (keyNote === undefined) return
      event.preventDefault()
      if (heldNotes.current.has(event.code)) return
      const noteNumber = computerKeyNoteToMidiNoteNumber(keyNote, octaveShift)
      heldNotes.current.set(event.code, noteNumber)
      logMidiNoteEvent({ type: 'note-on', noteNumber, velocity: NOTE_ON_VELOCITY })
      refreshPressedNoteNumbers()
    }

    function handleKeyUp (event: KeyboardEvent): void {
      const noteNumber = heldNotes.current.get(event.code)
      if (noteNumber === undefined) return
      heldNotes.current.delete(event.code)
      logMidiNoteEvent({ type: 'note-off', noteNumber, velocity: NOTE_OFF_VELOCITY })
      refreshPressedNoteNumbers()
    }

    // Losing focus swallows the keyup, which would otherwise leave the note sounding.
    function releaseEverythingHeld (): void {
      heldNotes.current.forEach(noteNumber => logMidiNoteEvent({
        type: 'note-off',
        noteNumber,
        velocity: NOTE_OFF_VELOCITY
      }))
      heldNotes.current.clear()
      refreshPressedNoteNumbers()
    }

    window.addEventListener('keydown', handleKeyDown)
    window.addEventListener('keyup', handleKeyUp)
    window.addEventListener('blur', releaseEverythingHeld)
    return () => {
      window.removeEventListener('keydown', handleKeyDown)
      window.removeEventListener('keyup', handleKeyUp)
      window.removeEventListener('blur', releaseEverythingHeld)
      releaseEverythingHeld()
    }
  }, [octaveShift])

  return <SynthModule
    {...frameProps}
    title='Keyboard listener'
    outPortName={MAIN_OUT_PORT_NAME}
    inPorts={[]}>
    <div className={c()}>
      {pressedNoteNumbers.map(noteNumber => <div
        key={noteNumber}
        className={c('note')}>
        {midiNoteNumberToName(noteNumber)}
      </div>)}
    </div>
  </SynthModule>
}
