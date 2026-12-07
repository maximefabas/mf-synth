import { type ComponentChildren, type JSX } from 'preact'
import { useRef, useState } from 'preact/hooks'
import { clss } from '@design-edito/tools/agnostic/css/clss/index.js'
import './styles.css'

const c = clss('synth-module')

// Both bands are drag handles, so a port sitting in one has to swallow the press that
// would otherwise start a drag — clicking a port is how a connection gets made.
function Port ({ name }: { name: string }): JSX.Element {
  return <div
    className={c('port')}
    onPointerDown={e => e.stopPropagation()}>
    <span className={c('port-jack')} />
    <span className={c('port-name')}>{name}</span>
  </div>
}

type Props = {
  title: string
  x: number
  y: number
  onMoved: (position: { x: number, y: number }) => void
  onDeleted: () => void
  children: ComponentChildren
}

// [WIP] Every block shows both ports, as the layout asks. A source has no input and the
// master has no output, so which ports a block owns becomes a prop once that matters.
export function SynthModule ({
  title,
  x,
  y,
  onMoved,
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

  return <div
    className={c(null, { dragging: isDragging })}
    style={{ '--PRV-x': `${x}px`, '--PRV-y': `${y}px` }}>
    <div
      className={c('band')}
      onPointerDown={handleBandPointerDown}
      onPointerMove={handleBandPointerMove}
      onPointerUp={handleBandPointerUp}
      onPointerCancel={handleBandPointerUp}>
      <Port name='out' />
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
    <div
      className={c('band', 'footer')}
      onPointerDown={handleBandPointerDown}
      onPointerMove={handleBandPointerMove}
      onPointerUp={handleBandPointerUp}
      onPointerCancel={handleBandPointerUp}>
      <Port name='in' />
    </div>
  </div>
}
