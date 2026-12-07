import { type JSX } from 'preact'
import { useCallback, useEffect, useRef, useState } from 'preact/hooks'
import { clss } from '@design-edito/tools/agnostic/css/clss/index.js'
import { ChannelModule } from '../components/ChannelModule/index.js'
import { KeyboardListenerModule } from '../components/KeyboardListenerModule/index.js'
import { OscillatorModule } from '../components/OscillatorModule/index.js'
import {
  type ModuleFrameProps,
  moduleInPortPosition,
  moduleOutPortPosition,
  type PortAvailability
} from '../components/SynthModule/index.js'
import {
  isSynthModuleKind,
  SYNTH_MODULE_IN_PORT_IDS,
  SYNTH_MODULE_KINDS,
  SYNTH_MODULE_TITLES,
  type SynthModuleKind
} from '../synth/index.js'
import './styles.css'

const c = clss('app')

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
  toPortId: string
}

type PendingConnection = {
  fromModuleId: string
  pointerX: number
  pointerY: number
}

const INITIAL_MODULES: PlacedModule[] = [
  { id: 'initial-keyboard-listener', kind: 'keyboard-listener', x: 20, y: 20 },
  { id: 'initial-oscillator', kind: 'oscillator', x: 380, y: 20 },
  { id: 'initial-channel', kind: 'channel', x: 740, y: 20 }
]

// [WIP] Two refusals only: a module cannot feed itself, and the same port cannot be fed
// twice by the same source. Web Audio sums several cables into one input, so a port
// taking more than one is correct. A longer cycle — A into B into A — is still allowed.
// Nothing here knows yet that a keyboard listener's cable carries note events.
function canConnect (
  fromModuleId: string,
  toModuleId: string,
  toPortId: string,
  connections: Connection[]
): boolean {
  if (fromModuleId === toModuleId) return false
  return !connections.some(connection => connection.fromModuleId === fromModuleId
    && connection.toModuleId === toModuleId
    && connection.toPortId === toPortId)
}

function renderModule (kind: SynthModuleKind, frameProps: ModuleFrameProps): JSX.Element {
  if (kind === 'keyboard-listener') return <KeyboardListenerModule {...frameProps} />
  if (kind === 'oscillator') return <OscillatorModule {...frameProps} />
  return <ChannelModule {...frameProps} />
}

export function App (): JSX.Element {
  const [placedModules, setPlacedModules] = useState<PlacedModule[]>(INITIAL_MODULES)
  const [moduleHeights, setModuleHeights] = useState<Record<string, number>>({})
  const [connections, setConnections] = useState<Connection[]>([])
  const [contextMenuPosition, setContextMenuPosition] = useState<{ x: number, y: number } | null>(null)
  const [pendingPlacement, setPendingPlacement] = useState<{ x: number, y: number } | null>(null)
  const [pendingConnection, setPendingConnection] = useState<PendingConnection | null>(null)
  const canvasRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    function handleKeyDown (event: KeyboardEvent): void {
      if (event.code !== 'Escape') return
      setPendingConnection(null)
      setPendingPlacement(null)
      setContextMenuPosition(null)
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [])

  const resizeModule = useCallback((id: string, size: { height: number }): void => {
    setModuleHeights(current => current[id] === size.height
      ? current
      : { ...current, [id]: size.height })
  }, [])

  function canvasPositionOf (event: { clientX: number, clientY: number }): { x: number, y: number } | null {
    const canvas = canvasRef.current
    if (canvas === null) return null
    const bounds = canvas.getBoundingClientRect()
    return { x: event.clientX - bounds.left, y: event.clientY - bounds.top }
  }

  function inPortPositionOf (placedModule: PlacedModule, portId: string): { x: number, y: number } | null {
    const height = moduleHeights[placedModule.id]
    if (height === undefined) return null
    const portIds = SYNTH_MODULE_IN_PORT_IDS[placedModule.kind]
    const portIndex = portIds.indexOf(portId)
    if (portIndex === -1) return null
    return moduleInPortPosition(placedModule.x, placedModule.y, height, portIndex, portIds.length)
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

  function deleteConnection (id: string): void {
    setConnections(current => current.filter(connection => connection.id !== id))
  }

  function startConnection (fromModuleId: string): void {
    const fromModule = placedModules.find(placedModule => placedModule.id === fromModuleId)
    if (fromModule === undefined) return
    const outPort = moduleOutPortPosition(fromModule.x, fromModule.y)
    setPendingPlacement(null)
    setPendingConnection({ fromModuleId, pointerX: outPort.x, pointerY: outPort.y })
  }

  function finishConnection (toModuleId: string, toPortId: string): void {
    if (pendingConnection === null) return
    if (!canConnect(pendingConnection.fromModuleId, toModuleId, toPortId, connections)) return
    const connection: Connection = {
      id: crypto.randomUUID(),
      fromModuleId: pendingConnection.fromModuleId,
      toModuleId,
      toPortId
    }
    setConnections(current => [...current, connection])
    setPendingConnection(null)
  }

  function isPortDriven (moduleId: string, portId: string): boolean {
    return connections.some(connection => connection.toModuleId === moduleId
      && connection.toPortId === portId)
  }

  function inPortAvailabilityOf (moduleId: string, portId: string): PortAvailability {
    if (pendingConnection === null) return 'idle'
    return canConnect(pendingConnection.fromModuleId, moduleId, portId, connections)
      ? 'available'
      : 'forbidden'
  }

  // Only a press on the canvas itself opens the menu — a press that landed on a module
  // bubbles up here too, and must not offer to add one.
  function handleCanvasContextMenu (event: JSX.TargetedMouseEvent<HTMLDivElement>): void {
    if (event.target !== event.currentTarget) return
    event.preventDefault()
    const position = canvasPositionOf(event)
    if (position === null) return
    setPendingConnection(null)
    setPendingPlacement(null)
    setContextMenuPosition(position)
  }

  function handleCanvasClick (event: JSX.TargetedMouseEvent<HTMLDivElement>): void {
    if (event.target !== event.currentTarget) return
    setContextMenuPosition(null)
    setPendingConnection(null)
  }

  function openPlacer (): void {
    setPendingPlacement(contextMenuPosition)
    setContextMenuPosition(null)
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

  return <div
    ref={canvasRef}
    className={c('canvas')}
    onClick={handleCanvasClick}
    onContextMenu={handleCanvasContextMenu}
    onPointerMove={handleCanvasPointerMove}>
    {placedModules.map(placedModule => renderModule(placedModule.kind, {
      x: placedModule.x,
      y: placedModule.y,
      onMoved: position => moveModule(placedModule.id, position),
      onResized: size => resizeModule(placedModule.id, size),
      onOutPortClicked: () => startConnection(placedModule.id),
      onInPortClicked: portId => finishConnection(placedModule.id, portId),
      onDeleted: () => deleteModule(placedModule.id),
      inPortAvailabilityOf: portId => inPortAvailabilityOf(placedModule.id, portId),
      isPortDriven: portId => isPortDriven(placedModule.id, portId)
    }))}
    <svg className={c('cables')}>
      {connections.map(connection => {
        const fromModule = placedModules.find(placedModule => placedModule.id === connection.fromModuleId)
        const toModule = placedModules.find(placedModule => placedModule.id === connection.toModuleId)
        if (fromModule === undefined || toModule === undefined) return null
        const outPort = moduleOutPortPosition(fromModule.x, fromModule.y)
        const inPort = inPortPositionOf(toModule, connection.toPortId)
        if (inPort === null) return null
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
    {contextMenuPosition !== null && <div
      className={c('context-menu')}
      style={{ '--PRV-x': `${contextMenuPosition.x}px`, '--PRV-y': `${contextMenuPosition.y}px` }}>
      <button
        className={c('context-menu-item')}
        type='button'
        onClick={openPlacer}>
        add a module
      </button>
    </div>}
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
}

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
