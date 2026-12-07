import { type JSX } from 'preact'
import { useCallback, useEffect, useRef, useState } from 'preact/hooks'
import { clss } from '@design-edito/tools/agnostic/css/clss/index.js'
import { ChannelControls } from '../components/ChannelControls/index.js'
import { OscillatorControls } from '../components/OscillatorControls/index.js'
import { PianoKeyboard } from '../components/PianoKeyboard/index.js'
import {
  moduleInPortPosition,
  moduleOutPortPosition,
  type PortAvailability,
  SynthModule
} from '../components/SynthModule/index.js'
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

type Connection = {
  id: string
  fromModuleId: string
  toModuleId: string
}

type PendingConnection = {
  fromModuleId: string
  pointerX: number
  pointerY: number
}

// [WIP] Two refusals only: a module cannot feed itself, and the same pair cannot be
// patched twice. A longer cycle — A into B into A — is still allowed, and Web Audio
// drops a feedback loop that holds no delay, so this will need deciding.
function canConnect (
  fromModuleId: string,
  toModuleId: string,
  connections: Connection[]
): boolean {
  if (fromModuleId === toModuleId) return false
  return !connections.some(connection => connection.fromModuleId === fromModuleId
    && connection.toModuleId === toModuleId)
}

const INITIAL_MODULES: PlacedModule[] = [
  { id: 'initial-oscillator', kind: 'oscillator', x: 20, y: 20 },
  { id: 'initial-channel', kind: 'channel', x: 240, y: 20 }
]

function renderPendingCable (
  pendingConnection: PendingConnection,
  placedModules: PlacedModule[]
): JSX.Element | null {
  const fromModule = placedModules.find(placedModule => placedModule.id === pendingConnection.fromModuleId)
  if (fromModule === undefined) return null
  const outPort = moduleOutPortPosition(fromModule.x, fromModule.y)
  return <line
    className={c('cable-line')}
    x1={outPort.x}
    y1={outPort.y}
    x2={pendingConnection.pointerX}
    y2={pendingConnection.pointerY}
  />
}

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
  const [connections, setConnections] = useState<Connection[]>([])
  const [pendingPlacement, setPendingPlacement] = useState<{ x: number, y: number } | null>(null)
  const [pendingConnection, setPendingConnection] = useState<PendingConnection | null>(null)
  const canvasRef = useRef<HTMLDivElement>(null)

  function canvasPositionOf (event: { clientX: number, clientY: number }): { x: number, y: number } | null {
    const canvas = canvasRef.current
    if (canvas === null) return null
    const bounds = canvas.getBoundingClientRect()
    return { x: event.clientX - bounds.left, y: event.clientY - bounds.top }
  }

  function startConnection (fromModuleId: string): void {
    const fromModule = placedModules.find(placedModule => placedModule.id === fromModuleId)
    if (fromModule === undefined) return
    const outPort = moduleOutPortPosition(fromModule.x, fromModule.y)
    setPendingPlacement(null)
    setPendingConnection({ fromModuleId, pointerX: outPort.x, pointerY: outPort.y })
  }

  function finishConnection (toModuleId: string): void {
    if (pendingConnection === null) return
    if (!canConnect(pendingConnection.fromModuleId, toModuleId, connections)) return
    const connection: Connection = {
      id: crypto.randomUUID(),
      fromModuleId: pendingConnection.fromModuleId,
      toModuleId
    }
    setConnections(current => [...current, connection])
    setPendingConnection(null)
  }

  function deleteConnection (id: string): void {
    setConnections(current => current.filter(connection => connection.id !== id))
  }

  function inPortAvailabilityOf (moduleId: string): PortAvailability {
    if (pendingConnection === null) return 'idle'
    return canConnect(pendingConnection.fromModuleId, moduleId, connections)
      ? 'available'
      : 'forbidden'
  }

  function moveModule (id: string, position: { x: number, y: number }): void {
    setPlacedModules(current => current.map(placedModule => placedModule.id === id
      ? { ...placedModule, x: position.x, y: position.y }
      : placedModule))
  }

  // A cable with nothing at one end is not a cable, so deleting a module takes its
  // patching with it.
  function deleteModule (id: string): void {
    setPlacedModules(current => current.filter(placedModule => placedModule.id !== id))
    setConnections(current => current.filter(connection => connection.fromModuleId !== id
      && connection.toModuleId !== id))
  }

  // Only a press on the canvas itself opens the placer — a press that landed on a module
  // bubbles up here too, and must not offer to add one.
  function handleCanvasClick (event: JSX.TargetedMouseEvent<HTMLDivElement>): void {
    if (event.target !== event.currentTarget) return
    if (pendingConnection !== null) {
      setPendingConnection(null)
      return
    }
    const position = canvasPositionOf(event)
    if (position === null) return
    setPendingPlacement(position)
  }

  function handleCanvasPointerMove (event: JSX.TargetedEvent<HTMLDivElement, PointerEvent>): void {
    if (pendingConnection === null) return
    const position = canvasPositionOf(event)
    if (position === null) return
    setPendingConnection({
      fromModuleId: pendingConnection.fromModuleId,
      pointerX: position.x,
      pointerY: position.y
    })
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
      if (event.code === 'Escape') {
        setPendingConnection(null)
        setPendingPlacement(null)
        return
      }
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
      ref={canvasRef}
      className={c('canvas')}
      onClick={handleCanvasClick}
      onPointerMove={handleCanvasPointerMove}>
      {placedModules.map(placedModule => <SynthModule
        key={placedModule.id}
        title={SYNTH_MODULE_TITLES[placedModule.kind]}
        x={placedModule.x}
        y={placedModule.y}
        inPortAvailability={inPortAvailabilityOf(placedModule.id)}
        onMoved={position => moveModule(placedModule.id, position)}
        onOutPortClicked={() => startConnection(placedModule.id)}
        onInPortClicked={() => finishConnection(placedModule.id)}
        onDeleted={() => deleteModule(placedModule.id)}>
        {renderControls(placedModule.kind)}
      </SynthModule>)}
      <svg className={c('cables')}>
        {connections.map(connection => {
          const fromModule = placedModules.find(placedModule => placedModule.id === connection.fromModuleId)
          const toModule = placedModules.find(placedModule => placedModule.id === connection.toModuleId)
          if (fromModule === undefined || toModule === undefined) return null
          const outPort = moduleOutPortPosition(fromModule.x, fromModule.y)
          const inPort = moduleInPortPosition(toModule.x, toModule.y)
          return <g
            key={connection.id}
            className={c('cable')}
            onClick={() => deleteConnection(connection.id)}>
            <line
              className={c('cable-hit-area')}
              x1={outPort.x}
              y1={outPort.y}
              x2={inPort.x}
              y2={inPort.y}
            />
            <line
              className={c('cable-line', 'connected')}
              x1={outPort.x}
              y1={outPort.y}
              x2={inPort.x}
              y2={inPort.y}
            />
          </g>
        })}
        {pendingConnection !== null && renderPendingCable(pendingConnection, placedModules)}
      </svg>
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
