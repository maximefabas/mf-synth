import { type JSX } from 'preact'
import { useCallback, useEffect, useRef, useState } from 'preact/hooks'
import { clss } from '@design-edito/tools/agnostic/css/clss/index.js'
import { ChannelControls } from '../components/ChannelControls/index.js'
import { OscillatorControls } from '../components/OscillatorControls/index.js'
import { PianoKeyboard } from '../components/PianoKeyboard/index.js'
import { SynthModule } from '../components/SynthModule/index.js'
import {
  COMPUTER_KEY_NOTES,
  computerKeyNoteToMidiNoteNumber,
  MAX_OCTAVE_SHIFT,
  MIN_OCTAVE_SHIFT,
  OCTAVE_DOWN_KEYBOARD_CODE,
  OCTAVE_UP_KEYBOARD_CODE
} from '../computer-keyboard/index.js'
import { logMidiNoteEvent } from '../midi/index.js'
import {
  isSynthModuleKind,
  SYNTH_MODULE_KINDS,
  SYNTH_MODULE_TITLES,
  type SynthModuleKind
} from '../synth/index.js'
import './styles.css'

const c = clss('app')

const NOTE_ON_VELOCITY = 100
const NOTE_OFF_VELOCITY = 0

type PlacedModule = {
  id: string
  kind: SynthModuleKind
  x: number
  y: number
}

const INITIAL_MODULES: PlacedModule[] = [
  { id: 'initial-oscillator', kind: 'oscillator', x: 20, y: 20 },
  { id: 'initial-channel', kind: 'channel', x: 240, y: 20 }
]

function renderControls (kind: SynthModuleKind): JSX.Element {
  if (kind === 'oscillator') return <OscillatorControls />
  return <ChannelControls />
}

export function App (): JSX.Element {
  const [octaveShift, setOctaveShift] = useState(0)
  const [pressedNoteNumbers, setPressedNoteNumbers] = useState<ReadonlySet<number>>(new Set())

  // A held key keeps the note it was pressed with, so shifting octave mid-press cannot
  // leave a note-on without its matching note-off.
  const keyboardHeldNotes = useRef(new Map<string, number>())
  const pointerHeldNotes = useRef(new Set<number>())

  const refreshPressedNoteNumbers = useCallback((): void => {
    setPressedNoteNumbers(new Set([
      ...keyboardHeldNotes.current.values(),
      ...pointerHeldNotes.current
    ]))
  }, [])

  const pressNote = useCallback((noteNumber: number): void => {
    logMidiNoteEvent({ type: 'note-on', noteNumber, velocity: NOTE_ON_VELOCITY })
  }, [])

  const releaseNote = useCallback((noteNumber: number): void => {
    logMidiNoteEvent({ type: 'note-off', noteNumber, velocity: NOTE_OFF_VELOCITY })
  }, [])

  // [WIP] Holding a note on the computer keyboard and clicking the same key on screen
  // sends two note-ons, and the first release sends its note-off. Retriggering is what
  // most synths do, so this is parked rather than guarded against.
  const pressNoteByPointer = useCallback((noteNumber: number): void => {
    if (pointerHeldNotes.current.has(noteNumber)) return
    pointerHeldNotes.current.add(noteNumber)
    pressNote(noteNumber)
    refreshPressedNoteNumbers()
  }, [pressNote, refreshPressedNoteNumbers])

  const releaseNoteByPointer = useCallback((noteNumber: number): void => {
    if (!pointerHeldNotes.current.delete(noteNumber)) return
    releaseNote(noteNumber)
    refreshPressedNoteNumbers()
  }, [releaseNote, refreshPressedNoteNumbers])

  const [placedModules, setPlacedModules] = useState<PlacedModule[]>(INITIAL_MODULES)
  const [pendingPlacement, setPendingPlacement] = useState<{ x: number, y: number } | null>(null)

  function moveModule (id: string, position: { x: number, y: number }): void {
    setPlacedModules(current => current.map(placedModule => placedModule.id === id
      ? { ...placedModule, x: position.x, y: position.y }
      : placedModule))
  }

  function deleteModule (id: string): void {
    setPlacedModules(current => current.filter(placedModule => placedModule.id !== id))
  }

  // Only a press on the canvas itself opens the placer — a press that landed on a module
  // bubbles up here too, and must not offer to add one.
  function handleCanvasClick (event: JSX.TargetedMouseEvent<HTMLDivElement>): void {
    if (event.target !== event.currentTarget) return
    setPendingPlacement({ x: event.offsetX, y: event.offsetY })
  }

  function handlePlacementChange (event: JSX.TargetedEvent<HTMLSelectElement, Event>): void {
    const kind = event.currentTarget.value
    if (pendingPlacement === null || !isSynthModuleKind(kind)) return
    const placed: PlacedModule = {
      id: crypto.randomUUID(),
      kind,
      x: pendingPlacement.x,
      y: pendingPlacement.y
    }
    setPlacedModules(current => [...current, placed])
    setPendingPlacement(null)
  }

  useEffect(() => {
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
      if (keyboardHeldNotes.current.has(event.code)) return
      const noteNumber = computerKeyNoteToMidiNoteNumber(keyNote, octaveShift)
      keyboardHeldNotes.current.set(event.code, noteNumber)
      pressNote(noteNumber)
      refreshPressedNoteNumbers()
    }

    function handleKeyUp (event: KeyboardEvent): void {
      const noteNumber = keyboardHeldNotes.current.get(event.code)
      if (noteNumber === undefined) return
      keyboardHeldNotes.current.delete(event.code)
      releaseNote(noteNumber)
      refreshPressedNoteNumbers()
    }

    // Losing focus swallows the keyup, which would otherwise leave the note sounding.
    function releaseEverythingHeld (): void {
      keyboardHeldNotes.current.forEach(noteNumber => releaseNote(noteNumber))
      keyboardHeldNotes.current.clear()
      pointerHeldNotes.current.forEach(noteNumber => releaseNote(noteNumber))
      pointerHeldNotes.current.clear()
      refreshPressedNoteNumbers()
    }

    function handlePointerUp (): void {
      pointerHeldNotes.current.forEach(noteNumber => releaseNote(noteNumber))
      pointerHeldNotes.current.clear()
      refreshPressedNoteNumbers()
    }

    window.addEventListener('keydown', handleKeyDown)
    window.addEventListener('keyup', handleKeyUp)
    window.addEventListener('pointerup', handlePointerUp)
    window.addEventListener('blur', releaseEverythingHeld)
    return () => {
      window.removeEventListener('keydown', handleKeyDown)
      window.removeEventListener('keyup', handleKeyUp)
      window.removeEventListener('pointerup', handlePointerUp)
      window.removeEventListener('blur', releaseEverythingHeld)
    }
  }, [octaveShift, pressNote, releaseNote, refreshPressedNoteNumbers])

  return <>
    <PianoKeyboard
      octaveShift={octaveShift}
      pressedNoteNumbers={pressedNoteNumbers}
      onNotePressed={pressNoteByPointer}
      onNoteReleased={releaseNoteByPointer}
    />
    <div
      className={c('canvas')}
      onClick={handleCanvasClick}>
      {placedModules.map(placedModule => <SynthModule
        key={placedModule.id}
        title={SYNTH_MODULE_TITLES[placedModule.kind]}
        x={placedModule.x}
        y={placedModule.y}
        onMoved={position => moveModule(placedModule.id, position)}
        onDeleted={() => deleteModule(placedModule.id)}>
        {renderControls(placedModule.kind)}
      </SynthModule>)}
      {pendingPlacement !== null && <select
        className={c('placer')}
        style={{ '--PRV-x': `${pendingPlacement.x}px`, '--PRV-y': `${pendingPlacement.y}px` }}
        autofocus
        onChange={handlePlacementChange}
        onBlur={() => setPendingPlacement(null)}>
        <option value=''>add a module</option>
        {SYNTH_MODULE_KINDS.map(kind => <option
          key={kind}
          value={kind}>
          {SYNTH_MODULE_TITLES[kind]}
        </option>)}
      </select>}
    </div>
  </>
}
