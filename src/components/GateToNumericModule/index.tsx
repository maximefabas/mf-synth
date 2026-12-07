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
import { INPUT_VARIABLE_NAME, useExpression } from '../../expression/index.js'
import { ExpressionField } from '../ExpressionField/index.js'
import { type ModuleFrameProps, SynthModule } from '../SynthModule/index.js'
import { useLoadedModuleSettings, useModuleSettingsReader } from '../../patch/index.js'
import { OUTPUT_PORT_ID } from '../../synth/index.js'
import './styles.css'

const c = clss('gate-to-numeric-module')

const INPUT_PORT_ID = 'input'

const OPEN_VALUE = 1
const CLOSED_VALUE = 0

/** An edge becomes a number: one while the gate is open, zero while it is shut. A note
 * stream reaching it counts as open for as long as anything is held, which is the only
 * reading of a whole keyboard that a single number can carry. */
type Settings = {
  expression: string
}

export function GateToNumericModule (frameProps: ModuleFrameProps): JSX.Element {
  const loaded = useLoadedModuleSettings<Settings>(frameProps.moduleId)
  const { expression, setExpression, isValid, transform } = useExpression(loaded?.expression ?? INPUT_VARIABLE_NAME)
  const transformRef = useRef(transform)
  transformRef.current = transform
  const [value, setValue] = useState(CLOSED_VALUE)
  const [isOpen, setIsOpen] = useState(false)
  const emitter = useNumericEmitter(CLOSED_VALUE)
  const heldNoteNumbersRef = useRef<number[]>([])
  const listenerRef = useRef((portEvent: PortEvent) => {
    if (portEvent.kind === 'gate') {
      setIsOpen(portEvent.isOpen)
      const next = transformRef.current(portEvent.isOpen ? OPEN_VALUE : CLOSED_VALUE)
      setValue(next)
      emitter.write(next)
      return
    }
    heldNoteNumbersRef.current = portEvent.note.type === 'note-on'
      ? [...heldNoteNumbersRef.current, portEvent.note.noteNumber]
      : heldNoteNumbersRef.current.filter(noteNumber => noteNumber !== portEvent.note.noteNumber)
    setIsOpen(heldNoteNumbersRef.current.length > 0)
    const next = transformRef.current(
      heldNoteNumbersRef.current.length > 0 ? OPEN_VALUE : CLOSED_VALUE
    )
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

  useModuleSettingsReader<Settings>(moduleId, { expression })

  return <SynthModule
    {...frameProps}
    title='Gate -> Numeric'
    outBands={[{ ports: [{ id: OUTPUT_PORT_ID, name: 'value', signalKind: 'numeric' }] }]}
    inPorts={[{ id: INPUT_PORT_ID, name: 'input', accepts: ['gate', 'note-stream'] }]}>
    <div className={c()}>
      <ExpressionField
        expression={expression}
        isValid={isValid}
        inputDescription='IN, 1 while open and 0 while shut'
        onChanged={setExpression}
      />
      <div className={c('reading')}>
        <span className={c('reading-name')}>out</span>
        <span className={c('value')}>{value.toFixed(4)}</span>
      </div>
      <div className={c('reading')}>
        <span className={c('reading-name')}>in</span>
        <span className={c('value')}>{isOpen ? 'open' : 'closed'}</span>
      </div>
    </div>
  </SynthModule>
}
