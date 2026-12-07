export const PITCH_CLASS_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']

/** A4, the note a tuning reference names. */
export const REFERENCE_MIDI_NOTE_NUMBER = 69

/** Not a MIDI message: the frequency travels with the note, so the tuning the sender
 * chose reaches a receiver that would otherwise have to assume one. */
export type MidiNoteEvent = {
  type: 'note-on' | 'note-off'
  noteNumber: number
  frequency: number
  velocity: number
}

/** Scientific pitch notation, where MIDI note 60 is C4. */
export function midiNoteNumberToName (noteNumber: number): string {
  const pitchClassName = PITCH_CLASS_NAMES[noteNumber % 12]
  if (pitchClassName === undefined) throw new Error(`Not a MIDI note number: ${noteNumber}`)
  return `${pitchClassName}${Math.floor(noteNumber / 12) - 1}`
}

// [WIP] This is where a network transport replaces the console, once mf-cli has one to
// talk to. The event shape is the message, so only the destination changes.
export function logMidiNoteEvent (noteEvent: MidiNoteEvent): void {
  const { type, noteNumber, frequency, velocity } = noteEvent
  console.log(`${type} ${midiNoteNumberToName(noteNumber)} (${noteNumber}) `
    + `${frequency.toFixed(2)} Hz velocity ${velocity}`)
}
