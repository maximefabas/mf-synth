import { type JSX } from 'preact'
import { useCallback, useEffect, useRef, useState } from 'preact/hooks'
import { clss } from '@design-edito/tools/agnostic/css/clss/index.js'
import { applyAudioConnections, setAudioOutputMuted, startAudio } from '../audio/index.js'
import { MAIN_INPUT_PORT_ID } from '../audio/strip.js'
import { isTypingTarget } from '../computer-keyboard/index.js'
import { cableColorOrRandom, randomCableColor } from '../cable-color/index.js'
import { applyEventConnections } from '../events/index.js'
import {
  holdLoadedSettings,
  parsePatch,
  PATCH_FILE_NAME,
  readPatch
} from '../patch/index.js'
import { ChannelModule } from '../components/ChannelModule/index.js'
import { ClipperModule } from '../components/ClipperModule/index.js'
import {
  EnvelopeModule,
  GATE_PORT_ID as ENVELOPE_GATE_PORT_ID
} from '../components/EnvelopeModule/index.js'
import {
  KeyboardModule,
  voiceGatePortId,
  voicePitchPortId
} from '../components/KeyboardModule/index.js'
import { MasterModule } from '../components/MasterModule/index.js'
import { MathModule } from '../components/MathModule/index.js'
import { MergerModule } from '../components/MergerModule/index.js'
import { PolyVcoModule } from '../components/PolyVcoModule/index.js'
import { ScopeModule } from '../components/ScopeModule/index.js'
import { SplitterModule } from '../components/SplitterModule/index.js'
import {
  type ModuleFrameProps,
  moduleInPortPosition,
  moduleOutPortPosition,
  type ModulePortReference,
  MODULE_WIDTH,
  PORT_JACK_SIZE,
  type PortAvailability,
  type PortDirection
} from '../components/SynthModule/index.js'
import {
  GAIN_PORT_ID as VCA_GAIN_PORT_ID,
  INPUT_PORT_ID as VCA_INPUT_PORT_ID,
  VcaModule
} from '../components/VcaModule/index.js'
import {
  FREQUENCY_PORT_ID as VCO_FREQUENCY_PORT_ID,
  VcoModule
} from '../components/VcoModule/index.js'
import {
  type CableKind,
  cableKindAcceptedBy,
  cableKindOf,
  EMPTY_MODULE_PORT_LAYOUT,
  isPlaceableSynthModuleKind,
  type ModulePortLayout,
  type OutPortDescription,
  OUTPUT_PORT_ID,
  PLACEABLE_SYNTH_MODULE_KINDS,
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

type PortReference = {
  moduleId: string
  portId: string
}

type Connection = {
  id: string
  source: PortReference
  destination: PortReference
  /** Drawn once, when the cable is made, and carried in the patch file from then on —
   * so a board looks the same the next time it is opened. */
  color: string
}

/** A cable is pulled from whichever end is clicked first, so what is held is an origin
 * and the direction it leaves by — only on landing does it sort itself into a source
 * and a destination. Its colour is drawn at the start of the pull rather than on
 * landing, so the wire in hand is already the wire that will settle. */
type PendingConnection = {
  origin: PortReference
  originDirection: PortDirection
  pointerX: number
  pointerY: number
  color: string
}

/** The empty band the artboard keeps around what it holds: nothing is dragged closer
 * than this to the top or left edge, and the artboard grows to keep this much past the
 * module furthest right and furthest down. */
const ARTBOARD_MARGIN = 40

const MASTER_MODULE_ID = 'master'

/** **A marker cannot inherit the stroke of the line it caps**, so one is declared per
 * colour on the board and the line points at the one matching its own. The names are
 * CSS's own and so are already safe in an id. */
function cableArrowheadId (color: string): string {
  return `cable-arrowhead-${color}`
}

/** A cable stops at the rim of the jack it reaches rather than at its centre, so the
 * arrowhead points at the hole instead of sitting inside it. Half a jack's width. */
const CABLE_END_INSET = PORT_JACK_SIZE / 2

function pulledBackTowards (
  from: { x: number, y: number },
  to: { x: number, y: number },
  inset: number
): { x: number, y: number } {
  const deltaX = to.x - from.x
  const deltaY = to.y - from.y
  const length = Math.hypot(deltaX, deltaY)
  if (length <= inset) return to
  const ratio = (length - inset) / length
  return { x: from.x + (deltaX * ratio), y: from.y + (deltaY * ratio) }
}

/** The columns the board opens in, and the empty band between two of them. */
const INITIAL_COLUMN_COUNT = 3
const INITIAL_COLUMN_GAP = ARTBOARD_MARGIN

/** **The board opens as a monophonic synthesizer**, which is the smallest patch that
 * plays a note and the one every other starts from: a keyboard of one voice tunes an
 * oscillator and opens an envelope, the envelope opens the amplifier the oscillator runs
 * through, and the amplifier reaches the master. Every other kind is added by hand, and
 * the order here is the order the signal travels. */
const INITIAL_MODULE_KINDS: SynthModuleKind[] = ['keyboard', 'vco', 'envelope', 'vca', 'master']

function initialModuleId (kind: SynthModuleKind): string {
  return kind === 'master' ? MASTER_MODULE_ID : `initial-${kind}`
}

const INITIAL_MODULES: PlacedModule[] = INITIAL_MODULE_KINDS.map((kind, index) => ({
  id: initialModuleId(kind),
  kind,
  x: ARTBOARD_MARGIN + ((index % INITIAL_COLUMN_COUNT) * (MODULE_WIDTH + INITIAL_COLUMN_GAP)),
  y: ARTBOARD_MARGIN
}))

/** The chain, as five cables. The first voice is the only one a keyboard opens with, so
 * `pitch` and `gate` both come off it — a second voice is a second chain, which is
 * roadmap row 4's business and not the opening board's. */
const INITIAL_CONNECTIONS: Connection[] = [
  {
    source: { moduleId: initialModuleId('keyboard'), portId: voicePitchPortId(0) },
    destination: { moduleId: initialModuleId('vco'), portId: VCO_FREQUENCY_PORT_ID }
  },
  {
    source: { moduleId: initialModuleId('keyboard'), portId: voiceGatePortId(0) },
    destination: { moduleId: initialModuleId('envelope'), portId: ENVELOPE_GATE_PORT_ID }
  },
  {
    source: { moduleId: initialModuleId('vco'), portId: OUTPUT_PORT_ID },
    destination: { moduleId: initialModuleId('vca'), portId: VCA_INPUT_PORT_ID }
  },
  {
    source: { moduleId: initialModuleId('envelope'), portId: OUTPUT_PORT_ID },
    destination: { moduleId: initialModuleId('vca'), portId: VCA_GAIN_PORT_ID }
  },
  {
    source: { moduleId: initialModuleId('vca'), portId: OUTPUT_PORT_ID },
    destination: { moduleId: initialModuleId('master'), portId: MAIN_INPUT_PORT_ID }
  }
].map(ends => ({ id: crypto.randomUUID(), ...ends, color: randomCableColor() }))

/** The same modules, each one dropped into whichever column is currently the shortest —
 * which is what keeps three columns of wildly unequal blocks about as tall as each other.
 * A height is measured rather than declared, so this can only run once the browser has
 * answered, and it runs exactly once: a module's place is the user's from then on. */
function columnStackedModules (
  placedModules: PlacedModule[],
  moduleHeights: Record<string, number>
): PlacedModule[] {
  const columnBottoms = new Array<number>(INITIAL_COLUMN_COUNT).fill(ARTBOARD_MARGIN)
  return placedModules.map(placedModule => {
    const shortestColumn = columnBottoms.indexOf(Math.min(...columnBottoms))
    const y = columnBottoms[shortestColumn] ?? ARTBOARD_MARGIN
    columnBottoms[shortestColumn] = y + (moduleHeights[placedModule.id] ?? 0) + ARTBOARD_MARGIN
    return {
      ...placedModule,
      x: ARTBOARD_MARGIN + (shortestColumn * (MODULE_WIDTH + INITIAL_COLUMN_GAP)),
      y
    }
  })
}

/** Big enough to hold every module plus the margin. The viewport is the floor, and the
 * stylesheet sets it — `min-width` and `min-height` beat these two whenever they are
 * the smaller of the pair. */
function artboardSize (
  placedModules: PlacedModule[],
  moduleHeights: Record<string, number>
): { width: number, height: number } {
  const rightEdges = placedModules.map(placedModule => placedModule.x + MODULE_WIDTH)
  const bottomEdges = placedModules.map(placedModule => placedModule.y + (moduleHeights[placedModule.id] ?? 0))
  return {
    width: Math.max(0, ...rightEdges) + ARTBOARD_MARGIN,
    height: Math.max(0, ...bottomEdges) + ARTBOARD_MARGIN
  }
}

function outPortDescriptionOf (layout: ModulePortLayout, portId: string): OutPortDescription | undefined {
  return layout.outBands
    .flatMap(outBand => outBand.ports)
    .find(outPort => outPort.id === portId)
}

/** The kinds that hold a signal back long enough for Web Audio to run a cycle through
 * them — a render quantum, 128 samples, is the engine's own threshold. **None exists
 * yet**, so the clause below refuses every audio loop until a delay module lands here. */
const DELAYING_SYNTH_MODULE_KINDS: SynthModuleKind[] = []

/** The modules an audio cable reaches from this one directly. Only audio counts: an
 * event is not a stream at all, so it cannot starve the engine the way an undelayed
 * audio loop does. */
function audioDestinationsOf (
  moduleId: string,
  connections: Connection[],
  portLayouts: Record<string, ModulePortLayout>
): string[] {
  return connections
    .filter(connection => connection.source.moduleId === moduleId)
    .filter(connection => {
      const layout = portLayouts[connection.source.moduleId] ?? EMPTY_MODULE_PORT_LAYOUT
      return outPortDescriptionOf(layout, connection.source.portId)?.signalKind === 'signal'
    })
    .map(connection => connection.destination.moduleId)
}

/** The audio path from one module to another, module by module, or null when there is
 * none. The path itself is what the caller needs: whether a loop is allowed depends on
 * what sits along it. */
function audioPathBetween (
  fromModuleId: string,
  toModuleId: string,
  connections: Connection[],
  portLayouts: Record<string, ModulePortLayout>
): string[] | null {
  const visited = new Set<string>()
  function walk (moduleId: string, travelled: string[]): string[] | null {
    if (moduleId === toModuleId) return [...travelled, moduleId]
    if (visited.has(moduleId)) return null
    visited.add(moduleId)
    for (const nextModuleId of audioDestinationsOf(moduleId, connections, portLayouts)) {
      const found = walk(nextModuleId, [...travelled, moduleId])
      if (found !== null) return found
    }
    return null
  }
  return walk(fromModuleId, [])
}

/** Three refusals: a module cannot feed itself, an in port cannot accept what the out
 * carries, and an audio cable cannot close a loop. **An in port still holds one cable at
 * a time** — no jack anywhere takes two plugs, and summing is what a `Merger` is for —
 * but a second cable arriving replaces the first rather than being refused, which is
 * what unplugging and replugging would do and saves the cutting. An out feeds as many
 * destinations as it likes, which is the one place a patchboard is still looser than a
 * rack.
 *
 * **The loop is refused because Web Audio mutes it**, silently and whole, unless
 * something on it delays by a render quantum. A patch that stops making a sound with no
 * cable looking wrong is worse than a cable that will not land. */
function canConnect (
  sourcePort: PortReference,
  destinationPort: PortReference,
  portLayouts: Record<string, ModulePortLayout>,
  connections: Connection[],
  placedModules: PlacedModule[]
): boolean {
  if (sourcePort.moduleId === destinationPort.moduleId) return false
  const sourceLayout = portLayouts[sourcePort.moduleId] ?? EMPTY_MODULE_PORT_LAYOUT
  const destinationLayout = portLayouts[destinationPort.moduleId] ?? EMPTY_MODULE_PORT_LAYOUT
  const outPort = outPortDescriptionOf(sourceLayout, sourcePort.portId)
  const inPort = [...destinationLayout.inPorts, ...destinationLayout.controlPorts]
    .find(candidate => candidate.id === destinationPort.portId)
  if (outPort === undefined || inPort === undefined) return false
  if (!inPort.accepts.includes(outPort.signalKind)) return false
  if (outPort.signalKind !== 'signal') return true
  const loopingPath = audioPathBetween(
    destinationPort.moduleId,
    sourcePort.moduleId,
    connections,
    portLayouts
  )
  if (loopingPath === null) return true
  return loopingPath.some(moduleId => {
    const kind = placedModules.find(placedModule => placedModule.id === moduleId)?.kind
    return kind !== undefined && DELAYING_SYNTH_MODULE_KINDS.includes(kind)
  })
}

function cableInto (
  connections: Connection[],
  destinationPort: PortReference
): Connection | undefined {
  return connections.find(connection => connection.destination.moduleId === destinationPort.moduleId
    && connection.destination.portId === destinationPort.portId)
}

function renderModule (
  placedModule: PlacedModule,
  loadGeneration: number,
  frameProps: ModuleFrameProps
): JSX.Element {
  const { kind } = placedModule
  const id = `${placedModule.id}-${loadGeneration}`
  if (kind === 'master') return <MasterModule key={id} {...frameProps} />
  if (kind === 'keyboard') return <KeyboardModule key={id} {...frameProps} />
  if (kind === 'vco') return <VcoModule key={id} {...frameProps} />
  if (kind === 'poly-vco') return <PolyVcoModule key={id} {...frameProps} />
  if (kind === 'merger') return <MergerModule key={id} {...frameProps} />
  if (kind === 'splitter') return <SplitterModule key={id} {...frameProps} />
  if (kind === 'vca') return <VcaModule key={id} {...frameProps} />
  if (kind === 'clipper') return <ClipperModule key={id} {...frameProps} />
  if (kind === 'envelope') return <EnvelopeModule key={id} {...frameProps} />
  if (kind === 'math') return <MathModule key={id} {...frameProps} />
  if (kind === 'scope') return <ScopeModule key={id} {...frameProps} />
  return <ChannelModule key={id} {...frameProps} />
}

export function App (): JSX.Element {
  const [placedModules, setPlacedModules] = useState<PlacedModule[]>(INITIAL_MODULES)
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
  const hasStackedColumnsRef = useRef(false)

  // The opening layout, settled the first time every module on the board has answered
  // with a height. A patch of its own carries positions, so loading one closes this for
  // good rather than re-stacking what the file placed.
  useEffect(() => {
    if (hasStackedColumnsRef.current) return
    if (placedModules.some(placedModule => moduleHeights[placedModule.id] === undefined)) return
    hasStackedColumnsRef.current = true
    setPlacedModules(current => columnStackedModules(current, moduleHeights))
  }, [placedModules, moduleHeights])

  useEffect(() => { setAudioOutputMuted(!isSoundOn) }, [isSoundOn])

  // Space reaches the board the way a note key does, guard included: a space typed into a
  // field is a space. The default is taken off it because the page scrolls on one, because
  // a space on the focused sound button would activate it a second time, and because a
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
  // can outlive the port it was plugged into, and has to go with it.
  const changeModulePorts = useCallback((id: string, layout: ModulePortLayout): void => {
    setPortLayouts(current => ({ ...current, [id]: layout }))
    setConnections(current => current.filter(connection => {
      if (connection.source.moduleId === id
        && outPortDescriptionOf(layout, connection.source.portId) === undefined) return false
      if (connection.destination.moduleId === id
        && ![...layout.inPorts, ...layout.controlPorts]
          .some(inPort => inPort.id === connection.destination.portId)) return false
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
      hasStackedColumnsRef.current = true
      setPendingConnection(null)
      setPendingPlacement(null)
      setConnections([])
      setModuleHeights({})
      setPortLayouts({})
      setPlacedModules(patch.modules)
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
    const inPort = [...layout.inPorts, ...layout.controlPorts]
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
    const inPorts = (portLayouts[portReference.moduleId] ?? EMPTY_MODULE_PORT_LAYOUT).inPorts
    const portIndex = inPorts.findIndex(inPort => inPort.id === portReference.portId)
    if (portIndex === -1) return null
    return moduleInPortPosition(placedModule.x, placedModule.y, height, portIndex, inPorts.length)
  }

  function moveModule (id: string, position: { x: number, y: number }): void {
    setPlacedModules(current => current.map(placedModule => placedModule.id === id
      ? {
          ...placedModule,
          x: Math.max(ARTBOARD_MARGIN, position.x),
          y: Math.max(ARTBOARD_MARGIN, position.y)
        }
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

  function connectionEndsOf (
    portReference: PortReference,
    direction: PortDirection,
    origin: PortReference
  ): { source: PortReference, destination: PortReference } {
    return direction === 'in'
      ? { source: origin, destination: portReference }
      : { source: portReference, destination: origin }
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
      x: Math.max(ARTBOARD_MARGIN, pendingPlacement.x),
      y: Math.max(ARTBOARD_MARGIN, pendingPlacement.y)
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
    }))}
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
      <button
        className={c('toolbar-button', isSoundOn ? [] : ['off'])}
        type='button'
        aria-pressed={isSoundOn}
        onClick={() => setIsSoundOn(current => !current)}>
        sound {isSoundOn ? 'on' : 'off'}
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
