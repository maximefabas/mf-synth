const PITCH_CLASS_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']

export type MidiNoteEvent = {
  type: 'note-on' | 'note-off'
  noteNumber: number
  velocity: number
}

/** Scientific pitch notation, where MIDI note 60 is C4. */
export function midiNoteNumberToName (noteNumber: number): string {
  const pitchClassName = PITCH_CLASS_NAMES[noteNumber % 12]
  if (pitchClassName === undefined) throw new Error(`Not a MIDI note number: ${noteNumber}`)
  return `${pitchClassName}${Math.floor(noteNumber / 12) - 1}`
}

const REFERENCE_MIDI_NOTE_NUMBER = 69
const REFERENCE_FREQUENCY_HERTZ = 440

/** The absolute anchor `mf-tools/music` deliberately does not hold, since it stays
 * relative: A4 at 440 Hz, twelve equal divisions of the octave. */
export function midiNoteNumberToFrequency (noteNumber: number): number {
  return REFERENCE_FREQUENCY_HERTZ * Math.pow(2, (noteNumber - REFERENCE_MIDI_NOTE_NUMBER) / 12)
}

// [WIP] This is where a network transport replaces the console, once mf-cli has one to
// talk to. The event shape is the message, so only the destination changes.
export function logMidiNoteEvent (noteEvent: MidiNoteEvent): void {
  const { type, noteNumber, velocity } = noteEvent
  console.log(`${type} ${midiNoteNumberToName(noteNumber)} (${noteNumber}) velocity ${velocity}`)
}
