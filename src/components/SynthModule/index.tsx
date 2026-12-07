import { type ComponentChildren, type JSX } from 'preact'
import { useRef, useState } from 'preact/hooks'
import { clss } from '@design-edito/tools/agnostic/css/clss/index.js'
import './styles.css'

const c = clss('synth-module')

const MODULE_BORDER_WIDTH = 1
const MODULE_BAND_PADDING = 8
const PORT_JACK_SIZE = 12

export const MODULE_SIZE = 200
export const MODULE_BAND_HEIGHT = 30

const PORT_CENTER_OFFSET_X = MODULE_BORDER_WIDTH + MODULE_BAND_PADDING + (PORT_JACK_SIZE / 2)
const PORT_CENTER_OFFSET_Y = MODULE_BORDER_WIDTH + (MODULE_BAND_HEIGHT / 2)

/** Where a cable leaves a module, in the canvas' own coordinates. The geometry is
 * declared here and handed to the stylesheet as custom properties, so the drawing and
 * the layout can never disagree. */
export function moduleOutPortPosition (x: number, y: number): { x: number, y: number } {
  return { x: x + PORT_CENTER_OFFSET_X, y: y + PORT_CENTER_OFFSET_Y }
}

/** Where a cable reaches a module, in the canvas' own coordinates. */
export function moduleInPortPosition (x: number, y: number): { x: number, y: number } {
  return { x: x + PORT_CENTER_OFFSET_X, y: y + MODULE_SIZE - PORT_CENTER_OFFSET_Y }
}

export type PortAvailability = 'idle' | 'available' | 'forbidden'

type PortProps = {
  name: string
  availability: PortAvailability
  onClicked: () => void
}

// Both bands are drag handles, so a port has to swallow the press that would otherwise
// start a drag — clicking a port is how a connection gets made.
function Port ({ name, availability, onClicked }: PortProps): JSX.Element {
  return <div
    className={c('port', availability)}
    onPointerDown={e => e.stopPropagation()}
    onClick={onClicked}>
    <span className={c('port-jack')} />
    <span className={c('port-name')}>{name}</span>
  </div>
}

type Props = {
  title: string
  x: number
  y: number
  inPortAvailability: PortAvailability
  onMoved: (position: { x: number, y: number }) => void
  onOutPortClicked: () => void
  onInPortClicked: () => void
  onDeleted: () => void
  children: ComponentChildren
}

// [WIP] Every block shows both ports, as the layout asks. A source has no input and the
// master has no output, so which ports a block owns becomes a prop once that matters.
export function SynthModule ({
  title,
  x,
  y,
  inPortAvailability,
  onMoved,
  onOutPortClicked,
  onInPortClicked,
  onDeleted,
  children
}: Props): JSX.Element {
  const [isDragging, setIsDragging] = useState(false)
  const dragOrigin = useRef<{ pointerX: number, pointerY: number, x: number, y: number } | null>(null)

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
    className={c(null, { dragging: isDragging })}
    style={{
      '--PRV-x': `${x}px`,
      '--PRV-y': `${y}px`,
      '--PRV-size': `${MODULE_SIZE}px`,
      '--PRV-border-width': `${MODULE_BORDER_WIDTH}px`,
      '--PRV-band-height': `${MODULE_BAND_HEIGHT}px`,
      '--PRV-band-padding': `${MODULE_BAND_PADDING}px`,
      '--PRV-jack-size': `${PORT_JACK_SIZE}px`
    }}>
    <div className={c('band')} {...bandHandlers}>
      <Port
        name='out'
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
    <div className={c('band', 'footer')} {...bandHandlers}>
      <Port
        name='in'
        availability={inPortAvailability}
        onClicked={onInPortClicked}
      />
    </div>
  </div>
}
