import { type JSX } from 'preact'
import { useEffect, useRef, useState } from 'preact/hooks'
import * as Tone from 'tone'
import { clss } from '@design-edito/tools/agnostic/css/clss/index.js'
import {
  createSampledControlJack,
  registerModuleAudio,
  type SampledControlJack,
  unregisterModuleAudio,
  useDrivenChoice,
  useDrivenChoiceIndex,
  useDrivenControlValue,
  useDrivenSteppedControlValue
} from '../../audio/index.js'
import {
  createPortEventEmitter,
  type PortEventEmitter,
  registerModuleEvents,
  unregisterModuleEvents
} from '../../events/index.js'
import {
  type ParameterDisplay,
  ParameterField,
  toggledParameterDisplay
} from '../ParameterField/index.js'
import { ChoiceField } from '../ChoiceField/index.js'
import { ToggleField } from '../ToggleField/index.js'
import {
  ControlPort,
  type ModuleFrameProps,
  type ModuleOutBand,
  SynthModule
} from '../SynthModule/index.js'
import {
  COMPUTER_KEY_NOTES,
  computerKeyNoteToMidiNoteNumber,
  MAX_OCTAVE_SHIFT,
  MIN_OCTAVE_SHIFT,
  OCTAVE_DOWN_KEYBOARD_CODE,
  OCTAVE_UP_KEYBOARD_CODE
} from '../../computer-keyboard/index.js'
import {
  logMidiNoteEvent,
  type MidiNoteEvent,
  midiNoteNumberToName,
  PITCH_CLASS_NAMES
} from '../../midi/index.js'
import {
  DEFAULT_REFERENCE_FREQUENCY_HERTZ,
  DEFAULT_ROOT_PITCH_CLASS,
  DEFAULT_TEMPERAMENT,
  isTemperament,
  MAX_REFERENCE_FREQUENCY_HERTZ,
  MIN_REFERENCE_FREQUENCY_HERTZ,
  noteNumberToFrequency,
  type Temperament,
  TEMPERAMENTS,
  TEMPERAMENTS_NEEDING_A_ROOT
} from '../../temperament/index.js'
import {
  alterationFor,
  blankShortcut,
  formatModifiers,
  isModifierCombinationTaken,
  isShortcutAction,
  type KeyboardShortcut,
  modifiersOfEvent,
  SHORTCUT_ACTION_LABELS,
  SHORTCUT_ACTIONS,
  withTrailingBlankShortcut
} from '../../shortcuts/index.js'
import {
  allocateVoices,
  type HeldNote,
  isNotePriority,
  isVoiceOverflow,
  MAX_VOICE_COUNT,
  MIN_VOICE_COUNT,
  NOTE_PRIORITIES,
  type NotePriority,
  VOICE_OVERFLOWS,
  type VoiceOverflow
} from '../../voices/index.js'
import { useNumericControls } from '../../numeric/index.js'
import { fullScaleOfValue } from '../../control-scale/index.js'
import { OSCILLATOR_FREQUENCY_SCALE } from '../../synth/index.js'
import { useLoadedModuleSettings, useModuleSettingsReader } from '../../patch/index.js'
import { type ControlScale } from '../../control-scale/index.js'
import './styles.css'

const c = clss('keyboard-module')

export const NOTE_STREAM_PORT_ID = 'notes'

const NOTE_OFF_VELOCITY = 0

const MIN_VELOCITY = 1
const DEFAULT_VELOCITY = 100

const DEFAULT_OCTAVE_SHIFT = 0
const DEFAULT_VOICE_COUNT = 4
const DEFAULT_NOTE_PRIORITY: NotePriority = 'last'
const DEFAULT_VOICE_OVERFLOW: VoiceOverflow = 'steal'

const IDLE_VOICE_READING = '--'

/** MIDI counts velocity to 127 and a cable carries nothing of the sort, so the jack puts
 * out the same 0..1 a rack would — a full-scale control voltage. */
const MAX_VELOCITY = 127

const MIN_MIDI_NOTE_NUMBER = 0
const MAX_MIDI_NOTE_NUMBER = 127

const VELOCITY_PORT_ID = 'velocity'
const REFERENCE_PORT_ID = 'reference'
const VOICES_PORT_ID = 'voices'
const PRIORITY_PORT_ID = 'priority'
const OVERFLOW_PORT_ID = 'overflow'
const OCTAVE_PORT_ID = 'octave'
const TEMPERAMENT_PORT_ID = 'temperament'
const ROOT_PORT_ID = 'root'

const VOICE_COUNT_SCALE: ControlScale = {
  min: MIN_VOICE_COUNT,
  max: MAX_VOICE_COUNT,
  curve: 'linear',
  step: 1
}

const OCTAVE_SHIFT_SCALE: ControlScale = {
  min: MIN_OCTAVE_SHIFT,
  max: MAX_OCTAVE_SHIFT,
  curve: 'linear',
  step: 1
}

const VELOCITY_SCALE: ControlScale = {
  min: MIN_VELOCITY,
  max: MAX_VELOCITY,
  curve: 'linear',
  step: 1
}

const REFERENCE_SCALE: ControlScale = {
  min: MIN_REFERENCE_FREQUENCY_HERTZ,
  max: MAX_REFERENCE_FREQUENCY_HERTZ,
  curve: 'linear',
  step: 1,
  unit: 'Hz at A4'
}

/** An octave shortcut reaches past the control's own range — that is the point of it,
 * the keyboard getting wider rather than moving — so the note it lands on is the one
 * thing that has to be held inside MIDI. */
function clampedNoteNumber (noteNumber: number): number {
  return Math.min(MAX_MIDI_NOTE_NUMBER, Math.max(MIN_MIDI_NOTE_NUMBER, noteNumber))
}

function clampedVelocity (velocity: number): number {
  return Math.min(MAX_VELOCITY, Math.max(MIN_VELOCITY, Math.round(velocity)))
}

const TEXT_ENTRY_INPUT_TYPES = ['text', 'number', 'search', 'email', 'password', 'tel', 'url']

/** A key typed into a field is not a note. A range or a checkbox makes nothing of a
 * letter, so those keep playing — a slider that swallowed the keyboard until it was
 * clicked away would be worse than the bug this closes. */
function isTypingTarget (target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  if (target.isContentEditable) return true
  if (target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement) return true
  return target instanceof HTMLInputElement && TEXT_ENTRY_INPUT_TYPES.includes(target.type)
}

type VoiceSignals = {
  pitch: Tone.Signal<'number'>
  velocity: Tone.Signal<'number'>
}

function voicePitchPortId (voiceIndex: number): string {
  return `voice-${voiceIndex}-pitch`
}

function voiceGatePortId (voiceIndex: number): string {
  return `voice-${voiceIndex}-gate`
}

function voiceVelocityPortId (voiceIndex: number): string {
  return `voice-${voiceIndex}-velocity`
}

/** A held key keeps the note it was pressed with, so shifting octave mid-press cannot
 * leave a note-on without its matching note-off. */
type HeldKey = HeldNote & { keyboardCode: string }


function voiceOutBands (voiceCount: number): ModuleOutBand[] {
  const bands: ModuleOutBand[] = []
  for (let voiceIndex = 0; voiceIndex < voiceCount; voiceIndex += 1) {
    bands.push({
      ports: [
        { id: voicePitchPortId(voiceIndex), name: 'pitch', signalKind: 'signal' },
        { id: voiceGatePortId(voiceIndex), name: 'gate', signalKind: 'gate' },
        { id: voiceVelocityPortId(voiceIndex), name: 'velocity', signalKind: 'signal' }
      ]
    })
  }
  return bands
}

// [WIP] The note events still go to the console as well as down the `notes` jack, until
// mf-cli has a transport to send them to instead.
type Settings = {
  octaveShift: number
  voiceCount: number
  notePriority: NotePriority
  voiceOverflow: VoiceOverflow
  isRetriggering: boolean
  velocity: number
  shortcuts: KeyboardShortcut[]
  temperament: Temperament
  rootPitchClass: number
  referenceFrequency: number
}

export function KeyboardModule (frameProps: ModuleFrameProps): JSX.Element {
  const loaded = useLoadedModuleSettings<Settings>(frameProps.moduleId)
  const [octaveShift, setOctaveShift] = useState(loaded?.octaveShift ?? DEFAULT_OCTAVE_SHIFT)
  const [octaveShiftDisplay, setOctaveShiftDisplay] = useState<ParameterDisplay>('range')
  const [voiceCount, setVoiceCount] = useState(loaded?.voiceCount ?? DEFAULT_VOICE_COUNT)
  const [voiceCountDisplay, setVoiceCountDisplay] = useState<ParameterDisplay>('range')
  const [notePriority, setNotePriority] = useState(loaded?.notePriority ?? DEFAULT_NOTE_PRIORITY)
  const [voiceOverflow, setVoiceOverflow] = useState(loaded?.voiceOverflow ?? DEFAULT_VOICE_OVERFLOW)
  const [isRetriggering, setIsRetriggering] = useState(loaded?.isRetriggering ?? true)
  const [velocity, setVelocity] = useState(loaded?.velocity ?? DEFAULT_VELOCITY)
  const [velocityDisplay, setVelocityDisplay] = useState<ParameterDisplay>('range')
  const [shortcuts, setShortcuts] = useState<KeyboardShortcut[]>(loaded?.shortcuts ?? [blankShortcut()])
  const [temperament, setTemperament] = useState(loaded?.temperament ?? DEFAULT_TEMPERAMENT)
  const [rootPitchClass, setRootPitchClass] = useState(loaded?.rootPitchClass ?? DEFAULT_ROOT_PITCH_CLASS)
  const [referenceFrequency, setReferenceFrequency] = useState(loaded?.referenceFrequency ?? DEFAULT_REFERENCE_FREQUENCY_HERTZ)
  const [referenceFrequencyDisplay, setReferenceFrequencyDisplay] = useState<ParameterDisplay>('range')
  const [heldKeys, setHeldKeys] = useState<HeldKey[]>([])
  const [allocation, setAllocation] = useState<(HeldKey | null)[]>([])

  // The keys are tracked in a ref and mirrored into state: the listeners below rebind
  // on an octave change, and a Map keyed by physical key is what a keyup can look in.
  const heldKeysByCode = useRef(new Map<string, HeldKey>())
  const nextPressOrder = useRef(0)
  const voiceSignalsRef = useRef<VoiceSignals[]>([])
  const previousAllocationRef = useRef<(HeldKey | null)[]>([])

  // Built once per port and kept for the module's life, because a subscription points at
  // the emitter it was made on — and the voice count rewrites the port list underneath it.
  const emittersRef = useRef(new Map<string, PortEventEmitter>())
  function emitterFor (portId: string): PortEventEmitter {
    const existing = emittersRef.current.get(portId)
    if (existing !== undefined) return existing
    const created = createPortEventEmitter()
    emittersRef.current.set(portId, created)
    return created
  }

  function changeShortcut (shortcutIndex: number, shortcut: KeyboardShortcut): void {
    setShortcuts(current => withTrailingBlankShortcut(current.map((candidate, candidateIndex) =>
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

  const { moduleId } = frameProps
  useNumericControls(moduleId, {
    retrigger: { min: 0, max: 1, step: 1, apply: value => setIsRetriggering(value >= 1) }
  })
  const drivenVoiceCount = useDrivenSteppedControlValue(
    moduleId,
    VOICES_PORT_ID,
    VOICE_COUNT_SCALE,
    frameProps.isPortDriven(VOICES_PORT_ID)
  )
  const drivenOctaveShift = useDrivenSteppedControlValue(
    moduleId,
    OCTAVE_PORT_ID,
    OCTAVE_SHIFT_SCALE,
    frameProps.isPortDriven(OCTAVE_PORT_ID)
  )
  const drivenNotePriority = useDrivenChoice(
    moduleId,
    PRIORITY_PORT_ID,
    NOTE_PRIORITIES,
    frameProps.isPortDriven(PRIORITY_PORT_ID)
  )
  const drivenVoiceOverflow = useDrivenChoice(
    moduleId,
    OVERFLOW_PORT_ID,
    VOICE_OVERFLOWS,
    frameProps.isPortDriven(OVERFLOW_PORT_ID)
  )
  const drivenTemperament = useDrivenChoice(
    moduleId,
    TEMPERAMENT_PORT_ID,
    TEMPERAMENTS,
    frameProps.isPortDriven(TEMPERAMENT_PORT_ID)
  )
  const drivenRootPitchClass = useDrivenChoiceIndex(
    moduleId,
    ROOT_PORT_ID,
    PITCH_CLASS_NAMES.length,
    frameProps.isPortDriven(ROOT_PORT_ID)
  )
  const drivenVelocity = useDrivenControlValue(
    moduleId,
    VELOCITY_PORT_ID,
    VELOCITY_SCALE,
    frameProps.isPortDriven(VELOCITY_PORT_ID)
  )
  const drivenReference = useDrivenControlValue(
    moduleId,
    REFERENCE_PORT_ID,
    REFERENCE_SCALE,
    frameProps.isPortDriven(REFERENCE_PORT_ID)
  )
  const velocityInUse = drivenVelocity ?? velocity
  const referenceFrequencyInUse = drivenReference ?? referenceFrequency
  const voiceCountInUse = drivenVoiceCount ?? voiceCount
  const octaveShiftInUse = drivenOctaveShift ?? octaveShift
  const notePriorityInUse = drivenNotePriority ?? notePriority
  const voiceOverflowInUse = drivenVoiceOverflow ?? voiceOverflow
  const temperamentInUse = drivenTemperament ?? temperament
  const rootPitchClassInUse = drivenRootPitchClass ?? rootPitchClass

  useEffect(() => {
    const voiceSignals: VoiceSignals[] = Array.from({ length: voiceCountInUse }, () => ({
      pitch: new Tone.Signal({ value: 0, units: 'number' }),
      velocity: new Tone.Signal({ value: 0, units: 'number' })
    }))
    voiceSignalsRef.current = voiceSignals
    const outputs: Record<string, Tone.Signal<'number'>> = {}
    voiceSignals.forEach((signals, voiceIndex) => {
      outputs[voicePitchPortId(voiceIndex)] = signals.pitch
      outputs[voiceVelocityPortId(voiceIndex)] = signals.velocity
    })
    const controlJacks: Record<string, SampledControlJack> = {
      [VELOCITY_PORT_ID]: createSampledControlJack(),
      [REFERENCE_PORT_ID]: createSampledControlJack(),
      [VOICES_PORT_ID]: createSampledControlJack(),
      [PRIORITY_PORT_ID]: createSampledControlJack(),
      [OVERFLOW_PORT_ID]: createSampledControlJack(),
      [OCTAVE_PORT_ID]: createSampledControlJack(),
      [TEMPERAMENT_PORT_ID]: createSampledControlJack(),
      [ROOT_PORT_ID]: createSampledControlJack()
    }
    registerModuleAudio(moduleId, {
      outputs,
      inputs: Object.fromEntries(Object.entries(controlJacks)
        .map(([portId, controlJack]) => [portId, controlJack.input]))
    })
    const emitters: Record<string, PortEventEmitter> = {
      [NOTE_STREAM_PORT_ID]: emitterFor(NOTE_STREAM_PORT_ID)
    }
    voiceSignals.forEach((unusedSignals, voiceIndex) => {
      emitters[voiceGatePortId(voiceIndex)] = emitterFor(voiceGatePortId(voiceIndex))
    })
    registerModuleEvents(moduleId, { emitters, listeners: {} })
    return () => {
      unregisterModuleAudio(moduleId)
      unregisterModuleEvents(moduleId)
      Object.values(controlJacks).forEach(controlJack => controlJack.dispose())
      voiceSignals.forEach(signals => {
        signals.pitch.dispose()
        signals.velocity.dispose()
      })
      voiceSignalsRef.current = []
    }
  }, [moduleId, voiceCountInUse])

  // The listeners below bind once and read what moves through this ref. Listing any of
  // it as a dependency would rebind them, and they release everything held when they
  // unbind — so a dragged octave would cut the chord under the fingers, one step at a
  // time.
  const liveControlsRef = useRef({
    octaveShift: octaveShiftInUse,
    velocity: velocityInUse,
    shortcuts,
    temperament: temperamentInUse,
    rootPitchClass: rootPitchClassInUse,
    referenceFrequency: referenceFrequencyInUse
  })
  liveControlsRef.current = {
    octaveShift: octaveShiftInUse,
    velocity: velocityInUse,
    shortcuts,
    temperament: temperamentInUse,
    rootPitchClass: rootPitchClassInUse,
    referenceFrequency: referenceFrequencyInUse
  }

  /** A pitch out carries full scale like every other cable, read against the scale of
   * the oscillator it is going to feed: a note below or above those ten octaves lands on
   * the end of the range rather than somewhere unheard. */
  function pitchOf (noteNumber: number): number {
    return fullScaleOfValue(OSCILLATOR_FREQUENCY_SCALE, frequencyOf(noteNumber))
  }

  function frequencyOf (noteNumber: number): number {
    const liveControls = liveControlsRef.current
    return noteNumberToFrequency(
      noteNumber,
      liveControls.temperament,
      liveControls.rootPitchClass,
      liveControls.referenceFrequency
    )
  }

  useEffect(() => {
    setAllocation(current => allocateVoices(
      heldKeys,
      voiceCountInUse,
      notePriorityInUse,
      voiceOverflowInUse,
      current
    ))
  }, [heldKeys, voiceCountInUse, notePriorityInUse, voiceOverflowInUse])

  /** A gate is the edge rather than the state: it fires when a voice takes a note and
   * when it gives one up, and nothing in between. **`retrigger` is what it means for a
   * voice to be handed a different note without being released** — closing and reopening
   * says a new note started, leaving it open says the same note bent to a new pitch,
   * which is what legato is. */
  useEffect(() => {
    const previousAllocation = previousAllocationRef.current
    const voiceCountToCheck = Math.max(previousAllocation.length, allocation.length)
    for (let voiceIndex = 0; voiceIndex < voiceCountToCheck; voiceIndex += 1) {
      const previousKey = previousAllocation[voiceIndex] ?? null
      const heldKey = allocation[voiceIndex] ?? null
      const emitter = emitterFor(voiceGatePortId(voiceIndex))
      if (previousKey === null && heldKey !== null) emitter.emit({ kind: 'gate', isOpen: true })
      else if (previousKey !== null && heldKey === null) emitter.emit({ kind: 'gate', isOpen: false })
      else if (previousKey !== null
        && heldKey !== null
        && previousKey.pressOrder !== heldKey.pressOrder
        && isRetriggering) {
        emitter.emit({ kind: 'gate', isOpen: false })
        emitter.emit({ kind: 'gate', isOpen: true })
      }
    }
    previousAllocationRef.current = allocation
  }, [allocation, isRetriggering])

  // A released voice keeps the pitch it was last given, as a keyboard's CV out does: it
  // is the gate that says a note has ended, not the pitch going anywhere.
  useEffect(() => {
    voiceSignalsRef.current.forEach((signals, voiceIndex) => {
      const heldKey = allocation[voiceIndex] ?? null
      if (heldKey === null) return
      signals.pitch.value = pitchOf(heldKey.noteNumber)
      signals.velocity.value = heldKey.velocity / MAX_VELOCITY
    })
  }, [allocation, temperamentInUse, rootPitchClassInUse, referenceFrequencyInUse])

  useEffect(() => {
    function refreshHeldKeys (): void {
      setHeldKeys([...heldKeysByCode.current.values()])
    }

    function handleKeyDown (event: KeyboardEvent): void {
      if (event.repeat || isTypingTarget(event.target)) return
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
      if (heldKeysByCode.current.has(event.code)) return
      const liveControls = liveControlsRef.current
      const alteration = alterationFor(liveControls.shortcuts, modifiersOfEvent(event))
      const noteNumber = clampedNoteNumber(computerKeyNoteToMidiNoteNumber(
        keyNote,
        liveControls.octaveShift + alteration.octaveOffset
      ))
      const noteVelocity = clampedVelocity(liveControls.velocity * alteration.velocityFactor)
      nextPressOrder.current += 1
      heldKeysByCode.current.set(event.code, {
        keyboardCode: event.code,
        noteNumber,
        velocity: noteVelocity,
        pressOrder: nextPressOrder.current
      })
      const noteOn: MidiNoteEvent = {
        type: 'note-on',
        noteNumber,
        frequency: frequencyOf(noteNumber),
        velocity: noteVelocity
      }
      logMidiNoteEvent(noteOn)
      emitterFor(NOTE_STREAM_PORT_ID).emit({ kind: 'note-stream', note: noteOn })
      refreshHeldKeys()
    }

    function handleKeyUp (event: KeyboardEvent): void {
      const released = heldKeysByCode.current.get(event.code)
      if (released === undefined) return
      heldKeysByCode.current.delete(event.code)
      const noteOff: MidiNoteEvent = {
        type: 'note-off',
        noteNumber: released.noteNumber,
        frequency: frequencyOf(released.noteNumber),
        velocity: NOTE_OFF_VELOCITY
      }
      logMidiNoteEvent(noteOff)
      emitterFor(NOTE_STREAM_PORT_ID).emit({ kind: 'note-stream', note: noteOff })
      refreshHeldKeys()
    }

    // Losing focus swallows the keyup, which would otherwise leave the note sounding.
    function releaseEverythingHeld (): void {
      heldKeysByCode.current.forEach(heldKey => logMidiNoteEvent({
        type: 'note-off',
        noteNumber: heldKey.noteNumber,
        frequency: frequencyOf(heldKey.noteNumber),
        velocity: NOTE_OFF_VELOCITY
      }))
      heldKeysByCode.current.clear()
      refreshHeldKeys()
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
  }, [])

  const heldNoteNames = [...heldKeys]
    .sort((firstKey, secondKey) => firstKey.noteNumber - secondKey.noteNumber)
    .map(heldKey => midiNoteNumberToName(heldKey.noteNumber))

  useModuleSettingsReader<Settings>(frameProps.moduleId, {
    octaveShift,
    voiceCount,
    notePriority,
    voiceOverflow,
    isRetriggering,
    velocity,
    shortcuts,
    temperament,
    rootPitchClass,
    referenceFrequency
  })

  return <SynthModule
    {...frameProps}
    title='Keyboard'
    outBands={[
      { ports: [{ id: NOTE_STREAM_PORT_ID, name: 'notes', signalKind: 'note-stream' }] },
      ...voiceOutBands(voiceCountInUse)
    ]}
    inPorts={[]}>
    <div className={c()}>
      <div className={c('control')}>
        <ControlPort portId={VOICES_PORT_ID} accepts={['signal']} />
        <button
          className={c('control-name', 'toggle')}
          type='button'
          onClick={() => setVoiceCountDisplay(toggledParameterDisplay(voiceCountDisplay))}>
          voices
        </button>
        <ParameterField
          controlScale={VOICE_COUNT_SCALE}
          value={voiceCount}
          display={voiceCountDisplay}
          drivenValue={drivenVoiceCount}
          unsetSliderValue={DEFAULT_VOICE_COUNT}
          onChanged={value => setVoiceCount(value ?? DEFAULT_VOICE_COUNT)}
        />
      </div>
      <div className={c('control')}>
        <ControlPort portId={PRIORITY_PORT_ID} accepts={['signal']} />
        <span className={c('control-name')}>priority</span>
        <ChoiceField
          value={notePriority}
          options={NOTE_PRIORITIES}
          isDriven={frameProps.isPortDriven(PRIORITY_PORT_ID)}
          drivenValue={drivenNotePriority}
          onChanged={chosen => { if (isNotePriority(chosen)) setNotePriority(chosen) }}
        />
      </div>
      <div className={c('control')}>
        <ControlPort portId={OVERFLOW_PORT_ID} accepts={['signal']} />
        <span className={c('control-name')}>overflow</span>
        <ChoiceField
          value={voiceOverflow}
          options={VOICE_OVERFLOWS}
          isDriven={frameProps.isPortDriven(OVERFLOW_PORT_ID)}
          drivenValue={drivenVoiceOverflow}
          onChanged={chosen => { if (isVoiceOverflow(chosen)) setVoiceOverflow(chosen) }}
        />
      </div>
      <div className={c('control')}>
        <ControlPort portId={OCTAVE_PORT_ID} accepts={['signal']} />
        <button
          className={c('control-name', 'toggle')}
          type='button'
          onClick={() => setOctaveShiftDisplay(toggledParameterDisplay(octaveShiftDisplay))}>
          octave
        </button>
        <ParameterField
          controlScale={OCTAVE_SHIFT_SCALE}
          value={octaveShift}
          showsPositiveSign
          display={octaveShiftDisplay}
          drivenValue={drivenOctaveShift}
          unsetSliderValue={DEFAULT_OCTAVE_SHIFT}
          onChanged={value => setOctaveShift(value ?? DEFAULT_OCTAVE_SHIFT)}
        />
      </div>
      <div className={c('control')}>
        <ControlPort portId={VELOCITY_PORT_ID} accepts={['signal']} />
        <button
          className={c('control-name', 'toggle')}
          type='button'
          onClick={() => setVelocityDisplay(toggledParameterDisplay(velocityDisplay))}>
          velocity
        </button>
        <ParameterField
          controlScale={VELOCITY_SCALE}
          value={velocity}
          display={velocityDisplay}
          drivenValue={drivenVelocity}
          unsetSliderValue={DEFAULT_VELOCITY}
          onChanged={value => setVelocity(value ?? DEFAULT_VELOCITY)}
        />
      </div>
      <div className={c('control')}>
        <ControlPort portId='retrigger' accepts={['numeric']} />
        <span className={c('control-name')}>retrigger</span>
        <ToggleField
          isOn={isRetriggering}
          isDriven={frameProps.isPortDriven('retrigger')}
          onChanged={setIsRetriggering}
        />
      </div>
      <div className={c('control')}>
        <ControlPort portId={TEMPERAMENT_PORT_ID} accepts={['signal']} />
        <span className={c('control-name')}>temperament</span>
        <ChoiceField
          value={temperament}
          options={TEMPERAMENTS}
          isDriven={frameProps.isPortDriven(TEMPERAMENT_PORT_ID)}
          drivenValue={drivenTemperament}
          onChanged={chosen => { if (isTemperament(chosen)) setTemperament(chosen) }}
        />
      </div>
      <div className={c('control')}>
        <ControlPort portId={ROOT_PORT_ID} accepts={['signal']} />
        <span className={c('control-name')}>root</span>
        <ChoiceField
          value={PITCH_CLASS_NAMES[rootPitchClass] ?? ''}
          options={PITCH_CLASS_NAMES}
          isDriven={frameProps.isPortDriven(ROOT_PORT_ID)
            || !TEMPERAMENTS_NEEDING_A_ROOT.includes(temperamentInUse)}
          drivenValue={drivenRootPitchClass === null
            ? null
            : (PITCH_CLASS_NAMES[drivenRootPitchClass] ?? null)}
          onChanged={chosen => setRootPitchClass(PITCH_CLASS_NAMES.indexOf(chosen))}
        />
      </div>
      <div className={c('control')}>
        <ControlPort portId={REFERENCE_PORT_ID} accepts={['signal']} />
        <button
          className={c('control-name', 'toggle')}
          type='button'
          onClick={() => setReferenceFrequencyDisplay(toggledParameterDisplay(referenceFrequencyDisplay))}>
          reference
        </button>
        <ParameterField
          controlScale={REFERENCE_SCALE}
          value={referenceFrequency}
          display={referenceFrequencyDisplay}
          drivenValue={drivenReference}
          unsetSliderValue={DEFAULT_REFERENCE_FREQUENCY_HERTZ}
          onChanged={value => setReferenceFrequency(value ?? DEFAULT_REFERENCE_FREQUENCY_HERTZ)}
        />
      </div>
      <div className={c('shortcuts')}>
        <span className={c('shortcuts-name')}>shortcuts</span>
        {shortcuts.map((shortcut, shortcutIndex) => <div
          key={shortcutIndex}
          className={c('shortcut')}>
          <input
            className={c('shortcut-modifiers')}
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
        </div>)}
      </div>
      <div className={c('legend')}>
        {allocation.map((heldKey, voiceIndex) => <div
          key={voiceIndex}
          className={c('legend-line')}>
          <span className={c('legend-name')}>voice {voiceIndex + 1}</span>
          <span className={c('legend-note')}>
            {heldKey === null ? IDLE_VOICE_READING : midiNoteNumberToName(heldKey.noteNumber)}
          </span>
          <span className={c('legend-frequency')}>
            {heldKey === null ? IDLE_VOICE_READING : `${frequencyOf(heldKey.noteNumber).toFixed(2)} Hz`}
          </span>
          <span className={c('legend-gate')}>{heldKey === null ? 'off' : 'on'}</span>
          <span className={c('legend-velocity')}>
            {heldKey === null ? IDLE_VOICE_READING : heldKey.velocity}
          </span>
        </div>)}
        <div className={c('legend-line')}>
          <span className={c('legend-name')}>held</span>
          <span className={c('legend-held')}>
            {heldNoteNames.length === 0 ? IDLE_VOICE_READING : heldNoteNames.join(' ')}
          </span>
        </div>
      </div>
    </div>
  </SynthModule>
}
