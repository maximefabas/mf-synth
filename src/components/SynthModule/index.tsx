import { type ComponentChildren, createContext, type JSX, type RefObject } from 'preact'
import { useContext, useEffect, useRef, useState } from 'preact/hooks'
import { clss } from '@design-edito/tools/agnostic/css/clss/index.js'
import { type ModulePortLayout, type SignalKind } from '../../synth/index.js'
import './styles.css'

const c = clss('synth-module')

const MODULE_BORDER_WIDTH = 1
const MODULE_ROW_PADDING = 8
export const PORT_JACK_SIZE = 12
const PORT_JACK_BORDER_WIDTH = 2

export const MODULE_WIDTH = 380

/** **A module is a stack of rows of one height, and this is that height.** The header,
 * every out band, every control row and every in band stand in it, so nothing inside a
 * module can change its own height — which is what keeps the module below it, and the
 * cables drawn to both, where they were. Anything taller than a row takes whole rows. */
export const MODULE_ROW_HEIGHT = 30

const ROW_CONTENT_WIDTH = MODULE_WIDTH - (2 * MODULE_BORDER_WIDTH) - (2 * MODULE_ROW_PADDING)

/** A band divides its width into equal columns, one per port, so a jack's place is
 * computed from the column it heads rather than measured off the text beside it. */
function portColumnCenterOffsetX (portIndex: number, columnCount: number): number {
  return MODULE_BORDER_WIDTH
    + MODULE_ROW_PADDING
    + (portIndex * (ROW_CONTENT_WIDTH / columnCount))
    + (PORT_JACK_SIZE / 2)
}

/** Where a cable leaves a module, in the artboard' own coordinates. The out bands are
 * stacked against the header, which is always the first band, so this needs no
 * measurement. */
export function moduleOutPortPosition (
  x: number,
  y: number,
  bandIndex: number,
  portIndex: number,
  columnCount: number
): { x: number, y: number } {
  return {
    x: x + portColumnCenterOffsetX(portIndex, columnCount),
    y: y + MODULE_BORDER_WIDTH + ((bandIndex + 1) * MODULE_ROW_HEIGHT) + (MODULE_ROW_HEIGHT / 2)
  }
}

/** Where a cable reaches one of a module's inputs. The in bands are stacked against the
 * bottom edge, so the module's measured height is what places them. */
export function moduleInPortPosition (
  x: number,
  y: number,
  height: number,
  bandIndex: number,
  bandCount: number,
  portIndex: number,
  columnCount: number
): { x: number, y: number } {
  const bandsBelow = bandCount - bandIndex
  return {
    x: x + portColumnCenterOffsetX(portIndex, columnCount),
    y: y + height - MODULE_BORDER_WIDTH - (bandsBelow * MODULE_ROW_HEIGHT) + (MODULE_ROW_HEIGHT / 2)
  }
}

export type PortAvailability = 'idle' | 'available' | 'forbidden'

export type ModuleOutPort = {
  id: string
  name: string
  signalKind: SignalKind
}

export type ModuleOutBand = {
  ports: ModuleOutPort[]
  /** What the band's port is carrying, filling the width the port leaves. Only a band of
   * one port holds one, since its jack is then the first column's whatever the width. */
  reading?: ComponentChildren
}

export type ModuleInPort = {
  id: string
  name: string
  accepts: SignalKind[]
  /** A parameter input carries the control that sets its base value. An audio input
   * carries none, there being nothing to set on it — unless the jack is one of several
   * of a kind and the block scales each on its way in, as a merger's levels do. */
  control?: ComponentChildren
  /** What the port is receiving, read on its own band and pushed to the right edge —
   * never greyed under a cable, since reading the cable is what it is for. */
  reading?: ComponentChildren
  /** Given, the port's name answers for the control rather than for the connection:
   * pressing it swaps the field for a slider and back. */
  onNameClicked?: () => void
}

/** One in band: a port on its own, with its control or reading beside it, or several
 * ports sharing the band in equal columns as an out band's do — a voice's gain and input,
 * say. A shared band has no room for a control or a reading. */
export type ModuleInBand = ModuleInPort | ModuleInPort[]

function inBandPorts (inBand: ModuleInBand): ModuleInPort[] {
  return Array.isArray(inBand) ? inBand : [inBand]
}

export type ModuleFrameProps = {
  /** What a module registers its Tone nodes under, so the artboard's cables can find
   * them. The frame itself has no use for it. */
  moduleId: string
  x: number
  y: number
  onMoved: (position: { x: number, y: number }) => void
  onResized: (size: { height: number }) => void
  onPortsChanged: (layout: ModulePortLayout) => void
  onPortClicked: (port: ModulePortReference) => void
  /** Where a control row's jack sits inside the module, measured rather than counted:
   * a row's place depends on the height of everything above it, which only the browser
   * knows. The module's own height is already measured for the same reason. */
  onControlPortMeasured: (portId: string, offset: { x: number, y: number } | null) => void
  onBroughtToFront: () => void
  /** Where the module sits in the stack, one upward. Stacking is painted rather than
   * ordered, so raising a module never moves its node out from under the pointer. */
  stackingIndex: number
  onDeleted: () => void
  /** The master is part of the rack rather than of the patch: it is neither dragged nor
   * deleted, and carries no handle and no button saying otherwise. */
  isFixed: boolean
  portAvailabilityOf: (port: ModulePortReference) => PortAvailability
  /** True once a cable reaches the port, which is what takes the parameter out of the
   * control's hands and puts it in the cable's. */
  isPortDriven: (portId: string) => boolean
  /** The mirror, for a module whose out ports grow with use rather than its ins. */
  isOutPortCabled: (portId: string) => boolean
}

export type PortDirection = 'in' | 'out'

export type ModulePortReference = {
  portId: string
  direction: PortDirection
}

/** Pointing the way the signal travels across the module's edge: into it for an input,
 * away from it for an output. */
const PORT_ARROWS: Record<PortDirection, string> = {
  in: '→',
  out: '←'
}

type PortProps = {
  name: string
  direction: PortDirection
  availability: PortAvailability
  onClicked: () => void
  onNameClicked?: () => void
}

/** **A jack's ring is black, whatever it takes.** It wore the colour of its kind until
 * 2026-12-09, when a cable stopped having one — every cable draws its own at random now
 * — so a ring matching one would have been matching nothing. What a hole accepts is its
 * name's business, and `portAvailabilityOf` says so the moment a cable is in hand.
 *
 * Both the header and every band are drag handles, so a port has to swallow the press
 * that would otherwise start a drag — clicking a port is how a connection gets made. */
function Port ({
  name,
  direction,
  availability,
  onClicked,
  onNameClicked
}: PortProps): JSX.Element {
  return <div
    className={c('port', availability)}
    onPointerDown={e => e.stopPropagation()}
    onClick={availability === 'forbidden' ? undefined : onClicked}>
    <span className={c('port-jack')} />
    <span className={c('port-arrow')}>{PORT_ARROWS[direction]}</span>
    {onNameClicked === undefined && <span className={c('port-name')}>{name}</span>}
    {onNameClicked !== undefined && <button
      className={c('port-name', 'toggle')}
      type='button'
      onClick={e => {
        e.stopPropagation()
        onNameClicked()
      }}>
      {name}
    </button>}
  </div>
}

type ModuleRowProps = {
  /** How many rows the content stands in. An oscilloscope, a meter strip or a block of
   * help text is taller than one row, and what it takes is whole rows — never a height
   * of its own, which is the one thing a module's layout does not allow. */
  rowSpan?: number
  /** A row holding one field, so that pressing its name focuses it. */
  labelsItsField?: boolean
  children: ComponentChildren
}

/** One row of a module's control area, standing in the same height as the header, the
 * out bands and the in bands around it. Every module is a stack of these and nothing
 * else. */
export function ModuleRow ({
  rowSpan = 1,
  labelsItsField = false,
  children
}: ModuleRowProps): JSX.Element {
  const RowTag = labelsItsField ? 'label' : 'div'
  return <RowTag
    className={c('row')}
    style={{ '--PRV-row-span': rowSpan }}>
    {children}
  </RowTag>
}

/** A line between two groups of rows. It adds its border's width to the module, which
 * every jack below it is measured past rather than counted. */
export function ModuleDivider (): JSX.Element {
  return <div className={c('divider')} />
}

/** What a row is called, in the column every module's names share. Given a handler it
 * becomes the switch that swaps the field beside it for a slider and back, which is the
 * same thing an in band's port name does. */
export function ModuleRowName ({
  children,
  onClicked
}: {
  children: ComponentChildren
  onClicked?: () => void
}): JSX.Element {
  if (onClicked === undefined) return <span className={c('row-name')}>{children}</span>
  return <button
    className={c('row-name', 'toggle')}
    type='button'
    onClick={onClicked}>
    {children}
  </button>
}

/** The figure a row reads, in the column after its name. Pushed to the right edge, so
 * the readings of two rows line up on their last digit rather than on their first. */
export function ModuleRowValue ({
  isRefused = false,
  children
}: {
  /** The block cannot answer for the number, so the reading is shown in `--error-color`
   * — the same red an unparseable formula takes in the field above it. */
  isRefused?: boolean
  children: ComponentChildren
}): JSX.Element {
  return <span className={c('row-value', { refused: isRefused })}>{children}</span>
}

type ModuleFrameContextValue = {
  rootRef: RefObject<HTMLDivElement>
  registerControlPort: (inPort: ModuleInPort) => void
  unregisterControlPort: (portId: string) => void
  onControlPortMeasured: (portId: string, offset: { x: number, y: number } | null) => void
  onPortClicked: (port: ModulePortReference) => void
  portAvailabilityOf: (port: ModulePortReference) => PortAvailability
}

const ModuleFrameContext = createContext<ModuleFrameContextValue | null>(null)

/** A jack at the head of a control row, for a parameter no cable could otherwise reach.
 * It declares itself to the frame rather than being listed twice, and reports where it
 * landed so the artboard can draw to it. */
export function ControlPort ({
  portId,
  accepts
}: {
  portId: string
  accepts: SignalKind[]
}): JSX.Element | null {
  const context = useContext(ModuleFrameContext)
  const jackRef = useRef<HTMLSpanElement>(null)
  const reportedOffsetRef = useRef<{ x: number, y: number } | null>(null)

  const acceptsKey = accepts.join(' ')
  useEffect(() => {
    if (context === null) return
    context.registerControlPort({ id: portId, name: portId, accepts: acceptsKey.split(' ') as SignalKind[] })
    return () => {
      context.unregisterControlPort(portId)
      context.onControlPortMeasured(portId, null)
    }
  }, [portId, acceptsKey])

  // Measured on every render and reported only when it has moved, so a module that
  // renders often does not fill the artboard with the same number twice.
  useEffect(() => {
    const jack = jackRef.current
    const root = context?.rootRef.current
    if (jack === null || root === undefined || root === null) return
    const jackBounds = jack.getBoundingClientRect()
    const rootBounds = root.getBoundingClientRect()
    const offset = {
      x: (jackBounds.left - rootBounds.left) + (jackBounds.width / 2),
      y: (jackBounds.top - rootBounds.top) + (jackBounds.height / 2)
    }
    const reported = reportedOffsetRef.current
    if (reported !== null && reported.x === offset.x && reported.y === offset.y) return
    reportedOffsetRef.current = offset
    context?.onControlPortMeasured(portId, offset)
  })

  if (context === null) return null
  const availability = context.portAvailabilityOf({ portId, direction: 'in' })
  return <div
    className={c('port', [availability, 'control'])}
    onPointerDown={e => e.stopPropagation()}
    onClick={availability === 'forbidden'
      ? undefined
      : () => context.onPortClicked({ portId, direction: 'in' })}>
    <span ref={jackRef} className={c('port-jack')} />
    <span className={c('port-arrow')}>{PORT_ARROWS.in}</span>
  </div>
}

type Props = ModuleFrameProps & {
  title: string
  /** Ahead of the title in the header, taking whatever width the title leaves. */
  headerContent?: ComponentChildren
  outBands: ModuleOutBand[]
  inPorts: ModuleInBand[]
  children?: ComponentChildren
}

export function SynthModule ({
  title,
  headerContent,
  outBands,
  inPorts,
  moduleId: unusedModuleId,
  x,
  y,
  onMoved,
  onResized,
  onPortsChanged,
  onPortClicked,
  onControlPortMeasured,
  onBroughtToFront,
  stackingIndex,
  onDeleted,
  isFixed,
  portAvailabilityOf,
  isPortDriven,
  isOutPortCabled: unusedIsOutPortCabled,
  children
}: Props): JSX.Element {
  const [isDragging, setIsDragging] = useState(false)
  const [controlPorts, setControlPorts] = useState<ModuleInPort[]>([])
  const dragOrigin = useRef<{ pointerX: number, pointerY: number, x: number, y: number } | null>(null)
  const rootRef = useRef<HTMLDivElement>(null)

  // Read through a ref so the observers below outlive the callbacks' identities, which
  // the artboard rebuilds on every render.
  const onResizedRef = useRef(onResized)
  onResizedRef.current = onResized
  const onPortsChangedRef = useRef(onPortsChanged)
  onPortsChangedRef.current = onPortsChanged

  // Height is whatever the contents come to, so the artboard can only learn it by
  // measuring — and it needs it to know where the in bands sit.
  useEffect(() => {
    const root = rootRef.current
    if (root === null) return
    const observer = new ResizeObserver(() => onResizedRef.current({ height: root.offsetHeight }))
    observer.observe(root)
    return () => observer.disconnect()
  }, [])

  const portLayout: ModulePortLayout = {
    outBands: outBands.map(outBand => ({
      ports: outBand.ports.map(outPort => ({ id: outPort.id, signalKind: outPort.signalKind })),
      columnCount: outBand.ports.length
    })),
    inBands: inPorts.map(inBand => ({
      ports: inBandPorts(inBand).map(inPort => ({ id: inPort.id, accepts: inPort.accepts })),
      columnCount: inBandPorts(inBand).length
    })),
    controlPorts: controlPorts.map(inPort => ({ id: inPort.id, accepts: inPort.accepts }))
  }
  const portLayoutRef = useRef(portLayout)
  portLayoutRef.current = portLayout

  // A port list is state, not a constant — a keyboard's voice count rewrites it — so
  // the artboard is told when it changes, and the serialisation is what says it did.
  const portLayoutKey = JSON.stringify(portLayout)
  useEffect(() => { onPortsChangedRef.current(portLayoutRef.current) }, [portLayoutKey])

  function handleBandPointerDown (event: JSX.TargetedEvent<HTMLDivElement, PointerEvent>): void {
    event.preventDefault()
    event.currentTarget.setPointerCapture(event.pointerId)
    dragOrigin.current = { pointerX: event.clientX, pointerY: event.clientY, x, y }
    setIsDragging(true)
  }

  function handleBandPointerMove (event: JSX.TargetedEvent<HTMLDivElement, PointerEvent>): void {
    const origin = dragOrigin.current
    if (origin === null) return
    onMoved({
      x: origin.x + (event.clientX - origin.pointerX),
      y: origin.y + (event.clientY - origin.pointerY)
    })
  }

  function handleBandPointerUp (event: JSX.TargetedEvent<HTMLDivElement, PointerEvent>): void {
    if (dragOrigin.current === null) return
    event.currentTarget.releasePointerCapture(event.pointerId)
    dragOrigin.current = null
    setIsDragging(false)
  }

  const bandHandlers = isFixed
    ? {}
    : {
        onPointerDown: handleBandPointerDown,
        onPointerMove: handleBandPointerMove,
        onPointerUp: handleBandPointerUp,
        onPointerCancel: handleBandPointerUp
      }

  return <div
    ref={rootRef}
    className={c(null, { dragging: isDragging, fixed: isFixed })}
    onPointerDownCapture={onBroughtToFront}
    style={{
      '--PRV-stacking-index': stackingIndex,
      '--PRV-x': `${x}px`,
      '--PRV-y': `${y}px`,
      '--PRV-width': `${MODULE_WIDTH}px`,
      '--PRV-border-width': `${MODULE_BORDER_WIDTH}px`,
      '--PRV-row-height': `${MODULE_ROW_HEIGHT}px`,
      '--PRV-row-padding': `${MODULE_ROW_PADDING}px`,
      '--PRV-jack-size': `${PORT_JACK_SIZE}px`,
      '--PRV-jack-border-width': `${PORT_JACK_BORDER_WIDTH}px`
    }}>
    <div className={c('band', 'header')} {...bandHandlers}>
      {headerContent !== undefined && <div
        className={c('header-content')}
        onPointerDown={e => e.stopPropagation()}>
        {headerContent}
      </div>}
      <div className={c('name')}>
        <h2 className={c('title')}>{title}</h2>
        {!isFixed && <button
          className={c('delete')}
          type='button'
          aria-label={`Delete ${title}`}
          onPointerDown={e => e.stopPropagation()}
          onClick={onDeleted}>
          x
        </button>}
      </div>
    </div>
    {outBands.map(outBand => <div
      key={outBand.ports.map(outPort => outPort.id).join(' ')}
      className={c('band', outBand.reading === undefined ? ['output'] : ['output', 'read'])}
      style={{ '--PRV-band-column-count': outBand.ports.length }}
      {...bandHandlers}>
      {outBand.ports.map(outPort => <Port
        key={outPort.id}
        name={outPort.name}
        direction='out'
        availability={portAvailabilityOf({ portId: outPort.id, direction: 'out' })}
        onClicked={() => onPortClicked({ portId: outPort.id, direction: 'out' })}
      />)}
      {outBand.reading !== undefined && <div
        className={c('out-reading')}
        onPointerDown={e => e.stopPropagation()}>
        {outBand.reading}
      </div>}
    </div>)}
    <ModuleFrameContext.Provider value={{
      rootRef,
      registerControlPort: declared => setControlPorts(current => current
        .some(candidate => candidate.id === declared.id)
        ? current
        : [...current, declared]),
      unregisterControlPort: portId => setControlPorts(current => current
        .filter(candidate => candidate.id !== portId)),
      onControlPortMeasured,
      onPortClicked,
      portAvailabilityOf
    }}>
      <div className={c('controls')}>{children}</div>
    </ModuleFrameContext.Provider>
    {inPorts.map(inBand => Array.isArray(inBand)
      ? <div
        key={inBand.map(inPort => inPort.id).join(' ')}
        className={c('band', ['input', 'shared'])}
        style={{ '--PRV-band-column-count': inBand.length }}
        {...bandHandlers}>
        {inBand.map(inPort => <Port
          key={inPort.id}
          name={inPort.name}
          direction='in'
          availability={portAvailabilityOf({ portId: inPort.id, direction: 'in' })}
          onClicked={() => onPortClicked({ portId: inPort.id, direction: 'in' })}
        />)}
      </div>
      : <div
        key={inBand.id}
        className={c('band', 'input')}
        {...bandHandlers}>
        <Port
          name={inBand.name}
          direction='in'
          availability={portAvailabilityOf({ portId: inBand.id, direction: 'in' })}
          onClicked={() => onPortClicked({ portId: inBand.id, direction: 'in' })}
          onNameClicked={inBand.onNameClicked}
        />
        {inBand.control !== undefined && <>
          <span className={c('in-separator')}>:</span>
          <div
            className={c('in-control', { driven: isPortDriven(inBand.id) })}
            onPointerDown={e => e.stopPropagation()}>
            {inBand.control}
          </div>
        </>}
        {inBand.reading !== undefined && <span className={c('in-reading')}>{inBand.reading}</span>}
      </div>)}
  </div>
}
