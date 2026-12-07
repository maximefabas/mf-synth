export type NotePriority = 'last' | 'low' | 'high'

export const NOTE_PRIORITIES: NotePriority[] = ['last', 'low', 'high']

export type VoiceOverflow = 'steal' | 'ignore'

export const VOICE_OVERFLOWS: VoiceOverflow[] = ['steal', 'ignore']

export const MIN_VOICE_COUNT = 1
export const MAX_VOICE_COUNT = 8

export type HeldNote = {
  noteNumber: number
  velocity: number
  /** What identifies a press, since the same note number can be held twice and a note
   * keeps its voice across a reallocation only if it can be recognised. */
  pressOrder: number
}

export function isNotePriority (value: string): value is NotePriority {
  return NOTE_PRIORITIES.includes(value as NotePriority)
}

export function isVoiceOverflow (value: string): value is VoiceOverflow {
  return VOICE_OVERFLOWS.includes(value as VoiceOverflow)
}

/** The ranking the priority names, best first: `last` is the newest press, `low` the
 * Moog rule, `high` the ARP one. */
function rankedHeldNotes<Note extends HeldNote> (heldNotes: Note[], priority: NotePriority): Note[] {
  const ranked = [...heldNotes]
  if (priority === 'low') return ranked.sort((firstNote, secondNote) => firstNote.noteNumber - secondNote.noteNumber)
  if (priority === 'high') return ranked.sort((firstNote, secondNote) => secondNote.noteNumber - firstNote.noteNumber)
  return ranked.sort((firstNote, secondNote) => secondNote.pressOrder - firstNote.pressOrder)
}

/** Which held note each voice carries. A note that already owns a voice keeps it, so a
 * chord does not rearrange itself under the fingers every time a key moves.
 *
 * `steal` ranks every held note and keeps the best `voiceCount` of them, so a new note
 * can take a voice away from one already sounding. `ignore` leaves a sounding note
 * alone and only fills voices that are free, so a note arriving on a full keyboard
 * stays silent — and comes in the moment a voice is released. */
export function allocateVoices<Note extends HeldNote> (
  heldNotes: Note[],
  voiceCount: number,
  priority: NotePriority,
  overflow: VoiceOverflow,
  previousAllocation: (Note | null)[]
): (Note | null)[] {
  const eligibleNotes = overflow === 'steal'
    ? rankedHeldNotes(heldNotes, priority).slice(0, voiceCount)
    : heldNotes
  const allocation: (Note | null)[] = []
  for (let voiceIndex = 0; voiceIndex < voiceCount; voiceIndex += 1) {
    const previousNote = previousAllocation[voiceIndex] ?? null
    const isStillEligible = previousNote !== null
      && eligibleNotes.some(note => note.pressOrder === previousNote.pressOrder)
    allocation.push(isStillEligible ? previousNote : null)
  }
  const unplacedNotes = rankedHeldNotes(
    eligibleNotes.filter(note => !allocation.some(allocated => allocated?.pressOrder === note.pressOrder)),
    priority
  )
  unplacedNotes.forEach(note => {
    const freeVoiceIndex = allocation.indexOf(null)
    if (freeVoiceIndex === -1) return
    allocation[freeVoiceIndex] = note
  })
  return allocation
}
