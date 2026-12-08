import { REFERENCE_MIDI_NOTE_NUMBER } from '../midi/index.js'

export const TEMPERAMENTS = [
  'equal',
  'just',
  'pythagorean',
  'meantone',
  'werckmeister',
  'kirnberger',
  'vallotti'
] as const

export type Temperament = (typeof TEMPERAMENTS)[number]

export function isTemperament (value: string): value is Temperament {
  return (TEMPERAMENTS as readonly string[]).includes(value)
}

/** Only `equal` divides the octave into twelve identical steps, so it is the only one
 * that sounds the same whatever key it is played in. Every other table is built from
 * its root, and the further a key travels from that root the more it detunes. */
export const TEMPERAMENTS_NEEDING_A_ROOT: Temperament[] = TEMPERAMENTS
  .filter(temperament => temperament !== 'equal')

/** Each table is twelve deviations from equal temperament, in cents, indexed by
 * semitones above the root. They come from the interval each temperament actually
 * builds — `just` from 16/15, 9/8, 6/5, 5/4, 4/3, 45/32, 3/2, 8/5, 5/3, 16/9, 15/8;
 * `pythagorean` from a chain of pure fifths; `meantone` from fifths narrowed by a
 * quarter of the syntonic comma — rounded to three decimals. */
const TEMPERAMENT_CENT_OFFSETS: Record<Temperament, number[]> = {
  equal: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  just: [0, 11.731, 3.910, 15.641, -13.686, -1.955, -9.776, 1.955, 13.686, -15.641, -3.910, -11.731],
  pythagorean: [0, -9.775, 3.910, -5.865, 7.820, -1.955, 11.730, 1.955, -7.820, 5.865, -3.910, 9.775],
  meantone: [0, -23.951, -6.843, 10.265, -13.686, 3.422, -20.529, -3.422, -27.373, -10.265, 6.843, -17.108],
  werckmeister: [0, -9.775, -7.820, -5.865, -9.775, -1.955, -11.730, -3.910, -7.820, -11.730, -3.910, -7.820],
  kirnberger: [0, -9.775, -6.843, -5.865, -13.686, -1.955, -9.776, -3.422, -7.820, -10.265, -3.910, -11.731],
  vallotti: [0, -9.775, -3.910, -5.865, -7.820, -1.955, -11.730, -1.955, -7.820, -5.865, -3.910, -9.775]
}

export const DEFAULT_TEMPERAMENT: Temperament = 'equal'
export const DEFAULT_ROOT_PITCH_CLASS = 0

export const CENTS_PER_OCTAVE = 1200

/** A pitch cable carries an interval rather than a frequency, and this is the scale it
 * carries it on: 0.0 at the reference, 0.2 per octave, so full scale covers the audible
 * ten octaves — 20 Hz to 20 kHz being 9.97 of them. Addition is transposition at any
 * scale; what the scale decides is only how far a full-scale cable reaches. */
export const FULL_SCALE_PER_OCTAVE = 0.2

/** What a pitch jack multiplies an arriving cable by. **Scaling lives at the destination
 * jack**, never in the cable: a cable carries full scale and the jack knows what its own
 * parameter is counted in, which is what ends the days of a wide gain block standing
 * between the two. */
export const CENTS_PER_FULL_SCALE = CENTS_PER_OCTAVE / FULL_SCALE_PER_OCTAVE

/** What an interval of 0.0 is measured against, so that the reference control can move
 * off it and carry every note with it. */
export const CONCERT_PITCH_HERTZ = 440

/** The range a tuning reference is actually set within — baroque pitch at one end,
 * sharp orchestral pitch at the other. Wider than that is a transpose, not a reference,
 * and the coarse control is where a transpose belongs. */
export const MIN_REFERENCE_FREQUENCY_HERTZ = 400
export const MAX_REFERENCE_FREQUENCY_HERTZ = 480
export const DEFAULT_REFERENCE_FREQUENCY_HERTZ = CONCERT_PITCH_HERTZ

function degreeAboveRoot (noteNumber: number, rootPitchClass: number): number {
  return (((noteNumber - rootPitchClass) % 12) + 12) % 12
}

function centsFromReference (
  noteNumber: number,
  temperament: Temperament,
  rootPitchClass: number
): number {
  const centOffsets = TEMPERAMENT_CENT_OFFSETS[temperament]
  const noteOffset = centOffsets[degreeAboveRoot(noteNumber, rootPitchClass)] ?? 0
  const referenceOffset = centOffsets[degreeAboveRoot(REFERENCE_MIDI_NOTE_NUMBER, rootPitchClass)] ?? 0
  return ((noteNumber - REFERENCE_MIDI_NOTE_NUMBER) * 100)
    + noteOffset
    - referenceOffset
}

/** The absolute anchor `mf-tools/music` deliberately does not hold, since it stays
 * relative. The reference pins A4 exactly, whatever the temperament, and the other
 * eleven notes fall where its table puts them relative to that. */
export function noteNumberToFrequency (
  noteNumber: number,
  temperament: Temperament,
  rootPitchClass: number,
  referenceFrequencyHertz: number
): number {
  const cents = centsFromReference(noteNumber, temperament, rootPitchClass)
  return referenceFrequencyHertz * Math.pow(2, cents / CENTS_PER_OCTAVE)
}

/** What a pitch cable actually carries: a distance from concert pitch in full-scale
 * units, never a frequency. A frequency would make a cable's arithmetic lie — the same
 * number of hertz is an octave in one register and a fifth in the next — where an
 * interval adds the way intervals do, so a transpose is a constant and an oscillator's
 * own tuning stays its own.
 *
 * **The reference travels in it**, which is what keeps that control meaningful once the
 * cable stops carrying hertz: a keyboard set to 432 plays flat against an oscillator
 * tuned to concert pitch, the way a master tune does. */
export function noteNumberToPitchInterval (
  noteNumber: number,
  temperament: Temperament,
  rootPitchClass: number,
  referenceFrequencyHertz: number
): number {
  const cents = centsFromReference(noteNumber, temperament, rootPitchClass)
  const referenceCents = CENTS_PER_OCTAVE * Math.log2(referenceFrequencyHertz / CONCERT_PITCH_HERTZ)
  return (cents + referenceCents) / CENTS_PER_FULL_SCALE
}
