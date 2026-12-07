import { type JSX } from 'preact'
import { useEffect, useRef, useState } from 'preact/hooks'
import { clss } from '@design-edito/tools/agnostic/css/clss/index.js'
import {
  type PortEvent,
  registerModuleEvents,
  unregisterModuleEvents
} from '../../events/index.js'
import {
  registerModuleNumeric,
  unregisterModuleNumeric,
  useNumericEmitter
} from '../../numeric/index.js'
import { type ModuleFrameProps, SynthModule } from '../SynthModule/index.js'
import { OUTPUT_PORT_ID } from '../../synth/index.js'
import './styles.css'

const c = clss('gate-to-numeric-module')

const INPUT_PORT_ID = 'input'

const OPEN_VALUE = 1
const CLOSED_VALUE = 0

/** An edge becomes a number: one while the gate is open, zero while it is shut. A note
 * stream reaching it counts as open for as long as anything is held, which is the only
 * reading of a whole keyboard that a single number can carry. */
export function GateToNumericModule (frameProps: ModuleFrameProps): JSX.Element {
  const [value, setValue] = useState(CLOSED_VALUE)
  const emitter = useNumericEmitter(CLOSED_VALUE)
  const heldNoteNumbersRef = useRef<number[]>([])
  const listenerRef = useRef((portEvent: PortEvent) => {
    if (portEvent.kind === 'gate') {
      const next = portEvent.isOpen ? OPEN_VALUE : CLOSED_VALUE
      setValue(next)
      emitter.write(next)
      return
    }
    heldNoteNumbersRef.current = portEvent.note.type === 'note-on'
      ? [...heldNoteNumbersRef.current, portEvent.note.noteNumber]
      : heldNoteNumbersRef.current.filter(noteNumber => noteNumber !== portEvent.note.noteNumber)
    const next = heldNoteNumbersRef.current.length > 0 ? OPEN_VALUE : CLOSED_VALUE
    setValue(next)
    emitter.write(next)
  })

  const { moduleId } = frameProps
  useEffect(() => {
    registerModuleEvents(moduleId, { emitters: {}, listeners: { [INPUT_PORT_ID]: listenerRef.current } })
    registerModuleNumeric(moduleId, { emitters: { [OUTPUT_PORT_ID]: emitter }, listeners: {} })
    return () => {
      unregisterModuleEvents(moduleId)
      unregisterModuleNumeric(moduleId)
    }
  }, [moduleId, emitter])

  return <SynthModule
    {...frameProps}
    title='Gate -> Numeric'
    outBands={[{ ports: [{ id: OUTPUT_PORT_ID, name: 'value', signalKind: 'numeric' }] }]}
    inPorts={[{ id: INPUT_PORT_ID, name: 'input', accepts: ['gate', 'note-stream'] }]}>
    <div className={c()}>
      <div className={c('reading')}>
        <span className={c('reading-name')}>value</span>
        <span className={c('value')}>{value.toFixed(0)}</span>
      </div>
    </div>
  </SynthModule>
}
