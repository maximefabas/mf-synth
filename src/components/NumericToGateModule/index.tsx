import { type JSX } from 'preact'
import { useEffect, useRef, useState } from 'preact/hooks'
import { clss } from '@design-edito/tools/agnostic/css/clss/index.js'
import {
  createPortEventEmitter,
  registerModuleEvents,
  unregisterModuleEvents
} from '../../events/index.js'
import {
  registerModuleNumeric,
  unregisterModuleNumeric,
  useNumericInput
} from '../../numeric/index.js'
import {
  type ParameterDisplay,
  ParameterField,
  toggledParameterDisplay
} from '../ParameterField/index.js'
import {
  type ExpressionProgram,
  IDENTITY_EXPRESSION_PROGRAM,
  isBlankStep,
  useExpressionProgram
} from '../../expression/index.js'
import { ExpressionEditor } from '../ExpressionEditor/index.js'
import { type ModuleFrameProps, SynthModule } from '../SynthModule/index.js'
import { OUTPUT_PORT_ID } from '../../synth/index.js'
import { useLoadedModuleSettings, useModuleSettingsReader } from '../../patch/index.js'
import { type ControlScale } from '../../control-scale/index.js'
import './styles.css'

const c = clss('numeric-to-gate-module')

const INPUT_PORT_ID = 'input'

const MIN_THRESHOLD = -1
const MAX_THRESHOLD = 1
const THRESHOLD_STEP = 0.01
const DEFAULT_THRESHOLD = 0.5

const THRESHOLD_SCALE: ControlScale = {
  min: MIN_THRESHOLD,
  max: MAX_THRESHOLD,
  curve: 'linear',
  step: THRESHOLD_STEP
}

type Settings = {
  threshold: number
  program: ExpressionProgram
}

/** A number becomes an edge by crossing a line. The gate fires on the crossing and not
 * on the value, so a signal sitting above the threshold says nothing until it comes back
 * down — which is what a gate is. */
export function NumericToGateModule (frameProps: ModuleFrameProps): JSX.Element {
  const loaded = useLoadedModuleSettings<Settings>(frameProps.moduleId)
  const [threshold, setThreshold] = useState(loaded?.threshold ?? DEFAULT_THRESHOLD)
  const expressionProgram = useExpressionProgram(loaded?.program ?? IDENTITY_EXPRESSION_PROGRAM)
  const { transform } = expressionProgram
  const [thresholdDisplay, setThresholdDisplay] = useState<ParameterDisplay>('range')
  const [isOpen, setIsOpen] = useState(false)
  const emitterRef = useRef(createPortEventEmitter())
  const isOpenRef = useRef(false)
  const { value, listener } = useNumericInput(frameProps.isPortDriven(INPUT_PORT_ID))

  const { moduleId } = frameProps
  useEffect(() => {
    registerModuleEvents(moduleId, {
      emitters: { [OUTPUT_PORT_ID]: emitterRef.current },
      listeners: {}
    })
    registerModuleNumeric(moduleId, { emitters: {}, listeners: { [INPUT_PORT_ID]: listener } })
    return () => {
      unregisterModuleEvents(moduleId)
      unregisterModuleNumeric(moduleId)
    }
  }, [moduleId, listener])

  useEffect(() => {
    // Shaped first, then compared: the expression says what the number means, the
    // threshold says where the edge is.
    const shouldBeOpen = value !== null && transform(value) >= threshold
    if (shouldBeOpen === isOpenRef.current) return
    isOpenRef.current = shouldBeOpen
    setIsOpen(shouldBeOpen)
    emitterRef.current.emit({ kind: 'gate', isOpen: shouldBeOpen })
  }, [value, threshold, transform])

  useModuleSettingsReader<Settings>(moduleId, {
    threshold,
    program: {
      steps: expressionProgram.program.steps.filter(step => !isBlankStep(step)),
      result: expressionProgram.program.result
    }
  })

  return <SynthModule
    {...frameProps}
    title='Numeric -> Gate'
    outBands={[{ ports: [{ id: OUTPUT_PORT_ID, name: 'gate', signalKind: 'gate' }] }]}
    inPorts={[{ id: INPUT_PORT_ID, name: 'input', accepts: ['numeric'] }]}>
    <div className={c()}>
      <ExpressionEditor
        state={expressionProgram}
        inputDescription='the number arriving'
      />
      <div className={c('reading')}>
        <span className={c('reading-name')}>out</span>
        <span className={c('value')}>{isOpen ? 'open' : 'closed'}</span>
      </div>
      <div className={c('reading')}>
        <span className={c('reading-name')}>in</span>
        <span className={c('value')}>{value === null ? '--' : value.toFixed(4)}</span>
      </div>
      <div className={c('reading')}>
        <button
          className={c('reading-name', 'toggle')}
          type='button'
          onClick={() => setThresholdDisplay(toggledParameterDisplay(thresholdDisplay))}>
          threshold
        </button>
        <ParameterField
          controlScale={THRESHOLD_SCALE}
          value={threshold}
          showsPositiveSign
          display={thresholdDisplay}
          unsetSliderValue={DEFAULT_THRESHOLD}
          onChanged={value => setThreshold(value ?? DEFAULT_THRESHOLD)}
        />
      </div>
    </div>
  </SynthModule>
}
