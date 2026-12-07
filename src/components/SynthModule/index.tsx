import { type ComponentChildren, type JSX } from 'preact'
import { useEffect, useRef, useState } from 'preact/hooks'
import { clss } from '@design-edito/tools/agnostic/css/clss/index.js'
import './styles.css'

const c = clss('synth-module')

const MODULE_BORDER_WIDTH = 1
const MODULE_BAND_PADDING = 8
const PORT_JACK_SIZE = 12

export const MODULE_WIDTH = 320
export const MODULE_BAND_HEIGHT = 30

const PORT_CENTER_OFFSET_X = MODULE_BORDER_WIDTH + MODULE_BAND_PADDING + (PORT_JACK_SIZE / 2)
const PORT_CENTER_OFFSET_Y = MODULE_BORDER_WIDTH + (MODULE_BAND_HEIGHT / 2)

/** Where a cable leaves a module, in the canvas' own coordinates. The header is always
 * the first band, so this needs no measurement. */
export function moduleOutPortPosition (x: number, y: number): { x: number, y: number } {
  return { x: x + PORT_CENTER_OFFSET_X, y: y + PORT_CENTER_OFFSET_Y }
}

/** Where a cable reaches one of a module's inputs. The in bands are stacked against the
 * bottom edge, so the module's measured height is what places them. */
export function moduleInPortPosition (
  x: number,
  y: number,
  height: number,
  portIndex: number,
  portCount: number
): { x: number, y: number } {
  const bandsBelow = portCount - portIndex
  return {
    x: x + PORT_CENTER_OFFSET_X,
    y: y + height - MODULE_BORDER_WIDTH - (bandsBelow * MODULE_BAND_HEIGHT) + (MODULE_BAND_HEIGHT / 2)
  }
}

export type PortAvailability = 'idle' | 'available' | 'forbidden'

export type ModuleInPort = {
  id: string
  name: string
  /** A parameter input carries the control that sets its base value. An audio input
   * carries none — there is nothing to set on it, only something to plug into. */
  control?: ComponentChildren
  /** Given, the port's name answers for the control rather than for the connection:
   * pressing it swaps the field for a slider and back. */
  onNameClicked?: () => void
}

export type ModuleFrameProps = {
  x: number
  y: number
  onMoved: (position: { x: number, y: number }) => void
  onResized: (size: { height: number }) => void
  onOutPortClicked: () => void
  onInPortClicked: (portId: string) => void
  onDeleted: () => void
  inPortAvailabilityOf: (portId: string) => PortAvailability
  /** True once a cable reaches the port, which is what takes the parameter out of the
   * control's hands and puts it in the cable's. */
  isPortDriven: (portId: string) => boolean
}

type PortDirection = 'in' | 'out'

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

// Both the header and every in band are drag handles, so a port has to swallow the press
// that would otherwise start a drag — clicking a port is how a connection gets made.
function Port ({ name, direction, availability, onClicked, onNameClicked }: PortProps): JSX.Element {
  return <div
    className={c('port', availability)}
    onPointerDown={e => e.stopPropagation()}
    onClick={onClicked}>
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

type Props = ModuleFrameProps & {
  title: string
  outPortName: string
  inPorts: ModuleInPort[]
  children: ComponentChildren
}

export function SynthModule ({
  title,
  outPortName,
  inPorts,
  x,
  y,
  onMoved,
  onResized,
  onOutPortClicked,
  onInPortClicked,
  onDeleted,
  inPortAvailabilityOf,
  isPortDriven,
  children
}: Props): JSX.Element {
  const [isDragging, setIsDragging] = useState(false)
  const dragOrigin = useRef<{ pointerX: number, pointerY: number, x: number, y: number } | null>(null)
  const rootRef = useRef<HTMLDivElement>(null)

  // Read through a ref so the observer below outlives the callback's identity, which
  // the canvas rebuilds on every render.
  const onResizedRef = useRef(onResized)
  onResizedRef.current = onResized

  // Height is whatever the contents come to, so the canvas can only learn it by
  // measuring — and it needs it to know where the in bands sit.
  useEffect(() => {
    const root = rootRef.current
    if (root === null) return
    const observer = new ResizeObserver(() => onResizedRef.current({ height: root.offsetHeight }))
    observer.observe(root)
    return () => observer.disconnect()
  }, [])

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

  const bandHandlers = {
    onPointerDown: handleBandPointerDown,
    onPointerMove: handleBandPointerMove,
    onPointerUp: handleBandPointerUp,
    onPointerCancel: handleBandPointerUp
  }

  return <div
    ref={rootRef}
    className={c(null, { dragging: isDragging })}
    style={{
      '--PRV-x': `${x}px`,
      '--PRV-y': `${y}px`,
      '--PRV-width': `${MODULE_WIDTH}px`,
      '--PRV-border-width': `${MODULE_BORDER_WIDTH}px`,
      '--PRV-band-height': `${MODULE_BAND_HEIGHT}px`,
      '--PRV-band-padding': `${MODULE_BAND_PADDING}px`,
      '--PRV-jack-size': `${PORT_JACK_SIZE}px`
    }}>
    <div className={c('band', 'header')} {...bandHandlers}>
      <Port
        name={outPortName}
        direction='out'
        availability='idle'
        onClicked={onOutPortClicked}
      />
      <div className={c('name')}>
        <h2 className={c('title')}>{title}</h2>
        <button
          className={c('delete')}
          type='button'
          aria-label={`Delete ${title}`}
          onPointerDown={e => e.stopPropagation()}
          onClick={onDeleted}>
          x
        </button>
      </div>
    </div>
    <div className={c('controls')}>{children}</div>
    {inPorts.map(inPort => <div
      key={inPort.id}
      className={c('band', 'input')}
      {...bandHandlers}>
      <Port
        name={inPort.name}
        direction='in'
        availability={inPortAvailabilityOf(inPort.id)}
        onClicked={() => onInPortClicked(inPort.id)}
        onNameClicked={inPort.onNameClicked}
      />
      {inPort.control !== undefined && <>
        <span className={c('in-separator')}>:</span>
        <div
          className={c('in-control', { driven: isPortDriven(inPort.id) })}
          onPointerDown={e => e.stopPropagation()}>
          {inPort.control}
        </div>
      </>}
    </div>)}
  </div>
}
