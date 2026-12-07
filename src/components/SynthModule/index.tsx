import { type ComponentChildren, type JSX } from 'preact'
import { useRef, useState } from 'preact/hooks'
import { clss } from '@design-edito/tools/agnostic/css/clss/index.js'
import './styles.css'

const c = clss('synth-module')

type Props = {
  title: string
  columnSpan?: number
  children: ComponentChildren
}

// [WIP] Every block shows both ports, as the layout asks. A source has no input and the
// master has no output, so which ports a block owns becomes a prop once that matters.
export function SynthModule ({
  title,
  columnSpan = 1,
  children
}: Props): JSX.Element {
  const [offsetX, setOffsetX] = useState(0)
  const [offsetY, setOffsetY] = useState(0)
  const [isDragging, setIsDragging] = useState(false)
  const dragOrigin = useRef({ pointerX: 0, pointerY: 0, offsetX: 0, offsetY: 0 })

  function handleTitlePointerDown (event: JSX.TargetedEvent<HTMLHeadingElement, PointerEvent>): void {
    event.preventDefault()
    event.currentTarget.setPointerCapture(event.pointerId)
    dragOrigin.current = {
      pointerX: event.clientX,
      pointerY: event.clientY,
      offsetX,
      offsetY
    }
    setIsDragging(true)
  }

  function handleTitlePointerMove (event: JSX.TargetedEvent<HTMLHeadingElement, PointerEvent>): void {
    if (!isDragging) return
    setOffsetX(dragOrigin.current.offsetX + (event.clientX - dragOrigin.current.pointerX))
    setOffsetY(dragOrigin.current.offsetY + (event.clientY - dragOrigin.current.pointerY))
  }

  function handleTitlePointerUp (event: JSX.TargetedEvent<HTMLHeadingElement, PointerEvent>): void {
    if (!isDragging) return
    event.currentTarget.releasePointerCapture(event.pointerId)
    setIsDragging(false)
  }

  return <div
    className={c(null, { dragging: isDragging })}
    style={{
      '--PRV-column-span': columnSpan,
      '--PRV-offset-x': `${offsetX}px`,
      '--PRV-offset-y': `${offsetY}px`
    }}>
    <div className={c('header')}>
      <div className={c('port')}>
        <span className={c('port-jack')} />
        <span className={c('port-name')}>out</span>
      </div>
      <h2
        className={c('title')}
        onPointerDown={handleTitlePointerDown}
        onPointerMove={handleTitlePointerMove}
        onPointerUp={handleTitlePointerUp}
        onPointerCancel={handleTitlePointerUp}>
        {title}
      </h2>
    </div>
    <div className={c('controls')}>{children}</div>
    <div className={c('footer')}>
      <div className={c('port')}>
        <span className={c('port-jack')} />
        <span className={c('port-name')}>in</span>
      </div>
    </div>
  </div>
}
