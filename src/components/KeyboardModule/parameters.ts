import * as Tone from 'tone'
import {
  MAX_OCTAVE_SHIFT,
  MIN_OCTAVE_SHIFT
} from '../../computer-keyboard/index.js'
import { type ControlScale } from '../../control-scale/index.js'
import {
  MAX_REFERENCE_FREQUENCY_HERTZ,
  MIN_REFERENCE_FREQUENCY_HERTZ
} from '../../temperament/index.js'
import {
  type HeldNote,
  MAX_VOICE_COUNT,
  MIN_VOICE_COUNT,
  type NotePriority,
  type VoiceOverflow
} from '../../voices/index.js'
import { type ModuleOutBand } from '../SynthModule/index.js'

export const NOTE_STREAM_PORT_ID = 'notes'

export const NOTE_OFF_VELOCITY = 0

export const MIN_VELOCITY = 1
export const DEFAULT_VELOCITY = 100

export const DEFAULT_OCTAVE_SHIFT = 0
export const DEFAULT_VOICE_COUNT = 1
export const DEFAULT_NOTE_PRIORITY: NotePriority = 'last'
export const DEFAULT_VOICE_OVERFLOW: VoiceOverflow = 'steal'

export const IDLE_VOICE_READING = '--'

/** MIDI counts velocity to 127 and a cable carries nothing of the sort, so the jack puts
 * out the same 0..1 a rack would — a full-scale control voltage. */
export const MAX_VELOCITY = 127

export const MIN_MIDI_NOTE_NUMBER = 0
export const MAX_MIDI_NOTE_NUMBER = 127

export const VELOCITY_PORT_ID = 'velocity'
export const REFERENCE_PORT_ID = 'reference'
export const VOICES_PORT_ID = 'voices'
export const PRIORITY_PORT_ID = 'priority'
export const OVERFLOW_PORT_ID = 'overflow'
export const OCTAVE_PORT_ID = 'octave'
export const TEMPERAMENT_PORT_ID = 'temperament'
export const ROOT_PORT_ID = 'root'
export const RETRIGGER_PORT_ID = 'retrigger'

export const VOICE_COUNT_SCALE: ControlScale = {
  min: MIN_VOICE_COUNT,
  max: MAX_VOICE_COUNT,
  curve: 'linear',
  step: 1
}

export const OCTAVE_SHIFT_SCALE: ControlScale = {
  min: MIN_OCTAVE_SHIFT,
  max: MAX_OCTAVE_SHIFT,
  curve: 'linear',
  step: 1
}

export const VELOCITY_SCALE: ControlScale = {
  min: MIN_VELOCITY,
  max: MAX_VELOCITY,
  curve: 'linear',
  step: 1
}

export const REFERENCE_SCALE: ControlScale = {
  min: MIN_REFERENCE_FREQUENCY_HERTZ,
  max: MAX_REFERENCE_FREQUENCY_HERTZ,
  curve: 'linear',
  step: 1,
  unit: 'Hz at A4'
}

/** An octave shortcut reaches past the control's own range — that is the point of it,
 * the keyboard getting wider rather than moving — so the note it lands on is the one
 * thing that has to be held inside MIDI. */
export function clampedNoteNumber (noteNumber: number): number {
  return Math.min(MAX_MIDI_NOTE_NUMBER, Math.max(MIN_MIDI_NOTE_NUMBER, noteNumber))
}

export function clampedVelocity (velocity: number): number {
  return Math.min(MAX_VELOCITY, Math.max(MIN_VELOCITY, Math.round(velocity)))
}

export type VoiceSignals = {
  pitch: Tone.Signal<'number'>
  gate: Tone.Signal<'number'>
  velocity: Tone.Signal<'number'>
}

export function voicePitchPortId (voiceIndex: number): string {
  return `voice-${voiceIndex}-pitch`
}

export function voiceGatePortId (voiceIndex: number): string {
  return `voice-${voiceIndex}-gate`
}

export function voiceVelocityPortId (voiceIndex: number): string {
  return `voice-${voiceIndex}-velocity`
}

/** A held key keeps the note it was pressed with, so shifting octave mid-press cannot
 * leave a note-on without its matching note-off. */
export type HeldKey = HeldNote & { keyboardCode: string }


export function voiceOutBands (voiceCount: number): ModuleOutBand[] {
  const bands: ModuleOutBand[] = []
  for (let voiceIndex = 0; voiceIndex < voiceCount; voiceIndex += 1) {
    bands.push({
      ports: [
        { id: voicePitchPortId(voiceIndex), name: 'pitch', signalKind: 'signal' },
        { id: voiceGatePortId(voiceIndex), name: 'gate', signalKind: 'signal' },
        { id: voiceVelocityPortId(voiceIndex), name: 'velocity', signalKind: 'signal' }
      ]
    })
  }
  return bands
}
