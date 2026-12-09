import { type JSX } from 'preact'
import { useCallback, useEffect, useRef, useState } from 'preact/hooks'
import { clss } from '@design-edito/tools/agnostic/css/clss/index.js'
import { applyAudioConnections, setAudioOutputMuted, startAudio } from '../audio/index.js'
import { isTypingTarget } from '../computer-keyboard/index.js'
import { cableColorOrRandom, randomCableColor } from '../cable-color/index.js'
import { applyEventConnections } from '../events/index.js'
import {
  holdLoadedSettings,
  parsePatch,
  PATCH_FILE_NAME,
  readPatch
} from '../patch/index.js'
import {
  moduleInPortPosition,
  moduleOutPortPosition,
  type ModulePortReference,
  type PortAvailability,
  type PortDirection
} from '../components/SynthModule/index.js'
import {
  type CableKind,
  cableKindAcceptedBy,
  cableKindOf,
  EMPTY_MODULE_PORT_LAYOUT,
  inPortDescriptionsOf,
  isPlaceableSynthModuleKind,
  type ModulePortLayout,
  PLACEABLE_SYNTH_MODULE_KINDS,
  SYNTH_MODULE_TITLES
} from '../synth/index.js'
import {
  artboardSize,
  type Connection,
  INITIAL_CONNECTIONS,
  INITIAL_MODULE_SETTINGS,
  INITIAL_MODULES,
  MASTER_MODULE_ID,
  type PendingConnection,
  type PlacedModule,
  positionClearOfMaster,
  type PortReference,
  withMasterInCorner
} from './board.js'
import {
  CABLE_END_INSET,
  cableArrowheadId,
  pulledBackTowards
} from './cable-geometry.js'
import {
  cableInto,
  canConnect,
  connectionEndsOf,
  outPortDescriptionOf,
  outPortIdsOf
} from './connecting.js'
import { renderModule } from './modules.js'
import './styles.css'

const c = clss('app')

export function App (): JSX.Element {
  // The opening board is handed its settings the way a loaded patch is, once, before any
  // module mounts and reads them.
  const [placedModules, setPlacedModules] = useState<PlacedModule[]>(() => {
    holdLoadedSettings(INITIAL_MODULE_SETTINGS)
    return INITIAL_MODULES
  })
  const [moduleHeights, setModuleHeights] = useState<Record<string, number>>({})
  const [portLayouts, setPortLayouts] = useState<Record<string, ModulePortLayout>>({})
  // Where each control-row jack sits inside its module, as the module measured it.
  const [controlPortOffsets, setControlPortOffsets] = useState<
    Record<string, Record<string, { x: number, y: number }>>
  >({})
  const [connections, setConnections] = useState<Connection[]>(INITIAL_CONNECTIONS)
  const [pendingPlacement, setPendingPlacement] = useState<{ x: number, y: number } | null>(null)
  const [pendingConnection, setPendingConnection] = useState<PendingConnection | null>(null)
  // Bumped on every load so the modules remount: each one reads its settings as it
  // mounts, and a block that stayed alive would keep what it already had.
  const [loadGeneration, setLoadGeneration] = useState(0)
  const [isSoundOn, setIsSoundOn] = useState(true)
  const patchFileRef = useRef<HTMLInputElement>(null)
  const artboardRef = useRef<HTMLDivElement>(null)
  // The last port list each module reported, read where the state would be a render
  // behind: two reports can land before the artboard renders between them.
  const reportedPortLayoutsRef = useRef<Record<string, ModulePortLayout>>({})

  useEffect(() => { setAudioOutputMuted(!isSoundOn) }, [isSoundOn])

  // Space reaches the board the way a note key does, guard included: a space typed into a
  // field is a space. The default is taken off it because the page scrolls on one, because
  // a space on the focused sound switch would activate it a second time, and because a
  // switch meant to cut everything cannot be one a focused checkbox swallows.
  useEffect(() => {
    function handleKeyDown (event: KeyboardEvent): void {
      if (event.code === 'Escape') {
        setPendingConnection(null)
        setPendingPlacement(null)
        return
      }
      if (event.code !== 'Space' || event.repeat || isTypingTarget(event.target)) return
      event.preventDefault()
      setIsSoundOn(current => !current)
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [])

  // The patch becomes real here, and nowhere else: every other piece of this file deals
  // in state. A cable goes to one half or the other by what its out port carries —
  // `connect()` for a signal, a subscription for an event.
  useEffect(() => {
    const byKind = { signal: {}, event: {} } as Record<
      CableKind,
      Record<string, { source: PortReference, destination: PortReference }>
    >
    connections.forEach(connection => {
      byKind[cableKindAt(connection.source, 'out')][connection.id] = {
        source: connection.source,
        destination: connection.destination
      }
    })
    applyAudioConnections(byKind.signal)
    applyEventConnections(byKind.event)
  }, [connections, portLayouts])

  const resizeModule = useCallback((id: string, size: { height: number }): void => {
    setModuleHeights(current => current[id] === size.height
      ? current
      : { ...current, [id]: size.height })
  }, [])

  // A module's port list is state — a keyboard's voice count rewrites it — so a cable
  // can outlive the port it was plugged into, and has to go with it. **Only a port that
  // was declared and is gone takes its cable**: a module mounting declares its bands first
  // and its control-row jacks a render later, so a port not declared yet is one still on
  // its way, and a loaded patch's cables into control rows were pruned by mistaking one
  // for the other.
  const changeModulePorts = useCallback((id: string, layout: ModulePortLayout): void => {
    const previousLayout = reportedPortLayoutsRef.current[id]
    reportedPortLayoutsRef.current = { ...reportedPortLayoutsRef.current, [id]: layout }
    setPortLayouts(current => ({ ...current, [id]: layout }))
    if (previousLayout === undefined) return
    const goneOutPortIds = outPortIdsOf(previousLayout)
      .filter(portId => outPortDescriptionOf(layout, portId) === undefined)
    const remainingInPortIds = inPortDescriptionsOf(layout).map(inPort => inPort.id)
    const goneInPortIds = inPortDescriptionsOf(previousLayout)
      .map(inPort => inPort.id)
      .filter(portId => !remainingInPortIds.includes(portId))
    if (goneOutPortIds.length === 0 && goneInPortIds.length === 0) return
    setConnections(current => current.filter(connection => {
      if (connection.source.moduleId === id && goneOutPortIds.includes(connection.source.portId)) return false
      if (connection.destination.moduleId === id && goneInPortIds.includes(connection.destination.portId)) return false
      return true
    }))
  }, [])

  /** The whole board as a file: what is on it, where, and how it is wired, plus what
   * each block holds. Remounting every module is deliberate — a block is handed its
   * settings once, at birth — so the keys change and nothing survives the load by
   * accident. */
  function savePatch (): void {
    const patch = readPatch(placedModules, connections)
    const url = URL.createObjectURL(new Blob(
      [JSON.stringify(patch, null, 2)],
      { type: 'application/json' }
    ))
    const link = document.createElement('a')
    link.href = url
    link.download = PATCH_FILE_NAME
    link.click()
    URL.revokeObjectURL(url)
  }

  function loadPatch (file: File): void {
    void file.text().then(text => {
      const patch = parsePatch(text)
      if (patch === null) {
        window.alert(`${file.name} is not a patch this reads.`)
        return
      }
      holdLoadedSettings(patch.settings)
      setPendingConnection(null)
      setPendingPlacement(null)
      setConnections([])
      setModuleHeights({})
      setPortLayouts({})
      reportedPortLayoutsRef.current = {}
      setPlacedModules(withMasterInCorner(patch.modules))
      setLoadGeneration(current => current + 1)
      setConnections(patch.connections.map(connection => ({
        ...connection,
        color: cableColorOrRandom(connection.color)
      })))
    })
  }

  const measureControlPort = useCallback((
    moduleId: string,
    portId: string,
    offset: { x: number, y: number } | null
  ): void => {
    setControlPortOffsets(current => {
      const moduleOffsets = { ...(current[moduleId] ?? {}) }
      if (offset === null) delete moduleOffsets[portId]
      else moduleOffsets[portId] = offset
      return { ...current, [moduleId]: moduleOffsets }
    })
  }, [])

  function artboardPositionOf (event: { clientX: number, clientY: number }): { x: number, y: number } | null {
    const artboard = artboardRef.current
    if (artboard === null) return null
    const bounds = artboard.getBoundingClientRect()
    return { x: event.clientX - bounds.left, y: event.clientY - bounds.top }
  }

  /** A cable is drawn in the colour of what it carries, which either end can say: an
   * out by what it puts out, an in by what it accepts. A cable being pulled from an in
   * has no other end to ask yet. */
  function cableKindAt (portReference: PortReference, direction: PortDirection): CableKind {
    const layout = portLayouts[portReference.moduleId] ?? EMPTY_MODULE_PORT_LAYOUT
    if (direction === 'out') {
      const outPort = outPortDescriptionOf(layout, portReference.portId)
      return outPort === undefined ? 'signal' : cableKindOf(outPort.signalKind)
    }
    const inPort = inPortDescriptionsOf(layout)
      .find(candidate => candidate.id === portReference.portId)
    return inPort === undefined ? 'signal' : cableKindAcceptedBy(inPort.accepts)
  }

  function placedModuleOf (moduleId: string): PlacedModule | undefined {
    return placedModules.find(placedModule => placedModule.id === moduleId)
  }

  function outPortPositionOf (portReference: PortReference): { x: number, y: number } | null {
    const placedModule = placedModuleOf(portReference.moduleId)
    if (placedModule === undefined) return null
    const bands = (portLayouts[portReference.moduleId] ?? EMPTY_MODULE_PORT_LAYOUT).outBands
    const bandIndex = bands.findIndex(outBand => outBand.ports
      .some(outPort => outPort.id === portReference.portId))
    const outBand = bands[bandIndex]
    if (outBand === undefined) return null
    const portIndex = outBand.ports.findIndex(outPort => outPort.id === portReference.portId)
    return moduleOutPortPosition(
      placedModule.x,
      placedModule.y,
      bandIndex,
      portIndex,
      outBand.columnCount
    )
  }

  function portPositionOf (
    portReference: PortReference,
    direction: PortDirection
  ): { x: number, y: number } | null {
    return direction === 'out'
      ? outPortPositionOf(portReference)
      : inPortPositionOf(portReference)
  }

  function inPortPositionOf (portReference: PortReference): { x: number, y: number } | null {
    const placedModule = placedModuleOf(portReference.moduleId)
    if (placedModule === undefined) return null
    // A control-row jack reports where it landed; a band's is counted off the bottom.
    const measured = controlPortOffsets[portReference.moduleId]?.[portReference.portId]
    if (measured !== undefined) {
      return { x: placedModule.x + measured.x, y: placedModule.y + measured.y }
    }
    const height = moduleHeights[portReference.moduleId]
    if (height === undefined) return null
    const inBands = (portLayouts[portReference.moduleId] ?? EMPTY_MODULE_PORT_LAYOUT).inBands
    const bandIndex = inBands.findIndex(inBand => inBand.ports
      .some(inPort => inPort.id === portReference.portId))
    const inBand = inBands[bandIndex]
    if (inBand === undefined) return null
    const portIndex = inBand.ports.findIndex(inPort => inPort.id === portReference.portId)
    return moduleInPortPosition(
      placedModule.x,
      placedModule.y,
      height,
      bandIndex,
      inBands.length,
      portIndex,
      inBand.columnCount
    )
  }

  function masterHeight (): number {
    return moduleHeights[MASTER_MODULE_ID] ?? 0
  }

  function moveModule (id: string, position: { x: number, y: number }): void {
    setPlacedModules(current => current.map(placedModule => placedModule.id === id
      ? { ...placedModule, ...positionClearOfMaster(position, masterHeight()) }
      : placedModule))
  }

  // A cable with nothing at one end is not a cable, so deleting a module takes its
  // patching with it.
  function deleteModule (id: string): void {
    setPlacedModules(current => current.filter(placedModule => placedModule.id !== id))
    setConnections(current => current.filter(connection => connection.source.moduleId !== id
      && connection.destination.moduleId !== id))
  }

  function deleteConnection (id: string): void {
    setConnections(current => current.filter(connection => connection.id !== id))
  }

  function clickPort (moduleId: string, port: ModulePortReference): void {
    const portReference = { moduleId, portId: port.portId }
    if (pendingConnection === null) {
      const position = portPositionOf(portReference, port.direction)
      if (position === null) return
      setPendingPlacement(null)
      setPendingConnection({
        origin: portReference,
        originDirection: port.direction,
        pointerX: position.x,
        pointerY: position.y,
        color: randomCableColor()
      })
      return
    }
    // An out cannot land on an out, nor an in on an in: the port says so before the
    // click, and refuses it if it comes anyway.
    if (pendingConnection.originDirection === port.direction) return
    const ends = connectionEndsOf(portReference, port.direction, pendingConnection.origin)
    if (!canConnect(ends.source, ends.destination, portLayouts, connections, placedModules)) return
    setPendingConnection(null)
    // The cable already there is pulled out, not refused — which is what a hand would do
    // with one plug and one hole. Replugging the one already in place changes nothing,
    // and must not, or the signal would be cut and remade for no reason.
    const replaced = cableInto(connections, ends.destination)
    if (replaced?.source.moduleId === ends.source.moduleId
      && replaced.source.portId === ends.source.portId) return
    setConnections(current => [
      ...current.filter(connection => connection.id !== replaced?.id),
      { id: crypto.randomUUID(), ...ends, color: pendingConnection.color }
    ])
  }

  function isPortDriven (moduleId: string, portId: string): boolean {
    return connections.some(connection => connection.destination.moduleId === moduleId
      && connection.destination.portId === portId)
  }

  function isOutPortCabled (moduleId: string, portId: string): boolean {
    return connections.some(connection => connection.source.moduleId === moduleId
      && connection.source.portId === portId)
  }

  function portAvailabilityOf (moduleId: string, port: ModulePortReference): PortAvailability {
    if (pendingConnection === null) return 'idle'
    if (pendingConnection.originDirection === port.direction) return 'forbidden'
    const ends = connectionEndsOf(
      { moduleId, portId: port.portId },
      port.direction,
      pendingConnection.origin
    )
    return canConnect(ends.source, ends.destination, portLayouts, connections, placedModules)
      ? 'available'
      : 'forbidden'
  }

  // `placedModules` is the stacking order, last in front, and every press on a module
  // moves it to the end — a port's press included.
  function bringModuleToFront (id: string): void {
    setPlacedModules(current => {
      const lastIndex = current.length - 1
      if (current[lastIndex]?.id === id) return current
      const raised = current.find(placedModule => placedModule.id === id)
      if (raised === undefined) return current
      return [...current.filter(placedModule => placedModule.id !== id), raised]
    })
  }

  // Only a press on the artboard itself offers a module — a press that landed on one
  // bubbles up here too, and must not.
  function handleArtboardContextMenu (event: JSX.TargetedMouseEvent<HTMLDivElement>): void {
    if (event.target !== event.currentTarget) return
    event.preventDefault()
    const position = artboardPositionOf(event)
    if (position === null) return
    setPendingConnection(null)
    setPendingPlacement(position)
  }

  function handleArtboardClick (event: JSX.TargetedMouseEvent<HTMLDivElement>): void {
    if (event.target !== event.currentTarget) return
    setPendingConnection(null)
  }

  function handleArtboardPointerMove (event: JSX.TargetedEvent<HTMLDivElement, PointerEvent>): void {
    if (pendingConnection === null) return
    const position = artboardPositionOf(event)
    if (position === null) return
    setPendingConnection({
      ...pendingConnection,
      pointerX: position.x,
      pointerY: position.y
    })
  }

  function handlePlacementChange (event: JSX.TargetedEvent<HTMLSelectElement, Event>): void {
    const kind = event.currentTarget.value
    if (pendingPlacement === null || !isPlaceableSynthModuleKind(kind)) return
    const placed: PlacedModule = {
      id: crypto.randomUUID(),
      kind,
      ...positionClearOfMaster(pendingPlacement, masterHeight())
    }
    setPlacedModules(current => [...current, placed])
    setPendingPlacement(null)
  }

  const pendingCableStart = pendingConnection === null
    ? null
    : portPositionOf(pendingConnection.origin, pendingConnection.originDirection)
  const pendingCableHead = pendingConnection === null || pendingCableStart === null
    ? null
    : pendingConnection.originDirection === 'in'
      ? pulledBackTowards(
        { x: pendingConnection.pointerX, y: pendingConnection.pointerY },
        pendingCableStart,
        CABLE_END_INSET
      )
      : pendingCableStart
  const { width, height } = artboardSize(placedModules, moduleHeights)

  // The colours actually in use, the cable being pulled included, so the defs below hold
  // one marker per colour rather than one per name in the bank.
  const cableColorsOnBoard = [...new Set([
    ...connections.map(connection => connection.color),
    ...(pendingConnection === null ? [] : [pendingConnection.color])
  ])]

  // Rendered in a fixed order and stacked with `z-index`, never by moving nodes: raising
  // a module happens on a press, and a DOM node moved between that press and its release
  // takes the click with it — two clicks for every cable, which is how this was found.
  const modulesInRenderOrder = [...placedModules]
    .sort((firstModule, secondModule) => firstModule.id.localeCompare(secondModule.id))

  // Capture rather than bubble: a jack stops a pointer press from reaching the artboard,
  // so that grabbing one does not drag the module with it — and a board patched entirely
  // by clicking jacks would then never start the audio context.
  return <div
    ref={artboardRef}
    className={c('artboard')}
    style={{ '--PRV-width': `${width}px`, '--PRV-height': `${height}px` }}
    onClick={handleArtboardClick}
    onContextMenu={handleArtboardContextMenu}
    onPointerDownCapture={() => { void startAudio() }}
    onPointerMove={handleArtboardPointerMove}>
    {modulesInRenderOrder.map(placedModule => renderModule(placedModule, loadGeneration, {
      moduleId: placedModule.id,
      stackingIndex: placedModules.indexOf(placedModule) + 1,
      x: placedModule.x,
      y: placedModule.y,
      onMoved: position => moveModule(placedModule.id, position),
      onResized: size => resizeModule(placedModule.id, size),
      onPortsChanged: layout => changeModulePorts(placedModule.id, layout),
      onPortClicked: port => clickPort(placedModule.id, port),
      onControlPortMeasured: (portId, offset) => measureControlPort(placedModule.id, portId, offset),
      onBroughtToFront: () => bringModuleToFront(placedModule.id),
      onDeleted: () => deleteModule(placedModule.id),
      isFixed: placedModule.kind === 'master',
      portAvailabilityOf: port => portAvailabilityOf(placedModule.id, port),
      isPortDriven: portId => isPortDriven(placedModule.id, portId),
      isOutPortCabled: portId => isOutPortCabled(placedModule.id, portId)
    }, { isSoundOn, onSoundSwitched: setIsSoundOn }))}
    <svg className={c('cables')}>
      {/* One marker per colour on the board rather than one per cable, since two cables
          that drew the same colour can cap themselves with one arrowhead. */}
      <defs>
        {cableColorsOnBoard.map(color => <marker
          key={color}
          id={cableArrowheadId(color)}
          className={c('arrowhead')}
          style={{ '--PRV-cable-color': color }}
          viewBox='0 0 8 8'
          refX='7'
          refY='4'
          markerWidth='5'
          markerHeight='5'
          orient='auto-start-reverse'>
          <path d='M 0 0 L 8 4 L 0 8 z' />
        </marker>)}
      </defs>
      {connections.map(connection => {
        const outPort = outPortPositionOf(connection.source)
        const inPort = inPortPositionOf(connection.destination)
        if (outPort === null || inPort === null) return null
        const cableEnd = pulledBackTowards(outPort, inPort, CABLE_END_INSET)
        return <g
          key={connection.id}
          className={c('cable')}
          onClick={() => deleteConnection(connection.id)}>
          <line
            className={c('cable-hit-area')}
            x1={outPort.x}
            y1={outPort.y}
            x2={cableEnd.x}
            y2={cableEnd.y}
          />
          <line
            className={c('cable-line', 'connected')}
            style={{
              '--PRV-cable-color': connection.color,
              markerEnd: `url(#${cableArrowheadId(connection.color)})`
            }}
            x1={outPort.x}
            y1={outPort.y}
            x2={cableEnd.x}
            y2={cableEnd.y}
          />
        </g>
      })}
      {pendingConnection !== null && pendingCableHead !== null && <line
        className={c('cable-line')}
        style={{
          '--PRV-cable-color': pendingConnection.color,
          // A cable pulled from an in port runs backwards, so its head belongs at the
          // other end.
          [pendingConnection.originDirection === 'in' ? 'markerStart' : 'markerEnd']:
            `url(#${cableArrowheadId(pendingConnection.color)})`
        }}
        x1={pendingCableHead.x}
        y1={pendingCableHead.y}
        x2={pendingConnection.pointerX}
        y2={pendingConnection.pointerY}
      />}
    </svg>
    <div className={c('toolbar')}>
      <button
        className={c('toolbar-button')}
        type='button'
        onClick={savePatch}>
        save
      </button>
      <button
        className={c('toolbar-button')}
        type='button'
        onClick={() => patchFileRef.current?.click()}>
        load
      </button>
      <input
        ref={patchFileRef}
        className={c('patch-file')}
        type='file'
        accept='application/json,.json'
        onChange={e => {
          const file = e.currentTarget.files?.[0]
          e.currentTarget.value = ''
          if (file !== undefined) loadPatch(file)
        }}
      />
    </div>
    {pendingPlacement !== null && <select
      className={c('placer')}
      style={{ '--PRV-x': `${pendingPlacement.x}px`, '--PRV-y': `${pendingPlacement.y}px` }}
      autofocus
      onChange={handlePlacementChange}
      onBlur={() => setPendingPlacement(null)}>
      <option value=''>add a module</option>
      {PLACEABLE_SYNTH_MODULE_KINDS.map(kind => <option
        key={kind}
        value={kind}>
        {SYNTH_MODULE_TITLES[kind]}
      </option>)}
    </select>}
  </div>
}
